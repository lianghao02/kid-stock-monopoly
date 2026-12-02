/**
 * 過程動態文案選擇引擎（第二階段 Step 1）
 *
 * 設計鐵律：
 * 1. 100% 純函式、零 DOM 依賴、禁用 Math.random()，且絕不觸碰市場主 RngState。
 * 2. 僅接收公開已發生之事實資料，絕不讀取隱藏盤勢（marketRegime）或未揭曉分支。
 * 3. 採用獨立 FNV-1a 雜湊（seed + day + period + slot + seatIndex）選句與近期去重。
 * 4. 所有輸出於填入玩家名／股名／金額／口癖後嚴格驗證字數上限：
 *    - 電腦行動口白 ≤ 18 字
 *    - 市場即時驚嘆句 ≤ 28 字
 *    - 收盤主播結語 ≤ 36 字
 * 5. 親子分寸：真人僅在公開交接情境友善點名（絕不提現金、賠錢或排名）；玩笑由動物角色承擔。
 */

import { GAME_CONFIG, PHASE_TIMINGS_MS } from './config.ts';
import type {
  ActiveRole,
  AnchorId,
  BotActionKind,
  CatchphraseUseRecord,
  FlavorHistoryState,
  MiddayBranchKind,
  SessionBotActionBrief,
  SessionJumpRecord,
  StockId,
} from './types.ts';

export const FLAVOR_LIMITS = {
  botMaxChars: 18,
  marketMaxChars: 28,
  closeMaxChars: 36,
  recentHistorySize: 3,
  catchphraseCooldownDays: 3, // 隔至少兩天（例如第 1 天用，第 4 天才可再用）
} as const;

export const STOCK_SHORT_NAMES: Readonly<Record<StockId, string>> = {
  MILK: '鮮奶',
  SOLAR: '太陽能',
  SHIP: '貨輪',
  ROBO: '機器人',
  ROCKET: '火箭',
};

export interface AnchorProfile {
  readonly id: AnchorId;
  readonly name: string;
  readonly catchphrases: readonly { readonly id: string; readonly text: string }[];
}

export const ANCHOR_PROFILES: Readonly<Record<AnchorId, AnchorProfile>> = {
  owl: {
    id: 'owl',
    name: '貓頭鷹主播',
    catchphrases: [
      { id: 'cp-owl-1', text: '我再看一眼。' },
      { id: 'cp-owl-2', text: '先別急喔。' },
      { id: 'cp-owl-3', text: '冷靜看看。' },
    ],
  },
  fox: {
    id: 'fox',
    name: '狐狸主播',
    catchphrases: [
      { id: 'cp-fox-1', text: '咦，有轉折。' },
      { id: 'cp-fox-2', text: '這下熱鬧了。' },
      { id: 'cp-fox-3', text: '風向變囉。' },
    ],
  },
  penguin: {
    id: 'penguin',
    name: '企鵝主播',
    catchphrases: [
      { id: 'cp-pen-1', text: '先把這筆記下來。' },
      { id: 'cp-pen-2', text: '慢慢算清楚。' },
      { id: 'cp-pen-3', text: '穩穩看行情。' },
    ],
  },
  shiba: {
    id: 'shiba',
    name: '柴犬主播',
    catchphrases: [
      { id: 'cp-shi-1', text: '汪，快來看！' },
      { id: 'cp-shi-2', text: '耳朵豎起來！' },
      { id: 'cp-shi-3', text: '今天超有戲！' },
    ],
  },
};

/** 依 anchorId 或既有 v3 中文主播名穩定對應至四位主播 ID */
export function resolveAnchorId(anchorId?: AnchorId, anchorAnimal?: string): AnchorId {
  if (anchorId === 'owl' || anchorId === 'fox' || anchorId === 'penguin' || anchorId === 'shiba') {
    return anchorId;
  }
  const label = anchorAnimal ?? '';
  if (label.includes('貓頭鷹') || label === 'owl') return 'owl';
  if (label.includes('企鵝') || label === 'penguin') return 'penguin';
  if (label.includes('柴犬') || label === 'shiba' || label === 'dog') return 'shiba';
  return 'fox';
}

/** 計算 32-bit FNV-1a 決定性雜湊（獨立於市場 PRNG） */
export function computeFlavorHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** 建立初始文案去重與互動額度狀態 */
export function createInitialFlavorState(seed: number): FlavorHistoryState {
  return {
    flavorSeed: seed >>> 0,
    recentBotLineIds: [],
    recentMarketLineIds: [],
    recentCloseLineIds: [],
    recentCatchphrases: [],
    anchorUsedDay: {},
    banterUsedTotal: 0,
    banterLastDay: 0,
    banterLastSessionOrdinal: -10,
    namedHumanIds: [],
    banterBotPairs: [],
  };
}

/** 依輸入字串陣列推入最近 N 筆去重歷史 */
function pushRecent(list: readonly string[], id: string, maxLen: number): readonly string[] {
  const next = [...list.filter((item) => item !== id), id];
  return next.length > maxLen ? next.slice(next.length - maxLen) : next;
}

/** 計算字元長度（以 Unicode code point 計，確保 emoji 不誤膨脹） */
export function countChars(text: string): number {
  return Array.from(text).length;
}

interface CandidateLine {
  readonly id: string;
  readonly text: string;
}

/**
 * 決定性挑句：
 * 1. 先過濾超過 maxChars 的候選
 * 2. 優先排除 recentIds 中近期已用過的句型
 * 3. 若全部近期都用過，交由呼叫端決定是否退回短事實句
 */
