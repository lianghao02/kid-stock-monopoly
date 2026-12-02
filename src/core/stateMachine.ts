import { decideBotTurn } from './botPolicies.ts';
import {
  GAME_CONFIG,
  getTradingSessionCount,
  isDividendDay,
  isGameLength,
  PHASE_TIMINGS_MS,
  STOCK_ORDER,
} from './config.ts';
import type { BotPolicyDecider, HeadlessGameOptions } from './contracts.ts';
import { drawMiddayNews, drawOpeningEvent, resolveCloseWeather } from './events.ts';
import {
  createInitialFlavorState,
  resolveAnchorId,
  selectBotFlavor,
  selectCloseFlavor,
  selectMarketFlavor,
} from './flavorCopy.ts';
import {
  applyLifeCardToPlayer,
  decideBotLifeCardChoice,
  pickLifeCardForDay,
} from './lifeCards.ts';
import {
  applyStockSplitsAfterSession,
  applyTradeCommit,
  computeFinalRankings,
  computePlayerTotalAssets,
  getMarketToneForDay,
  rollMarketRegime,
  settleDividends,
  settlePiggyBankInterest,
  settleSessionPrices,
  updatePlayerAssetMetrics,
} from './marketEngine.ts';
import { createRng } from './rng.ts';
import { createInitialStocks, STOCK_DEFINITIONS } from './stocks.ts';
import type {
  ActiveRole,
  AvgCostMap,
  BotActionKind,
  DaySummary,
  DividendPayoutRecord,
  FlavorHistoryState,
  GameLength,
  GamePhase,
  GameState,
  HoldingsMap,
  MarketRegime,
  MarketRegimeOverride,
  NewsFeedItem,
  PiggyInterestRecord,
  PlayerState,
  PlayerStats,
  RejectReason,
  SeatConfig,
  SessionBotActionBrief,
  StockExDividendRecord,
  StockId,
  StockMap,
  StockSplitRecord,
  TransitionResult,
  TurnAction,
  TurnTransient,
  UiEffect,
  WeatherType,
} from './types.ts';

/**
 * 5／10 天共用的 8 狀態交易流程，零 DOM 依賴。
 */

export const ALLOWED_ACTIONS_BY_PHASE: Readonly<Record<GamePhase, readonly TurnAction['type'][]>> = {
  SETUP: ['START_GAME'],
  OPEN_NEWS: ['CONFIRM_OPEN_NEWS', 'RESET_TO_SETUP'],
  HANDOFF_MASK: ['DISMISS_HANDOFF', 'RESET_TO_SETUP'],
  PLAYER_TRADING: ['TRADE_COMMIT', 'END_PLAYER_TURN', 'RESOLVE_LIFE_CARD', 'RESET_TO_SETUP'],
  BOT_TRADING: ['FINISH_BOT_TURN'],
  MIDDAY_NEWS: ['CONFIRM_MIDDAY_NEWS', 'RESET_TO_SETUP'],
  CLOSE_SETTLE: ['CONFIRM_CLOSE_SETTLE', 'RESET_TO_SETUP'],
  GAME_OVER: ['RESET_TO_SETUP'],
};

const DEFAULT_SEED = 20261130;
function createDefaultRegime(): MarketRegime {
  return {
    firstHalf: 'NEUTRAL',
    secondHalf: 'NEUTRAL',
    currentTone: 'NEUTRAL',
  };
}

function createEmptyHoldings(): HoldingsMap {
  return {
    MILK: 0,
    SOLAR: 0,
    SHIP: 0,
    ROBO: 0,
    ROCKET: 0,
  };
}

function createEmptyAvgCosts(): AvgCostMap {
  return {
    MILK: 0,
    SOLAR: 0,
    SHIP: 0,
    ROBO: 0,
    ROCKET: 0,
  };
}

function createInitialStats(): PlayerStats {
  return {
    peakAssets: GAME_CONFIG.initialCash,
    minAssets: GAME_CONFIG.initialCash,
    maxDrawdownPct: 0,
    lowCashSessions: 0,
    lossSellCount: 0,
    totalTrades: 0,
    totalDividends: 0,
    distressedDays: 0,
  };
}

function createEmptyTransient(): TurnTransient {
  return {
    lastSessionJumps: [],
    openJumpsForDay: [],
    middayJumpsForDay: [],
    lastExDividends: [],
    lastDividends: [],
    lastPiggyInterests: [],
    lastStockSplits: [],
    pendingLifeCard: null,
    lastLifeCardOutcomes: [],
    botSummaryLines: [],
    botCommitted: false,
    closeHeadline: null,
    closeSummary: null,
    marketFlavorLine: null,
    botFlavorLine: null,
    botTurnDurationMs: PHASE_TIMINGS_MS.botTurnAutoMs,
    sessionQuipUsed: false,
    sessionBotActions: [],
    prevHumanTurnId: null,
    prevHumanTurnName: null,
  };
}

function ensureFlavorState(state: GameState): FlavorHistoryState {
  return state.flavorState ?? createInitialFlavorState(state.rng.seed);
}

function reject(state: GameState, reason: RejectReason): TransitionResult {
  return {
    ok: false,
    reason,
    state,
    effects: [],
  };
}

function accept(state: GameState, effects: readonly UiEffect[]): TransitionResult {
  return {
    ok: true,
    state,
    effects,
  };
}

function countHumanPlayers(players: readonly PlayerState[]): number {
  let count = 0;
  for (const p of players) {
    if (p.role === 'HUMAN') {
      count += 1;
    }
  }
  return count;
}

