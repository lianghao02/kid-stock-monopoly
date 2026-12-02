import { describe, expect, it } from 'vitest';
import { GAME_CONFIG, STOCK_ORDER } from '../../src/core/config.ts';
import type {
  AvgCostMap,
  GameState,
  HoldingsMap,
  PlayerState,
  SeatConfig,
  StockId,
  StockMap,
  TurnAction,
} from '../../src/core/types.ts';
import { createInitialStocks } from '../../src/core/stocks.ts';
import {
  applyTradeCommit,
  computeFinalRankings,
  computePlayerTotalAssets,
  computeReturnRatePct,
  settleDividends,
  updatePlayerAssetMetrics,
} from '../../src/core/marketEngine.ts';
import { createSetupState, hydrateState, transition } from '../../src/core/stateMachine.ts';
import {
  clearSavedGame,
  computeFnv1aHex,
  loadGameState,
  loadUserPreferences,
  saveGameState,
  saveUserPreferences,
  type StorageLike,
} from '../../src/platform/storage.ts';

function createMockStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
  };
}

function makeHoldings(overrides?: Partial<Record<StockId, number>>): HoldingsMap {
  return {
    MILK: overrides?.MILK ?? 0,
    SOLAR: overrides?.SOLAR ?? 0,
    SHIP: overrides?.SHIP ?? 0,
    ROBO: overrides?.ROBO ?? 0,
    ROCKET: overrides?.ROCKET ?? 0,
  };
}

function makeAvgCosts(overrides?: Partial<Record<StockId, number>>): AvgCostMap {
  return {
    MILK: overrides?.MILK ?? 0,
    SOLAR: overrides?.SOLAR ?? 0,
    SHIP: overrides?.SHIP ?? 0,
    ROBO: overrides?.ROBO ?? 0,
    ROCKET: overrides?.ROCKET ?? 0,
  };
}

function makePlayer(overrides?: Partial<PlayerState>): PlayerState {
  return {
    id: overrides?.id ?? 'p0',
    seatIndex: overrides?.seatIndex ?? 0,
    name: overrides?.name ?? '小小股神',
    role: overrides?.role ?? 'HUMAN',
    avatarId: overrides?.avatarId ?? 'fox',
    cash: overrides?.cash ?? GAME_CONFIG.initialCash,
    holdings: overrides?.holdings ?? makeHoldings(),
    avgCostByStock: overrides?.avgCostByStock ?? makeAvgCosts(),
    stats: overrides?.stats ?? {
      peakAssets: GAME_CONFIG.initialCash,
      minAssets: GAME_CONFIG.initialCash,
      maxDrawdownPct: 0,
      lowCashSessions: 0,
      lossSellCount: 0,
      totalTrades: 0,
      totalDividends: 0,
      distressedDays: 0,
    },
  };
}

function makeCustomStocks(prices: Partial<Record<StockId, number>>): StockMap {
  const base = createInitialStocks();
  const next: Record<StockId, (typeof base)[StockId]> = { ...base };
  for (const id of STOCK_ORDER) {
    const p = prices[id];
    if (typeof p === 'number') {
      next[id] = {
        ...base[id],
        price: p,
        dayStartPrice: p,
        lastDelta: 0,
        dayDelta: 0,
        intraday: { open: p, midday: null, close: null },
        priceHistory: [p],
        dailyCloseHistory: [p],
      };
    }
  }
  return next;
}

const ONE_HUMAN_ONE_BOT: readonly SeatConfig[] = [
  { seatIndex: 0, role: 'HUMAN', name: '小美', avatarId: 'fox' },
  { seatIndex: 1, role: 'BOT_RABBIT', name: '衝衝兔', avatarId: 'rabbit' },
  { seatIndex: 2, role: 'CLOSED', name: '', avatarId: '' },
  { seatIndex: 3, role: 'CLOSED', name: '', avatarId: '' },
];

const TWO_HUMANS: readonly SeatConfig[] = [
  { seatIndex: 0, role: 'HUMAN', name: '哥哥', avatarId: 'fox' },
  { seatIndex: 1, role: 'HUMAN', name: '妹妹', avatarId: 'rabbit' },
  { seatIndex: 2, role: 'CLOSED', name: '', avatarId: '' },
  { seatIndex: 3, role: 'CLOSED', name: '', avatarId: '' },
];

