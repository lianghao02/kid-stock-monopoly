import { GAME_CONFIG, STOCK_ORDER } from './config.ts';
import type {
  DividendSettleResult,
  MarketSimulationDayResult,
  MarketSimulationOptions,
  MarketSimulationRun,
  SessionPriceResult,
  TradeApplyResult,
} from './contracts.ts';
import {
  drawMiddayNews,
  drawOpeningEvent,
  MARKET_EVENTS,
  resolveCloseWeather,
  SESSION_DELTA_POOLS,
} from './events.ts';
import { createRng, pickOne, pickWeighted } from './rng.ts';
import { clampStockPrice, createInitialStocks, STOCK_DEFINITIONS } from './stocks.ts';
import type {
  DividendPayoutRecord,
  MarketRegime,
  MarketRegimeOverride,
  MarketTone,
  PiggyInterestRecord,
  PlayerRanking,
  PlayerState,
  RngState,
  SessionJumpRecord,
  SessionPeriod,
  StockExDividendRecord,
  StockId,
  StockMap,
  StockRuntime,
  StockSplitRecord,
  StoryProgress,
  WeatherType,
} from './types.ts';

function roundToOneDecimal(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

function roundAvgCost(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/**
 * 單層新聞氣象權重拍次跳價（嚴格依 STOCK_ORDER 消耗 PRNG，無額外雜訊）
 * 支援 OPEN / MIDDAY / CLOSE 三拍節奏與盤中軌跡更新
 */
export function settleSessionPrices(
  stocks: StockMap,
  period: SessionPeriod,
  weatherByStock: Readonly<Record<StockId, WeatherType>>,
  rng: RngState,
): SessionPriceResult {
  let currentRng = rng;
  const jumps: SessionJumpRecord[] = [];
  const nextEntries: Array<readonly [StockId, StockRuntime]> = [];
  const periodPools = SESSION_DELTA_POOLS[period];

  for (const stockId of STOCK_ORDER) {
    const def = STOCK_DEFINITIONS[stockId];
    const runtime = stocks[stockId];
    const weather = weatherByStock[stockId];
    const pool = periodPools[def.stars][weather];

    const [rawDelta, nextRng] = pickWeighted(currentRng, pool);
    currentRng = nextRng;

    const oldPrice = runtime.price;
    const unclamped = oldPrice + rawDelta;
    const newPrice = clampStockPrice(unclamped);
    const clamped = newPrice !== unclamped;

    const dayStartPrice = period === 'OPEN' ? oldPrice : runtime.dayStartPrice;
    const intraday =
      period === 'OPEN'
        ? { open: newPrice, midday: null, close: null }
        : period === 'MIDDAY'
          ? { open: runtime.intraday.open, midday: newPrice, close: null }
          : { open: runtime.intraday.open, midday: runtime.intraday.midday, close: newPrice };

    const dailyCloseHistory =
      period === 'CLOSE' ? [...runtime.dailyCloseHistory, newPrice] : runtime.dailyCloseHistory;

    jumps.push({
      stockId,
      period,
      weather,
      oldPrice,
      rawDelta,
      newPrice,
      clamped,
    });

    nextEntries.push([
      stockId,
      {
        id: stockId,
        price: newPrice,
        dayStartPrice,
        lastDelta: newPrice - oldPrice,
        dayDelta: newPrice - dayStartPrice,
        currentWeather: weather,
        intraday,
        priceHistory: [...runtime.priceHistory, newPrice],
        dailyCloseHistory,
      },
    ]);
  }

  return {
    stocks: Object.fromEntries(nextEntries) as StockMap,
    jumps,
    rng: currentRng,
  };
}

/**
 * 簡化除息結算（第 4 天與第 8 天收盤）：
 * - 每張依個股應發配息額發放現金，同時將市場股價扣除完全相同金額（總資產精確守恆）。
 * - 遇到 30 元股價下限時，實發金額以 `Math.max(0, price - 30)` 為上限（確保不低於下限且仍為 10 倍數）。
 * - 同步下調持有該股玩家的 `avgCostByStock`（扣除實發除息額），避免除息後誤顯浮虧或誤計賠錢賣出。
 */
export function settleDividends(
  players: readonly PlayerState[],
  stocks: StockMap,
  day: number,
): DividendSettleResult {
  const exDividends: StockExDividendRecord[] = [];
  const nextStockEntries: Array<readonly [StockId, StockRuntime]> = [];
  const actualPerShareMap: Record<StockId, number> = {
    MILK: 0,
    SOLAR: 0,
    SHIP: 0,
    ROBO: 0,
    ROCKET: 0,
  };
  const cappedMap: Record<StockId, boolean> = {
    MILK: false,
    SOLAR: false,
    SHIP: false,
    ROBO: false,
    ROCKET: false,
  };

  for (const stockId of STOCK_ORDER) {
    const runtime = stocks[stockId];
    const scheduledPerShare = STOCK_DEFINITIONS[stockId].dividendPerShare;
    const priceBefore = runtime.price;
    const maxDeductible = Math.max(0, priceBefore - GAME_CONFIG.minStockPrice);
    const actualPerShare = Math.min(scheduledPerShare, maxDeductible);
    const priceAfter = priceBefore - actualPerShare;
    const cappedByFloor = scheduledPerShare > 0 && actualPerShare < scheduledPerShare;

    actualPerShareMap[stockId] = actualPerShare;
    cappedMap[stockId] = cappedByFloor;

    if (scheduledPerShare > 0) {
      exDividends.push({
        stockId,
        scheduledPerShare,
        actualPerShare,
        priceBefore,
        priceAfter,
        cappedByFloor,
      });
    }

    if (actualPerShare > 0) {
      const nextPriceHistory =
        runtime.priceHistory.length > 0
          ? [...runtime.priceHistory.slice(0, -1), priceAfter]
          : [priceAfter];
      const nextDailyCloseHistory =
        runtime.dailyCloseHistory.length > 0
          ? [...runtime.dailyCloseHistory.slice(0, -1), priceAfter]
          : [priceAfter];

      nextStockEntries.push([
        stockId,
        {
          ...runtime,
          price: priceAfter,
          dayDelta: priceAfter - runtime.dayStartPrice,
          intraday: {
            ...runtime.intraday,
            close: priceAfter,
          },
          priceHistory: nextPriceHistory,
          dailyCloseHistory: nextDailyCloseHistory,
        },
      ]);
    } else {
      nextStockEntries.push([stockId, runtime]);
    }
  }

  const nextStocks = Object.fromEntries(nextStockEntries) as StockMap;
  const payouts: DividendPayoutRecord[] = [];
  const nextPlayers: PlayerState[] = [];

  for (const player of players) {
    let totalAmount = 0;
    const nextAvgCost: Record<StockId, number> = { ...player.avgCostByStock };
    const byStockEntries: Array<
      readonly [
        StockId,
        {
          readonly shares: number;
          readonly scheduledPerShare: number;
          readonly perShare: number;
          readonly amount: number;
          readonly cappedByFloor: boolean;
        },
      ]
    > = [];

    for (const stockId of STOCK_ORDER) {
      const shares = player.holdings[stockId];
      const scheduledPerShare = STOCK_DEFINITIONS[stockId].dividendPerShare;
      const perShare = actualPerShareMap[stockId];
      const cappedByFloor = cappedMap[stockId];
      const amount = shares * perShare;
      totalAmount += amount;

      if (shares > 0 && perShare > 0) {
        nextAvgCost[stockId] = Math.max(0, roundAvgCost(nextAvgCost[stockId] - perShare));
      }

      byStockEntries.push([
        stockId,
        { shares, scheduledPerShare, perShare, amount, cappedByFloor },
      ]);
    }

    payouts.push({
      playerId: player.id,
      day,
      byStock: Object.fromEntries(byStockEntries) as DividendPayoutRecord['byStock'],
      totalAmount,
    });

    nextPlayers.push({
      ...player,
      cash: player.cash + totalAmount,
      avgCostByStock: nextAvgCost,
      stats: {
        ...player.stats,
        totalDividends: player.stats.totalDividends + totalAmount,
      },
    });
  }

  return {
    players: nextPlayers,
    stocks: nextStocks,
    payouts,
    exDividends,
  };
}

/** 依手邊現金計算撲滿小利息（< 200 → 0；200..599 → 10；>= 600 → 20 封頂） */
export function computePiggyInterest(cash: number): number {
  if (cash >= GAME_CONFIG.piggyInterestHighThreshold) {
    return GAME_CONFIG.piggyInterestHighAmount;
  }
  if (cash >= GAME_CONFIG.piggyInterestLowThreshold) {
    return GAME_CONFIG.piggyInterestLowAmount;
  }
  return 0;
}

/**
 * 撲滿存錢小利息結算（於發股息日收盤與股息同場執行）：
 * - 以發股息前手邊保留的現金計算，讓守住 $200 安全墊的孩子摸得到存錢紅利，
 *   並以單次 $20 封頂避免全抱現金靠吃息壓過投資策略。
 */
export function settlePiggyBankInterest(
  players: readonly PlayerState[],
  day: number,
): {
  readonly players: readonly PlayerState[];
  readonly interests: readonly PiggyInterestRecord[];
} {
  const interests: PiggyInterestRecord[] = [];
  const nextPlayers: PlayerState[] = [];

  for (const player of players) {
    const amount = computePiggyInterest(player.cash);
    interests.push({
      playerId: player.id,
      day,
      cashBefore: player.cash,
      amount,
    });
    nextPlayers.push(
      amount > 0
        ? {
            ...player,
            cash: player.cash + amount,
            stats: {
              ...player.stats,
              totalInterest: (player.stats.totalInterest ?? 0) + amount,
            },
          }
        : player,
    );
  }

  return { players: nextPlayers, interests };
}

/**
 * 漲破 $250 自動觸發「公司長大・1 張變 2 張」（股票分割）：
 * - 偵測單拍未截斷價 `oldPrice + rawDelta > maxStockPrice`（即 ≥ 260 元）。
 * - 拆股前價取 20 元整數倍 `Math.floor(unclamped / 20) * 20`（例 260 → 130、280 → 140），
 *   保證拆後股價仍為 10 元刻度，持有者張數翻倍、平均買價減半，總資產 100% 精確守恆。
 * - 不消耗額外 PRNG，且同步折半當日 `dayStartPrice`（對齊 10 元刻度）避免畫面誤顯假大跌。
 */
export function applyStockSplitsAfterSession(
  players: readonly PlayerState[],
  stocks: StockMap,
  jumps: readonly SessionJumpRecord[],
  day: number,
  period: SessionPeriod,
): {
  readonly players: readonly PlayerState[];
  readonly stocks: StockMap;
  readonly splits: readonly StockSplitRecord[];
} {
  const splits: StockSplitRecord[] = [];
  let workingPlayers = players.map((p) => ({
    ...p,
    holdings: { ...p.holdings } as Record<StockId, number>,
    avgCostByStock: { ...p.avgCostByStock } as Record<StockId, number>,
  }));
  const nextStocks: Record<StockId, StockRuntime> = { ...stocks };

  for (const jump of jumps) {
    const unclamped = jump.oldPrice + jump.rawDelta;
    if (unclamped <= GAME_CONFIG.maxStockPrice) continue;

    const priceBeforeSplit = Math.max(260, Math.floor(unclamped / 20) * 20);
    const priceAfterSplit = priceBeforeSplit / 2;
    const stockId = jump.stockId;
    const rt = nextStocks[stockId];

    const affectedPlayerIds: string[] = [];
    workingPlayers = workingPlayers.map((p) => {
      const prevShares = p.holdings[stockId];
      if (prevShares <= 0) return p;
      const doubled = Math.min(GAME_CONFIG.maxSplitSharesPerStock, prevShares * 2);
      affectedPlayerIds.push(p.id);
      return {
        ...p,
        holdings: {
          ...p.holdings,
          [stockId]: doubled,
        },
        avgCostByStock: {
          ...p.avgCostByStock,
          [stockId]: roundAvgCost(p.avgCostByStock[stockId] / 2),
        },
      };
    });

    const adjustedDayStart = clampStockPrice(
      Math.round(rt.dayStartPrice / 2 / GAME_CONFIG.priceStep) * GAME_CONFIG.priceStep,
    );
    const nextPriceHistory =
      rt.priceHistory.length > 0
        ? [...rt.priceHistory.slice(0, -1), priceAfterSplit]
        : [priceAfterSplit];
    const nextDailyCloseHistory =
      period === 'CLOSE' && rt.dailyCloseHistory.length > 0
        ? [...rt.dailyCloseHistory.slice(0, -1), priceAfterSplit]
        : rt.dailyCloseHistory;
    const nextIntraday =
      period === 'OPEN'
        ? { open: priceAfterSplit, midday: null, close: null }
        : period === 'MIDDAY'
          ? { open: rt.intraday.open, midday: priceAfterSplit, close: null }
          : { open: rt.intraday.open, midday: rt.intraday.midday, close: priceAfterSplit };

    nextStocks[stockId] = {
      ...rt,
      price: priceAfterSplit,
      dayStartPrice: adjustedDayStart,
      lastDelta: priceAfterSplit - adjustedDayStart,
      dayDelta: priceAfterSplit - adjustedDayStart,
      intraday: nextIntraday,
      priceHistory: nextPriceHistory,
      dailyCloseHistory: nextDailyCloseHistory,
    };

    splits.push({
      stockId,
      day,
      period,
      priceBeforeSplit,
      priceAfterSplit,
      affectedPlayerIds,
    });
  }

  return {
    players: workingPlayers,
    stocks: nextStocks as StockMap,
    splits,
  };
}

/**
 * 單筆原子下單套用（TRADE_COMMIT 純函式，真人與電腦共用）
 * - 驗證非零整數、單檔 0..10 張與買入現金充足
 * - 精確更新加權平均買進成本 avgCostByStock，並於低於均價賣出時累記 lossSellCount
 */
export function applyTradeCommit(
  player: PlayerState,
  stocks: StockMap,
  stockId: StockId,
  deltaShares: number,
): TradeApplyResult {
  if (!Number.isInteger(deltaShares) || deltaShares === 0) {
    return { ok: false, reason: 'INVALID_DELTA', player };
  }

  const currentShares = player.holdings[stockId];
  const nextShares = currentShares + deltaShares;
  const unitPrice = stocks[stockId].price;
  const prevAvgCost = player.avgCostByStock[stockId];

  if (deltaShares > 0) {
    if (nextShares > GAME_CONFIG.maxSharesPerStock) {
      return { ok: false, reason: 'HOLDING_LIMIT_EXCEEDED', player };
    }
    const cost = deltaShares * unitPrice;
    if (player.cash < cost) {
      return { ok: false, reason: 'INSUFFICIENT_CASH', player };
    }

    const totalCost = currentShares * prevAvgCost + cost;
    const nextAvgCost = roundAvgCost(totalCost / nextShares);

    return {
      ok: true,
      isLossSell: false,
      player: {
        ...player,
        cash: player.cash - cost,
        holdings: {
          ...player.holdings,
          [stockId]: nextShares,
        },
        avgCostByStock: {
          ...player.avgCostByStock,
          [stockId]: nextAvgCost,
        },
        stats: {
          ...player.stats,
          totalTrades: player.stats.totalTrades + 1,
        },
      },
    };
  }

  if (nextShares < 0) {
    return { ok: false, reason: 'INSUFFICIENT_SHARES', player };
  }

  const proceeds = Math.abs(deltaShares) * unitPrice;
  const isLossSell = prevAvgCost > 0 && unitPrice < prevAvgCost;
  const nextAvgCost = nextShares === 0 ? 0 : prevAvgCost;

  return {
    ok: true,
    isLossSell,
    player: {
      ...player,
      cash: player.cash + proceeds,
      holdings: {
        ...player.holdings,
        [stockId]: nextShares,
      },
      avgCostByStock: {
        ...player.avgCostByStock,
        [stockId]: nextAvgCost,
      },
      stats: {
        ...player.stats,
        lossSellCount: player.stats.lossSellCount + (isLossSell ? 1 : 0),
        totalTrades: player.stats.totalTrades + 1,
      },
    },
  };
}

/** 計算玩家當下持股總市值 */
export function computePlayerStockValue(player: PlayerState, stocks: StockMap): number {
  let total = 0;
  for (const stockId of STOCK_ORDER) {
    total += player.holdings[stockId] * stocks[stockId].price;
  }
  return total;
}

/** 計算玩家當下總資產（現金 + 持股總市值） */
export function computePlayerTotalAssets(player: PlayerState, stocks: StockMap): number {
  return player.cash + computePlayerStockValue(player, stocks);
}

/** 計算總資產相對於初始資金（1,000 元）之報酬率百分比（精確小數 1 位） */
export function computeReturnRatePct(totalAssets: number): number {
  const rawPct = ((totalAssets - GAME_CONFIG.initialCash) / GAME_CONFIG.initialCash) * 100;
  return roundToOneDecimal(rawPct);
}

/**
 * 更新玩家資產高點／低點、最大回撤百分比與收盤重挫日統計
 * - 每拍跳價或收盤配息後呼叫；isCloseOfDay = true 時額外檢核重挫日（< 70% 初始資金）
 */
export function updatePlayerAssetMetrics(
  player: PlayerState,
  stocks: StockMap,
  isCloseOfDay: boolean,
): PlayerState {
  const totalAssets = computePlayerTotalAssets(player, stocks);
  const peakAssets = Math.max(player.stats.peakAssets, totalAssets);
  const minAssets = Math.min(player.stats.minAssets, totalAssets);
  const currentDrawdownPct =
    peakAssets > 0 ? roundToOneDecimal(((peakAssets - totalAssets) / peakAssets) * 100) : 0;
  const maxDrawdownPct = Math.max(player.stats.maxDrawdownPct, currentDrawdownPct);

  const distressedThreshold = GAME_CONFIG.initialCash * GAME_CONFIG.distressedAssetRatio;
  const isDistressedClose = isCloseOfDay && totalAssets < distressedThreshold;

  return {
    ...player,
    stats: {
      ...player.stats,
      peakAssets,
      minAssets,
      maxDrawdownPct,
      distressedDays: player.stats.distressedDays + (isDistressedClose ? 1 : 0),
    },
  };
}

/**
 * 計算第 10 天最終排名（純報酬率對決）：
 * 同分順位：總資產降冪 -> 現金降冪 -> maxDrawdownPct 升冪 -> totalDividends 降冪 -> 並列（1, 1, 3, 4）
 */
export function computeFinalRankings(
  players: readonly PlayerState[],
  stocks: StockMap,
): readonly PlayerRanking[] {
  interface RankedCandidate {
    readonly player: PlayerState;
    readonly stockValue: number;
    readonly totalAssets: number;
    readonly returnRatePct: number;
    readonly profitAmount: number;
  }

  const candidates: RankedCandidate[] = players.map((player) => {
    const stockValue = computePlayerStockValue(player, stocks);
    const totalAssets = player.cash + stockValue;
    return {
      player,
      stockValue,
      totalAssets,
      returnRatePct: computeReturnRatePct(totalAssets),
      profitAmount: totalAssets - GAME_CONFIG.initialCash,
    };
  });

  const compareTieBreak = (a: RankedCandidate, b: RankedCandidate): number => {
    if (b.totalAssets !== a.totalAssets) {
      return b.totalAssets - a.totalAssets;
    }
    if (b.player.cash !== a.player.cash) {
      return b.player.cash - a.player.cash;
    }
    if (a.player.stats.maxDrawdownPct !== b.player.stats.maxDrawdownPct) {
      return a.player.stats.maxDrawdownPct - b.player.stats.maxDrawdownPct;
    }
    if (b.player.stats.totalDividends !== a.player.stats.totalDividends) {
      return b.player.stats.totalDividends - a.player.stats.totalDividends;
    }
    return 0;
  };

  candidates.sort((a, b) => {
    const cmp = compareTieBreak(a, b);
    if (cmp !== 0) {
      return cmp;
    }
    return a.player.seatIndex - b.player.seatIndex;
  });

  const rankings: PlayerRanking[] = [];
  let i = 0;
  while (i < candidates.length) {
    let j = i + 1;
    while (j < candidates.length && compareTieBreak(candidates[i]!, candidates[j]!) === 0) {
      j += 1;
    }
    const rank = i + 1;
    const isTied = j - i > 1;
    for (let k = i; k < j; k += 1) {
      const item = candidates[k]!;
      rankings.push({
        playerId: item.player.id,
        rank,
        isTied,
        totalAssets: item.totalAssets,
        returnRatePct: item.returnRatePct,
        profitAmount: item.profitAmount,
        cash: item.player.cash,
        stockValue: item.stockValue,
        maxDrawdownPct: item.player.stats.maxDrawdownPct,
        isLoss: item.profitAmount < 0,
        isSevereLoss: item.returnRatePct <= GAME_CONFIG.severeLossThresholdPct,
      });
    }
    i = j;
  }

  return rankings;
}

const MARKET_TONES: readonly MarketTone[] = ['BULL', 'NEUTRAL', 'BEAR'] as const;

export function rollMarketRegime(
  rng: RngState,
  maxDays: number,
  override?: MarketRegimeOverride,
): { readonly regime: MarketRegime; readonly rng: RngState } {
  const [firstHalf, afterFirst] = override
    ? [override.firstHalf, rng] as const
    : pickOne(rng, MARKET_TONES);
  const [secondHalf, afterSecond] = maxDays === 5
    ? [null, afterFirst] as const
    : override
      ? [override.secondHalf ?? firstHalf, afterFirst] as const
      : pickOne(afterFirst, MARKET_TONES);
  return {
    regime: { firstHalf, secondHalf, currentTone: firstHalf },
    rng: afterSecond,
  };
}

export function getMarketToneForDay(regime: MarketRegime, day: number): MarketTone {
  return day > 5 ? regime.secondHalf ?? regime.firstHalf : regime.firstHalf;
}

/**
 * 獨立 10 天 × 3 拍（30 拍）盤勢模擬器（供 Node / Vitest 無 DOM 執行 Gate A 1,000 局模擬）
 */
export function simulateMarketSeries(
  seed: number,
  days: number = GAME_CONFIG.maxDays,
  regimeOverride?: MarketRegimeOverride,
  options?: MarketSimulationOptions,
): MarketSimulationRun {
  if (!Number.isInteger(days) || days < 0) {
    throw new RangeError(`simulateMarketSeries 天數須為非負整數：${days}`);
  }

  const opening = rollMarketRegime(createRng(seed), days, regimeOverride);
  let rng = opening.rng;

  let stocks = createInitialStocks();
  let usedEventIds: string[] = [];
  let usedBreakingIds: string[] = [];
  let story: StoryProgress | null = options?.storiesEnabled === false ? null : { status: 'AVAILABLE' };
  const dayResults: MarketSimulationDayResult[] = [];

  for (let day = 1; day <= days; day += 1) {
    if (usedEventIds.length >= MARKET_EVENTS.length) {
      usedEventIds = [];
    }
    const targetTone = getMarketToneForDay(opening.regime, day);
    const drawnEvent = drawOpeningEvent(rng, usedEventIds, targetTone, day, story);
    rng = drawnEvent.rng;
    story = drawnEvent.story;
    if (!drawnEvent.event.storyChainId) usedEventIds.push(drawnEvent.event.id);

    const openRes = settleSessionPrices(stocks, 'OPEN', drawnEvent.event.openWeatherByStock, rng);
    stocks = openRes.stocks;
    rng = openRes.rng;

    const drawnMidday = drawMiddayNews(rng, drawnEvent.event, day, days, story, usedBreakingIds);
    rng = drawnMidday.rng;
    story = drawnMidday.story;
    if (drawnMidday.followup.kind === 'BREAKING') {
      usedBreakingIds.push(drawnMidday.followup.id);
    }

    const middayRes = settleSessionPrices(
      stocks,
      'MIDDAY',
      drawnMidday.followup.weatherByStock,
      rng,
    );
    stocks = middayRes.stocks;
    rng = middayRes.rng;

    const closeWeather = resolveCloseWeather(drawnEvent.event, drawnMidday.followup);
    const closeRes = settleSessionPrices(stocks, 'CLOSE', closeWeather, rng);
    stocks = closeRes.stocks;
    rng = closeRes.rng;

    const closePrices = Object.fromEntries(
      STOCK_ORDER.map((id) => [id, stocks[id].price]),
    ) as Readonly<Record<StockId, number>>;

    dayResults.push({
      day,
      eventId: drawnEvent.event.id,
      middayBranchId: drawnMidday.followup.id,
      openJumps: openRes.jumps,
      middayJumps: middayRes.jumps,
      closeJumps: closeRes.jumps,
      closePrices,
    });
  }

  const finalPrices = Object.fromEntries(
    STOCK_ORDER.map((id) => [id, stocks[id].price]),
  ) as Readonly<Record<StockId, number>>;

  return {
    seed: seed >>> 0,
    days: dayResults,
    finalPrices,
  };
}