function updatePlayerAt(
  players: readonly PlayerState[],
  index: number,
  updated: PlayerState,
): readonly PlayerState[] {
  return players.map((p, i) => (i === index ? updated : p));
}

function extractAffectedStocks(
  weatherByStock: Readonly<Record<StockId, WeatherType>>,
): readonly StockId[] {
  const affected = STOCK_ORDER.filter((id) => weatherByStock[id] !== 'CLOUDY');
  return affected.length > 0 ? affected : [...STOCK_ORDER];
}

function buildNetWorthMap(
  players: readonly PlayerState[],
  stocks: StockMap,
): Readonly<Record<string, number>> {
  const entries = players.map((p) => [p.id, computePlayerTotalAssets(p, stocks)]);
  return Object.fromEntries(entries) as Readonly<Record<string, number>>;
}

/** 開盤／盤中個人回合結束時，記錄現金低於 200 元的拍數。 */
function applyLowCashSessionCheck(
  player: PlayerState,
  period: GameState['period'],
  maxDays: GameLength,
): PlayerState {
  if (period === 'CLOSE') {
    return player;
  }
  if (player.cash < GAME_CONFIG.cashYellowThreshold) {
    return {
      ...player,
      stats: {
        ...player.stats,
        lowCashSessions: Math.min(
          getTradingSessionCount(maxDays),
          player.stats.lowCashSessions + 1,
        ),
      },
    };
  }
  return player;
}

/** 進入第 targetDay 天開盤（OPEN_NEWS）：依當段 5 天盤勢抽主事件並執行開盤跳價，先算結果立刻落盤 */
function enterOpenNews(baseState: GameState, targetDay: number): TransitionResult {
  const currentTone = getMarketToneForDay(baseState.marketRegime, targetDay);
  const nextRegime: MarketRegime = {
    ...baseState.marketRegime,
    currentTone,
  };
  const drawn = drawOpeningEvent(
    baseState.rng,
    baseState.usedEventIds,
    currentTone,
    targetDay,
    baseState.story,
  );
  const openRes = settleSessionPrices(
    baseState.stocks,
    'OPEN',
    drawn.event.openWeatherByStock,
    drawn.rng,
  );
  const splitRes =
    baseState.story !== null
      ? applyStockSplitsAfterSession(
          baseState.players,
          openRes.stocks,
          openRes.jumps,
          targetDay,
          'OPEN',
        )
      : { players: baseState.players, stocks: openRes.stocks, splits: [] as readonly StockSplitRecord[] };
  const updatedPlayers = splitRes.players.map((p) =>
    updatePlayerAssetMetrics(p, splitRes.stocks, false),
  );

  const anchorId = resolveAnchorId(drawn.event.anchorId, drawn.event.anchorAnimal);
  const marketFlavor = selectMarketFlavor({
    day: targetDay,
    period: 'OPEN',
    anchorId,
    jumps: openRes.jumps,
    flavorState: ensureFlavorState(baseState),
  });

  const openFeedItem: NewsFeedItem = {
    id: `d${targetDay}-OPEN`,
    day: targetDay,
    period: 'OPEN',
    category: drawn.event.category,
    headline: drawn.event.headline,
    summary: drawn.event.summary,
    anchorId,
    anchorAnimal: drawn.event.anchorAnimal,
    affectedStocks: extractAffectedStocks(drawn.event.openWeatherByStock),
  };

  const nextState: GameState = {
    ...baseState,
    phase: 'OPEN_NEWS',
    actionSeq: baseState.actionSeq + 1,
    day: targetDay,
    period: 'OPEN',
    marketRegime: nextRegime,
    rng: openRes.rng,
    players: updatedPlayers,
    activePlayerIndex: 0,
    stocks: splitRes.stocks,
    currentEvent: drawn.event,
    currentMidday: null,
    usedEventIds: [...baseState.usedEventIds, drawn.event.id],
    story: drawn.story,
    newsFeed: [openFeedItem],
    turnTransient: {
      ...createEmptyTransient(),
      lastSessionJumps: openRes.jumps,
      openJumpsForDay: openRes.jumps,
      lastStockSplits: splitRes.splits,
      marketFlavorLine: marketFlavor.line,
    },
    flavorState: marketFlavor.nextFlavorState,
  };

  return accept(nextState, [
    { type: 'CLOSE_TRADE_MODAL' },
    { type: 'PLAY_SFX', sfx: splitRes.splits.length > 0 ? 'SPLIT' : 'NEWS' },
    { type: 'PERSIST_STATE' },
  ]);
}