function pickCandidate(
  seed: number,
  salt: string,
  candidates: readonly CandidateLine[],
  recentIds: readonly string[],
  maxChars: number,
): CandidateLine | null {
  const valid = candidates.filter((c) => countChars(c.text) <= maxChars);
  if (valid.length === 0) return null;
  const fresh = valid.filter((c) => !recentIds.includes(c.id));
  if (fresh.length === 0) return null;
  const idx = computeFlavorHash(`${seed}|${salt}`) % fresh.length;
  return fresh[idx] ?? null;
}

/** 若主播今天尚未用口癖，嘗試抽取一句隔至少兩天的口癖，並檢查併入主句後是否仍在上限內 */
function tryApplyAnchorCatchphrase(
  flavorState: FlavorHistoryState,
  anchorId: AnchorId,
  day: number,
  salt: string,
  baseText: string,
  maxChars: number,
): { readonly text: string; readonly nextFlavorState: FlavorHistoryState } {
  if (flavorState.anchorUsedDay[anchorId] === day) {
    return { text: baseText, nextFlavorState: flavorState };
  }

  const profile = ANCHOR_PROFILES[anchorId];
  const eligible = profile.catchphrases.filter((cp) => {
    const lastUse = flavorState.recentCatchphrases.find((r) => r.id === cp.id);
    if (!lastUse) return true;
    return day - lastUse.day >= FLAVOR_LIMITS.catchphraseCooldownDays;
  });

  if (eligible.length === 0) {
    return { text: baseText, nextFlavorState: flavorState };
  }

  const ordered = eligible.slice();
  const startIdx = computeFlavorHash(`${flavorState.flavorSeed}|${salt}|cp`) % ordered.length;

  for (let offset = 0; offset < ordered.length; offset += 1) {
    const cp = ordered[(startIdx + offset) % ordered.length];
    if (!cp) continue;
    const combined = `${cp.text}${baseText}`;
    if (countChars(combined) <= maxChars) {
      const filtered = flavorState.recentCatchphrases.filter(
        (r) => r.id !== cp.id && day - r.day < 8,
      );
      const nextRecords: readonly CatchphraseUseRecord[] = [...filtered, { id: cp.id, day }];
      return {
        text: combined,
        nextFlavorState: {
          ...flavorState,
          recentCatchphrases: nextRecords,
          anchorUsedDay: {
            ...flavorState.anchorUsedDay,
            [anchorId]: day,
          },
        },
      };
    }
  }

  return { text: baseText, nextFlavorState: flavorState };
}

/* ============================================================================
 * 槽位 1：市場即時驚嘆句（開盤／盤中，≤ 28 字）
 * ============================================================================ */

export interface MarketFlavorInput {
  readonly day: number;
  readonly period: 'OPEN' | 'MIDDAY';
  readonly anchorId: AnchorId;
  readonly jumps: readonly SessionJumpRecord[];
  readonly middayBranchKind?: MiddayBranchKind | null;
  readonly flavorState: FlavorHistoryState;
}

export interface MarketFlavorResult {
  readonly line: string;
  readonly lineId: string;
  readonly nextFlavorState: FlavorHistoryState;
}

