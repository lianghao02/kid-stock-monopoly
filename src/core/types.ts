/**
 * 小股神新聞交易室核心不可變型別契約（v4，零 DOM 依賴）
 */

export type StockId = 'MILK' | 'SOLAR' | 'SHIP' | 'ROBO' | 'ROCKET';
export type VolatilityStars = 1 | 2 | 3;
export type WeatherType = 'SUNNY' | 'CLOUDY' | 'STORMY';
export type SessionPeriod = 'OPEN' | 'MIDDAY' | 'CLOSE';
export type MarketTone = 'BULL' | 'NEUTRAL' | 'BEAR';
export type ReadingMode = 'MANUAL' | 'AUTO';
export type GameLength = 5 | 10;
export type StoryChainId = 'PORT_REOPENING' | 'ROCKET_ORDER' | 'MILK_TASTING';

export type StoryProgress =
  | { readonly status: 'AVAILABLE' | 'COMPLETE' }
  | { readonly status: 'PENDING'; readonly chainId: StoryChainId; readonly startedDay: number };

export interface MarketRegime {
  readonly firstHalf: MarketTone;
  readonly secondHalf: MarketTone | null;
  readonly currentTone: MarketTone;
}

export interface MarketRegimeOverride {
  readonly firstHalf: MarketTone;
  readonly secondHalf?: MarketTone;
}

export type EventCategory =
  | 'INTERNATIONAL'
  | 'DISASTER'
  | 'MANMADE'
  | 'POLITICS'
  | 'ECONOMY'
  | 'CORPORATE';

export type MiddayBranchKind = 'ESCALATE' | 'REVERSAL' | 'SPILLOVER' | 'BREAKING';

/** 12 組新聞動畫摘要場景代碼（與向量動態小劇場一一對應） */
export type NewsSceneAnim =
  | 'ship-trouble'
  | 'rocket-launch'
  | 'rocket-glitch'
  | 'weather-storm'
  | 'solar-shine'
  | 'milk-boom'
  | 'robo-expo'
  | 'economy-boom'
  | 'economy-tight'
  | 'power-alert'
  | 'policy-split'
  | 'port-expand';

export type SeatIndex = 0 | 1 | 2 | 3;
export type SeatRole = 'HUMAN' | 'BOT_RABBIT' | 'BOT_BEAR' | 'BOT_TURTLE' | 'CLOSED';
export type ActiveRole = Exclude<SeatRole, 'CLOSED'>;
export type BotRole = Exclude<ActiveRole, 'HUMAN'>;

export interface RngState {
  readonly seed: number;
  readonly state: number;
  readonly calls: number;
}

export interface WeightedItem<T> {
  readonly value: T;
  readonly weight: number;
}

export type WeatherDeltaTable = Readonly<
  Record<VolatilityStars, Readonly<Record<WeatherType, readonly WeightedItem<number>[]>>>
>;

export interface StockDefinition {
  readonly id: StockId;
  readonly name: string;
  readonly sector: string;
  readonly iconId: string;
  readonly emoji: string;
  readonly stars: VolatilityStars;
  readonly initialPrice: number;
  readonly minPrice: number;
  readonly maxPrice: number;
  readonly dividendPerShare: number;
  readonly educationTag: string;
}

export interface IntradayPrices {
  readonly open: number;
  readonly midday: number | null;
  readonly close: number | null;
}

export interface StockRuntime {
  readonly id: StockId;
  /** 目前成交價（30～250 且為 10 的倍數） */
  readonly price: number;
  /** 前一日收盤價（第 1 天為初始價） */
  readonly dayStartPrice: number;
  /** 本拍漲跌（OPEN / MIDDAY / CLOSE 單拍價差） */
  readonly lastDelta: number;
  /** 今日累計漲跌（price - dayStartPrice） */
  readonly dayDelta: number;
  /** 當前生效之新聞氣象 */
  readonly currentWeather: WeatherType;
  /** 當日三拍價格軌跡 */
  readonly intraday: IntradayPrices;
  /** 全程每拍價格序列（初始價 + 每拍結算後價格，供盤中／多日走勢圖繪製） */
  readonly priceHistory: readonly number[];
  /** 每日收盤價序列（索引 0 為初始價，隨後為第 1～10 天收盤價） */
  readonly dailyCloseHistory: readonly number[];
}

