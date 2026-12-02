import type { EventCategory, GameLength, SeatConfig, StockId } from './types.ts';

/** 顯示與開盤／盤中／收盤固定 PRNG 消耗序 */
export const STOCK_ORDER: readonly StockId[] = [
  'MILK',
  'SOLAR',
  'SHIP',
  'ROBO',
  'ROCKET',
] as const;

export const GAME_CONFIG = {
  schemaVersion: 4 as const,
  maxDays: 10 as const,
  sessionsPerDay: 3 as const,
  initialCash: 1000,
  minStockPrice: 30,
  maxStockPrice: 250,
  priceStep: 10,
  maxSharesPerStock: 10,
  /** 股票漲破 $250 拆股（1 張變 2 張）後允許的單檔持股上限（正常買進仍鎖 10 張） */
  maxSplitSharesPerStock: 40,
  cashYellowThreshold: 200,
  /** 撲滿小利息（發股息日同場結算）：現金滿 200 領 10、滿 600 領 20 封頂 */
  piggyInterestLowThreshold: 200,
  piggyInterestLowAmount: 10,
  piggyInterestHighThreshold: 600,
  piggyInterestHighAmount: 20,
  /** 5 天盤勢段內同向新聞抽選權重（異向維持 1，依 1,000 局模擬校準） */
  regimeMatchWeight: 4,
  /** 盤中獨立突發插播機率（不干擾兩日事件鏈與舊 v3 遷移局） */
  middayBreakingChance: 0.22,
  /** 收盤總資產低於初始資金 70%（< 700 元）計為重挫日 */
  distressedAssetRatio: 0.7,
  /** 總報酬率 <= -25% 判定為嚴重虧損／爆倉 */
  severeLossThresholdPct: -25,
  storageKey: 'stock-kids:save:v4',
  legacyStorageKey: 'stock-kids:save:v3',
  // 偏好資料格式維持相容，沿用原 key。
  prefsKey: 'stock-kids:prefs:v3',
  corruptBackupKey: 'stock-kids:corrupt_backup_v4',
} as const;

const DIVIDEND_DAYS: Readonly<Record<GameLength, readonly number[]>> = {
  5: [3],
  10: [4, 8],
};

export function isGameLength(value: unknown): value is GameLength {
  return value === 5 || value === 10;
}

export function getDividendDays(maxDays: GameLength): readonly number[] {
  return DIVIDEND_DAYS[maxDays];
}

export function getTradingSessionCount(maxDays: GameLength): number {
  return maxDays * (GAME_CONFIG.sessionsPerDay - 1);
}

export interface EventCategoryMeta {
  readonly label: string;
  readonly emoji: string;
  readonly color: string;
  readonly bg: string;
}

/** 六大事件分類中文標籤、圖示與視覺色票 */
export const EVENT_CATEGORY_META: Readonly<Record<EventCategory, EventCategoryMeta>> = {
  INTERNATIONAL: {
    label: '國際',
    emoji: '🌍',
    color: '#1D4ED8',
    bg: '#DBEAFE',
  },
  DISASTER: {
    label: '天災',
    emoji: '🌪️',
    color: '#0F766E',
    bg: '#CCFBF1',
  },
  MANMADE: {
    label: '人禍',
    emoji: '🚧',
    color: '#B45309',
    bg: '#FEF3C7',
  },
  POLITICS: {
    label: '政治',
    emoji: '🏛️',
    color: '#6D28D9',
    bg: '#EDE9FE',
  },
  ECONOMY: {
    label: '經濟',
    emoji: '📊',
    color: '#0369A1',
    bg: '#E0F2FE',
  },
  CORPORATE: {
    label: '公司營運',
    emoji: '🏢',
    color: '#BE123C',
    bg: '#FFE4E6',
  },
} as const;

/** 8 狀態 FSM 過場與防誤觸計時常數（毫秒） */
export const PHASE_TIMINGS_MS = {
  openNewsAutoMs: 2800,
  middayNewsAutoMs: 2600,
  closeSettleAutoMs: 2600,
  handoffAutoMs: 1000,
  botTurnAutoMs: 1000,
  /** 電腦觸發俏皮話或點名時的微調過場時間（每拍最多 1 隻） */
  botQuipAutoMs: 1500,
  /** 過場前 350ms 禁止點擊提前跳過，防連點餘震誤觸 */
  skipUnlockMs: 350,
} as const;

/** 預設 4 席配置（1 真人 + 3 隻代表性電腦策略） */
export const DEFAULT_SEATS: readonly SeatConfig[] = [
  { seatIndex: 0, role: 'HUMAN', name: '小小股神', avatarId: 'fox' },
  { seatIndex: 1, role: 'BOT_RABBIT', name: '衝衝兔', avatarId: 'rabbit' },
  { seatIndex: 2, role: 'BOT_BEAR', name: '平衡熊', avatarId: 'bear' },
  { seatIndex: 3, role: 'BOT_TURTLE', name: '穩穩龜', avatarId: 'turtle' },
] as const;

/** 查詢指定天數是否為該局固定發股息日。 */
export function isDividendDay(day: number, maxDays: GameLength): boolean {
  return getDividendDays(maxDays).includes(day);
}

/** 查詢從目前天數起（含當日）的下一個固定配息日 */
export function getNextDividendDay(day: number, maxDays: GameLength): number | null {
  return getDividendDays(maxDays).find((divDay) => divDay >= day) ?? null;
}