export function selectMarketFlavor(input: MarketFlavorInput): MarketFlavorResult {
  const { day, period, anchorId, jumps, middayBranchKind, flavorState } = input;
  const salt = `d${day}|${period}|market`;

  // 優先 1：☀️ 好消息價格卻跌了（嚴格區分「跌了」與「沒動」）
  const sunnyDrop = jumps.find((j) => j.weather === 'SUNNY' && j.newPrice < j.oldPrice);
  // 優先 2：☀️ 好消息價格沒動
  const sunnyFlat = jumps.find((j) => j.weather === 'SUNNY' && j.newPrice === j.oldPrice);
  // 優先 3：⛈️ 壞消息價格竟然反漲
  const stormyRise = jumps.find((j) => j.weather === 'STORMY' && j.newPrice > j.oldPrice);
  // 優先 4：單拍大漲 ≥ $30
  const bigJumpUp = jumps.find((j) => j.newPrice - j.oldPrice >= 30);
  // 優先 5：跌到 $30 最低價（且上一拍 > 30，避免停在 30 一直叫）
  const hitFloor = jumps.find(
    (j) => j.newPrice === GAME_CONFIG.minStockPrice && j.oldPrice > GAME_CONFIG.minStockPrice,
  );
  // 優先 6：單拍大跌 ≥ $30
  const bigJumpDown = jumps.find((j) => j.oldPrice - j.newPrice >= 30);

  let pool: CandidateLine[] = [];
  let fallbackFact: CandidateLine;

  if (sunnyDrop) {
    const s = STOCK_SHORT_NAMES[sunnyDrop.stockId];
    const diff = sunnyDrop.oldPrice - sunnyDrop.newPrice;
    pool = [
      { id: 'mk-sd-1', text: `咦，${s}有好消息，股價卻少了$${diff}！` },
      { id: 'mk-sd-2', text: `怪了，${s}明明有好消息，怎麼反跌$${diff}？` },
      { id: 'mk-sd-3', text: `${s}好消息卻跌$${diff}，大家早買好了嗎？` },
      { id: 'mk-sd-4', text: `${s}有好消息還跌$${diff}，市場真愛出考題！` },
    ];
    fallbackFact = { id: 'mk-sd-fb', text: `${s}有好消息，但價格少了$${diff}。` };
  } else if (sunnyFlat) {
    const s = STOCK_SHORT_NAMES[sunnyFlat.stockId];
    pool = [
      { id: 'mk-sf-1', text: `咦，${s}有好消息，價格卻先停在原地。` },
      { id: 'mk-sf-2', text: `${s}有好消息沒立刻漲，大家還在觀望。` },
      { id: 'mk-sf-3', text: `有趣，${s}好消息出爐，股價居然沒動！` },
      { id: 'mk-sf-4', text: `${s}有好消息卻平盤，等等會有反應嗎？` },
    ];
    fallbackFact = { id: 'mk-sf-fb', text: `${s}有好消息，這次價格沒動。` };
  } else if (stormyRise) {
    const s = STOCK_SHORT_NAMES[stormyRise.stockId];
    const diff = stormyRise.newPrice - stormyRise.oldPrice;
    pool = [
      { id: 'mk-sr-1', text: `咦，${s}有壞消息，價格竟然反漲$${diff}！` },
      { id: 'mk-sr-2', text: `${s}遇到壞消息還漲$${diff}，有人趁機撿便宜！` },
      { id: 'mk-sr-3', text: `怪了，${s}有壞消息，買家反而推高$${diff}！` },
      { id: 'mk-sr-4', text: `${s}壞消息卻漲$${diff}，大家覺得沒那麼糟？` },
    ];
    fallbackFact = { id: 'mk-sr-fb', text: `${s}有壞消息，但價格漲了$${diff}。` };
  } else if (bigJumpUp) {
    const s = STOCK_SHORT_NAMES[bigJumpUp.stockId];
    const diff = bigJumpUp.newPrice - bigJumpUp.oldPrice;
    pool = [
      { id: 'mk-bu-1', text: `哇！${s}這拍一口氣衝了+$${diff}！` },
      { id: 'mk-bu-2', text: `${s}大漲$${diff}，買氣熱呼呼的！` },
      { id: 'mk-bu-3', text: `${s}直接跳漲$${diff}，大家搶好快！` },
      { id: 'mk-bu-4', text: `好猛！${s}這拍飆了+$${diff}，要追還是等等？` },
    ];
    fallbackFact = { id: 'mk-bu-fb', text: `${s}這拍大漲了$${diff}。` };
  } else if (hitFloor) {
    const s = STOCK_SHORT_NAMES[hitFloor.stockId];
    pool = [
      { id: 'mk-fl-1', text: `${s}跌到最低$30了，會有人想撿便宜嗎？` },
      { id: 'mk-fl-2', text: `哇，${s}貼到$30地板價了，先看看再決定！` },
      { id: 'mk-fl-3', text: `${s}掉到最低價$30，不敢衝也能先留現金。` },
      { id: 'mk-fl-4', text: `${s}跌到$30最低點，會反彈還是繼續蹲？` },
    ];
    fallbackFact = { id: 'mk-fl-fb', text: `${s}這拍跌到了最低價$30。` };
  } else if (bigJumpDown) {
    const s = STOCK_SHORT_NAMES[bigJumpDown.stockId];
    const diff = bigJumpDown.oldPrice - bigJumpDown.newPrice;
    pool = [
      { id: 'mk-bd-1', text: `哎呀，${s}這拍一口氣少了$${diff}！` },
      { id: 'mk-bd-2', text: `${s}急跌$${diff}，先深呼吸再決定買賣！` },
      { id: 'mk-bd-3', text: `${s}連跌$${diff}，手上有現金就不怕慌。` },
      { id: 'mk-bd-4', text: `哇，${s}往下滑了$${diff}，你想減碼或等等？` },
    ];
    fallbackFact = { id: 'mk-bd-fb', text: `${s}這拍大跌了$${diff}。` };
  } else if (period === 'MIDDAY') {
    if (middayBranchKind === 'REVERSAL') {
      pool = [
        { id: 'mk-mr-1', text: '劇情大轉彎！要不要調整手上的股票？' },
        { id: 'mk-mr-2', text: '消息跟早上不一樣了，先看看再出手。' },
        { id: 'mk-mr-3', text: '盤中反轉登場，買進、賣出或先等等？' },
        { id: 'mk-mr-4', text: '剛剛的想法還對嗎？重看一次價格吧！' },
      ];
    } else if (middayBranchKind === 'SPILLOVER') {
      pool = [
        { id: 'mk-ms-1', text: '影響擴散到別家公司了，你發現哪檔嗎？' },
        { id: 'mk-ms-2', text: '隔壁公司也跟著動起來，仔細瞧瞧！' },
        { id: 'mk-ms-3', text: '這波消息不只一家有感，要換股嗎？' },
        { id: 'mk-ms-4', text: '新主角加入戰局，想買、賣或先等等？' },
      ];
    } else if (middayBranchKind === 'BREAKING') {
      pool = [
        { id: 'mk-mb-1', text: '緊急插播！盤中突然傳來新消息！' },
        { id: 'mk-mb-2', text: '剛收到突發快訊，這跟早上不一樣喔！' },
        { id: 'mk-mb-3', text: '插播新聞來了，快看看哪些公司受影響！' },
        { id: 'mk-mb-4', text: '意外突發消息登場，你想怎麼應變？' },
      ];
    } else {
      pool = [
        { id: 'mk-me-1', text: '消息越燒越大，你要加碼還是先收手？' },
        { id: 'mk-me-2', text: '盤中變化來了，看看哪家最受影響！' },
        { id: 'mk-me-3', text: '行情繼續往前走，留點現金最安心。' },
        { id: 'mk-me-4', text: '盤中進度更新，買進、賣出或先等等？' },
      ];
    }
    fallbackFact = { id: 'mk-mid-fb', text: '盤中價格已更新，讀完就能操作。' };
  } else {
    pool = [
      { id: 'mk-op-1', text: '這則新聞最影響哪家公司？先想想！' },
      { id: 'mk-op-2', text: '開盤價跳完了，要出手還是先觀察？' },
      { id: 'mk-op-3', text: '讀懂好消息和壞消息，再決定買幾張。' },
      { id: 'mk-op-4', text: '今天誰最受惠？不急，讀完再按按鈕。' },
      { id: 'mk-op-5', text: '先看價格變動，再決定買進或留現金。' },
    ];
    fallbackFact = { id: 'mk-op-fb', text: '開盤價格已更新，讀完就能操作。' };
  }

  const picked =
    pickCandidate(
      flavorState.flavorSeed,
      salt,
      pool,
      flavorState.recentMarketLineIds,
      FLAVOR_LIMITS.marketMaxChars,
    ) ?? fallbackFact;

  let nextState: FlavorHistoryState = {
    ...flavorState,
    recentMarketLineIds: pushRecent(
      flavorState.recentMarketLineIds,
      picked.id,
      FLAVOR_LIMITS.recentHistorySize,
    ),
  };

  // 普通或驚嘆句都可嘗試帶入當日主播口癖（每人每天最多 1 次，且併入後必須 ≤ 28 字）
  let finalLine = picked.text;
  const shouldTryCatchphrase = computeFlavorHash(`${flavorState.flavorSeed}|${salt}|trycp`) % 2 === 0;
  if (shouldTryCatchphrase) {
    const cpRes = tryApplyAnchorCatchphrase(
      nextState,
      anchorId,
      day,
      salt,
      picked.text,
      FLAVOR_LIMITS.marketMaxChars,
    );
    finalLine = cpRes.text;
    nextState = cpRes.nextFlavorState;
  }

  return {
    line: finalLine,
    lineId: picked.id,
    nextFlavorState: nextState,
  };
}