export type StockMap = Readonly<Record<StockId, StockRuntime>>;
export type HoldingsMap = Readonly<Record<StockId, number>>;
export type AvgCostMap = Readonly<Record<StockId, number>>;

export interface MiddayFollowup {
  readonly id: string;
  readonly kind: MiddayBranchKind;
  readonly headline: string;
  readonly summary: string;
  readonly weight: number;
  readonly weatherByStock: Readonly<Record<StockId, WeatherType>>;
}

export type AnchorId = 'owl' | 'fox' | 'penguin' | 'shiba';

export interface CatchphraseUseRecord {
  readonly id: string;
  readonly day: number;
}

/** 過程動態文案去重與互動額度紀錄（選填落盤，100% 相容 v3 存檔，不觸碰主 RNG） */
export interface FlavorHistoryState {
  readonly flavorSeed: number;
  readonly recentBotLineIds: readonly string[];
  readonly recentMarketLineIds: readonly string[];
  readonly recentCloseLineIds: readonly string[];
  /** 最近使用之主播口癖紀錄，確保同一句口癖隔至少兩天 */
  readonly recentCatchphrases: readonly CatchphraseUseRecord[];
  /** 記錄每位主播最後一次講口癖的天數，確保每人每天最多一次 */
  readonly anchorUsedDay: Readonly<Partial<Record<AnchorId, number>>>;
  /** 本局已使用的「點名真人＋電腦互虧」共用額度次數 */
  readonly banterUsedTotal: number;
  /** 最後一次觸發點名／互虧的天數（每天最多 1 則） */
  readonly banterLastDay: number;
  /** 最後一次觸發點名／互虧的線性交易時段序號（確保相鄰時段不連發） */
  readonly banterLastSessionOrdinal: number;
  /** 本局已被點名過的真人玩家 ID（每位真人每局最多 1 次） */
  readonly namedHumanIds: readonly string[];
  /** 本局已互虧過的電腦配對鍵（每對電腦每局最多 1 次） */
  readonly banterBotPairs: readonly string[];
}

export type BotActionKind = 'BUY' | 'SELL' | 'MIXED' | 'WAIT';

/** 本交易時段已行動電腦之公開動作摘要（供電腦之間互虧使用，不含現金／排名） */
export interface SessionBotActionBrief {
  readonly playerId: string;
  readonly role: ActiveRole;
  readonly name: string;
  readonly actionKind: BotActionKind;
  readonly primaryStockId?: StockId;
  readonly primaryQty?: number;
}

export interface MarketEvent {
  readonly id: string;
  readonly storyChainId?: StoryChainId;
  readonly category: EventCategory;
  /** 依全天期望與劇情定性之盤勢傾向（供底層 5 天盤勢段抽選，畫面不直接暴露術語） */
  readonly marketTone: MarketTone;
  readonly headline: string;
  readonly summary: string;
  /** 穩定主播角色 ID（對應頭像 SVG 與口癖；選填以相容既有 v3 殘局快照） */
  readonly anchorId?: AnchorId;
  readonly anchorAnimal: string;
  readonly openWeatherByStock: Readonly<Record<StockId, WeatherType>>;
  readonly middayBranches: readonly MiddayFollowup[];
  /** 收盤尾盤消化偏向（未指定之標的預設依盤中氣象收斂或震盪） */
  readonly closeBiasByStock?: Readonly<Partial<Record<StockId, WeatherType>>>;
}

export interface NewsFeedItem {
  readonly id: string;
  readonly day: number;
  readonly period: SessionPeriod;
  readonly category: EventCategory;
  readonly branchKind?: MiddayBranchKind;
  readonly headline: string;
  readonly summary: string;
  readonly anchorId?: AnchorId;
  readonly anchorAnimal: string;
  readonly affectedStocks: readonly StockId[];
}

export interface SeatConfig {
  readonly seatIndex: SeatIndex;
  readonly role: SeatRole;
  readonly name: string;
  readonly avatarId: string;
}

