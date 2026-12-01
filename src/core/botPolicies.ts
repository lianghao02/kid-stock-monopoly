import { GAME_CONFIG, getNextDividendDay, isDividendDay, STOCK_ORDER } from './config.ts';
import { STOCK_DEFINITIONS } from './stocks.ts';
import type {
  BotDecision,
  BotRole,
  BotTradeIntent,
  GameLength,
  GameState,
  PlayerState,
  SessionPeriod,
  StockId,
  StockMap,
  WeatherType,
} from './types.ts';

const WEATHER_PRIORITY: Readonly<Record<WeatherType, number>> = {
  SUNNY: 3,
  CLOUDY: 2,
  STORMY: 1,
};

const HIGH_RISK_ORDER: readonly StockId[] = ['ROCKET', 'ROBO', 'SHIP', 'SOLAR', 'MILK'] as const;

const HIGH_RISK_INDEX: Readonly<Record<StockId, number>> = {
  ROCKET: 0,
  ROBO: 1,
  SHIP: 2,
  SOLAR: 3,
  MILK: 4,
};

const DISPLAY_INDEX: Readonly<Record<StockId, number>> = {
  MILK: 0,
  SOLAR: 1,
  SHIP: 2,
  ROBO: 3,
  ROCKET: 4,
};

interface WorkingBook {
  cash: number;
  readonly holdings: Record<StockId, number>;
  readonly avgCost: Record<StockId, number>;
  readonly netDelta: Record<StockId, number>;
  readonly soldStocks: Set<StockId>;
  readonly reasons: Map<StockId, string>;
}

/**
 * 依電腦角色、天數與時段計算買進目標現金安全墊（初始資金 1,000 元制）
 * - 衝衝兔：固定低現金 100 元（低於 200 黃燈線，經常重倉）
 * - 平衡熊：開盤留 250 元等盤中消息，盤中留 210 元逢低加碼（守住 200 黃燈）
 * - 穩穩龜：維持 450～480 元超高安全墊（低回撤、抗震盪）
 */
export function getBotCashReserve(
  role: BotRole,
  day: number,
  period: SessionPeriod,
  maxDays: GameLength = GAME_CONFIG.maxDays,
): number {
  if (period === 'CLOSE') {
    return Number.MAX_SAFE_INTEGER;
  }

  switch (role) {
    case 'BOT_RABBIT':
      return 100;
    case 'BOT_BEAR':
      return period === 'OPEN' ? 250 : 210;
    case 'BOT_TURTLE':
      return isDividendDay(day, maxDays) ? 420 : 460;
  }
}

function resolveCurrentWeather(state: GameState): Readonly<Record<StockId, WeatherType>> {
  if (state.period === 'MIDDAY' && state.currentMidday) {
    return state.currentMidday.weatherByStock;
  }
  if (state.period === 'OPEN' && state.currentEvent) {
    return state.currentEvent.openWeatherByStock;
  }
  return {
    MILK: state.stocks.MILK.currentWeather,
    SOLAR: state.stocks.SOLAR.currentWeather,
    SHIP: state.stocks.SHIP.currentWeather,
    ROBO: state.stocks.ROBO.currentWeather,
    ROCKET: state.stocks.ROCKET.currentWeather,
  };
}

function createWorkingBook(player: PlayerState): WorkingBook {
  return {
    cash: player.cash,
    holdings: { ...player.holdings },
    avgCost: { ...player.avgCostByStock },
    netDelta: {
      MILK: 0,
      SOLAR: 0,
      SHIP: 0,
      ROBO: 0,
      ROCKET: 0,
    },
    soldStocks: new Set<StockId>(),
    reasons: new Map<StockId, string>(),
  };
}

