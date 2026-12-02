/** 交易室共用操作圖示與離線插畫。 */
import { resolveAnchorId } from '../core/flavorCopy.ts';
import type {
  EventCategory,
  MiddayBranchKind,
  SeatIndex,
  SessionPeriod,
  StockId,
  VolatilityStars,
  WeatherType,
} from '../core/types.ts';

export const SEAT_COLORS: Readonly<
  Record<SeatIndex, { readonly main: string; readonly soft: string; readonly label: string }>
> = {
  0: { main: '#845728', soft: '#F1E2CD', label: '第 1 席' },
  1: { main: '#3F667D', soft: '#DCEAF0', label: '第 2 席' },
  2: { main: '#765878', soft: '#EADFED', label: '第 3 席' },
  3: { main: '#53617A', soft: '#E2E8F4', label: '第 4 席' },
};

export const HUMAN_AVATAR_OPTIONS: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'fox', label: '小狐狸' },
  { id: 'cat', label: '小花貓' },
  { id: 'dog', label: '小狗' },
  { id: 'panda', label: '小熊貓' },
];

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getWeatherMeta(weather: WeatherType): { readonly label: string; readonly emoji: string } {
  switch (weather) {
    case 'SUNNY':
      return { label: '好消息', emoji: '☀️' };
    case 'CLOUDY':
      return { label: '不一定', emoji: '⛅' };
    case 'STORMY':
      return { label: '壞消息', emoji: '⛈️' };
  }
}

export function getPeriodMeta(period: SessionPeriod): {
  readonly label: string;
  readonly emoji: string;
  readonly color: string;
} {
  switch (period) {
    case 'OPEN':
      return { label: '開盤', emoji: '🌅', color: 'var(--session-open)' };
    case 'MIDDAY':
      return { label: '盤中', emoji: '☀️', color: 'var(--session-midday)' };
    case 'CLOSE':
      return { label: '收盤', emoji: '🌆', color: 'var(--session-close)' };
  }
}

export function getBranchKindMeta(kind: MiddayBranchKind): {
  readonly label: string;
  readonly emoji: string;
} {
  switch (kind) {
    case 'ESCALATE':
      return { label: '事情變大了', emoji: '🔥' };
    case 'REVERSAL':
      return { label: '事情有轉折', emoji: '🔄' };
    case 'SPILLOVER':
      return { label: '影響到別家', emoji: '🌊' };
    case 'BREAKING':
      return { label: '突發插播', emoji: '🚨' };
  }
}

export function getStarRiskLabel(stars: VolatilityStars): string {
  switch (stars) {
    case 1:
      return '起伏小';
    case 2:
      return '起伏中';
    case 3:
      return '起伏大';
  }
}

export function renderStarsHtml(stars: VolatilityStars): string {
  const filled = '<span class="star-filled" aria-hidden="true">★</span>'.repeat(stars);
  const empty = '<span class="star-empty" aria-hidden="true">☆</span>'.repeat(3 - stars);
  return `${filled}${empty} <span>(${getStarRiskLabel(stars)})</span>`;
}

const STOCK_ART: Readonly<Record<StockId, string>> = {
  MILK: 'milk',
  SOLAR: 'solar',
  SHIP: 'ship',
  ROBO: 'robot',
  ROCKET: 'rocket',
};

const AVATAR_ART = ['fox', 'cat', 'dog', 'panda', 'rabbit', 'bear', 'turtle', 'owl', 'penguin', 'shiba'] as const;