export interface PlayerStats {
  /** 歷史最高總資產 */
  readonly peakAssets: number;
  /** 歷史最低總資產 */
  readonly minAssets: number;
  /** 最大回撤百分比（0～100，小數 1 位） */
  readonly maxDrawdownPct: number;
  /** 於開盤／盤中個人回合結束定案瞬間 cash < 200 之拍數（上限 20 拍） */
  readonly lowCashSessions: number;
  /** 以低於平均買進成本停損賣出之次數 */
  readonly lossSellCount: number;
  /** 累計成交筆數 */
  readonly totalTrades: number;
  /** 第 4、8 天（或快局第 3 天）收盤配息總額 */
  readonly totalDividends: number;
  /** 撲滿存錢小利息累計（與股票股息分開記錄，相容既有存檔缺欄視為 0） */
  readonly totalInterest?: number;
  /** 生活「想要卡」獲得之快樂貼紙數（不影響資產排名，供賽後討論） */
  readonly happyBadges?: number;
  /** 生活「需要卡」用緊急預備金順利過關次數 */
  readonly emergencyCovered?: number;
  /** 生活「需要卡」遇現金不足（預備金亮紅燈）次數 */
  readonly emergencyShortfalls?: number;
  /** 收盤總資產低於初始資金 70%（< 700 元）之重挫天數（上限 10 天） */
  readonly distressedDays: number;
}

export interface PlayerState {
  readonly id: string;
  readonly seatIndex: SeatIndex;
  readonly name: string;
  readonly role: ActiveRole;
  readonly avatarId: string;
  readonly cash: number;
  readonly holdings: HoldingsMap;
  /** 各檔目前持股之加權平均買進成本（未持有時為 0） */
  readonly avgCostByStock: AvgCostMap;
  readonly stats: PlayerStats;
}

export interface SessionJumpRecord {
  readonly stockId: StockId;
  readonly period: SessionPeriod;
  readonly weather: WeatherType;
  readonly oldPrice: number;
  readonly rawDelta: number;
  readonly newPrice: number;
  readonly clamped: boolean;
}

export interface StockExDividendRecord {
  readonly stockId: StockId;
  readonly scheduledPerShare: number;
  readonly actualPerShare: number;
  readonly priceBefore: number;
  readonly priceAfter: number;
  readonly cappedByFloor: boolean;
}

export interface DividendPayoutRecord {
  readonly playerId: string;
  readonly day: number;
  readonly byStock: Readonly<
    Record<
      StockId,
      {
        readonly shares: number;
        readonly scheduledPerShare: number;
        readonly perShare: number;
        readonly amount: number;
        readonly cappedByFloor: boolean;
      }
    >
  >;
  readonly totalAmount: number;
}

export interface PiggyInterestRecord {
  readonly playerId: string;
  readonly day: number;
  readonly cashBefore: number;
  readonly amount: number;
}

export interface StockSplitRecord {
  readonly stockId: StockId;
  readonly day: number;
  readonly period: SessionPeriod;
  readonly priceBeforeSplit: number;
  readonly priceAfterSplit: number;
  readonly affectedPlayerIds: readonly string[];
}

export type LifeCardKind = 'WANT' | 'NEED';

export interface LifeCardDefinition {
  readonly id: string;
  readonly kind: LifeCardKind;
  readonly title: string;
  readonly description: string;
  readonly cost: number;
  readonly buyLabel: string;
  readonly skipLabel: string;
  readonly badgeText: string;
}

export interface LifeCardOutcome {
  readonly playerId: string;
  readonly cardId: string;
  readonly kind: LifeCardKind;
  readonly chosen: 'BUY' | 'SKIP' | 'COVERED' | 'SHORTFALL';
  readonly amountSpent: number;
}

export interface PendingLifeCardState {
  readonly day: number;
  readonly card: LifeCardDefinition;
  readonly pendingPlayerIndex: number;
  readonly outcomes: readonly LifeCardOutcome[];
}

export interface BotTradeIntent {
  readonly stockId: StockId;
  readonly deltaShares: number;
  readonly reason?: string;
}

export interface BotDecision {
  readonly trades: readonly BotTradeIntent[];
  readonly summaryLines: readonly string[];
}

