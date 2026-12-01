import type { RngState, WeightedItem } from './types.ts';

/**
 * 純值式 Mulberry32 PRNG（無閉包、可完整 JSON 序列化、跨環境位元一致）
 * 全專案嚴禁使用 Math.random()，所有隨機抽樣一律走本模組。
 */

const UINT32_RANGE = 0x100000000; // 2^32

/** 以 32-bit 無號整數種子建立初始 PRNG 狀態 */
export function createRng(seed: number): RngState {
  const normalized = seed >>> 0;
  return {
    seed: normalized,
    state: normalized,
    calls: 0,
  };
}

/** 產生下一個 [0, 2^32 - 1] 無號 32-bit 整數與新狀態 */
export function nextUint32(rng: RngState): readonly [number, RngState] {
  const nextState = (rng.state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = (t ^ (t >>> 14)) >>> 0;
  return [
    value,
    {
      seed: rng.seed,
      state: nextState,
      calls: rng.calls + 1,
    },
  ];
}

/** 產生 [0, 1) 浮點數與新狀態 */
export function nextFloat(rng: RngState): readonly [number, RngState] {
  const [value, nextRng] = nextUint32(rng);
  return [value / UINT32_RANGE, nextRng];
}

/** 產生閉區間 [min, max] 均勻整數與新狀態 */
export function nextInt(rng: RngState, min: number, max: number): readonly [number, RngState] {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
    throw new RangeError(`nextInt 參數不合法：min=${min}, max=${max}`);
  }
  if (min === max) {
    return [min, rng];
  }
  const [value, nextRng] = nextUint32(rng);
  const span = max - min + 1;
  const result = min + Math.floor((value / UINT32_RANGE) * span);
  return [result, nextRng];
}

/** 依正整數／正實數權重池單層抽樣，回傳命中值與新狀態 */
export function pickWeighted<T>(
  rng: RngState,
  items: readonly WeightedItem<T>[],
): readonly [T, RngState] {
  if (items.length === 0) {
    throw new RangeError('pickWeighted 不可傳入空權重池');
  }
  let totalWeight = 0;
  for (const item of items) {
    if (!(item.weight > 0) || !Number.isFinite(item.weight)) {
      throw new RangeError(`pickWeighted 權重必須為正有限數：${item.weight}`);
    }
    totalWeight += item.weight;
  }

  const [raw, nextRng] = nextUint32(rng);
  const target = (raw / UINT32_RANGE) * totalWeight;
  let cumulative = 0;
  for (const item of items) {
    cumulative += item.weight;
    if (target < cumulative) {
      return [item.value, nextRng];
    }
  }
  // 浮點邊界保底回傳最後一項
  const last = items[items.length - 1]!;
  return [last.value, nextRng];
}

/** 等機率從非空陣列抽出 1 個元素 */
export function pickOne<T>(rng: RngState, items: readonly T[]): readonly [T, RngState] {
  if (items.length === 0) {
    throw new RangeError('pickOne 不可傳入空陣列');
  }
  const [index, nextRng] = nextInt(rng, 0, items.length - 1);
  return [items[index]!, nextRng];
}

/** 純函式 Fisher-Yates 洗牌，回傳全新陣列與新狀態 */
export function shuffle<T>(rng: RngState, items: readonly T[]): readonly [readonly T[], RngState] {
  const copy = [...items];
  let currentRng = rng;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const [j, nextRng] = nextInt(currentRng, 0, i);
    currentRng = nextRng;
    const temp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = temp;
  }
  return [copy, currentRng];
}
