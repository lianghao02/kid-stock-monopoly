import { describe, expect, it } from 'vitest';
import { EVENT_CATEGORY_META, GAME_CONFIG, STOCK_ORDER } from '../../src/core/config.ts';
import { createRng, pickWeighted } from '../../src/core/rng.ts';
import type {
  EventCategory,
  SessionPeriod,
  StockId,
  VolatilityStars,
  WeatherType,
} from '../../src/core/types.ts';
import { STOCK_DEFINITIONS } from '../../src/core/stocks.ts';
import {
  drawMiddayNews,
  MARKET_EVENTS,
  MIDDAY_BREAKING_EVENTS,
  SESSION_DELTA_POOLS,
} from '../../src/core/events.ts';
import { simulateMarketSeries } from '../../src/core/marketEngine.ts';

const ALL_STARS: readonly VolatilityStars[] = [1, 2, 3];
const ALL_WEATHERS: readonly WeatherType[] = ['SUNNY', 'CLOUDY', 'STORMY'];
const ALL_PERIODS: readonly SessionPeriod[] = ['OPEN', 'MIDDAY', 'CLOSE'];
const ALL_CATEGORIES = Object.keys(EVENT_CATEGORY_META) as readonly EventCategory[];

function calcMean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function calcStdDev(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const mean = calcMean(values);
  let sumSq = 0;
  for (const v of values) {
    const diff = v - mean;
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq / values.length);
}

