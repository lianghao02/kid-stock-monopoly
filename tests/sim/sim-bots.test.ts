import { describe, expect, it } from 'vitest';
import { GAME_CONFIG, getTradingSessionCount, isDividendDay, STOCK_ORDER } from '../../src/core/config.ts';
import type { BotPolicyDecider } from '../../src/core/contracts.ts';
import {
  computePlayerTotalAssets,
  computeReturnRatePct,
} from '../../src/core/marketEngine.ts';
import { runGameHeadless } from '../../src/core/stateMachine.ts';
import { STOCK_DEFINITIONS } from '../../src/core/stocks.ts';
import type { BotTradeIntent, GameLength, MarketRegimeOverride, SeatConfig, StockId } from '../../src/core/types.ts';

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function mean(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

const THREE_BOTS_SEATS: readonly SeatConfig[] = [
  { seatIndex: 0, role: 'BOT_RABBIT', name: '衝衝兔', avatarId: 'rabbit' },
  { seatIndex: 1, role: 'BOT_BEAR', name: '平衡熊', avatarId: 'bear' },
  { seatIndex: 2, role: 'BOT_TURTLE', name: '穩穩龜', avatarId: 'turtle' },
];

const BENCHMARK_SEATS: readonly SeatConfig[] = [
  { seatIndex: 0, role: 'HUMAN', name: '分散持有', avatarId: 'fox' },
  { seatIndex: 1, role: 'HUMAN', name: '單買太陽能', avatarId: 'fox' },
  { seatIndex: 2, role: 'HUMAN', name: '純留現金', avatarId: 'fox' },
  { seatIndex: 3, role: 'HUMAN', name: '除息前集中買', avatarId: 'fox' },
];

const NEWS_AB_SEATS: readonly SeatConfig[] = [
  { seatIndex: 0, role: 'HUMAN', name: '只看漲跌', avatarId: 'fox' },
  { seatIndex: 1, role: 'HUMAN', name: '讀懂新聞', avatarId: 'fox' },
];

/** 基準 1：首日開盤每檔最多買 200 元分散持有至終局 */
const buyAndHoldDiversified: BotPolicyDecider = (state, playerId) => {
  if (state.day !== 1 || state.period !== 'OPEN') return { trades: [], summaryLines: [] };
  const player = state.players.find((p) => p.id === playerId)!;
  let cash = player.cash;
  const trades: BotTradeIntent[] = [];
  for (const id of STOCK_ORDER) {
    const price = state.stocks[id].price;
    const qty = Math.min(GAME_CONFIG.maxSharesPerStock, Math.floor(Math.min(200, cash) / price));
    if (qty > 0) {
      trades.push({ stockId: id, deltaShares: qty });
      cash -= qty * price;
    }
  }
  return { trades, summaryLines: [] };
};

/** 基準 2：首日開盤全買太陽能抱到終局（驗證簡化除息後不再無敵） */
const buySolarOnly: BotPolicyDecider = (state, playerId) => {
  if (state.day !== 1 || state.period !== 'OPEN') return { trades: [], summaryLines: [] };
  const player = state.players.find((p) => p.id === playerId)!;
  const qty = Math.min(GAME_CONFIG.maxSharesPerStock, Math.floor(player.cash / state.stocks.SOLAR.price));
  return { trades: qty > 0 ? [{ stockId: 'SOLAR', deltaShares: qty }] : [], summaryLines: [] };
};

/** 基準 3：全程純留現金（0% 報酬、0% 回撤） */
const cashOnlyPolicy: BotPolicyDecider = () => ({ trades: [], summaryLines: [] });

/** 基準 4：發股息日盤中集中買太陽能、隔日開盤賣出。 */
const preDividendBuyer: BotPolicyDecider = (state, playerId) => {
  const player = state.players.find((p) => p.id === playerId)!;
  if (isDividendDay(state.day, state.maxDays) && state.period === 'MIDDAY') {
    const qty = Math.min(
      GAME_CONFIG.maxSharesPerStock - player.holdings.SOLAR,
      Math.floor(player.cash / state.stocks.SOLAR.price),
    );
    return { trades: qty > 0 ? [{ stockId: 'SOLAR', deltaShares: qty }] : [], summaryLines: [] };
  }
  if (isDividendDay(state.day - 1, state.maxDays) && state.period === 'OPEN' && player.holdings.SOLAR > 0) {
    return { trades: [{ stockId: 'SOLAR', deltaShares: -player.holdings.SOLAR }], summaryLines: [] };
  }
  return { trades: [], summaryLines: [] };
};

/** 讀新聞 A/B 對照 A：只看當拍已發生的漲跌（不看公開新聞氣象線索） */
const momentumOnlyPolicy: BotPolicyDecider = (state, playerId) => {
  const player = state.players.find((p) => p.id === playerId)!;
  let cash = player.cash;
  const trades: BotTradeIntent[] = [];
  const sold = new Set<StockId>();
  for (const id of STOCK_ORDER) {
    if (player.holdings[id] > 0 && state.stocks[id].lastDelta < 0) {
      trades.push({ stockId: id, deltaShares: -player.holdings[id] });
      cash += player.holdings[id] * state.stocks[id].price;
      sold.add(id);
    }
  }
  const winners = [...STOCK_ORDER]
    .filter((id) => !sold.has(id) && state.stocks[id].lastDelta > 0)
    .sort((a, b) => state.stocks[b].lastDelta - state.stocks[a].lastDelta);
  for (const id of winners) {
    const price = state.stocks[id].price;
    const room = GAME_CONFIG.maxSharesPerStock - player.holdings[id];
    const qty = Math.min(room, Math.floor(Math.max(0, cash - 200) / price));
    if (qty > 0) {
      trades.push({ stockId: id, deltaShares: qty });
      cash -= qty * price;
    }
  }
  return { trades, summaryLines: [] };
};

/** 讀新聞 A/B 對照 B：利用當拍已公開的新聞氣象線索決策下一拍 */
const newsAwarePolicy: BotPolicyDecider = (state, playerId) => {
  const player = state.players.find((p) => p.id === playerId)!;
  const wMap =
    state.period === 'MIDDAY' && state.currentMidday
      ? state.currentMidday.weatherByStock
      : state.currentEvent!.openWeatherByStock;
  let cash = player.cash;
  const trades: BotTradeIntent[] = [];
  const sold = new Set<StockId>();
  const stormyCount = STOCK_ORDER.filter((id) => wMap[id] === 'STORMY').length;
  const reserve = stormyCount >= 3 ? 650 : 250;

  for (const id of STOCK_ORDER) {
    if (player.holdings[id] > 0 && wMap[id] === 'STORMY') {
      trades.push({ stockId: id, deltaShares: -player.holdings[id] });
      cash += player.holdings[id] * state.stocks[id].price;
      sold.add(id);
    }
  }
  const sunny = [...STOCK_ORDER]
    .filter((id) => !sold.has(id) && wMap[id] === 'SUNNY')
    .sort((a, b) => STOCK_DEFINITIONS[b].stars - STOCK_DEFINITIONS[a].stars);
  for (const id of sunny) {
    const price = state.stocks[id].price;
    const room = GAME_CONFIG.maxSharesPerStock - player.holdings[id];
    const qty = Math.min(room, Math.floor(Math.max(0, cash - reserve) / price));
    if (qty > 0) {
      trades.push({ stockId: id, deltaShares: qty });
      cash -= qty * price;
    }
  }
  return { trades, summaryLines: [] };
};

function runBatch(
  count: number,
  regimeOverride?: MarketRegimeOverride,
  maxDays: GameLength = GAME_CONFIG.maxDays,
) {
  const res = {
    rabbitRet: [] as number[],
    bearRet: [] as number[],
    turtleRet: [] as number[],
    rabbitDd: [] as number[],
    bearDd: [] as number[],
    turtleDd: [] as number[],
    rabbitLowCash: [] as number[],
    bearLowCash: [] as number[],
    turtleLowCash: [] as number[],
    rabbitLossSell: [] as number[],
    turtleDiv: [] as number[],
    rabbitDiv: [] as number[],
    wins: { RABBIT: 0, BEAR: 0, TURTLE: 0 },
    divHoldRet: [] as number[],
    solarOnlyRet: [] as number[],
    cashRet: [] as number[],
    preDivRet: [] as number[],
    momentumRet: [] as number[],
    newsAwareRet: [] as number[],
    momentumDd: [] as number[],
    newsAwareDd: [] as number[],
  };

  for (let i = 0; i < count; i += 1) {
    const seed = 100001 + i * 7919;
    const g1 = runGameHeadless(THREE_BOTS_SEATS, seed, { regimeOverride, maxDays });
    expect(g1.phase).toBe('GAME_OVER');
    expect(g1.daySummaries.length).toBe(maxDays);

    for (const p of g1.players) {
      expect(Number.isInteger(p.cash)).toBe(true);
      expect(p.cash).toBeGreaterThanOrEqual(0);
      expect(p.stats.lowCashSessions).toBeLessThanOrEqual(getTradingSessionCount(g1.maxDays));
      for (const id of STOCK_ORDER) {
        expect(Number.isInteger(p.holdings[id])).toBe(true);
        expect(p.holdings[id]).toBeGreaterThanOrEqual(0);
        expect(p.holdings[id]).toBeLessThanOrEqual(GAME_CONFIG.maxSplitSharesPerStock);
      }
    }

    const [rabbit, bear, turtle] = g1.players;
    res.rabbitRet.push(computeReturnRatePct(computePlayerTotalAssets(rabbit!, g1.stocks)));
    res.bearRet.push(computeReturnRatePct(computePlayerTotalAssets(bear!, g1.stocks)));
    res.turtleRet.push(computeReturnRatePct(computePlayerTotalAssets(turtle!, g1.stocks)));
    res.rabbitDd.push(rabbit!.stats.maxDrawdownPct);
    res.bearDd.push(bear!.stats.maxDrawdownPct);
    res.turtleDd.push(turtle!.stats.maxDrawdownPct);
    res.rabbitLowCash.push(rabbit!.stats.lowCashSessions);
    res.bearLowCash.push(bear!.stats.lowCashSessions);
    res.turtleLowCash.push(turtle!.stats.lowCashSessions);
    res.rabbitLossSell.push(rabbit!.stats.lossSellCount);
    res.turtleDiv.push(turtle!.stats.totalDividends);
    res.rabbitDiv.push(rabbit!.stats.totalDividends);

    const topIds = new Set(g1.finalRankings!.filter((r) => r.rank === 1).map((r) => r.playerId));
    if (topIds.has(rabbit!.id)) res.wins.RABBIT += 1;
    if (topIds.has(bear!.id)) res.wins.BEAR += 1;
    if (topIds.has(turtle!.id)) res.wins.TURTLE += 1;

    const g2 = runGameHeadless(BENCHMARK_SEATS, seed, {
      regimeOverride,
      maxDays,
      policyOverrides: {
        p0: buyAndHoldDiversified,
        p1: buySolarOnly,
        p2: cashOnlyPolicy,
        p3: preDividendBuyer,
      },
    });
    res.divHoldRet.push(computeReturnRatePct(computePlayerTotalAssets(g2.players[0]!, g2.stocks)));
    res.solarOnlyRet.push(computeReturnRatePct(computePlayerTotalAssets(g2.players[1]!, g2.stocks)));
    res.cashRet.push(computeReturnRatePct(computePlayerTotalAssets(g2.players[2]!, g2.stocks)));
    res.preDivRet.push(computeReturnRatePct(computePlayerTotalAssets(g2.players[3]!, g2.stocks)));

    const g3 = runGameHeadless(NEWS_AB_SEATS, seed, {
      regimeOverride,
      maxDays,
      policyOverrides: {
        p0: momentumOnlyPolicy,
        p1: newsAwarePolicy,
      },
    });
    res.momentumRet.push(computeReturnRatePct(computePlayerTotalAssets(g3.players[0]!, g3.stocks)));
    res.newsAwareRet.push(computeReturnRatePct(computePlayerTotalAssets(g3.players[1]!, g3.stocks)));
    res.momentumDd.push(g3.players[0]!.stats.maxDrawdownPct);
    res.newsAwareDd.push(g3.players[1]!.stats.maxDrawdownPct);
  }

  return res;
}

describe('Gate B（v4）：5／10 天多空盤勢對照、簡化除息反套利與讀新聞 A/B 價值驗證', () => {
  it('隨機多空 400 局：三策略風險分層清晰、單買太陽能與除息前搶買不再碾壓全場', () => {
    const N = 400;
    const m = runBatch(N);

    // 風險與現金控管分層：衝衝兔 > 平衡熊 > 穩穩龜
    expect(mean(m.rabbitLowCash)).toBeGreaterThan(mean(m.bearLowCash) + 5);
    expect(mean(m.bearLowCash)).toBeLessThanOrEqual(1.0);
    expect(mean(m.turtleLowCash)).toBeLessThanOrEqual(0.5);
    expect(mean(m.rabbitDd)).toBeGreaterThan(mean(m.bearDd) * 1.5);
    expect(mean(m.bearDd)).toBeGreaterThan(mean(m.turtleDd));
    expect(mean(m.rabbitLossSell)).toBeGreaterThanOrEqual(3);
    expect(mean(m.turtleDiv)).toBeGreaterThan(mean(m.rabbitDiv));

    // 三策略奪冠率健康（皆落於 [10%, 70%]）
    expect(m.wins.RABBIT / N).toBeGreaterThanOrEqual(0.1);
    expect(m.wins.RABBIT / N).toBeLessThanOrEqual(0.7);
    expect(m.wins.BEAR / N).toBeGreaterThanOrEqual(0.1);
    expect(m.wins.BEAR / N).toBeLessThanOrEqual(0.7);
    expect(m.wins.TURTLE / N).toBeGreaterThanOrEqual(0.1);
    expect(m.wins.TURTLE / N).toBeLessThanOrEqual(0.7);

    // 單買太陽能與除息前搶買不再壓制紀律分散（平衡熊）
    expect(median(m.bearRet)).toBeGreaterThan(median(m.solarOnlyRet));
    expect(median(m.preDivRet)).toBeLessThanOrEqual(5);
    // 10 天純現金：兩次撲滿息 (+$40) 遇第 7 天需要卡 (-$80) ＝ 固定 -4%
    expect(m.cashRet.every((r) => r === -4)).toBe(true);
  }, 30_000);

  it('連續偏空（BEAR → BEAR，300 局）：分散持有中位 ≤ -5%，留現金與穩健防禦明顯勝過盲衝', () => {
    const m = runBatch(300, { firstHalf: 'BEAR', secondHalf: 'BEAR' });

    // 核心偏空門檻：首日分散持有中位報酬 <= -5%，留現金與穩健防禦勝過盲衝；單買太陽能遠遜穩穩龜
    expect(median(m.divHoldRet)).toBeLessThanOrEqual(-5);
    expect(median(m.solarOnlyRet)).toBeLessThanOrEqual(2);
    expect(mean(m.solarOnlyRet)).toBeLessThan(mean(m.turtleRet) - 5);
    expect(median(m.rabbitRet)).toBeLessThan(0);
    // 穩穩龜高現金防禦大幅優於盲衝衝衝兔（報酬高且回撤低）
    expect(median(m.turtleRet)).toBeGreaterThan(median(m.rabbitRet) + 20);
    expect(mean(m.turtleDd)).toBeLessThan(mean(m.rabbitDd) * 0.5);
    // 讀新聞 A/B：偏空盤中看懂新聞比只看已發生漲跌績效更好、回撤更低
    expect(mean(m.newsAwareRet)).toBeGreaterThan(mean(m.momentumRet));
    expect(mean(m.newsAwareDd)).toBeLessThan(mean(m.momentumDd));
  }, 30_000);


  it('5 天快局含續篇：盤勢改變持有表現，讀新聞比只看漲跌有效', () => {
    const bear = runBatch(200, { firstHalf: 'BEAR' }, 5);
    const bull = runBatch(200, { firstHalf: 'BULL' }, 5);

    expect(median(bear.divHoldRet)).toBeLessThanOrEqual(-5);
    expect(median(bear.turtleRet)).toBeGreaterThan(median(bear.rabbitRet));
    // 5 天快局純現金：第 2 天想要卡跳過、第 3 天撲滿息 (+$20) ＝ 固定 +2%
    expect(bear.cashRet.every((value) => value === 2)).toBe(true);
    expect(median(bull.divHoldRet)).toBeGreaterThan(5);
    expect(median(bull.bearRet)).toBeGreaterThan(median(bull.cashRet));
    expect(mean(bear.newsAwareRet)).toBeGreaterThan(mean(bear.momentumRet));
    expect(mean(bear.newsAwareDd)).toBeLessThan(mean(bear.momentumDd));
  }, 30_000);

  it('連續偏多（BULL → BULL）與第 6 天轉向（BULL → BEAR）：偏多積極持股領先純現金、轉向讀新聞有效守住獲利', () => {
    const bull = runBatch(250, { firstHalf: 'BULL', secondHalf: 'BULL' });
    expect(Math.max(median(bull.rabbitRet), median(bull.bearRet))).toBeGreaterThanOrEqual(15);
    expect(median(bull.bearRet)).toBeGreaterThan(5);
    expect(median(bull.divHoldRet)).toBeGreaterThan(5);

    const shift = runBatch(250, { firstHalf: 'BULL', secondHalf: 'BEAR' });
    expect(median(shift.divHoldRet)).toBeLessThan(0);
    expect(median(shift.bearRet)).toBeGreaterThan(median(shift.divHoldRet) + 15);
    expect(mean(shift.newsAwareRet)).toBeGreaterThan(mean(shift.momentumRet));
    expect(mean(shift.newsAwareDd)).toBeLessThan(mean(shift.momentumDd));
  }, 30_000);
});
