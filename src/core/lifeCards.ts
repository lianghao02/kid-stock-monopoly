/**
 * 輕量「生活消費小卡（需要 vs 想要）」模組（第二階段 Part 2）
 *
 * 設計原則：
 * 1. 100% 純函式、零 DOM 依賴、不觸碰市場主 RngState（以獨立 FNV-1a 雜湊挑卡）。
 * 2. 依局數分層（A+B）：
 *    - 5 天快局：第 2 天出 1 張「想要卡」（自願二選一，零扣錢挫敗）。
 *    - 10 天雙週局：第 3 天出 1 張「想要卡」、第 7 天出 1 張「需要卡」（預備金考驗）。
 * 3. 需要卡防呆：絕不強制折價賣股、現金絕不變負；現金不夠則扣至 $0 並記「預備金不足」供賽後復盤。
 */

import { computeFlavorHash } from './flavorCopy.ts';
import type {
  GameLength,
  LifeCardDefinition,
  LifeCardKind,
  LifeCardOutcome,
  PlayerState,
} from './types.ts';

export const WANT_LIFE_CARDS: readonly LifeCardDefinition[] = [
  {
    id: 'LC_WANT_DINO',
    kind: 'WANT',
    title: '街角玩具店：限量恐龍模型',
    description: '超炫的限量恐龍模型特價 $100！你可以買下來享受快樂，也可以忍住把錢省下來買股票。',
    cost: 100,
    buyLabel: '買下來！獲得快樂貼紙（-$100）',
    skipLabel: '先忍住，存起來投資（$0）',
    badgeText: '恐龍模型小確幸',
  },
  {
    id: 'LC_WANT_PARK',
    kind: 'WANT',
    title: '週末快閃：小鎮遊樂園套票',
    description: '朋友約去小鎮遊樂園玩一整天，門票要 $100。要開心花錢，還是先把這筆錢留在撲滿？',
    cost: 100,
    buyLabel: '開心去玩！獲得快樂貼紙（-$100）',
    skipLabel: '下次再去，先把錢存起來（$0）',
    badgeText: '遊樂園快樂回憶',
  },
  {
    id: 'LC_WANT_SKATE',
    kind: 'WANT',
    title: '運動用品店：發光溜冰鞋',
    description: '最新款會發光的溜冰鞋只要 $100！這屬於「想要」的花費，你會怎麼安排這筆錢？',
    cost: 100,
    buyLabel: '買這雙鞋！獲得快樂貼紙（-$100）',
    skipLabel: '不急著買，先留現金投資（$0）',
    badgeText: '閃亮溜冰鞋貼紙',
  },
];

export const NEED_LIFE_CARDS: readonly LifeCardDefinition[] = [
  {
    id: 'LC_NEED_BIKE',
    kind: 'NEED',
    title: '突發狀況：腳踏車爆胎修理',
    description: '上學每天騎的腳踏車爆胎了，修車需要 $80！這屬於「需要」的花費，來看看你的緊急預備金夠不夠。',
    cost: 80,
    buyLabel: '用預備金付清修車（-$80）',
    skipLabel: '現金不夠，記下來下次多留預備金',
    badgeText: '預備金神救援',
  },
  {
    id: 'LC_NEED_BAG',
    kind: 'NEED',
    title: '突發狀況：書包背帶斷了',
    description: '書包背帶突然斷掉裝不了課本，換新書包要 $80！有留緊急預備金就能輕鬆解決。',
    cost: 80,
    buyLabel: '用預備金換新書包（-$80）',
    skipLabel: '現金不夠，記下來下次多留預備金',
    badgeText: '預備金神救援',
  },
  {
    id: 'LC_NEED_SHOE',
    kind: 'NEED',
    title: '突發狀況：體育課球鞋開口笑',
    description: '跑操場時球鞋鞋底開口笑了，必須換一雙 $80 的新球鞋！考驗手邊預備金夠不夠。',
    cost: 80,
    buyLabel: '用預備金買新球鞋（-$80）',
    skipLabel: '現金不夠，記下來下次多留預備金',
    badgeText: '預備金神救援',
  },
];

