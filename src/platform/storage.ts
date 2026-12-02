import {
  GAME_CONFIG,
  getTradingSessionCount,
  isGameLength,
  PHASE_TIMINGS_MS,
  STOCK_ORDER,
} from '../core/config.ts';
import { createInitialFlavorState, resolveAnchorId } from '../core/flavorCopy.ts';
import { isStoryChainId, MARKET_STORIES } from '../core/storyEvents.ts';
import type {
  GamePhase,
  GameState,
  MarketTone,
  PersistedEnvelope,
  ReadingMode,
  SessionPeriod,
  UserPreferences,
  WeatherType,
} from '../core/types.ts';

/** 與 Web Storage API 相容之最小介面（便於 Node/Vitest 注入模擬測試） */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type SaveResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: 'UNAVAILABLE' | 'QUOTA_OR_WRITE_ERROR' | 'SETUP_NOT_PERSISTED';
    };

export type LoadResult =
  | { readonly status: 'OK'; readonly envelope: PersistedEnvelope }
  | { readonly status: 'EMPTY' }
  | { readonly status: 'CORRUPT'; readonly reason: string; readonly backedUp: boolean };

const VALID_PHASES: ReadonlySet<string> = new Set<GamePhase>([
  'SETUP',
  'OPEN_NEWS',
  'HANDOFF_MASK',
  'PLAYER_TRADING',
  'BOT_TRADING',
  'MIDDAY_NEWS',
  'CLOSE_SETTLE',
  'GAME_OVER',
]);

const VALID_PERIODS: ReadonlySet<string> = new Set<SessionPeriod>(['OPEN', 'MIDDAY', 'CLOSE']);
const VALID_WEATHERS: ReadonlySet<string> = new Set<WeatherType>(['SUNNY', 'CLOUDY', 'STORMY']);
const VALID_TONES: ReadonlySet<string> = new Set<MarketTone>(['BULL', 'NEUTRAL', 'BEAR']);
const VALID_READING_MODES: ReadonlySet<string> = new Set<ReadingMode>(['MANUAL', 'AUTO']);
const VALID_ACTIVE_ROLES: ReadonlySet<string> = new Set([
  'HUMAN',
  'BOT_RABBIT',
  'BOT_BEAR',
  'BOT_TURTLE',
]);