/* ============================================================================
 * 槽位 2：收盤主播結語（每天 1 句，≤ 36 字，收盤彈窗與左側共用）
 * ============================================================================ */

export type ClosePatternKind =
  | 'DIVIDEND_EVE'
  | 'BROAD_UP'
  | 'BROAD_DOWN'
  | 'FLAT'
  | 'EARLY_UP_LATE_DOWN'
  | 'EARLY_DOWN_LATE_UP'
  | 'MIXED';

export interface CloseFlavorInput {
  readonly day: number;
  readonly maxDays: number;
  readonly anchorId: AnchorId;
  readonly openJumps: readonly SessionJumpRecord[];
  readonly middayJumps: readonly SessionJumpRecord[];
  readonly closeJumps: readonly SessionJumpRecord[];
  readonly nextDayIsDividend: boolean;
  readonly flavorState: FlavorHistoryState;
}

export interface CloseFlavorResult {
  readonly pattern: ClosePatternKind;
  readonly line: string;
  readonly lineId: string;
  readonly nextFlavorState: FlavorHistoryState;
}

function classifyDayPattern(
  openJumps: readonly SessionJumpRecord[],
  middayJumps: readonly SessionJumpRecord[],
  closeJumps: readonly SessionJumpRecord[],
  nextDayIsDividend: boolean,
): ClosePatternKind {
  if (nextDayIsDividend) {
    return 'DIVIDEND_EVE';
  }

  // 用三拍純行情價差計算每檔全天漲跌（不含收盤發股息扣價）
  const dayNetByStock = new Map<StockId, number>();
  let earlyNetSum = 0;
  let closeNetSum = 0;
  let absSessionTotal = 0;

  for (const j of openJumps) {
    const d = j.newPrice - j.oldPrice;
    dayNetByStock.set(j.stockId, (dayNetByStock.get(j.stockId) ?? 0) + d);
    earlyNetSum += d;
    absSessionTotal += Math.abs(d);
  }
  for (const j of middayJumps) {
    const d = j.newPrice - j.oldPrice;
    dayNetByStock.set(j.stockId, (dayNetByStock.get(j.stockId) ?? 0) + d);
    earlyNetSum += d;
    absSessionTotal += Math.abs(d);
  }
  for (const j of closeJumps) {
    const d = j.newPrice - j.oldPrice;
    dayNetByStock.set(j.stockId, (dayNetByStock.get(j.stockId) ?? 0) + d);
    closeNetSum += d;
    absSessionTotal += Math.abs(d);
  }

  let upStocks = 0;
  let downStocks = 0;
  let flatStocks = 0;
  let absDayTotal = 0;

  for (const net of dayNetByStock.values()) {
    absDayTotal += Math.abs(net);
    if (net > 0) upStocks += 1;
    else if (net < 0) downStocks += 1;
    else flatStocks += 1;
  }

  // 早漲晚跌／早跌晚漲必須優先於 FLAT 判斷（否則早漲後吐回原點會誤判成沒動）
  if (earlyNetSum >= 20 && closeNetSum <= -20) {
    return 'EARLY_UP_LATE_DOWN';
  }
  if (earlyNetSum <= -20 && closeNetSum >= 20) {
    return 'EARLY_DOWN_LATE_UP';
  }
  if ((flatStocks >= 4 && absSessionTotal <= 40) || absDayTotal <= 20) {
    return 'FLAT';
  }
  if (upStocks >= 4 || (upStocks >= 3 && downStocks === 0)) {
    return 'BROAD_UP';
  }
  if (downStocks >= 4 || (downStocks >= 3 && upStocks === 0)) {
    return 'BROAD_DOWN';
  }
  return 'MIXED';
}