/** 進入當日盤中突發快訊（MIDDAY_NEWS）：依權重抽盤中分支並執行盤中跳價 */
function enterMiddayNews(baseState: GameState): TransitionResult {
  if (!baseState.currentEvent) {
    return reject(baseState, 'INVALID_PHASE');
  }

  const drawn = drawMiddayNews(
    baseState.rng,
    baseState.currentEvent,
    baseState.day,
    baseState.maxDays,
    baseState.story,
    baseState.usedBreakingIds ?? [],
  );
  const middayRes = settleSessionPrices(
    baseState.stocks,
    'MIDDAY',
    drawn.followup.weatherByStock,
    drawn.rng,
  );
  const splitRes =
    baseState.story !== null
      ? applyStockSplitsAfterSession(
          baseState.players,
          middayRes.stocks,
          middayRes.jumps,
          baseState.day,
          'MIDDAY',
        )
      : { players: baseState.players, stocks: middayRes.stocks, splits: [] as readonly StockSplitRecord[] };
  const updatedPlayers = splitRes.players.map((p) =>
    updatePlayerAssetMetrics(p, splitRes.stocks, false),
  );

  const anchorId = resolveAnchorId(
    baseState.currentEvent.anchorId,
    baseState.currentEvent.anchorAnimal,
  );
  const marketFlavor = selectMarketFlavor({
    day: baseState.day,
    period: 'MIDDAY',
    anchorId,
    jumps: middayRes.jumps,
    middayBranchKind: drawn.followup.kind,
    flavorState: ensureFlavorState(baseState),
  });

  const middayFeedItem: NewsFeedItem = {
    id: `d${baseState.day}-MIDDAY`,
    day: baseState.day,
    period: 'MIDDAY',
    category: baseState.currentEvent.category,
    branchKind: drawn.followup.kind,
    headline: drawn.followup.headline,
    summary: drawn.followup.summary,
    anchorId,
    anchorAnimal: baseState.currentEvent.anchorAnimal,
    affectedStocks: extractAffectedStocks(drawn.followup.weatherByStock),
  };

  const nextState: GameState = {
    ...baseState,
    phase: 'MIDDAY_NEWS',
    actionSeq: baseState.actionSeq + 1,
    period: 'MIDDAY',
    rng: middayRes.rng,
    players: updatedPlayers,
    activePlayerIndex: 0,
    stocks: splitRes.stocks,
    usedBreakingIds:
      drawn.followup.kind === 'BREAKING'
        ? [...(baseState.usedBreakingIds ?? []), drawn.followup.id]
        : baseState.usedBreakingIds,
    currentMidday: drawn.followup,
    story: drawn.story,
    newsFeed: [...baseState.newsFeed, middayFeedItem],
    turnTransient: {
      ...baseState.turnTransient,
      lastSessionJumps: middayRes.jumps,
      middayJumpsForDay: middayRes.jumps,
      lastStockSplits: splitRes.splits,
      botSummaryLines: [],
      botCommitted: false,
      marketFlavorLine: marketFlavor.line,
      botFlavorLine: null,
      botTurnDurationMs: PHASE_TIMINGS_MS.botTurnAutoMs,
      sessionQuipUsed: false,
      sessionBotActions: [],
      prevHumanTurnId: null,
      prevHumanTurnName: null,
    },
    flavorState: marketFlavor.nextFlavorState,
  };

  return accept(nextState, [
    { type: 'CLOSE_TRADE_MODAL' },
    { type: 'PLAY_SFX', sfx: splitRes.splits.length > 0 ? 'SPLIT' : 'NEWS' },
    { type: 'PERSIST_STATE' },
  ]);
}

/** 尾盤跳價、依局規則發股息、更新資產紀錄，最後一天計算排名。 */
function enterCloseSettle(baseState: GameState): TransitionResult {
  if (!baseState.currentEvent) {
    return reject(baseState, 'INVALID_PHASE');
  }

  const closeWeather = resolveCloseWeather(baseState.currentEvent, baseState.currentMidday);
  const closeRes = settleSessionPrices(baseState.stocks, 'CLOSE', closeWeather, baseState.rng);

  const splitRes =
    baseState.story !== null
      ? applyStockSplitsAfterSession(
          baseState.players,
          closeRes.stocks,
          closeRes.jumps,
          baseState.day,
          'CLOSE',
        )
      : { players: baseState.players, stocks: closeRes.stocks, splits: [] as readonly StockSplitRecord[] };

  let workingPlayers = splitRes.players;
  let finalStocks = splitRes.stocks;
  let dividends: readonly DividendPayoutRecord[] = [];
  let exDividends: readonly StockExDividendRecord[] = [];
  let piggyInterests: readonly PiggyInterestRecord[] = [];
  if (isDividendDay(baseState.day, baseState.maxDays)) {
    if (baseState.story !== null) {
      const piggyRes = settlePiggyBankInterest(workingPlayers, baseState.day);
      workingPlayers = piggyRes.players;
      piggyInterests = piggyRes.interests;
    }
    const divRes = settleDividends(workingPlayers, finalStocks, baseState.day);
    workingPlayers = divRes.players;
    finalStocks = divRes.stocks;
    dividends = divRes.payouts;
    exDividends = divRes.exDividends;
  }

  // 收盤定格更新歷史高低、中途最大跌落與重挫天數（簡化除息總資產守恆，絕不造成虛假回撤）
  const settledPlayers = workingPlayers.map((p) =>
    updatePlayerAssetMetrics(p, finalStocks, true),
  );

  const netDelta = closeRes.jumps.reduce((acc, j) => acc + (j.newPrice - j.oldPrice), 0);
  const anchorId = resolveAnchorId(
    baseState.currentEvent.anchorId,
    baseState.currentEvent.anchorAnimal,
  );
  const closeFlavor = selectCloseFlavor({
    day: baseState.day,
    maxDays: baseState.maxDays,
    anchorId,
    openJumps: baseState.turnTransient.openJumpsForDay,
    middayJumps: baseState.turnTransient.middayJumpsForDay,
    closeJumps: closeRes.jumps,
    nextDayIsDividend: isDividendDay(baseState.day + 1, baseState.maxDays),
    flavorState: ensureFlavorState(baseState),
  });

  const closeHeadline =
    exDividends.length > 0
      ? `第 ${baseState.day} 天收盤＋發股息入袋！`
      : `第 ${baseState.day} 天收盤結果`;
  const closeSummary = closeFlavor.line;

  const closeFeedItem: NewsFeedItem = {
    id: `d${baseState.day}-CLOSE`,
    day: baseState.day,
    period: 'CLOSE',
    category: baseState.currentEvent.category,
    headline: closeHeadline,
    summary: closeSummary,
    anchorId,
    anchorAnimal: baseState.currentEvent.anchorAnimal,
    affectedStocks: extractAffectedStocks(closeWeather),
  };

  const daySummary: DaySummary = {
    day: baseState.day,
    eventId: baseState.currentEvent.id,
    eventCategory: baseState.currentEvent.category,
    middayBranchId: baseState.currentMidday?.id ?? null,
    middayBranchKind: baseState.currentMidday?.kind ?? null,
    openJumps: baseState.turnTransient.openJumpsForDay,
    middayJumps: baseState.turnTransient.middayJumpsForDay,
    closeJumps: closeRes.jumps,
    exDividends,
    dividends,
    piggyInterests,
    stockSplits: splitRes.splits,
    netWorthByPlayer: buildNetWorthMap(settledPlayers, finalStocks),
  };

  const finalRankings =
    baseState.day >= baseState.maxDays
      ? computeFinalRankings(settledPlayers, finalStocks)
      : null;

  const nextState: GameState = {
    ...baseState,
    phase: 'CLOSE_SETTLE',
    actionSeq: baseState.actionSeq + 1,
    period: 'CLOSE',
    rng: closeRes.rng,
    players: settledPlayers,
    activePlayerIndex: 0,
    stocks: finalStocks,
    newsFeed: [...baseState.newsFeed, closeFeedItem],
    turnTransient: {
      ...baseState.turnTransient,
      lastSessionJumps: closeRes.jumps,
      lastExDividends: exDividends,
      lastDividends: dividends,
      lastPiggyInterests: piggyInterests,
      lastStockSplits: splitRes.splits,
      botSummaryLines: [],
      botCommitted: false,
      closeHeadline,
      closeSummary,
      botFlavorLine: null,
      botTurnDurationMs: PHASE_TIMINGS_MS.botTurnAutoMs,
      sessionQuipUsed: false,
      sessionBotActions: [],
      prevHumanTurnId: null,
      prevHumanTurnName: null,
    },
    flavorState: closeFlavor.nextFlavorState,
    daySummaries: [...baseState.daySummaries, daySummary],
    finalRankings,
  };

  const sfx =
    splitRes.splits.length > 0
      ? 'SPLIT'
      : exDividends.length > 0 || piggyInterests.some((p) => p.amount > 0)
        ? 'DIVIDEND'
        : netDelta >= 0
          ? 'MARKET_UP'
          : 'MARKET_DOWN';

  return accept(nextState, [
    { type: 'CLOSE_TRADE_MODAL' },
    { type: 'PLAY_SFX', sfx },
    { type: 'PERSIST_STATE' },
  ]);
}