function getDefaultStorage(): StorageLike | null {
  try {
    if (
      typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isValidStockPrice(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= GAME_CONFIG.minStockPrice &&
    value <= GAME_CONFIG.maxStockPrice &&
    Math.abs(value) % GAME_CONFIG.priceStep === 0
  );
}

/** 計算 32-bit FNV-1a 雜湊（8 碼小寫十六進位）供殘局完整性驗證 */
export function computeFnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

type LegacyV3GameState = Omit<GameState, 'schemaVersion' | 'maxDays' | 'story'> & {
  readonly schemaVersion: 3;
  readonly maxDays: 10;
};

export function isValidGameState(value: unknown): value is GameState {
  return hasValidGameState(value, GAME_CONFIG.schemaVersion);
}

/** v3 和 v4 共用的殘局檢核，依版本收窄局長與事件鏈欄位。 */
function hasValidGameState(value: unknown, schemaVersion: 3 | 4): value is GameState | LegacyV3GameState {
  if (!isRecord(value)) return false;
  if (value.schemaVersion !== schemaVersion) return false;
  if (typeof value.gameId !== 'string' || value.gameId.length === 0) return false;
  if (typeof value.phase !== 'string' || !VALID_PHASES.has(value.phase)) return false;
  if (!isNonNegativeInt(value.actionSeq)) return false;
  if (
    typeof value.day !== 'number' ||
    !Number.isInteger(value.day) ||
    value.day < 1 ||
    !isGameLength(value.maxDays) ||
    value.day > value.maxDays
  ) {
    return false;
  }
  if (schemaVersion === 3 && value.maxDays !== 10) return false;
  if (typeof value.period !== 'string' || !VALID_PERIODS.has(value.period)) return false;

  // 驗證 5 天盤勢段設定
  if (!isRecord(value.marketRegime)) return false;
  if (
    typeof value.marketRegime.firstHalf !== 'string' ||
    !VALID_TONES.has(value.marketRegime.firstHalf) ||
    typeof value.marketRegime.currentTone !== 'string' ||
    !VALID_TONES.has(value.marketRegime.currentTone)
  ) {
    return false;
  }
  const { firstHalf, secondHalf, currentTone } = value.marketRegime;
  if (value.maxDays === 5 ? secondHalf !== null : typeof secondHalf !== 'string' || !VALID_TONES.has(secondHalf)) {
    return false;
  }
  if (currentTone !== (value.day <= 5 ? firstHalf : secondHalf)) return false;

  if (schemaVersion === 4 && value.story !== null) {
    const story = value.story;
    if (!isRecord(story)) return false;
    if (story.status === 'PENDING') {
      if (
        !isStoryChainId(story.chainId) ||
        story.startedDay !== value.day ||
        value.day >= value.maxDays ||
        value.period === 'OPEN'
      ) return false;
      const definition = MARKET_STORIES[story.chainId];
      if (
        !isRecord(value.currentEvent) || value.currentEvent.id !== definition.triggerEventId ||
        !isRecord(value.currentMidday) || value.currentMidday.id !== definition.triggerBranchId
      ) return false;
    } else if (story.status !== 'AVAILABLE' && story.status !== 'COMPLETE') {
      return false;
    }
  }

  // 驗證 PRNG 狀態
  if (!isRecord(value.rng)) return false;
  if (
    !isNonNegativeInt(value.rng.seed) ||
    !isNonNegativeInt(value.rng.state) ||
    !isNonNegativeInt(value.rng.calls)
  ) {
    return false;
  }

  // 驗證玩家清單
  if (!Array.isArray(value.players)) return false;
  if (value.phase !== 'SETUP' && (value.players.length < 1 || value.players.length > 4)) {
    return false;
  }
  if (value.players.length > 4) return false;

  for (const player of value.players) {
    if (!isRecord(player)) return false;
    if (typeof player.id !== 'string' || player.id.length === 0) return false;
    if (
      typeof player.seatIndex !== 'number' ||
      !Number.isInteger(player.seatIndex) ||
      player.seatIndex < 0 ||
      player.seatIndex > 3
    ) {
      return false;
    }
    if (typeof player.name !== 'string' || typeof player.avatarId !== 'string') return false;
    if (typeof player.role !== 'string' || !VALID_ACTIVE_ROLES.has(player.role)) return false;
    if (!isNonNegativeInt(player.cash) || Math.abs(player.cash) % GAME_CONFIG.priceStep !== 0) {
      return false;
    }

    if (!isRecord(player.holdings) || !isRecord(player.avgCostByStock)) return false;
    for (const stockId of STOCK_ORDER) {
      const shares = player.holdings[stockId];
      if (!isNonNegativeInt(shares) || shares > GAME_CONFIG.maxSplitSharesPerStock) {
        return false;
      }
      const avgCost = player.avgCostByStock[stockId];
      if (typeof avgCost !== 'number' || !Number.isFinite(avgCost) || avgCost < 0) {
        return false;
      }
    }

    if (!isRecord(player.stats)) return false;
    const stats = player.stats;
    if (
      !isNonNegativeInt(stats.peakAssets) ||
      !isNonNegativeInt(stats.minAssets) ||
      typeof stats.maxDrawdownPct !== 'number' ||
      !Number.isFinite(stats.maxDrawdownPct) ||
      stats.maxDrawdownPct < 0 ||
      stats.maxDrawdownPct > 100 ||
      !isNonNegativeInt(stats.lowCashSessions) ||
      stats.lowCashSessions > getTradingSessionCount(value.maxDays) ||
      !isNonNegativeInt(stats.lossSellCount) ||
      !isNonNegativeInt(stats.totalTrades) ||
      !isNonNegativeInt(stats.totalDividends) ||
      (stats.totalInterest !== undefined && !isNonNegativeInt(stats.totalInterest)) ||
      (stats.happyBadges !== undefined && !isNonNegativeInt(stats.happyBadges)) ||
      (stats.emergencyCovered !== undefined && !isNonNegativeInt(stats.emergencyCovered)) ||
      (stats.emergencyShortfalls !== undefined && !isNonNegativeInt(stats.emergencyShortfalls)) ||
      !isNonNegativeInt(stats.distressedDays) ||
      stats.distressedDays > value.maxDays
    ) {
      return false;
    }
  }

  if (
    !isNonNegativeInt(value.activePlayerIndex) ||
    (value.players.length > 0 && value.activePlayerIndex >= value.players.length)
  ) {
    return false;
  }

  // 驗證 5 檔股票執行期資料
  if (!isRecord(value.stocks)) return false;
  for (const stockId of STOCK_ORDER) {
    const stock = value.stocks[stockId];
    if (!isRecord(stock)) return false;
    if (stock.id !== stockId) return false;
    if (!isValidStockPrice(stock.price) || !isValidStockPrice(stock.dayStartPrice)) {
      return false;
    }
    if (
      typeof stock.lastDelta !== 'number' ||
      !Number.isInteger(stock.lastDelta) ||
      Math.abs(stock.lastDelta) % GAME_CONFIG.priceStep !== 0
    ) {
      return false;
    }
    if (
      typeof stock.dayDelta !== 'number' ||
      !Number.isInteger(stock.dayDelta) ||
      Math.abs(stock.dayDelta) % GAME_CONFIG.priceStep !== 0
    ) {
      return false;
    }
    if (typeof stock.currentWeather !== 'string' || !VALID_WEATHERS.has(stock.currentWeather)) {
      return false;
    }
    if (!isRecord(stock.intraday) || !isValidStockPrice(stock.intraday.open)) {
      return false;
    }
    if (stock.intraday.midday !== null && !isValidStockPrice(stock.intraday.midday)) {
      return false;
    }
    if (stock.intraday.close !== null && !isValidStockPrice(stock.intraday.close)) {
      return false;
    }
    if (!Array.isArray(stock.priceHistory) || stock.priceHistory.length === 0) return false;
    if (!Array.isArray(stock.dailyCloseHistory) || stock.dailyCloseHistory.length === 0) {
      return false;
    }
  }

  // 驗證暫態結構與冪等旗標
  if (!isRecord(value.turnTransient)) return false;
  const tt = value.turnTransient;
  if (
    typeof tt.botCommitted !== 'boolean' ||
    !Array.isArray(tt.lastSessionJumps) ||
    !Array.isArray(tt.openJumpsForDay) ||
    !Array.isArray(tt.middayJumpsForDay) ||
    !Array.isArray(tt.lastExDividends) ||
    !Array.isArray(tt.lastDividends) ||
    !Array.isArray(tt.botSummaryLines)
  ) {
    return false;
  }

  if (
    !Array.isArray(value.usedEventIds) ||
    !Array.isArray(value.newsFeed) ||
    !value.newsFeed.every(isRecord) ||
    !Array.isArray(value.daySummaries) ||
    value.daySummaries.length > value.maxDays
  ) {
    return false;
  }
  if (value.phase !== 'SETUP' && !isRecord(value.currentEvent)) return false;
  if (value.phase === 'GAME_OVER' && (value.day !== value.maxDays || value.daySummaries.length !== value.maxDays)) {
    return false;
  }

  // 驗證選填的 flavorState（若為舊 v3 存檔缺此欄位，允許通過並於載入後補預設值）
  if (value.flavorState !== undefined) {
    if (!isRecord(value.flavorState)) return false;
    const fs = value.flavorState;
    if (
      typeof fs.flavorSeed !== 'number' ||
      !Number.isFinite(fs.flavorSeed) ||
      !Array.isArray(fs.recentBotLineIds) ||
      !Array.isArray(fs.recentMarketLineIds) ||
      !Array.isArray(fs.recentCloseLineIds) ||
      !Array.isArray(fs.recentCatchphrases) ||
      !isRecord(fs.anchorUsedDay) ||
      !isNonNegativeInt(fs.banterUsedTotal) ||
      !isNonNegativeInt(fs.banterLastDay) ||
      typeof fs.banterLastSessionOrdinal !== 'number' ||
      !Array.isArray(fs.namedHumanIds) ||
      !Array.isArray(fs.banterBotPairs)
    ) {
      return false;
    }
  }

  return true;
}

/** 舊 v3 存檔通過原樣 checksum 驗證後，補齊選填動態文案預設值與穩定主播 ID */
function migrateV3State(state: LegacyV3GameState): GameState {
  const normalizedEvent = state.currentEvent
    ? {
        ...state.currentEvent,
        anchorId: resolveAnchorId(state.currentEvent.anchorId, state.currentEvent.anchorAnimal),
      }
    : null;

  const normalizedFeed = state.newsFeed.map((item) => ({
    ...item,
    anchorId: resolveAnchorId(item.anchorId, item.anchorAnimal),
  }));

  return {
    ...state,
    schemaVersion: GAME_CONFIG.schemaVersion,
    story: null,
    currentEvent: normalizedEvent,
    newsFeed: normalizedFeed,
    turnTransient: {
      ...state.turnTransient,
      marketFlavorLine: state.turnTransient.marketFlavorLine ?? null,
      botFlavorLine: state.turnTransient.botFlavorLine ?? null,
      botTurnDurationMs:
        typeof state.turnTransient.botTurnDurationMs === 'number' &&
        state.turnTransient.botTurnDurationMs > 0
          ? state.turnTransient.botTurnDurationMs
          : PHASE_TIMINGS_MS.botTurnAutoMs,
      sessionQuipUsed: Boolean(state.turnTransient.sessionQuipUsed),
      sessionBotActions: state.turnTransient.sessionBotActions ?? [],
      prevHumanTurnId: state.turnTransient.prevHumanTurnId ?? null,
      prevHumanTurnName: state.turnTransient.prevHumanTurnName ?? null,
    },
    flavorState: state.flavorState ?? createInitialFlavorState(state.rng.seed),
  };
}

function makeEnvelope(state: GameState, savedAt: string): PersistedEnvelope {
  return {
    schemaVersion: GAME_CONFIG.schemaVersion,
    savedAt,
    checksum: computeFnv1aHex(JSON.stringify(state)),
    state,
  };
}

function persistEnvelope(storage: StorageLike, envelope: PersistedEnvelope): void {
  storage.setItem(GAME_CONFIG.storageKey, JSON.stringify(envelope));
  try {
    storage.removeItem(GAME_CONFIG.legacyStorageKey);
  } catch {
    // v4 已寫入成功。舊 key 未移除時仍一律優先讀 v4。
  }
}

/**
 * 同步原子寫入殘局至 localStorage（除 SETUP 外全部遊戲狀態皆允許落盤）
 */
export function saveGameState(
  state: GameState,
  storage: StorageLike | null = getDefaultStorage(),
): SaveResult {
  if (state.phase === 'SETUP') {
    return { ok: false, reason: 'SETUP_NOT_PERSISTED' };
  }
  if (!storage) {
    return { ok: false, reason: 'UNAVAILABLE' };
  }

  try {
    persistEnvelope(storage, makeEnvelope(state, new Date().toISOString()));
    return { ok: true };
  } catch {
    return { ok: false, reason: 'QUOTA_OR_WRITE_ERROR' };
  }
}

function quarantineCorruptSave(storage: StorageLike, key: string, raw: string): boolean {
  try {
    storage.setItem(GAME_CONFIG.corruptBackupKey, raw);
  } catch {
    return false;
  }
  try {
    storage.removeItem(key);
  } catch {
    // 忽略清除失敗，確保不拋例外白屏
  }
  return true;
}

/**
 * 優先載入 v4。只有缺少 v4 時才驗證 v3，成功遷移後才移除舊 key。
 */
export function loadGameState(storage: StorageLike | null = getDefaultStorage()): LoadResult {
  if (!storage) {
    return { status: 'EMPTY' };
  }

  let raw: string | null = null;
  let key: string = GAME_CONFIG.storageKey;
  try {
    raw = storage.getItem(key);
    if (raw === null) {
      key = GAME_CONFIG.legacyStorageKey;
      raw = storage.getItem(key);
    }
  } catch {
    return { status: 'EMPTY' };
  }

  if (raw === null || raw.trim().length === 0) {
    return { status: 'EMPTY' };
  }
  const rejectSave = (reason: string): LoadResult => ({
    status: 'CORRUPT',
    reason,
    backedUp: quarantineCorruptSave(storage, key, raw),
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return rejectSave('INVALID_JSON');
  }

  if (!isRecord(parsed)) {
    return rejectSave('INVALID_ENVELOPE');
  }

  const schemaVersion = key === GAME_CONFIG.legacyStorageKey ? 3 : GAME_CONFIG.schemaVersion;
  if (parsed.schemaVersion !== schemaVersion) {
    return rejectSave('SCHEMA_VERSION_MISMATCH');
  }

  if (typeof parsed.checksum !== 'string' || typeof parsed.savedAt !== 'string') {
    return rejectSave('MISSING_METADATA');
  }

  let serializedState: string;
  try {
    serializedState = JSON.stringify(parsed.state);
  } catch {
    return rejectSave('STATE_SERIALIZE_ERROR');
  }

  if (computeFnv1aHex(serializedState) !== parsed.checksum) {
    return rejectSave('CHECKSUM_MISMATCH');
  }

  if (!hasValidGameState(parsed.state, schemaVersion)) {
    return rejectSave('STATE_INVARIANT_FAILED');
  }

  if (parsed.state.schemaVersion === 3) {
    const envelope = makeEnvelope(migrateV3State(parsed.state), parsed.savedAt);
    try {
      persistEnvelope(storage, envelope);
    } catch {
      // 空間不足仍可續玩，保留原 v3 殘局，交由下一次正常存檔重試。
    }
    return { status: 'OK', envelope };
  }

  return {
    status: 'OK',
    envelope: {
      schemaVersion: GAME_CONFIG.schemaVersion,
      savedAt: parsed.savedAt,
      checksum: parsed.checksum,
      state: parsed.state,
    },
  };
}

/** 清除目前殘局存檔 */
export function clearSavedGame(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(GAME_CONFIG.legacyStorageKey);
    storage.removeItem(GAME_CONFIG.storageKey);
  } catch {
    // 靜默容錯
  }
}

/** 載入使用者偏好設定（靜音開關、閱讀模式與上次席次；預設手動閱讀） */
export function loadUserPreferences(
  storage: StorageLike | null = getDefaultStorage(),
): UserPreferences {
  const defaults: UserPreferences = {
    muted: false,
    bgmMuted: false,
    voiceMuted: false,
    readingMode: 'MANUAL',
  };
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(GAME_CONFIG.prefsKey);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return defaults;
    const muted = typeof parsed.muted === 'boolean' ? parsed.muted : false;
    const bgmMuted = typeof parsed.bgmMuted === 'boolean' ? parsed.bgmMuted : false;
    const voiceMuted = typeof parsed.voiceMuted === 'boolean' ? parsed.voiceMuted : false;
    const readingMode: ReadingMode =
      typeof parsed.readingMode === 'string' && VALID_READING_MODES.has(parsed.readingMode)
        ? (parsed.readingMode as ReadingMode)
        : 'MANUAL';
    const lastSeats = Array.isArray(parsed.lastSeats)
      ? (parsed.lastSeats as UserPreferences['lastSeats'])
      : undefined;
    return lastSeats
      ? { muted, bgmMuted, voiceMuted, readingMode, lastSeats }
      : { muted, bgmMuted, voiceMuted, readingMode };
  } catch {
    return defaults;
  }
}

/** 儲存使用者偏好設定 */
export function saveUserPreferences(
  prefs: UserPreferences,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(GAME_CONFIG.prefsKey, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}