export function selectCloseFlavor(input: CloseFlavorInput): CloseFlavorResult {
  const {
    day,
    maxDays,
    anchorId,
    openJumps,
    middayJumps,
    closeJumps,
    nextDayIsDividend,
    flavorState,
  } = input;

  const isEveAllowed = nextDayIsDividend && day < maxDays;
  const pattern = classifyDayPattern(openJumps, middayJumps, closeJumps, isEveAllowed);
  const salt = `d${day}|CLOSE|close`;

  const pools: Record<ClosePatternKind, readonly CandidateLine[]> = {
    DIVIDEND_EVE: [
      { id: 'cl-div-1', text: '今天有漲有跌，明天收盤會發股息，想領現金可以留意！' },
      { id: 'cl-div-2', text: '今日收工囉！提醒一下，明天收盤就要發股息入袋！' },
      { id: 'cl-div-3', text: '尾盤結束，明天收盤是發股息日，記得看看哪些公司會發！' },
      { id: 'cl-div-4', text: '收盤鈴響！明天收盤就會發股息，留現金或持股先想想！' },
    ],
    BROAD_UP: [
      { id: 'cl-up-1', text: '今天多數公司都收紅，整個市場買氣熱呼呼！' },
      { id: 'cl-up-2', text: '收盤一片晴朗，今天不少股票都往上跳了一截！' },
      { id: 'cl-up-3', text: '今天大家搶著買進，多數股價都漂亮收高！' },
      { id: 'cl-up-4', text: '好熱鬧的一天！今天幾乎大家都在慶祝上漲！' },
    ],
    BROAD_DOWN: [
      { id: 'cl-dn-1', text: '今天大多數股票都往下跌，手上有留現金會安心許多！' },
      { id: 'cl-dn-2', text: '今天市場烏雲罩頂，不少人先賣出變現等明天消息。' },
      { id: 'cl-dn-3', text: '收盤普遍偏弱，遇到壞消息時留點現金最能撐住！' },
      { id: 'cl-dn-4', text: '今天跌的公司比較多，先冷靜一下，明天還有新消息！' },
    ],
    FLAT: [
      { id: 'cl-fl-1', text: '今天股價幾乎沒大動，大家都在等明天的新頭條！' },
      { id: 'cl-fl-2', text: '平靜的一天結束，買賣雙方都選擇先按兵不動。' },
      { id: 'cl-fl-3', text: '今天走勢穩穩的，沒有大起大落，正好喘口氣。' },
      { id: 'cl-fl-4', text: '收盤變動不大，大家好像都在保留體力等下一波！' },
    ],
    EARLY_UP_LATE_DOWN: [
      { id: 'cl-ud-1', text: '早上漲的幾檔，下午尾盤又跌回來一些，市場轉得真快！' },
      { id: 'cl-ud-2', text: '白天買氣很旺，收盤前不少人先收錢入袋，股價微微回吐。' },
      { id: 'cl-ud-3', text: '早盤衝高後尾盤降溫，果然不能只看早上就掉以輕心！' },
      { id: 'cl-ud-4', text: '前半場很熱鬧，尾盤大家改為保守，漲幅縮水了不少。' },
    ],
    EARLY_DOWN_LATE_UP: [
      { id: 'cl-du-1', text: '早上本來偏弱，尾盤買氣又拉了回來，真是戲劇化的一天！' },
      { id: 'cl-du-2', text: '前面跌了一段，收盤前有人趁便宜接手，股價回神不少！' },
      { id: 'cl-du-3', text: '低檔翻紅！原本大家很緊張，收盤前氣氛慢慢回暖了。' },
      { id: 'cl-du-4', text: '先蹲後跳的一天，早上沒亂慌的人總算鬆了口氣！' },
    ],
    MIXED: [
      { id: 'cl-mx-1', text: '今天有人歡呼有人嘆氣，選對受惠公司差很多喔！' },
      { id: 'cl-mx-2', text: '收盤漲跌各半，每家公司對新聞的反應都不太一樣！' },
      { id: 'cl-mx-3', text: '今天市場分頭走，分散放幾家公司會比押單家穩當。' },
      { id: 'cl-mx-4', text: '收盤有漲有跌，明天會換哪家公司上頭條呢？' },
    ],
  };

  const fallbackFact: CandidateLine = isEveAllowed
    ? { id: 'cl-fb-div', text: '今日收盤完成，明天收盤將發股息。' }
    : { id: 'cl-fb-gen', text: '今日三段交易結束，看看各檔收盤價吧。' };

  const picked =
    pickCandidate(
      flavorState.flavorSeed,
      salt,
      pools[pattern],
      flavorState.recentCloseLineIds,
      FLAVOR_LIMITS.closeMaxChars,
    ) ?? fallbackFact;

  let nextState: FlavorHistoryState = {
    ...flavorState,
    recentCloseLineIds: pushRecent(
      flavorState.recentCloseLineIds,
      picked.id,
      FLAVOR_LIMITS.recentHistorySize,
    ),
  };

  // 收盤結語可融入主播口癖（若當日早盤／盤中還沒講過口癖，且合併後 ≤ 36 字）
  const cpRes = tryApplyAnchorCatchphrase(
    nextState,
    anchorId,
    day,
    salt,
    picked.text,
    FLAVOR_LIMITS.closeMaxChars,
  );
  nextState = cpRes.nextFlavorState;

  return {
    pattern,
    line: cpRes.text,
    lineId: picked.id,
    nextFlavorState: nextState,
  };
}