function startGame(seed = 20260001, seats = ONE_HUMAN_ONE_BOT): GameState {
  const setup = createSetupState(seed);
  const res = transition(setup, { type: 'START_GAME', seats, seed });
  expect(res.ok).toBe(true);
  return res.state;
}

function advanceToHumanTrading(state: GameState): GameState {
  let cur = state;
  let guard = 0;
  while (cur.phase !== 'PLAYER_TRADING' && guard < 20) {
    guard += 1;
    let action: TurnAction;
    switch (cur.phase) {
      case 'OPEN_NEWS':
        action = { type: 'CONFIRM_OPEN_NEWS', expectedSeq: cur.actionSeq };
        break;
      case 'HANDOFF_MASK':
        action = { type: 'DISMISS_HANDOFF', expectedSeq: cur.actionSeq };
        break;
      case 'BOT_TRADING':
        action = { type: 'FINISH_BOT_TURN', expectedSeq: cur.actionSeq };
        break;
      case 'MIDDAY_NEWS':
        action = { type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: cur.actionSeq };
        break;
      case 'CLOSE_SETTLE':
        action = { type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: cur.actionSeq };
        break;
      default:
        throw new Error(`無法推進至 PLAYER_TRADING，停在：${cur.phase}`);
    }
    const r = transition(cur, action);
    expect(r.ok).toBe(true);
    cur = r.state;
  }
  expect(cur.phase).toBe('PLAYER_TRADING');
  return cur;
}