const ICON_PATHS = {
  piggy: '<path fill="var(--gold-soft)" d="M4 11c0-3.5 3.1-6 7.2-6H15l3-2v4a6 6 0 0 1 2.4 3H23v5h-2.6a6 6 0 0 1-2.4 2.7V21h-3v-2H9v2H6v-3.5A6.4 6.4 0 0 1 4 13Z"/><path d="M4 11H3a1.7 1.7 0 0 1-1.5-2.6M10 8h3m4 3h.01"/>',
  television: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="m8 2 4 3 4-3M7 22h10M17 10h2m-2 4h2"/><rect x="5" y="8" width="9" height="8" rx="1"/>',
  paper: '<rect x="4" y="3" width="15" height="18" rx="2"/><path d="M19 8h2v10a3 3 0 0 1-3 3M8 7h7M8 11h3v4H8zM14 11h2M14 14h2M8 18h8"/>',
  book: '<path d="M3 5c4-1 7 0 9 2v13c-3-2-6-2-9-1V5Zm18 0c-4-1-7 0-9 2v13c3-2 6-2 9-1V5Z"/><path d="M6 9l3 1m-3 3l3 1m6-4 3-1m-3 5 3-1"/>',
  sun: '<circle cx="12" cy="12" r="4" fill="var(--gold-soft, #FAE6B7)"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  sunrise: '<path d="M3 17h18M6 21h12M8 17a4 4 0 1 1 8 0M12 4v2M4.5 9.5 6 11m13.5-1.5L18 11"/>',
  sunset: '<path d="M3 17h18M7 21h10M7 17a5 5 0 1 1 10 0M12 3v5m-2-2 2 2 2-2"/>',
  cloud: '<path d="M10 5a4 4 0 0 0-5 5m1 8h13a3 3 0 0 0 0-6h-2a5 5 0 0 0-9-1H6a3.5 3.5 0 0 0 0 7Z" fill="var(--bg-surface, #FFF9EB)"/>',
  storm: '<path d="M6 15h13a3 3 0 0 0 0-6h-2a5 5 0 0 0-9-1H6a3.5 3.5 0 0 0 0 7Z" fill="var(--info-bg, #E6F1E9)"/><path d="m12 15-3 5h3l-1 3 5-6h-3"/>',
  trend: '<path d="M3 19h18M5 15l5-5 4 3 6-8m-4 0h4v4"/>',
  downChart: '<path d="M3 5v14h18M6 8l4 4 4-2 6 6m-4 0h4v-4"/>',
  up: '<path d="M12 19V5m-5 5 5-5 5 5"/>',
  down: '<path d="M12 5v14m-5-5 5 5 5-5"/>',
  flat: '<path d="M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  bolt: '<path d="m13 2-8 12h6l-1 8 9-13h-6l1-7Z"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="M20 12H4l6-6m-6 6 6 6"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  wallet: '<path d="M20 9V6H6a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h14v-4M3 9h17a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-5a3.5 3.5 0 1 1 0-7Z"/><path d="M16 12.5h1"/>',
  coins: '<ellipse cx="9" cy="6" rx="5" ry="2.5"/><path d="M4 6v8c0 1.4 2.2 2.6 5 2.6M4 10c0 1.4 2.2 2.6 5 2.6h1"/><ellipse cx="16.5" cy="13" rx="4.5" ry="2.5"/><path d="M12 13v5c0 1.4 2 2.5 4.5 2.5S21 19.4 21 18v-5"/>',
  chat: '<path d="M20 11.5a7 7 0 0 1-7 7H8l-4 3v-5a7 7 0 0 1 4.5-12h4.5a7 7 0 0 1 7 7Z"/><path d="M8 11h8m-8 3h5"/>',
  save: '<path d="M4 4h12l4 4v12H4zM8 4v6h8V4M8 20v-6h8v6"/>',
  sound: '<path d="M3 9h4l6-4v14l-6-4H3zm13 0a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  soundOff: '<path d="M3 9h4l6-4v14l-6-4H3zm13 1 5 5m0-5-5 5"/>',
  world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 4 5 14 0 18m0-18c-5 4-5 14 0 18"/>',
  tool: '<path d="M15 4a5 5 0 0 0-6 6l-5 5a3 3 0 1 0 4 4l5-5a5 5 0 0 0 6-6l-3 3-3-3 3-3z"/>',
  flag: '<path d="M5 21V4m0 1c6-5 8 4 14 0v11c-6 4-8-5-14 0"/>',
  factory: '<path d="M3 21V11l6 3V9l6 4V5h4l2 16zM7 17h2m2 0h2m2 0h2"/>',
  alert: '<path d="M12 3 2 20h20L12 3Zm0 6v5m0 3h.01"/>',
  turn: '<path d="M6 8h13l-4-4m4 4-4 4m3 4H5l4-4m-4 4 4 4"/>',
} as const;

export function renderUiIcon(icon: keyof typeof ICON_PATHS, size = 20): string {
  return '<svg class="ui-icon" width="' + size + '" height="' + size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    ICON_PATHS[icon] + '</svg>';
}

const CATEGORY_ICONS: Readonly<Record<EventCategory, keyof typeof ICON_PATHS>> = {
  INTERNATIONAL: 'world',
  DISASTER: 'storm',
  MANMADE: 'tool',
  POLITICS: 'flag',
  ECONOMY: 'coins',
  CORPORATE: 'factory',
};

export function renderCategoryIcon(category: EventCategory, size = 15): string {
  return renderUiIcon(CATEGORY_ICONS[category], size);
}

const PERIOD_ICONS = { OPEN: 'sunrise', MIDDAY: 'sun', CLOSE: 'sunset' } as const;

export function renderPeriodIcon(period: SessionPeriod, size = 18): string {
  return renderUiIcon(PERIOD_ICONS[period], size);
}

function renderIllustrationSvg(file: string, size: number): string {
  return '<svg class="game-art" width="' + size + '" height="' + size +
    '" viewBox="0 0 96 96" aria-hidden="true" focusable="false">' +
    '<image href="./art/' + file + '.webp" width="96" height="96"/></svg>';
}

export function renderStockIconSvg(stockId: StockId, size = 36): string {
  return renderIllustrationSvg(STOCK_ART[stockId], size);
}

export function renderWeatherSvg(weather: WeatherType, size = 24): string {
  const icon = weather === 'SUNNY' ? 'sun' : weather === 'STORMY' ? 'storm' : 'cloud';
  return renderUiIcon(icon, size);
}