describe('Gate A（v4）：六大新聞分類、48 則主新聞、12 則獨立突發插播、快局與雙週局三段走勢', () => {
  it('靜態契約檢核：5 檔股票名稱 ≤ 5 字、48 則事件六大分類各 8 則且 BULL/NEUTRAL/BEAR 各 16 則、12 則獨立插播零禁詞、☀️ 理論 P(Δ≤0) ∈ [10%, 15%]', () => {
    expect(STOCK_ORDER).toEqual(['MILK', 'SOLAR', 'SHIP', 'ROBO', 'ROCKET']);
    for (const stockId of STOCK_ORDER) {
      const def = STOCK_DEFINITIONS[stockId];
      expect(def.name.length).toBeLessThanOrEqual(5);
      expect(def.initialPrice).toBeGreaterThanOrEqual(80);
      expect(def.initialPrice).toBeLessThanOrEqual(140);
      expect(def.initialPrice % GAME_CONFIG.priceStep).toBe(0);
      expect(def.minPrice).toBe(GAME_CONFIG.minStockPrice);
      expect(def.maxPrice).toBe(GAME_CONFIG.maxStockPrice);
      expect(def.dividendPerShare % GAME_CONFIG.priceStep).toBe(0);
    }

    // 48 則原創事件，6 大分類每類精準 8 則，BULL/NEUTRAL/BEAR 各精準 16 則
    expect(MARKET_EVENTS.length).toBe(48);
    expect(new Set(MARKET_EVENTS.map((e) => e.id)).size).toBe(48);
    expect(MIDDAY_BREAKING_EVENTS.length).toBe(12);
    expect(new Set(MIDDAY_BREAKING_EVENTS.map((b) => b.id)).size).toBe(12);

    const forbiddenTerms = [
      '做多', '做空', '偏多', '偏空', '多頭', '空頭', '利多', '利空',
      '除息', '最大回撤', '停損', '均價', '未實現', '獲利了結',
    ];
    const countByCat: Record<EventCategory, number> = {
      INTERNATIONAL: 0,
      DISASTER: 0,
      MANMADE: 0,
      POLITICS: 0,
      ECONOMY: 0,
      CORPORATE: 0,
    };
    const countByTone = { BULL: 0, NEUTRAL: 0, BEAR: 0 };

    const openWeatherCount: Record<StockId, Record<WeatherType, number>> = {
      MILK: { SUNNY: 0, CLOUDY: 0, STORMY: 0 },
      SOLAR: { SUNNY: 0, CLOUDY: 0, STORMY: 0 },
      SHIP: { SUNNY: 0, CLOUDY: 0, STORMY: 0 },
      ROBO: { SUNNY: 0, CLOUDY: 0, STORMY: 0 },
      ROCKET: { SUNNY: 0, CLOUDY: 0, STORMY: 0 },
    };

    for (const ev of MARKET_EVENTS) {
      countByCat[ev.category] += 1;
      countByTone[ev.marketTone] += 1;
      expect(ev.headline.length).toBeGreaterThan(0);
      expect(ev.summary.length).toBeGreaterThan(0);
      expect(ev.middayBranches.length).toBe(3);

      for (const term of forbiddenTerms) {
        expect(ev.headline).not.toContain(term);
        expect(ev.summary).not.toContain(term);
      }

      for (const branch of ev.middayBranches) {
        expect(['ESCALATE', 'REVERSAL', 'SPILLOVER']).toContain(branch.kind);
        expect(branch.weight).toBeGreaterThan(0);
        for (const term of forbiddenTerms) {
          expect(branch.headline).not.toContain(term);
          expect(branch.summary).not.toContain(term);
        }
        for (const stockId of STOCK_ORDER) {
          expect(ALL_WEATHERS).toContain(branch.weatherByStock[stockId]);
        }
      }

      for (const stockId of STOCK_ORDER) {
        const w = ev.openWeatherByStock[stockId];
        expect(ALL_WEATHERS).toContain(w);
        openWeatherCount[stockId][w] += 1;
      }
    }

    for (const breaking of MIDDAY_BREAKING_EVENTS) {
      expect(breaking.kind).toBe('BREAKING');
      expect(breaking.headline.length).toBeGreaterThan(0);
      expect(breaking.summary.length).toBeGreaterThan(0);
      for (const term of forbiddenTerms) {
        expect(breaking.headline).not.toContain(term);
        expect(breaking.summary).not.toContain(term);
      }
      for (const stockId of STOCK_ORDER) {
        expect(ALL_WEATHERS).toContain(breaking.weatherByStock[stockId]);
      }
    }

    for (const cat of ALL_CATEGORIES) {
      expect(countByCat[cat]).toBe(8);
    }
    expect(countByTone).toEqual({ BULL: 16, NEUTRAL: 16, BEAR: 16 });

    // 每檔股票在 48 則早盤新聞皆具三種氣象覆蓋（每種至少 6 次）
    for (const stockId of STOCK_ORDER) {
      for (const w of ALL_WEATHERS) {
        expect(openWeatherCount[stockId][w]).toBeGreaterThanOrEqual(6);
      }
    }

    // 驗證獨立盤中突發插播：新版 v4 局觸發比例落於合理區間 [15%, 30%]，且舊 v3 遷移局（story=null）為 0%
    let rngNew = createRng(20261202);
    let breakingHits = 0;
    const sampleEvent = MARKET_EVENTS[0]!;
    for (let i = 0; i < 400; i += 1) {
      const drawn = drawMiddayNews(rngNew, sampleEvent, 1, 10, { status: 'AVAILABLE' }, []);
      rngNew = drawn.rng;
      if (drawn.followup.kind === 'BREAKING') breakingHits += 1;
    }
    expect(breakingHits / 400).toBeGreaterThanOrEqual(0.15);
    expect(breakingHits / 400).toBeLessThanOrEqual(0.30);

    let rngLegacy = createRng(20261202);
    for (let i = 0; i < 60; i += 1) {
      const drawn = drawMiddayNews(rngLegacy, sampleEvent, 1, 10, null, []);
      rngLegacy = drawn.rng;
      expect(drawn.followup.kind).not.toBe('BREAKING');
    }

    // 檢核 OPEN / MIDDAY / CLOSE 全部 27 組權重池
    for (const period of ALL_PERIODS) {
      for (const star of ALL_STARS) {
        for (const weather of ALL_WEATHERS) {
          const pool = SESSION_DELTA_POOLS[period][star][weather];
          let totalWeight = 0;
          let nonPositiveWeight = 0;
          for (const item of pool) {
            expect(Number.isInteger(item.value)).toBe(true);
            expect(Math.abs(item.value) % GAME_CONFIG.priceStep).toBe(0);
            expect(item.weight).toBeGreaterThan(0);
            totalWeight += item.weight;
            if (item.value <= 0) {
              nonPositiveWeight += item.weight;
            }
          }
          expect(totalWeight).toBe(100);
          if (weather === 'SUNNY') {
            const probNonPos = nonPositiveWeight / totalWeight;
            expect(probNonPos).toBeGreaterThanOrEqual(0.1);
            expect(probNonPos).toBeLessThanOrEqual(0.15);
          }
        }
      }
    }
  });

  it('單拍 1,000 次抽籤：星級標準差倍率 ≥ 1.8×、三氣象單調性、☀️ 平盤／下跌比例落於 [10%, 15%]', () => {
    const N = 1000;
    const BASE_SEED = 20260701;

    const combinedSunnyDeltas: number[] = [];
    const mixedStdByStar: Record<VolatilityStars, number> = { 1: 0, 2: 0, 3: 0 };

    const weatherMixPool = [
      { value: 'SUNNY' as WeatherType, weight: 4 },
      { value: 'CLOUDY' as WeatherType, weight: 3 },
      { value: 'STORMY' as WeatherType, weight: 3 },
    ];

    for (const period of ALL_PERIODS) {
      const pIdx = ALL_PERIODS.indexOf(period);
      for (const star of ALL_STARS) {
        const means: Record<WeatherType, number> = { SUNNY: 0, CLOUDY: 0, STORMY: 0 };
        const stds: Record<WeatherType, number> = { SUNNY: 0, CLOUDY: 0, STORMY: 0 };

        for (const weather of ALL_WEATHERS) {
          let rng = createRng(
            BASE_SEED + pIdx * 1000 + star * 100 + ALL_WEATHERS.indexOf(weather) * 19,
          );
          const pool = SESSION_DELTA_POOLS[period][star][weather];
          const samples: number[] = [];

          for (let i = 0; i < N; i += 1) {
            const [delta, nextRng] = pickWeighted(rng, pool);
            rng = nextRng;
            expect(Number.isInteger(delta)).toBe(true);
            expect(Math.abs(delta) % GAME_CONFIG.priceStep).toBe(0);
            samples.push(delta);
          }

          means[weather] = calcMean(samples);
          stds[weather] = calcStdDev(samples);

          if (weather === 'SUNNY') {
            combinedSunnyDeltas.push(...samples);
            const nonPosRate = samples.filter((d) => d <= 0).length / N;
            expect(nonPosRate).toBeGreaterThanOrEqual(0.085);
            expect(nonPosRate).toBeLessThanOrEqual(0.165);
          }
        }

        // 三氣象期望值嚴格單調
        expect(means.SUNNY).toBeGreaterThan(means.CLOUDY);
        expect(means.CLOUDY).toBeGreaterThan(means.STORMY);
        expect(means.SUNNY).toBeGreaterThan(0);
        expect(means.STORMY).toBeLessThan(0);
      }
    }

    // 合併所有 ☀️ 樣本嚴格落於 [10.0%, 15.0%]
    const combinedNonPosRate =
      combinedSunnyDeltas.filter((d) => d <= 0).length / combinedSunnyDeltas.length;
    expect(combinedNonPosRate).toBeGreaterThanOrEqual(0.1);
    expect(combinedNonPosRate).toBeLessThanOrEqual(0.15);

    // 5 組不同種子（每組 1,000 次 ☀️ 抽樣）統計穩健性
    for (const seed of [101, 2026, 77777, 314159, 987654]) {
      let rng = createRng(seed);
      let nonPos = 0;
      for (let i = 0; i < N; i += 1) {
        const period = ALL_PERIODS[i % 3]!;
        const star = ALL_STARS[Math.floor(i / 3) % 3]!;
        const [delta, nextRng] = pickWeighted(rng, SESSION_DELTA_POOLS[period][star].SUNNY);
        rng = nextRng;
        if (delta <= 0) nonPos += 1;
      }
      const rate = nonPos / N;
      expect(rate).toBeGreaterThanOrEqual(0.085);
      expect(rate).toBeLessThanOrEqual(0.165);
    }

    // 混合氣象 × 三拍各 1,000 次驗證星級標準差倍率
    for (const star of ALL_STARS) {
      let mixRng = createRng(BASE_SEED + 50000 + star * 37);
      const samples: number[] = [];
      for (let i = 0; i < N; i += 1) {
        const period = ALL_PERIODS[i % 3]!;
        const [w, r1] = pickWeighted(mixRng, weatherMixPool);
        const [delta, r2] = pickWeighted(r1, SESSION_DELTA_POOLS[period][star][w]);
        mixRng = r2;
        samples.push(delta);
      }
      mixedStdByStar[star] = calcStdDev(samples);
    }

    expect(mixedStdByStar[3]).toBeGreaterThan(mixedStdByStar[2]);
    expect(mixedStdByStar[2]).toBeGreaterThan(mixedStdByStar[1]);
    expect(mixedStdByStar[3] / mixedStdByStar[1]).toBeGreaterThanOrEqual(1.8);
    expect(mixedStdByStar[2] / mixedStdByStar[1]).toBeGreaterThanOrEqual(1.25);
  });

  it.each([{ days: 5, runs: 500 }, { days: GAME_CONFIG.maxDays, runs: 1000 }])(
    '$runs 局完整 $days 天行情：全整數、撞牆率、終值波動與重現性',
    ({ days: DAYS, runs: RUNS }) => {
      const SEED_BASE = 20261000;

      const finalPricesByStock: Record<StockId, number[]> = {
        MILK: [],
        SOLAR: [],
        SHIP: [],
        ROBO: [],
        ROCKET: [],
      };
      const clampHitsByStock: Record<StockId, number> = {
        MILK: 0,
        SOLAR: 0,
        SHIP: 0,
        ROBO: 0,
        ROCKET: 0,
      };
      const finalBoundaryLockByStock: Record<StockId, number> = {
        MILK: 0,
        SOLAR: 0,
        SHIP: 0,
        ROBO: 0,
        ROCKET: 0,
      };

      let totalSessionSamples = 0;
      let totalClampHits = 0;

      for (let i = 0; i < RUNS; i += 1) {
        const run = simulateMarketSeries(SEED_BASE + i, DAYS);
        expect(run.days.length).toBe(DAYS);

        const seenEvents = new Set<string>();
        for (const dayRes of run.days) {
          expect(seenEvents.has(dayRes.eventId)).toBe(false);
          seenEvents.add(dayRes.eventId);
          expect(dayRes.middayBranchId.length).toBeGreaterThan(0);

          const allJumps = [...dayRes.openJumps, ...dayRes.middayJumps, ...dayRes.closeJumps];
          expect(dayRes.openJumps.length).toBe(STOCK_ORDER.length);
          expect(dayRes.middayJumps.length).toBe(STOCK_ORDER.length);
          expect(dayRes.closeJumps.length).toBe(STOCK_ORDER.length);

          for (const jump of allJumps) {
            expect(Number.isInteger(jump.rawDelta)).toBe(true);
            expect(Math.abs(jump.rawDelta) % GAME_CONFIG.priceStep).toBe(0);
            expect(Number.isInteger(jump.newPrice)).toBe(true);
            expect(jump.newPrice % GAME_CONFIG.priceStep).toBe(0);
            expect(jump.newPrice).toBeGreaterThanOrEqual(GAME_CONFIG.minStockPrice);
            expect(jump.newPrice).toBeLessThanOrEqual(GAME_CONFIG.maxStockPrice);

            totalSessionSamples += 1;
            const hitBoundary =
              jump.clamped ||
              jump.newPrice === GAME_CONFIG.minStockPrice ||
              jump.newPrice === GAME_CONFIG.maxStockPrice;
            if (hitBoundary) {
              totalClampHits += 1;
              clampHitsByStock[jump.stockId] += 1;
            }
          }
        }

        for (const stockId of STOCK_ORDER) {
          const finalPrice = run.finalPrices[stockId];
          expect(Number.isInteger(finalPrice)).toBe(true);
          expect(finalPrice % GAME_CONFIG.priceStep).toBe(0);
          expect(finalPrice).toBeGreaterThanOrEqual(GAME_CONFIG.minStockPrice);
          expect(finalPrice).toBeLessThanOrEqual(GAME_CONFIG.maxStockPrice);
          finalPricesByStock[stockId].push(finalPrice);

          if (
            finalPrice === GAME_CONFIG.minStockPrice ||
            finalPrice === GAME_CONFIG.maxStockPrice
          ) {
            finalBoundaryLockByStock[stockId] += 1;
          }
        }
      }

      // 1. 確定性：同種子重跑位元級一致
      expect(simulateMarketSeries(SEED_BASE + 42, DAYS)).toEqual(
        simulateMarketSeries(SEED_BASE + 42, DAYS),
      );

      // 2. 終值標準差階層
      const stdStar1 = (calcStdDev(finalPricesByStock.MILK) + calcStdDev(finalPricesByStock.SOLAR)) / 2;
      const stdStar2 = calcStdDev(finalPricesByStock.SHIP);
      const stdStar3 = (calcStdDev(finalPricesByStock.ROBO) + calcStdDev(finalPricesByStock.ROCKET)) / 2;

      expect(stdStar3).toBeGreaterThan(stdStar2);
      expect(stdStar2).toBeGreaterThan(stdStar1);
      expect(stdStar3 / stdStar1).toBeGreaterThanOrEqual(1.5);

      // 3. [30, 250] 邊界夾擠上限（全體 <= 15%，高星單檔 <= 25%，終局鎖牆 <= 40%）
      const overallClampRate = totalClampHits / totalSessionSamples;
      expect(overallClampRate).toBeLessThanOrEqual(0.15);

      for (const highStar of ['ROBO', 'ROCKET'] as const) {
        const stockClampRate = clampHitsByStock[highStar] / (RUNS * DAYS * GAME_CONFIG.sessionsPerDay);
        expect(stockClampRate).toBeLessThanOrEqual(0.25);
      }

      for (const stockId of STOCK_ORDER) {
        const finalLockRate = finalBoundaryLockByStock[stockId] / RUNS;
        expect(finalLockRate).toBeLessThanOrEqual(0.4);
      }
    },
    30_000,
  );
});