export interface DaySummary {
  readonly day: number;
  readonly eventId: string;
  readonly eventCategory: EventCategory;
  readonly middayBranchId: string | null;
  readonly middayBranchKind: MiddayBranchKind | null;
  readonly openJumps: readonly SessionJumpRecord[];
  readonly middayJumps: readonly SessionJumpRecord[];
  readonly closeJumps: readonly SessionJumpRecord[];
  readonly exDividends: readonly StockExDividendRecord[];
  readonly dividends: readonly DividendPayoutRecord[];
  readonly piggyInterests?: readonly PiggyInterestRecord[];
  readonly stockSplits?: readonly StockSplitRecord[];
  readonly netWorthByPlayer: Readonly<Record<string, number>>;
}

export interface PlayerRanking {
  readonly playerId: string;
  readonly rank: number;
  readonly isTied: boolean;
  readonly totalAssets: number;
  /** 總報酬率百分比（小數 1 位，例如 +24.5 或 -28.0） */
  readonly returnRatePct: number;
  /** 總損益金額（totalAssets - initialCash） */
  readonly profitAmount: number;
  readonly cash: number;
  readonly stockValue: number;
  readonly maxDrawdownPct: number;
  readonly isLoss: boolean;
  /** 報酬率 <= -25% 嚴重虧損／爆倉標記 */
  readonly isSevereLoss: boolean;
}

/** 精簡 8 狀態嚴格有限狀態機 */
export type GamePhase =
  | 'SETUP'
  | 'OPEN_NEWS'
  | 'HANDOFF_MASK'
  | 'PLAYER_TRADING'
  | 'BOT_TRADING'
  | 'MIDDAY_NEWS'
  | 'CLOSE_SETTLE'
  | 'GAME_OVER';

export interface TurnTransient {
  readonly lastSessionJumps: readonly SessionJumpRecord[];
  readonly openJumpsForDay: readonly SessionJumpRecord[];
  readonly middayJumpsForDay: readonly SessionJumpRecord[];
  readonly lastExDividends: readonly StockExDividendRecord[];
  readonly lastDividends: readonly DividendPayoutRecord[];
  /** 當日收盤撲滿存錢小利息紀錄（選填，相容既有 v4 存檔） */
  readonly lastPiggyInterests?: readonly PiggyInterestRecord[];
  /** 本拍漲破 $250 觸發拆股（1 張變 2 張）紀錄（選填，相容既有 v4 存檔） */
  readonly lastStockSplits?: readonly StockSplitRecord[];
  /** 本日待處理之輕量生活消費小卡（想要／需要，選填） */
  readonly pendingLifeCard?: PendingLifeCardState | null;
  /** 本日剛結算完畢的生活消費卡紀錄（供收盤或開盤顯示回饋） */
  readonly lastLifeCardOutcomes?: readonly LifeCardOutcome[];
  readonly botSummaryLines: readonly string[];
  /** 冪等守衛：電腦當拍交易是否已原子落盤提交 */
  readonly botCommitted: boolean;
  readonly closeHeadline: string | null;
  readonly closeSummary: string | null;
  /** 開盤／盤中即時驚嘆句（選填，相容 v3 舊存檔） */
  readonly marketFlavorLine?: string | null;
  /** 當拍電腦俏皮話／互動口白（選填，相容 v3 舊存檔） */
  readonly botFlavorLine?: string | null;
  /** 當拍電腦過場時長（毫秒，一般 1000 / 俏皮話 1500；進度條與計時器共用） */
  readonly botTurnDurationMs?: number;
  /** 本交易時段是否已有電腦講過俏皮話（每拍最多 1 隻） */
  readonly sessionQuipUsed?: boolean;
  /** 本交易時段已完成行動的電腦公開摘要（供電腦互虧用） */
  readonly sessionBotActions?: readonly SessionBotActionBrief[];
  /** 剛交棒的真人玩家 ID 與名稱（僅供公開交接友善點名） */
  readonly prevHumanTurnId?: string | null;
  readonly prevHumanTurnName?: string | null;
}