/**
 * 執行電腦當拍交易（原子算定買賣並立即落盤，設 botCommitted = true 徹底防強關反悔改單）
 */
function enterBotTrading(
  baseState: GameState,
  botIndex: number,
  policyOverrides?: Readonly<Record<string, BotPolicyDecider>>,
): TransitionResult {
  const botPlayer = baseState.players[botIndex];
  if (!botPlayer) {
    return reject(baseState, 'INVALID_PHASE');
  }

  const decisionContext: GameState = {
    ...baseState,
    activePlayerIndex: botIndex,
  };
  const customPolicy =
    policyOverrides?.[botPlayer.id] ?? policyOverrides?.[String(botPlayer.seatIndex)];
  const decision = customPolicy
    ? customPolicy(decisionContext, botPlayer.id)
    : decideBotTurn(decisionContext, botPlayer.id);

  let workingBot = botPlayer;
  let hadTrade = false;
  let hadLossSell = false;
  let boughtQty = 0;
  let soldQty = 0;
  let primaryStockId: StockId | undefined;
  let primaryQty = 0;

  if (baseState.period !== 'CLOSE') {
    for (const intent of decision.trades) {
      const applied = applyTradeCommit(
        workingBot,
        baseState.stocks,
        intent.stockId,
        intent.deltaShares,
      );
      if (applied.ok) {
        workingBot = applied.player;
        hadTrade = true;
        const absQty = Math.abs(intent.deltaShares);
        if (intent.deltaShares > 0) boughtQty += absQty;
        else soldQty += absQty;
        if (absQty > primaryQty) {
          primaryQty = absQty;
          primaryStockId = intent.stockId;
        }
        if (applied.isLossSell) {
          hadLossSell = true;
        }
      }
    }
  }

  // 開盤／盤中電腦定案瞬間檢核現金低於 200 元拍數
  workingBot = applyLowCashSessionCheck(workingBot, baseState.period, baseState.maxDays);
  const nextPlayers = updatePlayerAt(baseState.players, botIndex, workingBot);

  const periodLabel = baseState.period === 'OPEN' ? '開盤' : '盤中';
  const summaryLines =
    decision.summaryLines.length > 0
      ? [`${workingBot.name}（${periodLabel}）`, ...decision.summaryLines]
      : [`${workingBot.name}（${periodLabel}）：保留現金先等等`];

  const actionKind: BotActionKind =
    boughtQty > 0 && soldQty > 0
      ? 'MIXED'
      : boughtQty > 0
        ? 'BUY'
        : soldQty > 0
          ? 'SELL'
          : 'WAIT';

  const sessionJumps = baseState.turnTransient.lastSessionJumps;
  const downJumpsCount = sessionJumps.filter((j) => j.newPrice < j.oldPrice).length;
  const upJumpsCount = sessionJumps.filter((j) => j.newPrice > j.oldPrice).length;
  const marketMostlyDown = downJumpsCount >= 3 || (downJumpsCount >= 2 && upJumpsCount === 0);

  const prevBotActions = baseState.turnTransient.sessionBotActions ?? [];
  const botFlavor =
    baseState.period === 'OPEN' || baseState.period === 'MIDDAY'
      ? selectBotFlavor({
          day: baseState.day,
          maxDays: baseState.maxDays,
          period: baseState.period,
          seatIndex: workingBot.seatIndex,
          botId: workingBot.id,
          botRole: workingBot.role,
          actionKind,
          primaryStockId,
          primaryQty,
          hadLossSell,
          marketMostlyDown,
          nextDayIsDividend: isDividendDay(baseState.day + 1, baseState.maxDays),
          sessionQuipUsed: Boolean(baseState.turnTransient.sessionQuipUsed),
          sessionBotActions: prevBotActions,
          prevHumanTurnId: baseState.turnTransient.prevHumanTurnId ?? null,
          prevHumanTurnName: baseState.turnTransient.prevHumanTurnName ?? null,
          flavorState: ensureFlavorState(baseState),
        })
      : {
          line: null,
          lineId: null,
          isBanter: false,
          durationMs: PHASE_TIMINGS_MS.botTurnAutoMs,
          nextFlavorState: ensureFlavorState(baseState),
        };

  const currentBotActionBrief: SessionBotActionBrief = {
    playerId: workingBot.id,
    role: workingBot.role,
    name: workingBot.name,
    actionKind,
    primaryStockId,
    primaryQty,
  };

  const nextState: GameState = {
    ...baseState,
    phase: 'BOT_TRADING',
    actionSeq: baseState.actionSeq + 1,
    players: nextPlayers,
    activePlayerIndex: botIndex,
    turnTransient: {
      ...baseState.turnTransient,
      botSummaryLines: summaryLines,
      botCommitted: true,
      botFlavorLine: botFlavor.line,
      botTurnDurationMs: botFlavor.durationMs,
      sessionQuipUsed: Boolean(baseState.turnTransient.sessionQuipUsed) || botFlavor.line !== null,
      sessionBotActions: [...prevBotActions, currentBotActionBrief],
      prevHumanTurnId: null,
      prevHumanTurnName: null,
    },
    flavorState: botFlavor.nextFlavorState,
  };

  return accept(nextState, [
    {
      type: 'PLAY_SFX',
      sfx: hadLossSell ? 'WARNING' : hadTrade ? 'CLICK' : 'CLICK',
    },
    { type: 'PERSIST_STATE' },
  ]);
}

