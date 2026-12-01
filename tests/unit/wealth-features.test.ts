import { describe, expect, it } from 'vitest';
import { DEFAULT_SEATS, GAME_CONFIG } from '../../src/core/config.ts';
import {
  applyLifeCardToPlayer,
  decideBotLifeCardChoice,
  getScheduledLifeCardKind,
  NEED_LIFE_CARDS,
  pickLifeCardForDay,
  WANT_LIFE_CARDS,
} from '../../src/core/lifeCards.ts';
import {
  applyStockSplitsAfterSession,
  applyTradeCommit,
  computePiggyInterest,
  computePlayerTotalAssets,
  settlePiggyBankInterest,
} from '../../src/core/marketEngine.ts';
import {
  createSetupState,
  hasPendingLifeCardForPlayer,
  transition,
} from '../../src/core/stateMachine.ts';
import { createInitialStocks } from '../../src/core/stocks.ts';
import type { PlayerState, SessionJumpRecord } from '../../src/core/types.ts';
import { loadGameState, saveGameState, type StorageLike } from '../../src/platform/storage.ts';

const FORBIDDEN_JARGON =
  /(做多|做空|偏多|偏空|多頭|空頭|利多|利空|除息|最大回撤|停損|均價|未實現|獲利了結)/;

function makeMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 'p0',
    seatIndex: 0,
    name: '小小股神',
    role: 'HUMAN',
    avatarId: 'fox',
    cash: 1000,
    holdings: { MILK: 0, SOLAR: 0, SHIP: 0, ROBO: 0, ROCKET: 0 },
    avgCostByStock: { MILK: 0, SOLAR: 0, SHIP: 0, ROBO: 0, ROCKET: 0 },
    stats: {
      peakAssets: 1000,
      minAssets: 1000,
      maxDrawdownPct: 0,
      lowCashSessions: 0,
      lossSellCount: 0,
      totalTrades: 0,
      totalDividends: 0,
      totalInterest: 0,
      happyBadges: 0,
      emergencyCovered: 0,
      emergencyShortfalls: 0,
      distressedDays: 0,
    },
    ...overrides,
  };
}