function recordSell(
  book: WorkingBook,
  stocks: StockMap,
  stockId: StockId,
  shares: number,
  reason: string,
): void {
  const available = book.holdings[stockId];
  const sellCount = Math.min(available, Math.max(0, Math.floor(shares)));
  if (sellCount <= 0) {
    return;
  }
  book.holdings[stockId] -= sellCount;
  book.cash += sellCount * stocks[stockId].price;
  book.netDelta[stockId] -= sellCount;
  book.soldStocks.add(stockId);
  if (book.holdings[stockId] === 0) {
    book.avgCost[stockId] = 0;
  }
  if (!book.reasons.has(stockId)) {
    book.reasons.set(stockId, reason);
  }
}

function recordBuy(
  book: WorkingBook,
  stocks: StockMap,
  stockId: StockId,
  shares: number,
  reason: string,
): void {
  if (book.soldStocks.has(stockId)) {
    return;
  }
  const price = stocks[stockId].price;
  const maxByLimit = GAME_CONFIG.maxSharesPerStock - book.holdings[stockId];
  const maxByCash = Math.floor(book.cash / price);
  const buyCount = Math.min(maxByLimit, maxByCash, Math.max(0, Math.floor(shares)));
  if (buyCount <= 0) {
    return;
  }
  const prevShares = book.holdings[stockId];
  const nextShares = prevShares + buyCount;
  book.avgCost[stockId] = (prevShares * book.avgCost[stockId] + buyCount * price) / nextShares;
  book.holdings[stockId] = nextShares;
  book.cash -= buyCount * price;
  book.netDelta[stockId] += buyCount;
  if (!book.reasons.has(stockId)) {
    book.reasons.set(stockId, reason);
  }
}

/**
 * 🐇 衝衝兔（BOT_RABBIT）：
 * - 低現金（留 100 元）、重壓高星熱門股、盤中遇雷雨或虧損容易恐慌停損（追高殺低教學對照）
 */
function runRabbitPolicy(
  book: WorkingBook,
  stocks: StockMap,
  weather: Readonly<Record<StockId, WeatherType>>,
  cashReserve: number,
  period: SessionPeriod,
): void {
  // 階段 1：衝衝兔不擅長提前避險，只在已經跌破平均買價或盤中大跌時才緊張賣出
  for (const stockId of HIGH_RISK_ORDER) {
    const shares = book.holdings[stockId];
    if (shares <= 0) {
      continue;
    }
    const def = STOCK_DEFINITIONS[stockId];
    const runtime = stocks[stockId];
    const isUnderwater = book.avgCost[stockId] > 0 && runtime.price <= book.avgCost[stockId] - 10;
    const sharpDrop = runtime.dayDelta <= -20;

    if (period === 'MIDDAY' && (isUnderwater || sharpDrop)) {
      const panicQty = Math.max(1, Math.ceil(shares / 2));
      recordSell(book, stocks, stockId, panicQty, '跌破平均買價緊張賣出');
    } else if (def.stars === 1 && weather[stockId] === 'STORMY') {
      recordSell(book, stocks, stockId, shares, '賣出穩健股換錢買刺激股');
    }
  }

  // 階段 2：把預算（cash - 100）重壓高星熱門股（只要沒剛賣出，就算不一定也會手癢進場）
  const highStarCandidates = [...HIGH_RISK_ORDER].filter(
    (id) => !book.soldStocks.has(id) && STOCK_DEFINITIONS[id].stars >= 2,
  );
  const candidates = (
    highStarCandidates.length > 0
      ? highStarCandidates
      : [...HIGH_RISK_ORDER].filter((id) => !book.soldStocks.has(id))
  ).sort((a, b) => {
    const weatherDiff = WEATHER_PRIORITY[weather[b]] - WEATHER_PRIORITY[weather[a]];
    if (weatherDiff !== 0) {
      return weatherDiff;
    }
    // 衝衝兔愛追高：今日漲幅越大越想追進
    const momentumDiff = stocks[b].dayDelta - stocks[a].dayDelta;
    if (momentumDiff !== 0) {
      return momentumDiff;
    }
    const starsDiff = STOCK_DEFINITIONS[b].stars - STOCK_DEFINITIONS[a].stars;
    if (starsDiff !== 0) {
      return starsDiff;
    }
    const priceDiff = stocks[b].price - stocks[a].price;
    if (priceDiff !== 0) {
      return priceDiff;
    }
    return HIGH_RISK_INDEX[a] - HIGH_RISK_INDEX[b];
  });

  for (const stockId of candidates) {
    const budget = book.cash - cashReserve;
    const price = stocks[stockId].price;
    const room = GAME_CONFIG.maxSharesPerStock - book.holdings[stockId];
    if (budget < price || room <= 0) {
      continue;
    }
    const qty = Math.min(room, Math.floor(budget / price));
    if (qty > 0) {
      recordBuy(book, stocks, stockId, qty, '重壓高波動熱門股');
    }
  }
}