function routeToPlayerTurn(
  baseState: GameState,
  targetIndex: number,
  policyOverrides?: Readonly<Record<string, BotPolicyDecider>>,
): TransitionResult {
  const target = baseState.players[targetIndex];
  if (!target) {
    return reject(baseState, 'INVALID_PHASE');
  }

  if (target.role !== 'HUMAN') {
    return enterBotTrading(baseState, targetIndex, policyOverrides);
  }

  const needsHandoff = countHumanPlayers(baseState.players) >= 2;
  const nextState: GameState = {
    ...baseState,
    phase: needsHandoff ? 'HANDOFF_MASK' : 'PLAYER_TRADING',
    actionSeq: baseState.actionSeq + 1,
    activePlayerIndex: targetIndex,
    turnTransient: {
      ...baseState.turnTransient,
      botSummaryLines: [],
      botCommitted: false,
      botFlavorLine: null,
      botTurnDurationMs: PHASE_TIMINGS_MS.botTurnAutoMs,
    },
  };

  const effects: UiEffect[] = [{ type: 'PERSIST_STATE' }];
  if (!needsHandoff && hasPendingLifeCardForPlayer(nextState, target.id)) {
    effects.unshift({ type: 'PLAY_SFX', sfx: 'LIFE_CARD' });
  }
  return accept(nextState, effects);
}

function advanceAfterPlayerTurn(
  baseState: GameState,
  policyOverrides?: Readonly<Record<string, BotPolicyDecider>>,
): TransitionResult {
  const nextIndex = baseState.activePlayerIndex + 1;
  if (nextIndex < baseState.players.length) {
    return routeToPlayerTurn(baseState, nextIndex, policyOverrides);
  }

  // 本拍全員行動結束：開盤 → 盤中突發快訊；盤中 → 收盤結算
  if (baseState.period === 'OPEN') {
    return enterMiddayNews(baseState);
  }
  return enterCloseSettle(baseState);
}

/** 驗證開局 4 席設定（預設要求至少 1 位真人與 1～4 席啟用） */
export function isValidSeatConfiguration(
  seats: readonly SeatConfig[],
  allowAllBots = false,
): boolean {
  if (seats.length === 0 || seats.length > 4) {
    return false;
  }
  const seenSeatIndices = new Set<number>();
  let activeCount = 0;
  let humanCount = 0;

  for (const seat of seats) {
    if (!Number.isInteger(seat.seatIndex) || seat.seatIndex < 0 || seat.seatIndex > 3) {
      return false;
    }
    if (seenSeatIndices.has(seat.seatIndex)) {
      return false;
    }
    seenSeatIndices.add(seat.seatIndex);
    if (seat.role !== 'CLOSED') {
      activeCount += 1;
      if (seat.role === 'HUMAN') {
        humanCount += 1;
      }
    }
  }

  if (activeCount < 1 || activeCount > 4) {
    return false;
  }
  if (!allowAllBots && humanCount < 1) {
    return false;
  }
  return true;
}