describe('理財鐵三角＋動態拆股單元驗證（撲滿小利息、漲破 $250 拆股、生活消費小卡）', () => {
  it('撲滿小利息階梯精準：< 200 得 0；200..590 得 10；>= 600 封頂 20', () => {
    expect(computePiggyInterest(0)).toBe(0);
    expect(computePiggyInterest(190)).toBe(0);
    expect(computePiggyInterest(200)).toBe(10);
    expect(computePiggyInterest(590)).toBe(10);
    expect(computePiggyInterest(600)).toBe(20);
    expect(computePiggyInterest(1000)).toBe(20);

    const pLow = makePlayer({ id: 'p0', cash: 100 });
    const pMid = makePlayer({ id: 'p1', cash: 300 });
    const pHigh = makePlayer({ id: 'p2', cash: 900 });
    const settled = settlePiggyBankInterest([pLow, pMid, pHigh], 4);

    expect(settled.players[0]!.cash).toBe(100);
    expect(settled.players[0]!.stats.totalInterest ?? 0).toBe(0);
    expect(settled.players[1]!.cash).toBe(310);
    expect(settled.players[1]!.stats.totalInterest).toBe(10);
    expect(settled.players[2]!.cash).toBe(920);
    expect(settled.players[2]!.stats.totalInterest).toBe(20);
  });

  it('漲破 $250 自動拆股（1 張變 2 張）：價折半、張數翻倍、平均買價減半、總資產精確守恆且不可再超買', () => {
    const stocks = createInitialStocks();
    const hotStocks = {
      ...stocks,
      ROCKET: {
        ...stocks.ROCKET,
        price: 250,
        dayStartPrice: 240,
      },
    };
    const holder = makePlayer({
      cash: 400,
      holdings: { MILK: 0, SOLAR: 0, SHIP: 0, ROBO: 0, ROCKET: 6 },
      avgCostByStock: { MILK: 0, SOLAR: 0, SHIP: 0, ROBO: 0, ROCKET: 180 },
    });

    const jump: SessionJumpRecord = {
      stockId: 'ROCKET',
      period: 'OPEN',
      weather: 'SUNNY',
      oldPrice: 240,
      rawDelta: 20, // unclamped = 260 > 250 -> 拆成 $130
      newPrice: 250,
      clamped: true,
    };

    const res = applyStockSplitsAfterSession([holder], hotStocks, [jump], 4, 'OPEN');
    expect(res.splits.length).toBe(1);
    expect(res.splits[0]!.priceBeforeSplit).toBe(260);
    expect(res.splits[0]!.priceAfterSplit).toBe(130);
    expect(res.stocks.ROCKET.price).toBe(130);
    expect(res.stocks.ROCKET.price % GAME_CONFIG.priceStep).toBe(0);

    const afterHolder = res.players[0]!;
    expect(afterHolder.holdings.ROCKET).toBe(12);
    expect(afterHolder.avgCostByStock.ROCKET).toBe(90);
    // 總資產守恆：原本 6 張 × $260 + $400 = $1960；拆後 12 張 × $130 + $400 = $1960
    expect(computePlayerTotalAssets(afterHolder, res.stocks)).toBe(6 * 260 + 400);

    // 拆股後已達 12 張（> 10 張買進上限）：不得再買進，但可正常賣出
    const tryBuy = applyTradeCommit(afterHolder, res.stocks, 'ROCKET', 1);
    expect(tryBuy.ok).toBe(false);
    const trySell = applyTradeCommit(afterHolder, res.stocks, 'ROCKET', -2);
    expect(trySell.ok).toBe(true);
    if (trySell.ok) {
      expect(trySell.player.holdings.ROCKET).toBe(10);
    }

    // 12 張持股寫入 v4 存檔應合法通過驗證
    const setup = createSetupState(20261202);
    const started = transition(setup, { type: 'START_GAME', seats: DEFAULT_SEATS, seed: 20261202 });
    expect(started.ok).toBe(true);
    const splitState = {
      ...started.state,
      players: [afterHolder, ...started.state.players.slice(1)],
      stocks: res.stocks,
    };
    const storage = makeMemoryStorage();
    expect(saveGameState(splitState, storage).ok).toBe(true);
    expect(loadGameState(storage).status).toBe('OK');
  });

  it('生活消費小卡：5 天快局第 2 天僅出想要卡；10 天雙週局第 3 天想要、第 7 天需要，且全白話零禁詞', () => {
    expect(getScheduledLifeCardKind(1, 5)).toBeNull();
    expect(getScheduledLifeCardKind(2, 5)).toBe('WANT');
    expect(getScheduledLifeCardKind(3, 5)).toBeNull();
    expect(getScheduledLifeCardKind(3, 10)).toBe('WANT');
    expect(getScheduledLifeCardKind(7, 10)).toBe('NEED');
    expect(getScheduledLifeCardKind(10, 10)).toBeNull();

    for (const card of [...WANT_LIFE_CARDS, ...NEED_LIFE_CARDS]) {
      const text = `${card.title}${card.description}${card.buyLabel}${card.skipLabel}${card.badgeText}`;
      expect(text).not.toMatch(FORBIDDEN_JARGON);
    }

    const wantCard = WANT_LIFE_CARDS[0]!;
    const buyRes = applyLifeCardToPlayer(makePlayer({ cash: 500 }), wantCard, 'BUY');
    expect(buyRes.player.cash).toBe(400);
    expect(buyRes.player.stats.happyBadges).toBe(1);
    expect(buyRes.outcome.chosen).toBe('BUY');

    const skipRes = applyLifeCardToPlayer(makePlayer({ cash: 500 }), wantCard, 'SKIP');
    expect(skipRes.player.cash).toBe(500);
    expect(skipRes.player.stats.happyBadges).toBe(0);
    expect(skipRes.outcome.chosen).toBe('SKIP');

    // 需要卡：現金夠扣清；現金不足只扣到 $0（不負債、不強賣股票）並記預備金不足
    const needCard = NEED_LIFE_CARDS[0]!;
    const okNeed = applyLifeCardToPlayer(makePlayer({ cash: 200 }), needCard, 'ACKNOWLEDGE');
    expect(okNeed.player.cash).toBe(120);
    expect(okNeed.player.stats.emergencyCovered).toBe(1);
    expect(okNeed.outcome.chosen).toBe('COVERED');

    const shortNeed = applyLifeCardToPlayer(
      makePlayer({
        cash: 30,
        holdings: { MILK: 3, SOLAR: 0, SHIP: 0, ROBO: 0, ROCKET: 0 },
      }),
      needCard,
      'ACKNOWLEDGE',
    );
    expect(shortNeed.player.cash).toBe(0);
    expect(shortNeed.player.holdings.MILK).toBe(3);
    expect(shortNeed.player.stats.emergencyShortfalls).toBe(1);
    expect(shortNeed.outcome.chosen).toBe('SHORTFALL');

    // 電腦性格差異：兔有錢愛買、龜省錢、熊只在現金寬裕時買
    expect(decideBotLifeCardChoice(makePlayer({ role: 'BOT_RABBIT', cash: 120 }), wantCard)).toBe('BUY');
    expect(decideBotLifeCardChoice(makePlayer({ role: 'BOT_TURTLE', cash: 900 }), wantCard)).toBe('SKIP');
    expect(decideBotLifeCardChoice(makePlayer({ role: 'BOT_BEAR', cash: 200 }), wantCard)).toBe('SKIP');
    expect(decideBotLifeCardChoice(makePlayer({ role: 'BOT_BEAR', cash: 400 }), wantCard)).toBe('BUY');
  });

  it('5 天快局 FSM 完整流程：第 2 天觸發想要卡未決前封鎖買賣，回覆後解鎖並於第 3 天領撲滿利息', () => {
    const seed = 20261209;
    let state = createSetupState(seed);
    state = transition(state, { type: 'START_GAME', seats: DEFAULT_SEATS, seed, maxDays: 5 }).state;

    // 推進第 1 天到第 2 天開盤確認後
    let guard = 0;
    while (!(state.day === 2 && state.phase === 'PLAYER_TRADING') && guard < 200) {
      guard += 1;
      if (state.phase === 'OPEN_NEWS') {
        state = transition(state, { type: 'CONFIRM_OPEN_NEWS', expectedSeq: state.actionSeq }).state;
      } else if (state.phase === 'PLAYER_TRADING') {
        state = transition(state, { type: 'END_PLAYER_TURN', expectedSeq: state.actionSeq }).state;
      } else if (state.phase === 'BOT_TRADING') {
        state = transition(state, { type: 'FINISH_BOT_TURN', expectedSeq: state.actionSeq }).state;
      } else if (state.phase === 'MIDDAY_NEWS') {
        state = transition(state, { type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: state.actionSeq }).state;
      } else if (state.phase === 'CLOSE_SETTLE') {
        state = transition(state, { type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: state.actionSeq }).state;
      }
    }

    expect(state.day).toBe(2);
    expect(state.phase).toBe('PLAYER_TRADING');
    const human = state.players[0]!;
    expect(hasPendingLifeCardForPlayer(state, human.id)).toBe(true);
    expect(state.turnTransient.pendingLifeCard?.card.id).toBe(pickLifeCardForDay(seed, 2, 5)?.id);

    // 未處理生活小卡前不得買賣或結束回合
    const blockedTrade = transition(state, {
      type: 'TRADE_COMMIT',
      stockId: 'MILK',
      deltaShares: 1,
      expectedSeq: state.actionSeq,
    });
    expect(blockedTrade.ok).toBe(false);

    // 選擇買下想要卡
    const resolved = transition(state, {
      type: 'RESOLVE_LIFE_CARD',
      choice: 'BUY',
      expectedSeq: state.actionSeq,
    });
    expect(resolved.ok).toBe(true);
    state = resolved.state;
    expect(hasPendingLifeCardForPlayer(state, human.id)).toBe(false);
    expect(state.players[0]!.cash).toBe(900);
    expect(state.players[0]!.stats.happyBadges).toBe(1);

    // 繼續推進至第 3 天收盤，驗證撲滿利息入袋（現金 900 >= 600 -> +$20）
    while (!(state.day === 3 && state.phase === 'CLOSE_SETTLE') && guard < 400) {
      guard += 1;
      if (state.phase === 'OPEN_NEWS') {
        state = transition(state, { type: 'CONFIRM_OPEN_NEWS', expectedSeq: state.actionSeq }).state;
      } else if (state.phase === 'PLAYER_TRADING') {
        state = transition(state, { type: 'END_PLAYER_TURN', expectedSeq: state.actionSeq }).state;
      } else if (state.phase === 'BOT_TRADING') {
        state = transition(state, { type: 'FINISH_BOT_TURN', expectedSeq: state.actionSeq }).state;
      } else if (state.phase === 'MIDDAY_NEWS') {
        state = transition(state, { type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: state.actionSeq }).state;
      } else if (state.phase === 'CLOSE_SETTLE') {
        state = transition(state, { type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: state.actionSeq }).state;
      }
    }

    expect(state.day).toBe(3);
    expect(state.phase).toBe('CLOSE_SETTLE');
    expect(state.players[0]!.stats.totalInterest).toBe(20);
    expect(state.players[0]!.cash).toBe(920);
    expect(state.turnTransient.lastPiggyInterests?.length).toBe(4);
  });
});