/** 查詢該天是否安排生活消費小卡（5 天局第 2 天想要；10 天局第 3 天想要、第 7 天需要） */
export function getScheduledLifeCardKind(
  day: number,
  maxDays: GameLength,
): LifeCardKind | null {
  if (maxDays === 5) {
    return day === 2 ? 'WANT' : null;
  }
  if (day === 3) return 'WANT';
  if (day === 7) return 'NEED';
  return null;
}

/** 依獨立雜湊挑選本日生活消費小卡（絕不消耗主 RNG） */
export function pickLifeCardForDay(
  seed: number,
  day: number,
  maxDays: GameLength,
): LifeCardDefinition | null {
  const kind = getScheduledLifeCardKind(day, maxDays);
  if (!kind) return null;
  const pool = kind === 'WANT' ? WANT_LIFE_CARDS : NEED_LIFE_CARDS;
  const idx = computeFlavorHash(`${seed}|d${day}|max${maxDays}|life|${kind}`) % pool.length;
  return pool[idx] ?? pool[0] ?? null;
}

/** 決定電腦角色面對生活消費小卡的性格反應 */
export function decideBotLifeCardChoice(
  player: PlayerState,
  card: LifeCardDefinition,
): 'BUY' | 'SKIP' | 'ACKNOWLEDGE' {
  if (card.kind === 'NEED') {
    return 'ACKNOWLEDGE';
  }
  // 想要卡：衝衝兔愛買、平衡熊只在水源充足時買、穩穩龜忍住存錢
  if (player.role === 'BOT_RABBIT') {
    return player.cash >= card.cost ? 'BUY' : 'SKIP';
  }
  if (player.role === 'BOT_BEAR') {
    return player.cash >= card.cost + 250 ? 'BUY' : 'SKIP';
  }
  return 'SKIP';
}

/** 套用單一玩家對生活消費小卡的決策結果（絕不讓現金變負、不強制賣股） */
export function applyLifeCardToPlayer(
  player: PlayerState,
  card: LifeCardDefinition,
  choice: 'BUY' | 'SKIP' | 'ACKNOWLEDGE',
): { readonly player: PlayerState; readonly outcome: LifeCardOutcome } {
  if (card.kind === 'WANT') {
    if (choice === 'BUY' && player.cash >= card.cost) {
      return {
        player: {
          ...player,
          cash: player.cash - card.cost,
          stats: {
            ...player.stats,
            happyBadges: (player.stats.happyBadges ?? 0) + 1,
          },
        },
        outcome: {
          playerId: player.id,
          cardId: card.id,
          kind: 'WANT',
          chosen: 'BUY',
          amountSpent: card.cost,
        },
      };
    }
    return {
      player,
      outcome: {
        playerId: player.id,
        cardId: card.id,
        kind: 'WANT',
        chosen: 'SKIP',
        amountSpent: 0,
      },
    };
  }

  // NEED 需要卡：現金足夠直接扣清並記預備金過關；不足則扣至 $0 並記預備金不足（絕不強制賣股）
  if (player.cash >= card.cost) {
    return {
      player: {
        ...player,
        cash: player.cash - card.cost,
        stats: {
          ...player.stats,
          emergencyCovered: (player.stats.emergencyCovered ?? 0) + 1,
        },
      },
      outcome: {
        playerId: player.id,
        cardId: card.id,
        kind: 'NEED',
        chosen: 'COVERED',
        amountSpent: card.cost,
      },
    };
  }

  const paid = player.cash;
  return {
    player: {
      ...player,
      cash: 0,
      stats: {
        ...player.stats,
        emergencyShortfalls: (player.stats.emergencyShortfalls ?? 0) + 1,
      },
    },
    outcome: {
      playerId: player.id,
      cardId: card.id,
      kind: 'NEED',
      chosen: 'SHORTFALL',
      amountSpent: paid,
    },
  };
}