function initializeGameFromSeats(
  seats: readonly SeatConfig[],
  seed: number,
  allowAllBots: boolean,
  maxDays: GameLength,
  regimeOverride?: MarketRegimeOverride,
  storiesEnabled = true,
): GameState | null {
  if (!isValidSeatConfiguration(seats, allowAllBots)) {
    return null;
  }

  const orderedActive = [...seats]
    .filter((s): s is SeatConfig & { readonly role: ActiveRole } => s.role !== 'CLOSED')
    .sort((a, b) => a.seatIndex - b.seatIndex);

  const players: PlayerState[] = orderedActive.map((seat) => ({
    id: `p${seat.seatIndex}`,
    seatIndex: seat.seatIndex,
    name: seat.name.trim().length > 0 ? seat.name.trim() : `玩家 ${seat.seatIndex + 1}`,
    role: seat.role,
    avatarId: seat.avatarId || 'fox',
    cash: GAME_CONFIG.initialCash,
    holdings: createEmptyHoldings(),
    avgCostByStock: createEmptyAvgCosts(),
    stats: createInitialStats(),
  }));

  const normalizedSeed = seed >>> 0;
  const { regime: marketRegime, rng } = rollMarketRegime(createRng(normalizedSeed), maxDays, regimeOverride);

  const baseState: GameState = {
    schemaVersion: GAME_CONFIG.schemaVersion,
    gameId: `news-${normalizedSeed.toString(36)}`,
    phase: 'SETUP',
    actionSeq: 0,
    day: 1,
    maxDays,
    period: 'OPEN',
    marketRegime,
    rng,
    players,
    activePlayerIndex: 0,
    stocks: createInitialStocks(),
    currentEvent: null,
    currentMidday: null,
    usedEventIds: [],
    story: storiesEnabled ? { status: 'AVAILABLE' } : null,
    newsFeed: [],
    turnTransient: createEmptyTransient(),
    daySummaries: [],
    finalRankings: null,
    flavorState: createInitialFlavorState(normalizedSeed),
  };

  const entered = enterOpenNews(baseState, 1);
  return entered.ok ? entered.state : null;
}

/** 建立開局設定頁初始狀態（SETUP） */
export function createSetupState(seed = DEFAULT_SEED): GameState {
  const normalizedSeed = seed >>> 0;
  return {
    schemaVersion: GAME_CONFIG.schemaVersion,
    gameId: `setup-${normalizedSeed.toString(36)}`,
    phase: 'SETUP',
    actionSeq: 0,
    day: 1,
    maxDays: GAME_CONFIG.maxDays,
    period: 'OPEN',
    marketRegime: createDefaultRegime(),
    rng: createRng(normalizedSeed),
    players: [],
    activePlayerIndex: 0,
    stocks: createInitialStocks(),
    currentEvent: null,
    currentMidday: null,
    usedEventIds: [],
    story: { status: 'AVAILABLE' },
    newsFeed: [],
    turnTransient: createEmptyTransient(),
    daySummaries: [],
    finalRankings: null,
    flavorState: createInitialFlavorState(normalizedSeed),
  };
}