/**
 * 🐻 平衡熊（BOT_BEAR）：
 * - 開盤留 250 / 盤中留 210 元現金彈性、守住 200 黃燈、依「單檔持股市值占總資產比例」分散配置，
 *   遇多檔壞消息時主動保留更多現金，盤中遇好消息小回檔再分批加碼
 */
function runBearPolicy(
  book: WorkingBook,
  stocks: StockMap,
  weather: Readonly<Record<StockId, WeatherType>>,
  cashReserve: number,
  period: SessionPeriod,
): void {
  const getTotalAssets = (): number => {
    let stockVal = 0;
    for (const id of STOCK_ORDER) {
      stockVal += book.holdings[id] * stocks[id].price;
    }
    return book.cash + stockVal;
  };

  // 若當拍超過 2 檔出現壞消息（STORMY），平衡熊會自動拉高安全墊保護現金
  const stormyCount = STOCK_ORDER.filter((id) => weather[id] === 'STORMY').length;
  const effectiveReserve = stormyCount >= 3 ? Math.max(cashReserve, 420) : cashReserve;

  // 階段 1a：若現金低於 200 黃燈線，優先賣壞消息／高星股補回現金安全墊
  while (book.cash < GAME_CONFIG.cashYellowThreshold) {
    const held = STOCK_ORDER.filter((id) => book.holdings[id] > 0);
    if (held.length === 0) {
      break;
    }
    held.sort((a, b) => {
      const aStorm = weather[a] === 'STORMY' ? 1 : 0;
      const bStorm = weather[b] === 'STORMY' ? 1 : 0;
      if (bStorm !== aStorm) {
        return bStorm - aStorm;
      }
      const starsDiff = STOCK_DEFINITIONS[b].stars - STOCK_DEFINITIONS[a].stars;
      if (starsDiff !== 0) {
        return starsDiff;
      }
      return book.holdings[b] * stocks[b].price - book.holdings[a] * stocks[a].price;
    });
    recordSell(book, stocks, held[0]!, 1, '補回 200 元現金安全墊');
  }

  // 階段 1b：高星股遇壞消息減碼，或漲多先賣 1 張把錢存起來
  for (const stockId of HIGH_RISK_ORDER) {
    const shares = book.holdings[stockId];
    if (shares <= 0) {
      continue;
    }
    const def = STOCK_DEFINITIONS[stockId];
    const price = stocks[stockId].price;
    const avg = book.avgCost[stockId];

    if (def.stars >= 2 && weather[stockId] === 'STORMY') {
      const trimQty = stormyCount >= 3 ? shares : shares >= 2 ? 1 : 0;
      if (trimQty > 0) {
        recordSell(book, stocks, stockId, trimQty, '壞消息較多先減碼保護現金');
      }
    } else if (def.stars >= 2 && avg > 0 && price >= avg + 30 && shares >= 2) {
      recordSell(book, stocks, stockId, 1, '漲不少先賣 1 張留現金');
    }
  }

  // 階段 2：按「單檔市值占總資產比例」分散加碼（軟上限 22%），每次買 1 張即重算比例
  const scoreStock = (id: StockId): number => {
    const def = STOCK_DEFINITIONS[id];
    const runtime = stocks[id];
    const weatherScore = weather[id] === 'SUNNY' ? 32 : 10;
    const starScore = def.stars === 2 ? 12 : def.stars === 1 ? 10 : 8;
    const dipBonus = period === 'MIDDAY' && runtime.dayDelta < 0 && weather[id] !== 'STORMY' ? 16 : 0;
    const valueBonus = runtime.price <= def.initialPrice ? 10 : 0;
    return weatherScore + def.dividendPerShare + starScore + dipBonus + valueBonus;
  };

  while (true) {
    const budget = book.cash - effectiveReserve;
    const totalAssets = Math.max(1, getTotalAssets());
    const eligible = STOCK_ORDER.filter(
      (id) =>
        weather[id] !== 'STORMY' &&
        !book.soldStocks.has(id) &&
        book.holdings[id] < GAME_CONFIG.maxSharesPerStock &&
        stocks[id].price <= budget,
    );
    if (eligible.length === 0) {
      break;
    }

    const getRatio = (id: StockId): number => (book.holdings[id] * stocks[id].price) / totalAssets;
    const underCap = eligible.filter((id) => getRatio(id) < 0.22);
    const pool = underCap.length > 0 ? underCap : eligible;

    pool.sort((a, b) => {
      // 以「買進 1 張後的市值占比」由低到高排序，確保每檔投入金額均衡
      const nextRatioA = ((book.holdings[a] + 1) * stocks[a].price) / totalAssets;
      const nextRatioB = ((book.holdings[b] + 1) * stocks[b].price) / totalAssets;
      if (Math.abs(nextRatioA - nextRatioB) >= 0.03) {
        return nextRatioA - nextRatioB;
      }
      const scoreDiff = scoreStock(b) - scoreStock(a);
      if (scoreDiff !== 0) {
        return scoreDiff;
      }
      const priceDiff = stocks[a].price - stocks[b].price;
      if (priceDiff !== 0) {
        return priceDiff;
      }
      return DISPLAY_INDEX[a] - DISPLAY_INDEX[b];
    });

    recordBuy(book, stocks, pool[0]!, 1, '依金額比例分散買進');
  }
}