describe('Gate C-1（v2）：原子下單、加權均價、停損判定與回撤／報酬率精算', () => {
  it('applyTradeCommit 嚴格驗證非零整數、單檔 10 張上限、現金充足與賣超防呆', () => {
    const stocks = makeCustomStocks({ MILK: 100 });
    const player = makePlayer({
      cash: 250,
      holdings: makeHoldings({ MILK: 9 }),
      avgCostByStock: makeAvgCosts({ MILK: 100 }),
    });

    expect(applyTradeCommit(player, stocks, 'MILK', 0).ok).toBe(false);
    expect(applyTradeCommit(player, stocks, 'MILK', 1.5).ok).toBe(false);

    const overLimit = applyTradeCommit(player, stocks, 'MILK', 2);
    expect(overLimit.ok).toBe(false);
    if (!overLimit.ok) expect(overLimit.reason).toBe('HOLDING_LIMIT_EXCEEDED');

    const okBuy = applyTradeCommit(player, stocks, 'MILK', 1);
    expect(okBuy.ok).toBe(true);
    if (okBuy.ok) {
      expect(okBuy.player.cash).toBe(150);
      expect(okBuy.player.holdings.MILK).toBe(10);
      expect(okBuy.player.stats.totalTrades).toBe(1);
    }

    const poor = makePlayer({ cash: 90 });
    const noCash = applyTradeCommit(poor, stocks, 'MILK', 1);
    expect(noCash.ok).toBe(false);
    if (!noCash.ok) expect(noCash.reason).toBe('INSUFFICIENT_CASH');

    const noShares = applyTradeCommit(poor, stocks, 'MILK', -1);
    expect(noShares.ok).toBe(false);
    if (!noShares.ok) expect(noShares.reason).toBe('INSUFFICIENT_SHARES');
  });

  it('加權均價與停損賣出精算：分批買入算均價、低於均價賣出計 lossSellCount、賣光均價歸 0', () => {
    let player = makePlayer({ cash: 1000 });
    // 以 100 元買 2 張
    const r1 = applyTradeCommit(player, makeCustomStocks({ ROBO: 100 }), 'ROBO', 2);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    player = r1.player;
    expect(player.avgCostByStock.ROBO).toBe(100);

    // 再以 160 元買 1 張 → 均價 = (200 + 160) / 3 = 120
    const r2 = applyTradeCommit(player, makeCustomStocks({ ROBO: 160 }), 'ROBO', 1);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    player = r2.player;
    expect(player.holdings.ROBO).toBe(3);
    expect(player.avgCostByStock.ROBO).toBe(120);

    // 以 100 元停損賣出 1 張（100 < 120）→ isLossSell = true，lossSellCount = 1，餘 2 張均價仍 120
    const r3 = applyTradeCommit(player, makeCustomStocks({ ROBO: 100 }), 'ROBO', -1);
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    expect(r3.isLossSell).toBe(true);
    player = r3.player;
    expect(player.stats.lossSellCount).toBe(1);
    expect(player.avgCostByStock.ROBO).toBe(120);

    // 以 150 元獲利賣出 1 張（150 >= 120）→ isLossSell = false，lossSellCount 不變
    const r4 = applyTradeCommit(player, makeCustomStocks({ ROBO: 150 }), 'ROBO', -1);
    expect(r4.ok).toBe(true);
    if (!r4.ok) return;
    expect(r4.isLossSell).toBe(false);
    player = r4.player;
    expect(player.stats.lossSellCount).toBe(1);

    // 賣光最後 1 張 → avgCostByStock 歸 0
    const r5 = applyTradeCommit(player, makeCustomStocks({ ROBO: 150 }), 'ROBO', -1);
    expect(r5.ok).toBe(true);
    if (!r5.ok) return;
    expect(r5.player.holdings.ROBO).toBe(0);
    expect(r5.player.avgCostByStock.ROBO).toBe(0);
  });

  it('報酬率、最大回撤、重挫天數與同分排名精算', () => {
    expect(computeReturnRatePct(1245)).toBe(24.5);
    expect(computeReturnRatePct(1000)).toBe(0);
    expect(computeReturnRatePct(750)).toBe(-25);

    let p = makePlayer({ cash: 200, holdings: makeHoldings({ ROCKET: 10 }) });
    // 高點：200 + 10*100 = 1200
    p = updatePlayerAssetMetrics(p, makeCustomStocks({ ROCKET: 100 }), false);
    expect(p.stats.peakAssets).toBe(1200);
    expect(p.stats.maxDrawdownPct).toBe(0);

    // 跌至 200 + 10*70 = 900 → 回撤 (1200-900)/1200 = 25.0%
    p = updatePlayerAssetMetrics(p, makeCustomStocks({ ROCKET: 70 }), false);
    expect(p.stats.maxDrawdownPct).toBe(25);
    expect(p.stats.distressedDays).toBe(0);

    // 收盤重挫至 200 + 10*40 = 600 (< 700) → 回撤 50.0%，重挫天數 +1
    p = updatePlayerAssetMetrics(p, makeCustomStocks({ ROCKET: 40 }), true);
    expect(p.stats.maxDrawdownPct).toBe(50);
    expect(p.stats.distressedDays).toBe(1);

    // 排名驗證（含嚴重虧損標記與同分並列）
    const stocks = makeCustomStocks({ MILK: 100 });
    const p1 = makePlayer({ id: 'p0', cash: 1200 }); // +20%
    const p2 = makePlayer({ id: 'p1', seatIndex: 1, cash: 1200 }); // 同分並列第 1
    const p3 = makePlayer({ id: 'p2', seatIndex: 2, cash: 700 }); // -30% 嚴重虧損
    const rankings = computeFinalRankings([p3, p1, p2], stocks);
    expect(rankings[0]!.rank).toBe(1);
    expect(rankings[0]!.isTied).toBe(true);
    expect(rankings[1]!.rank).toBe(1);
    expect(rankings[1]!.isTied).toBe(true);
    expect(rankings[2]!.rank).toBe(3);
    expect(rankings[2]!.isLoss).toBe(true);
    expect(rankings[2]!.isSevereLoss).toBe(true);
  });

  it('簡化除息守恆：總資產精確不變、不計入虛假回撤、同步下調平均買價且遇 30 元下限正確縮減實發', () => {
    // 1. 正常除息：以 120 買太陽能 3 張，第 4 天收盤除息 20 元 → 現金 +60、股價 120→100、平均買價 120→100
    const stocks = makeCustomStocks({ SOLAR: 120, MILK: 90, SHIP: 110, ROBO: 120, ROCKET: 130 });
    const player = makePlayer({
      cash: 640,
      holdings: makeHoldings({ SOLAR: 3 }),
      avgCostByStock: makeAvgCosts({ SOLAR: 120 }),
    });
    const beforeAssets = computePlayerTotalAssets(player, stocks);
    expect(beforeAssets).toBe(1000);

    const divRes = settleDividends([player], stocks, 4);
    const pAfter = divRes.players[0]!;
    expect(divRes.stocks.SOLAR.price).toBe(100);
    expect(pAfter.cash).toBe(700);
    expect(pAfter.stats.totalDividends).toBe(60);
    expect(pAfter.avgCostByStock.SOLAR).toBe(100);
    expect(computePlayerTotalAssets(pAfter, divRes.stocks)).toBe(beforeAssets);

    // 更新資產指標後絕不產生虛假回撤
    const metricAfter = updatePlayerAssetMetrics(pAfter, divRes.stocks, true);
    expect(metricAfter.stats.maxDrawdownPct).toBe(0);

    // 除息後以 110 元賣出（實際含息賺 10 元），絕不誤計賠錢賣出（lossSellCount）
    const sellAfter = applyTradeCommit(
      metricAfter,
      makeCustomStocks({ SOLAR: 110 }),
      'SOLAR',
      -1,
    );
    expect(sellAfter.ok).toBe(true);
    if (sellAfter.ok) {
      expect(sellAfter.isLossSell).toBe(false);
      expect(sellAfter.player.stats.lossSellCount).toBe(0);
    }

    // 2. 30 元下限保護：太陽能市價僅 40 元時應發 20 元但上限僅能扣 10 元 → 實發 10 元、股價扣至 30 元
    const floorStocks = makeCustomStocks({ SOLAR: 40, MILK: 30 });
    const pFloor = makePlayer({
      cash: 500,
      holdings: makeHoldings({ SOLAR: 2, MILK: 1 }),
      avgCostByStock: makeAvgCosts({ SOLAR: 40, MILK: 30 }),
    });
    const floorBefore = computePlayerTotalAssets(pFloor, floorStocks);
    const floorDiv = settleDividends([pFloor], floorStocks, 8);
    expect(floorDiv.stocks.SOLAR.price).toBe(30);
    expect(floorDiv.stocks.MILK.price).toBe(30);
    expect(floorDiv.players[0]!.cash).toBe(520); // SOLAR 2*10 + MILK 1*0
    expect(floorDiv.players[0]!.avgCostByStock.SOLAR).toBe(30);
    expect(computePlayerTotalAssets(floorDiv.players[0]!, floorDiv.stocks)).toBe(floorBefore);
    const solarEx = floorDiv.exDividends.find((x) => x.stockId === 'SOLAR')!;
    expect(solarEx.cappedByFloor).toBe(true);
    expect(solarEx.actualPerShare).toBe(10);
  });
});