function transitionInternal(
  state: GameState,
  action: TurnAction,
  policyOverrides?: Readonly<Record<string, BotPolicyDecider>>,
): TransitionResult {
  // 層級 1：嚴格 8 狀態白名單守衛
  const allowed = ALLOWED_ACTIONS_BY_PHASE[state.phase];
  if (!allowed.includes(action.type)) {
    return reject(state, 'INVALID_PHASE');
  }

  // 層級 2：單調序號 actionSeq 驗票防連點／防過期重送
  if ('expectedSeq' in action && action.expectedSeq !== state.actionSeq) {
    return reject(state, 'STALE_SEQ');
  }

  switch (action.type) {
    case 'START_GAME': {
      const seed = action.seed !== undefined ? action.seed >>> 0 : state.rng.seed;
      const maxDays = action.maxDays === undefined ? GAME_CONFIG.maxDays : action.maxDays;
      if (!isGameLength(maxDays)) {
        return reject(state, 'INVALID_GAME_LENGTH');
      }
      const initialized = initializeGameFromSeats(action.seats, seed, false, maxDays);
      if (!initialized) {
        return reject(state, 'INVALID_SEATS');
      }
      return accept(initialized, [
        { type: 'PLAY_SFX', sfx: 'NEWS' },
        { type: 'PERSIST_STATE' },
      ]);
    }

    case 'RESET_TO_SETUP': {
      const nextSetup = createSetupState(state.rng.seed);
      return accept(nextSetup, [{ type: 'CLEAR_SAVE' }]);
    }

    case 'CONFIRM_OPEN_NEWS': {
      const prepared = prepareLifeCardForOpen(state);
      return routeToPlayerTurn(prepared, 0, policyOverrides);
    }

    case 'DISMISS_HANDOFF': {
      const nextState: GameState = {
        ...state,
        phase: 'PLAYER_TRADING',
        actionSeq: state.actionSeq + 1,
      };
      const active = nextState.players[nextState.activePlayerIndex];
      const effects: UiEffect[] = [{ type: 'PERSIST_STATE' }];
      if (active && hasPendingLifeCardForPlayer(nextState, active.id)) {
        effects.unshift({ type: 'PLAY_SFX', sfx: 'LIFE_CARD' });
      }
      return accept(nextState, effects);
    }

    case 'TRADE_COMMIT': {
      if (state.period === 'CLOSE') {
        return reject(state, 'TRADING_CLOSED');
      }
      const activePlayer = state.players[state.activePlayerIndex];
      if (!activePlayer || activePlayer.role !== 'HUMAN') {
        return reject(state, 'NOT_HUMAN_TURN');
      }
      if (hasPendingLifeCardForPlayer(state, activePlayer.id)) {
        return reject(state, 'INVALID_PHASE');
      }

      const applied = applyTradeCommit(
        activePlayer,
        state.stocks,
        action.stockId,
        action.deltaShares,
      );
      if (!applied.ok) {
        return reject(state, applied.reason);
      }

      const nextPlayers = updatePlayerAt(state.players, state.activePlayerIndex, applied.player);
      const nextState: GameState = {
        ...state,
        actionSeq: state.actionSeq + 1,
        players: nextPlayers,
      };
      const sfx = applied.isLossSell ? 'WARNING' : action.deltaShares > 0 ? 'BUY' : 'SELL';
      return accept(nextState, [
        { type: 'CLOSE_TRADE_MODAL' },
        { type: 'PLAY_SFX', sfx },
        { type: 'PERSIST_STATE' },
      ]);
    }

    case 'END_PLAYER_TURN': {
      const activePlayer = state.players[state.activePlayerIndex];
      if (!activePlayer || activePlayer.role !== 'HUMAN') {
        return reject(state, 'NOT_HUMAN_TURN');
      }
      if (hasPendingLifeCardForPlayer(state, activePlayer.id)) {
        return reject(state, 'INVALID_PHASE');
      }
      const checkedPlayer = applyLowCashSessionCheck(activePlayer, state.period, state.maxDays);
      const nextPlayers = updatePlayerAt(state.players, state.activePlayerIndex, checkedPlayer);
      return advanceAfterPlayerTurn(
        {
          ...state,
          players: nextPlayers,
          turnTransient: {
            ...state.turnTransient,
            prevHumanTurnId: checkedPlayer.id,
            prevHumanTurnName: checkedPlayer.name,
          },
        },
        policyOverrides,
      );
    }

    case 'FINISH_BOT_TURN': {
      return advanceAfterPlayerTurn(state, policyOverrides);
    }

    case 'CONFIRM_MIDDAY_NEWS': {
      return routeToPlayerTurn(state, 0, policyOverrides);
    }

    case 'CONFIRM_CLOSE_SETTLE': {
      if (state.day >= state.maxDays) {
        const finalRankings =
          state.finalRankings ?? computeFinalRankings(state.players, state.stocks);
        const nextState: GameState = {
          ...state,
          phase: 'GAME_OVER',
          actionSeq: state.actionSeq + 1,
          finalRankings,
        };
        return accept(nextState, [
          { type: 'PLAY_SFX', sfx: 'VICTORY' },
          { type: 'PERSIST_STATE' },
        ]);
      }
      return enterOpenNews(state, state.day + 1);
    }

    case 'RESOLVE_LIFE_CARD': {
      const pending = state.turnTransient.pendingLifeCard;
      const activePlayer = state.players[state.activePlayerIndex];
      if (!pending || !activePlayer || activePlayer.role !== 'HUMAN') {
        return reject(state, 'INVALID_PHASE');
      }
      if (pending.outcomes.some((o) => o.playerId === activePlayer.id)) {
        return reject(state, 'INVALID_PHASE');
      }
      const applied = applyLifeCardToPlayer(activePlayer, pending.card, action.choice);
      const updatedPlayer = updatePlayerAssetMetrics(applied.player, state.stocks, false);
      const nextPlayers = updatePlayerAt(state.players, state.activePlayerIndex, updatedPlayer);
      const nextOutcomes = [...pending.outcomes, applied.outcome];
      const allHumansResolved = nextPlayers
        .filter((p) => p.role === 'HUMAN')
        .every((h) => nextOutcomes.some((o) => o.playerId === h.id));

      const nextState: GameState = {
        ...state,
        actionSeq: state.actionSeq + 1,
        players: nextPlayers,
        turnTransient: {
          ...state.turnTransient,
          pendingLifeCard: allHumansResolved
            ? null
            : {
                ...pending,
                outcomes: nextOutcomes,
              },
          lastLifeCardOutcomes: allHumansResolved
            ? nextOutcomes
            : state.turnTransient.lastLifeCardOutcomes,
        },
      };
      const sfx =
        applied.outcome.chosen === 'SHORTFALL'
          ? 'WARNING'
          : applied.outcome.chosen === 'BUY' || applied.outcome.chosen === 'COVERED'
            ? 'HAPPY'
            : 'CLICK';
      return accept(nextState, [
        { type: 'PLAY_SFX', sfx },
        { type: 'PERSIST_STATE' },
      ]);
    }
  }
}

/** 公開不可變 8 狀態 FSM 轉換函式 */
export function transition(state: GameState, action: TurnAction): TransitionResult {
  return transitionInternal(state, action);
}

/**
 * 殘局還原冪等 Hydrator：
 * - BOT_TRADING（已提交落盤）：自動連續推進 FINISH_BOT_TURN 至下一個穩定互動或新聞／收盤結算點，
 *   確保強關重開絕不卡死，且無法退回前一位真人的交易畫面反悔改單。
 * - 其餘狀態均為已落盤穩定點，原樣返回（零重複跳價、零重複扣款）。
 */
export function hydrateState(state: GameState): GameState {
  if (state.phase === 'BOT_TRADING' && state.turnTransient.botCommitted) {
    let current = state;
    let guard = 0;
    while (current.phase === 'BOT_TRADING' && current.turnTransient.botCommitted && guard < 8) {
      const next = transitionInternal(current, {
        type: 'FINISH_BOT_TURN',
        expectedSeq: current.actionSeq,
      });
      if (!next.ok) {
        break;
      }
      current = next.state;
      guard += 1;
    }
    return current;
  }
  return state;
}

/**
 * 無 DOM 完整賽局模擬器，供 Gate B 進行同種子策略對照。
 */