/* ============================================================================
 * 槽位 3：電腦行動口白（≤ 18 字，每拍最多 1 隻講俏皮話，點名與互虧共用額度）
 * ============================================================================ */

export interface BotFlavorInput {
  readonly day: number;
  readonly maxDays: number;
  readonly period: 'OPEN' | 'MIDDAY';
  readonly seatIndex: number;
  readonly botId: string;
  readonly botRole: ActiveRole;
  readonly actionKind: BotActionKind;
  readonly primaryStockId?: StockId;
  readonly primaryQty?: number;
  readonly hadLossSell: boolean;
  readonly marketMostlyDown: boolean;
  readonly nextDayIsDividend: boolean;
  readonly sessionQuipUsed: boolean;
  readonly sessionBotActions: readonly SessionBotActionBrief[];
  readonly prevHumanTurnId?: string | null;
  readonly prevHumanTurnName?: string | null;
  readonly flavorState: FlavorHistoryState;
}

export interface BotFlavorResult {
  /** 若本隻電腦本拍不講俏皮話，回傳 null（畫面僅顯示簡短帳單、時長 1000ms） */
  readonly line: string | null;
  readonly lineId: string | null;
  readonly isBanter: boolean;
  readonly durationMs: number;
  readonly nextFlavorState: FlavorHistoryState;
}

function getBanterCap(maxDays: number): number {
  return maxDays <= 5 ? 2 : 4;
}

function getSessionOrdinal(day: number, period: 'OPEN' | 'MIDDAY'): number {
  return (day - 1) * 2 + (period === 'OPEN' ? 0 : 1);
}

function makeBotPairKey(roleA: ActiveRole, roleB: ActiveRole): string {
  return [roleA, roleB].sort().join('+');
}