/**
 * 🐢 穩穩龜（BOT_TURTLE）：
 * - 保留 >= 400 元高安全墊、絕不買 3 星高波動股、長抱高配息穩健股（SOLAR / MILK），絕不恐慌殺低
 */
function runTurtlePolicy(
  book: WorkingBook,
  stocks: StockMap,
  weather: Readonly<Record<StockId, WeatherType>>,
  cashReserve: number,
  isNearDividend: boolean,
): void {
  // 階段 1：僅在極端情況現金低於 360 才賣出非 1★ 股；對 1★ 高息股絕不追高殺低
  while (book.cash < 360) {
    const heldNonCore = STOCK_ORDER.filter(
      (id) => book.holdings[id] > 0 && STOCK_DEFINITIONS[id].stars > 1,
    );
    if (heldNonCore.length === 0) {
      break;
    }
    heldNonCore.sort((a, b) => STOCK_DEFINITIONS[b].stars - STOCK_DEFINITIONS[a].stars);
    recordSell(book, stocks, heldNonCore[0]!, 1, '維持高現金安全墊');
  }

  // 階段 2：嚴格只買 1★ 高配息防禦股（SOLAR / MILK），排除 2★/3★ 與壞消息股，並雙檔均衡配置降風險

  while (true) {
    const budget = book.cash - cashReserve;
    const pool = STOCK_ORDER.filter(
      (id) =>
        STOCK_DEFINITIONS[id].stars === 1 &&
        weather[id] !== 'STORMY' &&
        !book.soldStocks.has(id) &&
        book.holdings[id] < GAME_CONFIG.maxSharesPerStock &&
        stocks[id].price <= budget,
    );
    if (pool.length === 0) {
      break;
    }

    pool.sort((a, b) => {
      // 維持雙檔 1★ 防禦股持股差距 <= 2 張（容許較高配息之 SOLAR 稍多，同時分散單檔回撤）
      const shareGap = book.holdings[a] - book.holdings[b];
      if (Math.abs(shareGap) >= 3) {
        return shareGap;
      }
      // 以整數交叉相乘比較配息殖利率（dividend / price），零浮點誤差
      const yieldCmp =
        STOCK_DEFINITIONS[b].dividendPerShare * stocks[a].price -
        STOCK_DEFINITIONS[a].dividendPerShare * stocks[b].price;
      if (yieldCmp !== 0) {
        return yieldCmp;
      }
      if (isNearDividend) {
        const divDiff =
          STOCK_DEFINITIONS[b].dividendPerShare - STOCK_DEFINITIONS[a].dividendPerShare;
        if (divDiff !== 0) {
          return divDiff;
        }
      }
      const sharesDiff = book.holdings[a] - book.holdings[b];
      if (sharesDiff !== 0) {
        return sharesDiff;
      }
      return DISPLAY_INDEX[a] - DISPLAY_INDEX[b];
    });

    recordBuy(book, stocks, pool[0]!, 1, '穩健囤積高配息好股');
  }
}