export function renderPriceChange(delta: number, stockId?: StockId): string {
  const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const label = delta > 0 ? `漲 ${delta} 元` : delta < 0 ? `跌 ${Math.abs(delta)} 元` : '沒變';
  const testId = stockId ? ` data-testid="stock-delta-${stockId}"` : '';
  return `<span class="delta-pill tabular-nums delta-pill--${direction}"${testId}>${renderUiIcon(direction, 14)} <span>${label}</span></span>`;
}

export function renderAvatarSvg(avatarId: string, size = 44): string {
  const id = AVATAR_ART.find((avatar) => avatar === avatarId) ?? resolveAnchorId(undefined, avatarId);
  return renderIllustrationSvg(id, size);
}

export function renderRotateTabletSvg(): string {
  return '<svg class="portrait-guard__icon" viewBox="0 0 96 96" fill="none" aria-hidden="true">' +
    '<rect x="25" y="13" width="46" height="70" rx="11" fill="#FFF8E9" stroke="#23443D" stroke-width="3"/>' +
    '<rect x="31" y="21" width="34" height="48" rx="5" fill="#DFEEE5"/>' +
    '<path d="M40 56V35h14v21zm3-15h8m-8 6h8" stroke="#26594E" stroke-width="2.5" stroke-linecap="round"/>' +
    '<path d="M78 26a30 30 0 0 1 1 32m-5-8 5 8 8-5" stroke="#A45E20" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="48" cy="76" r="2.7" fill="#23443D"/></svg>';
}

export function renderTrophySvg(size = 38): string {
  return renderIllustrationSvg('trophy', size);
}

export function renderSoundSvg(muted: boolean, size = 24): string {
  return renderUiIcon(muted ? 'soundOff' : 'sound', size);
}

export function renderBookSvg(size = 24): string {
  return renderUiIcon('book', size);
}

/** 背景音樂獨立開關圖示（音符開／關） */
export function renderMusicSvg(bgmMuted: boolean, size = 22): string {
  if (bgmMuted) {
    return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><path d="M3 3l18 18"/></svg>`;
  }
  return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
}

/** 主播語音播報獨立開關圖示（麥克風開／關） */
export function renderVoiceSvg(voiceMuted: boolean, size = 22): string {
  if (voiceMuted) {
    return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4m-3 0h6"/><path d="M3 3l18 18"/></svg>`;
  }
  return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4m-3 0h6"/></svg>`;
}

/** 撲滿插圖（現金 < 200 自動切換瘦瘦冒汗撲滿） */
export function renderPiggyArt(isLow: boolean, size = 36): string {
  const file = isLow ? 'piggy-low' : 'piggy-bank';
  return `<img class="game-art game-art--piggy" src="./art/${file}.webp" width="${size}" height="${size}" alt="" decoding="async" />`;
}

const LIFE_CARD_ART: Readonly<Record<string, string>> = {
  LC_WANT_DINO: 'life-dino',
  LC_WANT_PARK: 'life-park',
  LC_WANT_SKATE: 'life-skate',
  LC_NEED_BIKE: 'life-bike',
  LC_NEED_BAG: 'life-bag',
  LC_NEED_SHOE: 'life-shoe',
};

/** 6 張生活消費小卡插圖 */
export function renderLifeCardArt(cardId: string, size = 84): string {
  const file = LIFE_CARD_ART[cardId] ?? 'life-dino';
  return `<img class="game-art game-art--life" src="./art/${file}.webp" width="${size}" height="${size}" alt="" decoding="async" />`;
}

/** 漲破 $250 拆股（1 張變 2 張）橫幅插圖 */
export function renderStockSplitArt(width = 76, height = 48): string {
  return `<img class="game-art game-art--split" src="./art/stock-split.webp" width="${width}" height="${height}" alt="" decoding="async" />`;
}

/** 結算頁快樂貼紙／預備金過關小徽章插圖 */
export function renderBadgeArt(kind: 'happy' | 'shield', size = 20): string {
  const file = kind === 'happy' ? 'badge-happy' : 'badge-shield';
  return `<img class="game-art game-art--badge" src="./art/${file}.webp" width="${size}" height="${size}" alt="" decoding="async" />`;
}

const NEWS_CATEGORY_ART: Readonly<Record<EventCategory, string>> = {
  INTERNATIONAL: 'news-international',
  DISASTER: 'news-disaster',
  MANMADE: 'news-manmade',
  POLITICS: 'news-politics',
  ECONOMY: 'news-economy',
  CORPORATE: 'news-corporate',
};

/** 六大新聞分類頭版滿版插圖（148×74 緊湊呈現不撐破 1024×680） */
export function renderNewsCategoryArt(category: EventCategory): string {
  const file = NEWS_CATEGORY_ART[category];
  return `<img class="game-art game-art--news-banner" src="./art/${file}.webp" width="148" height="74" alt="" decoding="async" />`;
}