export interface GameState {
  readonly schemaVersion: 4;
  readonly gameId: string;
  readonly phase: GamePhase;
  /** 單調遞增序號，封鎖連點與過期事件 */
  readonly actionSeq: number;
  readonly day: number;
  readonly maxDays: GameLength;
  readonly period: SessionPeriod;
  /** 每 5 天一段之底層市場氛圍（第 1～5 天 / 第 6～10 天），驅動新聞權重抽選 */
  readonly marketRegime: MarketRegime;
  readonly rng: RngState;
  readonly players: readonly PlayerState[];
  readonly activePlayerIndex: number;
  readonly stocks: StockMap;
  readonly currentEvent: MarketEvent | null;
  readonly currentMidday: MiddayFollowup | null;
  readonly usedEventIds: readonly string[];
  /** 本局已播過之獨立盤中突發插播 ID（選填，維持舊 v3/v4 存檔相容） */
  readonly usedBreakingIds?: readonly string[];
  /** 舊 v3 殘局不啟用事件鏈，保留原盤勢與抽選規則。 */
  readonly story: StoryProgress | null;
  /** 當日開盤 → 盤中 → 收盤白話文字新聞時間軸 */
  readonly newsFeed: readonly NewsFeedItem[];
  readonly turnTransient: TurnTransient;
  readonly daySummaries: readonly DaySummary[];
  readonly finalRankings: readonly PlayerRanking[] | null;
  /** 過程動態文案去重與互動額度紀錄（選填，相容 v3 舊存檔） */
  readonly flavorState?: FlavorHistoryState;
}

export type TurnAction =
  | {
      readonly type: 'START_GAME';
      readonly seats: readonly SeatConfig[];
      readonly seed?: number;
      readonly maxDays?: GameLength;
    }
  | { readonly type: 'CONFIRM_OPEN_NEWS'; readonly expectedSeq: number }
  | { readonly type: 'DISMISS_HANDOFF'; readonly expectedSeq: number }
  | {
      readonly type: 'TRADE_COMMIT';
      readonly stockId: StockId;
      readonly deltaShares: number;
      readonly expectedSeq: number;
    }
  | { readonly type: 'END_PLAYER_TURN'; readonly expectedSeq: number }
  | { readonly type: 'FINISH_BOT_TURN'; readonly expectedSeq: number }
  | { readonly type: 'CONFIRM_MIDDAY_NEWS'; readonly expectedSeq: number }
  | { readonly type: 'CONFIRM_CLOSE_SETTLE'; readonly expectedSeq: number }
  | {
      readonly type: 'RESOLVE_LIFE_CARD';
      readonly choice: 'BUY' | 'SKIP' | 'ACKNOWLEDGE';
      readonly expectedSeq: number;
    }
  | { readonly type: 'RESET_TO_SETUP' };

export type SfxEvent =
  | 'CLICK'
  | 'NEWS'
  | 'BUY'
  | 'SELL'
  | 'MARKET_UP'
  | 'MARKET_DOWN'
  | 'DIVIDEND'
  | 'SPLIT'
  | 'LIFE_CARD'
  | 'HAPPY'
  | 'WARNING'
  | 'VICTORY';

export type UiEffect =
  | { readonly type: 'CLOSE_TRADE_MODAL' }
  | { readonly type: 'PLAY_SFX'; readonly sfx: SfxEvent }
  | { readonly type: 'PERSIST_STATE' }
  | { readonly type: 'CLEAR_SAVE' };

export type RejectReason =
  | 'INVALID_PHASE'
  | 'STALE_SEQ'
  | 'INVALID_SEATS'
  | 'INVALID_GAME_LENGTH'
  | 'TRADING_CLOSED'
  | 'INVALID_DELTA'
  | 'INSUFFICIENT_CASH'
  | 'HOLDING_LIMIT_EXCEEDED'
  | 'INSUFFICIENT_SHARES'
  | 'NOT_HUMAN_TURN';

export type TransitionResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly effects: readonly UiEffect[];
    }
  | {
      readonly ok: false;
      readonly reason: RejectReason;
      readonly state: GameState;
      readonly effects: readonly [];
    };

export interface PersistedEnvelope {
  readonly schemaVersion: 4;
  readonly savedAt: string;
  readonly checksum: string;
  readonly state: GameState;
}

export interface UserPreferences {
  readonly muted: boolean;
  /** 獨立背景音樂靜音開關（選填以相容既有 prefs:v3，預設 false 開啟） */
  readonly bgmMuted?: boolean;
  /** 獨立新聞語音播報靜音開關（選填以相容既有 prefs:v3，預設 false 開啟） */
  readonly voiceMuted?: boolean;
  /** 閱讀翻頁模式：預設 MANUAL（手動確認），可切換 AUTO（自動倒數） */
  readonly readingMode: ReadingMode;
  readonly lastSeats?: readonly SeatConfig[];
}