/**
 * 計算指定電腦角色當拍之確定性交易決策
 * - 收盤期（CLOSE）不開放交易，回傳空清單
 * - 輸出合併後之 TRADE_COMMIT 清單（先賣後買，同回合絕不對同檔既買又賣）
 */
export function decideBotTurn(state: GameState, playerId: string): BotDecision {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.role === 'HUMAN' || state.period === 'CLOSE') {
    return {
      trades: [],
      summaryLines: ['收盤結算期觀望不交易'],
    };
  }

  const book = createWorkingBook(player);
  const weather = resolveCurrentWeather(state);
  const cashReserve = getBotCashReserve(player.role, state.day, state.period, state.maxDays);

  switch (player.role) {
    case 'BOT_RABBIT':
      runRabbitPolicy(book, state.stocks, weather, cashReserve, state.period);
      break;
    case 'BOT_BEAR':
      runBearPolicy(book, state.stocks, weather, cashReserve, state.period);
      break;
    case 'BOT_TURTLE': {
      const nextDividend = getNextDividendDay(state.day, state.maxDays);
      const isNearDividend = nextDividend !== null && nextDividend - state.day <= 1;
      runTurtlePolicy(book, state.stocks, weather, cashReserve, isNearDividend);
      break;
    }
  }

  const sells: BotTradeIntent[] = [];
  const buys: BotTradeIntent[] = [];

  for (const stockId of STOCK_ORDER) {
    const deltaShares = book.netDelta[stockId];
    if (deltaShares < 0) {
      sells.push({
        stockId,
        deltaShares,
        reason: book.reasons.get(stockId),
      });
    } else if (deltaShares > 0) {
      buys.push({
        stockId,
        deltaShares,
        reason: book.reasons.get(stockId),
      });
    }
  }

  const trades: BotTradeIntent[] = [...sells, ...buys];
  const summaryLines: string[] = [];

  if (trades.length === 0) {
    summaryLines.push('保留現金先等等，本拍沒買賣');
  } else {
    for (const trade of trades) {
      const name = STOCK_DEFINITIONS[trade.stockId].name;
      const actionLabel = trade.deltaShares > 0 ? '買進' : '賣出';
      const qty = Math.abs(trade.deltaShares);
      summaryLines.push(`${actionLabel} ${name} ${qty} 張`);
    }
  }

  return {
    trades,
    summaryLines,
  };
}