export function runGameHeadless(
  seats: readonly SeatConfig[],
  seed: number,
  options?: HeadlessGameOptions,
): GameState {
  const maxDays = options?.maxDays ?? GAME_CONFIG.maxDays;
  if (!isGameLength(maxDays)) {
    throw new RangeError('局長必須為 5 或 10 天');
  }
  const initial = initializeGameFromSeats(
    seats, seed, true, maxDays, options?.regimeOverride, options?.storiesEnabled,
  );
  if (!initial) {
    throw new Error('runGameHeadless 席次設定不合法（需至少 1 席啟用且最多 4 席）');
  }

  const overrides = options?.policyOverrides;
  let state = initial;
  const maxSteps = 2000;

  for (let step = 0; step < maxSteps; step += 1) {
    if (state.phase === 'GAME_OVER') {
      return state;
    }

    let result: TransitionResult;
    switch (state.phase) {
      case 'OPEN_NEWS':
        result = transitionInternal(
          state,
          { type: 'CONFIRM_OPEN_NEWS', expectedSeq: state.actionSeq },
          overrides,
        );
        break;
      case 'HANDOFF_MASK':
        result = transitionInternal(
          state,
          { type: 'DISMISS_HANDOFF', expectedSeq: state.actionSeq },
          overrides,
        );
        break;
      case 'PLAYER_TRADING': {
        const activePlayer = state.players[state.activePlayerIndex];
        if (activePlayer && hasPendingLifeCardForPlayer(state, activePlayer.id)) {
          const pendingCard = state.turnTransient.pendingLifeCard!.card;
          const lifeRes = transitionInternal(
            state,
            {
              type: 'RESOLVE_LIFE_CARD',
              choice: pendingCard.kind === 'NEED' ? 'ACKNOWLEDGE' : 'SKIP',
              expectedSeq: state.actionSeq,
            },
            overrides,
          );
          if (lifeRes.ok) {
            state = lifeRes.state;
          }
        }
        const refreshedPlayer = state.players[state.activePlayerIndex];
        const customPolicy = refreshedPlayer
          ? (overrides?.[refreshedPlayer.id] ?? overrides?.[String(refreshedPlayer.seatIndex)])
          : undefined;

        if (refreshedPlayer && customPolicy && state.period !== 'CLOSE') {
          const decision = customPolicy(state, refreshedPlayer.id);
          for (const intent of decision.trades) {
            const tradeRes = transitionInternal(
              state,
              {
                type: 'TRADE_COMMIT',
                stockId: intent.stockId,
                deltaShares: intent.deltaShares,
                expectedSeq: state.actionSeq,
              },
              overrides,
            );
            if (tradeRes.ok) {
              state = tradeRes.state;
            }
          }
        }

        result = transitionInternal(
          state,
          { type: 'END_PLAYER_TURN', expectedSeq: state.actionSeq },
          overrides,
        );
        break;
      }
      case 'BOT_TRADING':
        result = transitionInternal(
          state,
          { type: 'FINISH_BOT_TURN', expectedSeq: state.actionSeq },
          overrides,
        );
        break;
      case 'MIDDAY_NEWS':
        result = transitionInternal(
          state,
          { type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: state.actionSeq },
          overrides,
        );
        break;
      case 'CLOSE_SETTLE':
        result = transitionInternal(
          state,
          { type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: state.actionSeq },
          overrides,
        );
        break;
      default:
        throw new Error(`runGameHeadless 遇到未預期狀態：${state.phase}`);
    }

    if (!result.ok) {
      throw new Error(
        `runGameHeadless 轉換遭拒：phase=${state.phase}, day=${state.day}, period=${state.period}, reason=${result.reason}`,
      );
    }
    state = result.state;
  }

  throw new Error(`runGameHeadless 超過最大步數上限（${maxSteps}），疑似狀態機死鎖`);
}

/** 檢查指定真人玩家目前是否有尚未回覆的生活消費小卡 */
export function hasPendingLifeCardForPlayer(state: GameState, playerId: string): boolean {
  const pending = state.turnTransient.pendingLifeCard;
  if (!pending) return false;
  return !pending.outcomes.some((o) => o.playerId === playerId);
}

/** 開盤確認後：若本日安排生活消費小卡（僅 v4 新局），先即時結算電腦並為真人掛載待決卡 */
function prepareLifeCardForOpen(state: GameState): GameState {
  if (state.period !== 'OPEN' || state.story === null) {
    return state;
  }
  const card = pickLifeCardForDay(state.rng.seed, state.day, state.maxDays);
  if (!card) {
    return state;
  }

  const nextPlayers = [...state.players];
  const outcomes = [];
  let hasHuman = false;

  for (let i = 0; i < nextPlayers.length; i += 1) {
    const p = nextPlayers[i]!;
    if (p.role === 'HUMAN') {
      hasHuman = true;
      continue;
    }
    const botChoice = decideBotLifeCardChoice(p, card);
    const applied = applyLifeCardToPlayer(p, card, botChoice);
    nextPlayers[i] = updatePlayerAssetMetrics(applied.player, state.stocks, false);
    outcomes.push(applied.outcome);
  }

  return {
    ...state,
    players: nextPlayers,
    turnTransient: {
      ...state.turnTransient,
      pendingLifeCard: hasHuman
        ? {
            day: state.day,
            card,
            pendingPlayerIndex: -1,
            outcomes,
          }
        : null,
      lastLifeCardOutcomes: hasHuman ? [] : outcomes,
    },
  };
}

/** 供 UI 格式化新聞或摘要時參考之股票名稱查詢 */
export function getStockDisplayName(stockId: StockId): string {
  return STOCK_DEFINITIONS[stockId].name;
}