export function selectBotFlavor(input: BotFlavorInput): BotFlavorResult {
  const {
    day,
    maxDays,
    period,
    seatIndex,
    botRole,
    actionKind,
    primaryQty,
    hadLossSell,
    marketMostlyDown,
    nextDayIsDividend,
    sessionQuipUsed,
    sessionBotActions,
    prevHumanTurnId,
    prevHumanTurnName,
    flavorState,
  } = input;

  // 嚴格上限：每個開盤或盤中時段，最多 1 隻電腦講俏皮話
  if (sessionQuipUsed || botRole === 'HUMAN') {
    return {
      line: null,
      lineId: null,
      isBanter: false,
      durationMs: PHASE_TIMINGS_MS.botTurnAutoMs,
      nextFlavorState: flavorState,
    };
  }

  const salt = `d${day}|${period}|bot|s${seatIndex}`;
  const sessionOrdinal = getSessionOrdinal(day, period);
  const banterCap = getBanterCap(maxDays);

  // 檢查是否符合「點名真人／電腦互虧」共用額度條件
  const canTriggerBanter =
    flavorState.banterUsedTotal < banterCap &&
    flavorState.banterLastDay < day &&
    sessionOrdinal - flavorState.banterLastSessionOrdinal >= 2;

  // --- 優先 1：公開交接友善點名真人（限剛交棒給本隻電腦，且該真人尚未被點名過） ---
  if (
    canTriggerBanter &&
    prevHumanTurnId &&
    prevHumanTurnName &&
    !flavorState.namedHumanIds.includes(prevHumanTurnId)
  ) {
    // 只在有合理互動且控制頻率（依雜湊約 50% 觸發，避免第 1 天一定用完）
    const roll = computeFlavorHash(`${flavorState.flavorSeed}|${salt}|humanName`) % 100;
    if (roll < 55) {
      const n = prevHumanTurnName.trim();
      let candidates: CandidateLine[] = [];
      if (botRole === 'BOT_RABBIT') {
        if (actionKind === 'BUY' && (primaryQty ?? 0) === 1) {
          candidates = [
            { id: 'bn-hu-r1', text: `${n}，換我試一張！` },
            { id: 'bn-hu-r2', text: `${n}，我先買一張喔！` },
          ];
        } else if (actionKind === 'BUY') {
          candidates = [
            { id: 'bn-hu-r3', text: `${n}，換我衝一波！` },
            { id: 'bn-hu-r4', text: `${n}，看我手腳多快！` },
          ];
        } else if (actionKind === 'WAIT') {
          candidates = [{ id: 'bn-hu-r5', text: `${n}，我這次先忍住！` }];
        } else {
          candidates = [{ id: 'bn-hu-r6', text: `${n}，換我調整一下！` }];
        }
      } else if (botRole === 'BOT_BEAR') {
        candidates =
          actionKind === 'WAIT'
            ? [
                { id: 'bn-hu-b1', text: `${n}，我也先等等看！` },
                { id: 'bn-hu-b2', text: `${n}，我先按兵不動。` },
              ]
            : [
                { id: 'bn-hu-b3', text: `${n}，換我穩穩進場！` },
                { id: 'bn-hu-b4', text: `${n}，換我配一下囉。` },
              ];
      } else if (botRole === 'BOT_TURTLE') {
        candidates =
          actionKind === 'WAIT'
            ? [
                { id: 'bn-hu-t1', text: `${n}，我先泡茶等等。` },
                { id: 'bn-hu-t2', text: `${n}，換我慢慢看喔。` },
              ]
            : [
                { id: 'bn-hu-t3', text: `${n}，換我慢慢挑！` },
                { id: 'bn-hu-t4', text: `${n}，我也來買一點。` },
              ];
      }

      // 超長名字後備短句（嚴格驗證填入名字後 ≤ 18 字）
      candidates.push({ id: 'bn-hu-short', text: `${n}，換我囉！` });

      const picked = pickCandidate(
        flavorState.flavorSeed,
        `${salt}|hn`,
        candidates,
        flavorState.recentBotLineIds,
        FLAVOR_LIMITS.botMaxChars,
      );
      if (picked) {
        return {
          line: picked.text,
          lineId: picked.id,
          isBanter: true,
          durationMs: PHASE_TIMINGS_MS.botQuipAutoMs,
          nextFlavorState: {
            ...flavorState,
            recentBotLineIds: pushRecent(
              flavorState.recentBotLineIds,
              picked.id,
              FLAVOR_LIMITS.recentHistorySize,
            ),
            banterUsedTotal: flavorState.banterUsedTotal + 1,
            banterLastDay: day,
            banterLastSessionOrdinal: sessionOrdinal,
            namedHumanIds: [...flavorState.namedHumanIds, prevHumanTurnId],
          },
        };
      }
    }
  }

  // --- 優先 2：電腦之間互虧（限本拍已有他隻電腦公開動作，且該對尚未互虧過） ---
  if (canTriggerBanter && sessionBotActions.length > 0) {
    for (const prev of sessionBotActions) {
      if (prev.role === botRole || prev.role === 'HUMAN') continue;
      const pairKey = makeBotPairKey(botRole, prev.role);
      if (flavorState.banterBotPairs.includes(pairKey)) continue;

      let pairCandidates: CandidateLine[] = [];

      if (botRole === 'BOT_RABBIT' && prev.role === 'BOT_TURTLE' && prev.actionKind === 'WAIT' && actionKind === 'BUY') {
        pairCandidates = [
          { id: 'bn-rt-1', text: '龜龜泡茶，我先跳一步！' },
          { id: 'bn-rt-2', text: '穩穩龜慢慢喝，我先衝！' },
        ];
      } else if (botRole === 'BOT_TURTLE' && prev.role === 'BOT_RABBIT' && prev.actionKind === 'BUY' && actionKind === 'WAIT') {
        pairCandidates = [
          { id: 'bn-tr-1', text: '兔兔跑好快，我慢慢看。' },
          { id: 'bn-tr-2', text: '衝衝兔別跌倒，我先喝茶。' },
        ];
      } else if (botRole === 'BOT_BEAR' && prev.role === 'BOT_RABBIT' && prev.actionKind === 'BUY') {
        pairCandidates = [
          { id: 'bn-br-1', text: '兔兔又衝了，我先分散！' },
          { id: 'bn-br-2', text: '看兔兔這麼拚，我穩一點。' },
        ];
      } else if (botRole === 'BOT_TURTLE' && prev.role === 'BOT_BEAR' && prev.actionKind === 'BUY' && actionKind === 'WAIT') {
        pairCandidates = [
          { id: 'bn-tb-1', text: '平衡熊出手了，我再等等。' },
          { id: 'bn-tb-2', text: '熊熊買好了，我茶還沒涼。' },
        ];
      } else if (botRole === 'BOT_BEAR' && prev.role === 'BOT_TURTLE' && prev.actionKind === 'WAIT' && actionKind === 'BUY') {
        pairCandidates = [
          { id: 'bn-bt-1', text: '龜龜不動，我補一點分散。' },
          { id: 'bn-bt-2', text: '穩穩龜觀望，我小買一筆。' },
        ];
      }

      if (pairCandidates.length > 0) {
        const picked = pickCandidate(
          flavorState.flavorSeed,
          `${salt}|pair|${pairKey}`,
          pairCandidates,
          flavorState.recentBotLineIds,
          FLAVOR_LIMITS.botMaxChars,
        );
        if (picked) {
          return {
            line: picked.text,
            lineId: picked.id,
            isBanter: true,
            durationMs: PHASE_TIMINGS_MS.botQuipAutoMs,
            nextFlavorState: {
              ...flavorState,
              recentBotLineIds: pushRecent(
                flavorState.recentBotLineIds,
                picked.id,
                FLAVOR_LIMITS.recentHistorySize,
              ),
              banterUsedTotal: flavorState.banterUsedTotal + 1,
              banterLastDay: day,
              banterLastSessionOrdinal: sessionOrdinal,
              banterBotPairs: [...flavorState.banterBotPairs, pairKey],
            },
          };
        }
      }
    }
  }

  // --- 優先 3：一般角色俏皮話（依雜湊機率輪流由其中 1 隻發言，讓每拍不會千篇一律都是第一隻電腦開口） ---
  // seatIndex 越靠前機率略低（約 45%），把講話機會均勻分給後面的熊與龜
  const speakChance = seatIndex <= 1 ? 45 : seatIndex === 2 ? 65 : 85;
  const speakRoll = computeFlavorHash(`${flavorState.flavorSeed}|${salt}|speak`) % 100;
  if (speakRoll >= speakChance) {
    return {
      line: null,
      lineId: null,
      isBanter: false,
      durationMs: PHASE_TIMINGS_MS.botTurnAutoMs,
      nextFlavorState: flavorState,
    };
  }

  let rolePool: CandidateLine[] = [];

  if (botRole === 'BOT_RABBIT') {
    if (hadLossSell || (marketMostlyDown && actionKind === 'SELL')) {
      rolePool = [
        { id: 'qt-r-dn1', text: '我先收手，耳朵休息！' },
        { id: 'qt-r-dn2', text: '哎呀太晃了，先退一步！' },
        { id: 'qt-r-dn3', text: '風太大，兔子先躲一下！' },
        { id: 'qt-r-dn4', text: '下次我會先看清楚再跳！' },
      ];
    } else if (actionKind === 'BUY' || actionKind === 'MIXED') {
      rolePool = [
        { id: 'qt-r-by1', text: '我才沒有跳太快！' },
        { id: 'qt-r-by2', text: '看起來好刺激，衝呀！' },
        { id: 'qt-r-by3', text: '耳朵發熱了，先買再說！' },
        { id: 'qt-r-by4', text: '這波一定要跟上節奏！' },
      ];
    } else if (actionKind === 'SELL') {
      rolePool = [
        { id: 'qt-r-sl1', text: '先收一點錢口袋才踏實！' },
        { id: 'qt-r-sl2', text: '換點現金，等下繼續衝！' },
        { id: 'qt-r-sl3', text: '見好就收，兔子也懂！' },
      ];
    } else {
      rolePool = [
        { id: 'qt-r-wt1', text: '忍住！耳朵先按兵不動！' },
        { id: 'qt-r-wt2', text: '難得冷靜，我先看看！' },
        { id: 'qt-r-wt3', text: '這次先不跳，等等再上！' },
      ];
    }
  } else if (botRole === 'BOT_BEAR') {
    if (marketMostlyDown && (actionKind === 'SELL' || actionKind === 'WAIT')) {
      rolePool = [
        { id: 'qt-b-dn1', text: '留好現金，下雨也不慌。' },
        { id: 'qt-b-dn2', text: '先保護荷包，等好消息。' },
        { id: 'qt-b-dn3', text: '風浪大，安全墊最重要。' },
      ];
    } else if (actionKind === 'BUY' || actionKind === 'MIXED') {
      rolePool = [
        { id: 'qt-b-by1', text: '雞蛋不放同一個籃子！' },
        { id: 'qt-b-by2', text: '分散買一點，睡得比較穩。' },
        { id: 'qt-b-by3', text: '算好比例再出手最安心。' },
        { id: 'qt-b-by4', text: '一家一點點，不怕踩雷。' },
      ];
    } else if (actionKind === 'SELL') {
      rolePool = [
        { id: 'qt-b-sl1', text: '這檔變重了，先減輕一點。' },
        { id: 'qt-b-sl2', text: '先換點現金回來備用。' },
        { id: 'qt-b-sl3', text: '調整一下比例更舒服。' },
      ];
    } else {
      rolePool = [
        { id: 'qt-b-wt1', text: '比例剛剛好，這拍先等等。' },
        { id: 'qt-b-wt2', text: '先留現金，看下一則消息。' },
        { id: 'qt-b-wt3', text: '不急不急，平衡最重要。' },
      ];
    }
  } else if (botRole === 'BOT_TURTLE') {
    if (nextDayIsDividend && actionKind === 'BUY') {
      rolePool = [
        { id: 'qt-t-dv1', text: '明天發股息，慢慢存一張。' },
        { id: 'qt-t-dv2', text: '穩穩買進，坐等領現金！' },
      ];
    } else if (actionKind === 'BUY' || actionKind === 'MIXED') {
      rolePool = [
        { id: 'qt-t-by1', text: '慢慢挑穩健股，不搶快。' },
        { id: 'qt-t-by2', text: '穩穩的步調最適合我。' },
        { id: 'qt-t-by3', text: '選安心的公司慢慢存！' },
      ];
    } else if (actionKind === 'SELL') {
      rolePool = [
        { id: 'qt-t-sl1', text: '這檔太晃了，我先放手。' },
        { id: 'qt-t-sl2', text: '存點現金比較安心喔。' },
      ];
    } else {
      rolePool = [
        { id: 'qt-t-wt1', text: '茶還熱，我先等等。' },
        { id: 'qt-t-wt2', text: '不急著出手，慢慢看戲。' },
        { id: 'qt-t-wt3', text: '穩穩龜最擅長就是等！' },
        { id: 'qt-t-wt4', text: '先喝口茶，看下則新聞。' },
      ];
    }
  }

  const picked = pickCandidate(
    flavorState.flavorSeed,
    salt,
    rolePool,
    flavorState.recentBotLineIds,
    FLAVOR_LIMITS.botMaxChars,
  );

  // 若候選全在近期用過，依規格「先退回短事實句」（即不強行塞重複俏皮話，維持 1000ms 帳單）
  if (!picked) {
    return {
      line: null,
      lineId: null,
      isBanter: false,
      durationMs: PHASE_TIMINGS_MS.botTurnAutoMs,
      nextFlavorState: flavorState,
    };
  }

  return {
    line: picked.text,
    lineId: picked.id,
    isBanter: false,
    durationMs: PHASE_TIMINGS_MS.botQuipAutoMs,
    nextFlavorState: {
      ...flavorState,
      recentBotLineIds: pushRecent(
        flavorState.recentBotLineIds,
        picked.id,
        FLAVOR_LIMITS.recentHistorySize,
      ),
    },
  };
}