describe('Gate C-2（v2）：8 狀態 FSM 白名單、收盤禁交易、10 連點與低現金防洗分', () => {
  it('開局至少須 1 位真人，否則拒收 START_GAME', () => {
    const setup = createSetupState(100);
    const botOnly: readonly SeatConfig[] = [
      { seatIndex: 0, role: 'BOT_RABBIT', name: '衝衝兔', avatarId: 'rabbit' },
      { seatIndex: 1, role: 'BOT_BEAR', name: '平衡熊', avatarId: 'bear' },
      { seatIndex: 2, role: 'CLOSED', name: '', avatarId: '' },
      { seatIndex: 3, role: 'CLOSED', name: '', avatarId: '' },
    ];
    const res = transition(setup, { type: 'START_GAME', seats: botOnly, seed: 100 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('INVALID_SEATS');
  });

  it('8 狀態非法 Action 零副作用、同毫秒 10 連點防護與低現金拍數防洗分', () => {
    const openNews = startGame(202607, ONE_HUMAN_ONE_BOT);
    expect(openNews.phase).toBe('OPEN_NEWS');
    expect(openNews.period).toBe('OPEN');

    // OPEN_NEWS 拒收交易與結束回合
    for (const illegal of [
      { type: 'TRADE_COMMIT', stockId: 'MILK', deltaShares: 1, expectedSeq: openNews.actionSeq },
      { type: 'END_PLAYER_TURN', expectedSeq: openNews.actionSeq },
      { type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: openNews.actionSeq },
      { type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: openNews.actionSeq },
    ] as const) {
      const r = transition(openNews, illegal);
      expect(r.ok).toBe(false);
      expect(r.state).toEqual(openNews);
    }

    // 進 PLAYER_TRADING 測試同毫秒 10 連點 TRADE_COMMIT（同一 expectedSeq）
    let trading = advanceToHumanTrading(openNews);
    const capturedSeq = trading.actionSeq;
    let okCount = 0;
    for (let i = 0; i < 10; i += 1) {
      const r = transition(trading, {
        type: 'TRADE_COMMIT',
        stockId: 'MILK',
        deltaShares: 1,
        expectedSeq: capturedSeq,
      });
      if (r.ok) {
        okCount += 1;
        trading = r.state;
      } else {
        expect(r.reason).toBe('STALE_SEQ');
      }
    }
    expect(okCount).toBe(1);
    expect(trading.players[0]!.holdings.MILK).toBe(1);

    // 反覆買到 < 200 再賣回 >= 200 再買到 < 200，未按 END_PLAYER_TURN 前不計數；定案只記 1 次
    const price = trading.stocks.ROBO.price;
    const qtyToLow = Math.min(10, Math.floor((trading.players[0]!.cash - 150) / price));
    expect(qtyToLow).toBeGreaterThanOrEqual(1);

    let r = transition(trading, {
      type: 'TRADE_COMMIT',
      stockId: 'ROBO',
      deltaShares: qtyToLow,
      expectedSeq: trading.actionSeq,
    });
    expect(r.ok).toBe(true);
    trading = r.state;
    expect(trading.players[0]!.cash).toBeLessThan(GAME_CONFIG.cashYellowThreshold);

    r = transition(trading, {
      type: 'TRADE_COMMIT',
      stockId: 'ROBO',
      deltaShares: -qtyToLow,
      expectedSeq: trading.actionSeq,
    });
    expect(r.ok).toBe(true);
    trading = r.state;
    expect(trading.players[0]!.cash).toBeGreaterThanOrEqual(GAME_CONFIG.cashYellowThreshold);

    r = transition(trading, {
      type: 'TRADE_COMMIT',
      stockId: 'ROBO',
      deltaShares: qtyToLow,
      expectedSeq: trading.actionSeq,
    });
    expect(r.ok).toBe(true);
    trading = r.state;
    expect(trading.players[0]!.stats.lowCashSessions).toBe(0);

    r = transition(trading, { type: 'END_PLAYER_TURN', expectedSeq: trading.actionSeq });
    expect(r.ok).toBe(true);
    expect(r.state.players[0]!.stats.lowCashSessions).toBe(1);
  });

  it('完整 10 天 × 3 拍流程：精準 10 次開／中／收盤、收盤嚴禁交易、第 4/8 天簡化除息', () => {
    let cur = startGame(20260510, ONE_HUMAN_ONE_BOT);
    let openCount = 0;
    let middayCount = 0;
    let closeCount = 0;
    let dividendDaysObserved: number[] = [];
    let steps = 0;

    while (cur.phase !== 'GAME_OVER' && steps < 400) {
      steps += 1;
      let action: TurnAction;
      switch (cur.phase) {
        case 'OPEN_NEWS':
          openCount += 1;
          action = { type: 'CONFIRM_OPEN_NEWS', expectedSeq: cur.actionSeq };
          break;
        case 'HANDOFF_MASK':
          action = { type: 'DISMISS_HANDOFF', expectedSeq: cur.actionSeq };
          break;
        case 'PLAYER_TRADING':
          if (cur.turnTransient.pendingLifeCard) {
            action = {
              type: 'RESOLVE_LIFE_CARD',
              choice: cur.turnTransient.pendingLifeCard.card.kind === 'NEED' ? 'ACKNOWLEDGE' : 'SKIP',
              expectedSeq: cur.actionSeq,
            };
          } else if (cur.day === 1 && cur.period === 'OPEN' && cur.players[0]!.holdings.SOLAR === 0) {
            action = {
              type: 'TRADE_COMMIT',
              stockId: 'SOLAR',
              deltaShares: 2,
              expectedSeq: cur.actionSeq,
            };
          } else {
            action = { type: 'END_PLAYER_TURN', expectedSeq: cur.actionSeq };
          }
          break;
        case 'BOT_TRADING':
          action = { type: 'FINISH_BOT_TURN', expectedSeq: cur.actionSeq };
          break;
        case 'MIDDAY_NEWS':
          middayCount += 1;
          expect(cur.period).toBe('MIDDAY');
          action = { type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: cur.actionSeq };
          break;
        case 'CLOSE_SETTLE': {
          closeCount += 1;
          expect(cur.period).toBe('CLOSE');
          // 收盤嚴禁任何交易
          const illegalCloseTrade = transition(cur, {
            type: 'TRADE_COMMIT',
            stockId: 'MILK',
            deltaShares: 1,
            expectedSeq: cur.actionSeq,
          });
          expect(illegalCloseTrade.ok).toBe(false);

          if (cur.turnTransient.lastDividends.some((d) => d.totalAmount > 0)) {
            dividendDaysObserved.push(cur.day);
          }
          action = { type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: cur.actionSeq };
          break;
        }
        default:
          throw new Error(`未預期狀態：${cur.phase}`);
      }
      const res = transition(cur, action);
      expect(res.ok).toBe(true);
      cur = res.state;
    }

    expect(cur.phase).toBe('GAME_OVER');
    expect(openCount).toBe(10);
    expect(middayCount).toBe(10);
    expect(closeCount).toBe(10);
    expect(dividendDaysObserved).toEqual([4, 8]);
    expect(cur.players[0]!.stats.totalDividends).toBeGreaterThan(0);

    // GAME_OVER 嚴禁交易
    expect(
      transition(cur, {
        type: 'TRADE_COMMIT',
        stockId: 'MILK',
        deltaShares: 1,
        expectedSeq: cur.actionSeq,
      }).ok,
    ).toBe(false);
  });
});

describe('Gate C-3：強關防刷新聞改單、Hydrator 冪等與 v4 存檔隔離', () => {
  it('強關防刷新聞改單：END_PLAYER_TURN 進 BOT_TRADING 落盤後重載，絕不退回 PLAYER_TRADING', () => {
    const storage = createMockStorage();
    const trading = advanceToHumanTrading(startGame(202609, ONE_HUMAN_ONE_BOT));

    const endRes = transition(trading, {
      type: 'END_PLAYER_TURN',
      expectedSeq: trading.actionSeq,
    });
    expect(endRes.ok).toBe(true);
    expect(endRes.state.phase).toBe('BOT_TRADING');
    expect(endRes.state.turnTransient.botCommitted).toBe(true);
    expect(endRes.effects.some((e) => e.type === 'PERSIST_STATE')).toBe(true);

    expect(saveGameState(endRes.state, storage).ok).toBe(true);
    const loaded = loadGameState(storage);
    expect(loaded.status).toBe('OK');
    if (loaded.status !== 'OK') return;

    // 重開後 Hydrator 自動完成電腦回合推進至 MIDDAY_NEWS，不可退回上個真人的 PLAYER_TRADING
    const hydrated = hydrateState(loaded.envelope.state);
    expect(hydrated.phase).toBe('MIDDAY_NEWS');
    expect(hydrated.currentMidday).not.toBeNull();

    // 再次 hydrate 冪等：同一則盤中快訊與股價絕不重抽
    const hydratedAgain = hydrateState(hydrated);
    expect(hydratedAgain).toEqual(hydrated);
  });

  it('多人換手遮罩：2 真人時進入 HANDOFF_MASK，重載保留不卡死', () => {
    const open = startGame(202611, TWO_HUMANS);
    const afterOpen = transition(open, {
      type: 'CONFIRM_OPEN_NEWS',
      expectedSeq: open.actionSeq,
    });
    expect(afterOpen.ok).toBe(true);
    expect(afterOpen.state.phase).toBe('HANDOFF_MASK');

    const hydrated = hydrateState(afterOpen.state);
    expect(hydrated.phase).toBe('HANDOFF_MASK');

    const dismissed = transition(hydrated, {
      type: 'DISMISS_HANDOFF',
      expectedSeq: hydrated.actionSeq,
    });
    expect(dismissed.ok).toBe(true);
    expect(dismissed.state.phase).toBe('PLAYER_TRADING');
  });

  it('storage.ts（v4）：SETUP 不落盤、v4 存讀往返、預設手動閱讀偏好、checksum 竄改、v2 舊檔隔離與不變量違規', () => {
    const storage = createMockStorage();

    // 預設閱讀模式必為 MANUAL，且可持久化為 AUTO
    expect(loadUserPreferences(storage).readingMode).toBe('MANUAL');
    saveUserPreferences({ muted: true, readingMode: 'AUTO' }, storage);
    expect(loadUserPreferences(storage)).toEqual({
      muted: true,
      bgmMuted: false,
      voiceMuted: false,
      readingMode: 'AUTO',
    });

    // 1. SETUP 不落盤
    const setup = createSetupState(1);
    expect(saveGameState(setup, storage)).toEqual({ ok: false, reason: 'SETUP_NOT_PERSISTED' });
    expect(loadGameState(storage)).toEqual({ status: 'EMPTY' });

    // 2. 正常 v4 存讀往返
    const active = startGame(42);
    expect(saveGameState(active, storage)).toEqual({ ok: true });
    const okLoad = loadGameState(storage);
    expect(okLoad.status).toBe('OK');
    if (okLoad.status === 'OK') {
      expect(okLoad.envelope.schemaVersion).toBe(4);
      expect(okLoad.envelope.state).toEqual(active);
    }

    // 3. 竄改現金使 checksum 失效 → CORRUPT 並隔離備份
    const rawValid = storage.getItem(GAME_CONFIG.storageKey)!;
    const tampered = rawValid.replace('"cash":1000', '"cash":9990');
    storage.setItem(GAME_CONFIG.storageKey, tampered);
    const badChecksum = loadGameState(storage);
    expect(badChecksum.status).toBe('CORRUPT');
    if (badChecksum.status === 'CORRUPT') {
      expect(badChecksum.reason).toBe('CHECKSUM_MISMATCH');
      expect(badChecksum.backedUp).toBe(true);
    }
    expect(storage.getItem(GAME_CONFIG.storageKey)).toBeNull();
    expect(storage.getItem(GAME_CONFIG.corruptBackupKey)).toBe(tampered);

    // 4. 截斷壞 JSON
    storage.setItem(GAME_CONFIG.storageKey, '{"schemaVersion":2,"state":{broken');
    const badJson = loadGameState(storage);
    expect(badJson.status).toBe('CORRUPT');
    if (badJson.status === 'CORRUPT') expect(badJson.reason).toBe('INVALID_JSON');

    // 5. v2 舊版存檔寫入 v4 key → SCHEMA_VERSION_MISMATCH 優雅隔離
    storage.setItem(
      GAME_CONFIG.storageKey,
      JSON.stringify({
        schemaVersion: 2,
        savedAt: new Date().toISOString(),
        checksum: '00000000',
        state: active,
      }),
    );
    const oldV2 = loadGameState(storage);
    expect(oldV2.status).toBe('CORRUPT');
    if (oldV2.status === 'CORRUPT') expect(oldV2.reason).toBe('SCHEMA_VERSION_MISMATCH');

    // 6. 合法 checksum 但偽造違規持股（超過拆股上限）或 lowCashSessions > 20 → STATE_INVARIANT_FAILED
    const illegalState = {
      ...active,
      players: [
        {
          ...active.players[0]!,
          holdings: {
            ...active.players[0]!.holdings,
            MILK: GAME_CONFIG.maxSplitSharesPerStock + 1,
          },
        },
        ...active.players.slice(1),
      ],
    };
    const illegalJson = JSON.stringify(illegalState);
    storage.setItem(
      GAME_CONFIG.storageKey,
      JSON.stringify({
        schemaVersion: 4,
        savedAt: new Date().toISOString(),
        checksum: computeFnv1aHex(illegalJson),
        state: illegalState,
      }),
    );
    const badInvariant = loadGameState(storage);
    expect(badInvariant.status).toBe('CORRUPT');
    if (badInvariant.status === 'CORRUPT') {
      expect(badInvariant.reason).toBe('STATE_INVARIANT_FAILED');
    }

    // 7. clearSavedGame 與 QuotaExceeded 容錯不拋例外
    expect(saveGameState(active, storage).ok).toBe(true);
    clearSavedGame(storage);
    expect(loadGameState(storage)).toEqual({ status: 'EMPTY' });

    const throwingStorage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    expect(saveGameState(active, throwingStorage)).toEqual({
      ok: false,
      reason: 'QUOTA_OR_WRITE_ERROR',
    });
  });
});
