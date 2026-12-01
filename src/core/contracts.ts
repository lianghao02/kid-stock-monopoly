import type {
  BotDecision,
  BotRole,
  DividendPayoutRecord,
  GameLength,
  GameState,
  MarketEvent,
  MarketRegimeOverride,
  MarketTone,
  MiddayFollowup,
  PlayerRanking,
  PlayerState,
  RejectReason,
  RngState,
  SeatConfig,
  SessionJumpRecord,
  SessionPeriod,
  StockDefinition,
  StockExDividendRecord,
  StockId,
  StockMap,
  TransitionResult,
  TurnAction,
  WeatherDeltaTable,
  WeatherType,
} from './types.ts';

/**
 * 改造 Step 2 並行實作模組公開契約介面（schemaVersion: 2）
 * 各模組實作須精確匯出下列函式與常數簽章，確保四組並行零衝突。
 */

/** src/core/stocks.ts 預期公開契約 */
export interface StocksModuleContract {
  readonly STOCK_DEFINITIONS: Readonly<Record<StockId, StockDefinition>>;
  getStockDefinition(id: StockId): StockDefinition;
  createInitialStocks(): StockMap;
  clampStockPrice(price: number): number;
}

/** src/core/events.ts 預期公開契約 */
export interface EventsModuleContract {
  readonly MARKET_EVENTS: readonly MarketEvent[];
  readonly SESSION_DELTA_POOLS: Readonly<Record<SessionPeriod, WeatherDeltaTable>>;
  drawDailyEvent(
    rng: RngState,
    usedEventIds: readonly string[],
    targetTone?: MarketTone,
    matchWeight?: number,
  ): { readonly event: MarketEvent; readonly rng: RngState };
  drawMiddayFollowup(
    rng: RngState,
    event: MarketEvent,
  ): { readonly followup: MiddayFollowup; readonly rng: RngState };
  resolveCloseWeather(
    event: MarketEvent,
    midday: MiddayFollowup | null,
  ): Readonly<Record<StockId, WeatherType>>;
}

export interface SessionPriceResult {
  readonly stocks: StockMap;
  readonly jumps: readonly SessionJumpRecord[];
  readonly rng: RngState;
}

export interface DividendSettleResult {
  readonly players: readonly PlayerState[];
  readonly stocks: StockMap;
  readonly payouts: readonly DividendPayoutRecord[];
  readonly exDividends: readonly StockExDividendRecord[];
}

export type TradeApplyResult =
  | { readonly ok: true; readonly player: PlayerState; readonly isLossSell: boolean }
  | { readonly ok: false; readonly reason: RejectReason; readonly player: PlayerState };

export interface MarketSimulationDayResult {
  readonly day: number;
  readonly eventId: string;
  readonly middayBranchId: string;
  readonly openJumps: readonly SessionJumpRecord[];
  readonly middayJumps: readonly SessionJumpRecord[];
  readonly closeJumps: readonly SessionJumpRecord[];
  readonly closePrices: Readonly<Record<StockId, number>>;
}

export interface MarketSimulationRun {
  readonly seed: number;
  readonly days: readonly MarketSimulationDayResult[];
  readonly finalPrices: Readonly<Record<StockId, number>>;
}

/** src/core/marketEngine.ts 預期公開契約 */
export interface MarketEngineContract {
  settleSessionPrices(
    stocks: StockMap,
    period: SessionPeriod,
    weatherByStock: Readonly<Record<StockId, WeatherType>>,
    rng: RngState,
  ): SessionPriceResult;
  settleDividends(
    players: readonly PlayerState[],
    stocks: StockMap,
    day: number,
  ): DividendSettleResult;
  applyTradeCommit(
    player: PlayerState,
    stocks: StockMap,
    stockId: StockId,
    deltaShares: number,
  ): TradeApplyResult;
  computePlayerStockValue(player: PlayerState, stocks: StockMap): number;
  computePlayerTotalAssets(player: PlayerState, stocks: StockMap): number;
  computeReturnRatePct(totalAssets: number): number;
  updatePlayerAssetMetrics(
    player: PlayerState,
    stocks: StockMap,
    isCloseOfDay: boolean,
  ): PlayerState;
  computeFinalRankings(players: readonly PlayerState[], stocks: StockMap): readonly PlayerRanking[];
  simulateMarketSeries(
    seed: number,
    days?: number,
    regimeOverride?: MarketRegimeOverride,
    options?: MarketSimulationOptions,
  ): MarketSimulationRun;
}

/** 可插拔 Bot 決策函式（供 Gate B 注入紅隊策略對照測試） */
export type BotPolicyDecider = (state: GameState, playerId: string) => BotDecision;

/** src/core/botPolicies.ts 預期公開契約 */
export interface BotPoliciesContract {
  getBotCashReserve(role: BotRole, day: number, period: SessionPeriod, maxDays?: GameLength): number;
  decideBotTurn(state: GameState, playerId: string): BotDecision;
}

export interface MarketSimulationOptions {
  readonly storiesEnabled?: boolean;
}

export interface HeadlessGameOptions extends MarketSimulationOptions {
  readonly maxDays?: GameLength;
  /** 可選：針對特定 playerId 或 seatIndex 覆寫決策策略（例如注入紅隊／基準對照策略） */
  readonly policyOverrides?: Readonly<Record<string, BotPolicyDecider>>;
  /** 可選：鎖定上下半場盤勢段（供 Gate B 驗證連續偏空／連續偏多／第 6 天轉向） */
  readonly regimeOverride?: MarketRegimeOverride;
}

/** src/core/stateMachine.ts 預期公開契約 */
export interface StateMachineContract {
  createSetupState(seed?: number): GameState;
  transition(state: GameState, action: TurnAction): TransitionResult;
  hydrateState(state: GameState): GameState;
  runGameHeadless(
    seats: readonly SeatConfig[],
    seed: number,
    options?: HeadlessGameOptions,
  ): GameState;
}
