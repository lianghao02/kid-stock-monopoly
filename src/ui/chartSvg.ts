/**
 * 股價走勢 SVG 元件庫（schemaVersion: 2）
 * 1. renderMiniIntradaySvg：交易視窗中的本日開盤、盤中與收盤迷你走勢
 * 2. renderPriceChartSvg：下單彈窗「近 15 拍（最多 5 日）大圓點折線圖」
 * 鐵律：僅標示中性最高／最低價，嚴禁任何買賣建議文案或誘導色
 */

import { GAME_CONFIG } from '../core/config.ts';
import type { IntradayPrices, SessionPeriod } from '../core/types.ts';

export interface MiniIntradayChartParams {
  readonly dayStartPrice: number;
  readonly intraday: IntradayPrices;
}

/** 嵌入股票卡內之「本日 開→中→收」迷你三點走勢圖 */
export function renderMiniIntradaySvg({
  dayStartPrice,
  intraday,
}: MiniIntradayChartParams): string {
  const w = 78;
  const h = 30;
  const padX = 10;
  const padY = 6;
  const xs = [padX, w / 2, w - padX] as const;

  const knownPrices: number[] = [dayStartPrice, intraday.open];
  if (intraday.midday !== null) knownPrices.push(intraday.midday);
  if (intraday.close !== null) knownPrices.push(intraday.close);

  const rawMin = Math.min(...knownPrices);
  const rawMax = Math.max(...knownPrices);
  const span = Math.max(20, rawMax - rawMin);
  const minBound = rawMin - span * 0.15;
  const maxBound = rawMax + span * 0.15;

  const mapY = (price: number): number => {
    const ratio = (maxBound - price) / Math.max(1, maxBound - minBound);
    return padY + ratio * (h - padY * 2);
  };

  const baseLineY = mapY(dayStartPrice);
  const pts: { readonly x: number; readonly y: number; readonly val: number }[] = [
    { x: xs[0], y: mapY(intraday.open), val: intraday.open },
  ];
  if (intraday.midday !== null) {
    pts.push({ x: xs[1], y: mapY(intraday.midday), val: intraday.midday });
  }
  if (intraday.close !== null) {
    pts.push({ x: xs[2], y: mapY(intraday.close), val: intraday.close });
  }

  const latestVal = pts[pts.length - 1]?.val ?? intraday.open;
  const strokeColor =
    latestVal > dayStartPrice ? 'var(--up-text)' : latestVal < dayStartPrice ? 'var(--down-text)' : 'var(--flat-text)';

  const polyline =
    pts.length > 1
      ? `<polyline fill="none" stroke="${strokeColor}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${pts
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' ')}" />`
      : '';

  const solidDots = pts
    .map(
      (p) =>
        `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="var(--bg-surface)" stroke="${strokeColor}" stroke-width="2.2" />`,
    )
    .join('');

  const pendingSlots = xs
    .slice(pts.length)
    .map(
      (x) =>
        `<circle cx="${x.toFixed(1)}" cy="${baseLineY.toFixed(1)}" r="2.6" fill="none" stroke="var(--flat-border)" stroke-width="1.5" stroke-dasharray="2 2" />`,
    )
    .join('');

  return `<svg class="mini-sparkline-svg" viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <line x1="4" y1="${baseLineY.toFixed(1)}" x2="${w - 4}" y2="${baseLineY.toFixed(1)}" stroke="var(--border-soft)" stroke-width="1.2" stroke-dasharray="3 2" />
    ${polyline}
    ${solidDots}
    ${pendingSlots}
  </svg>`;
}

export interface PriceChartParams {
  readonly priceHistory: readonly number[];
  readonly currentDay: number;
  readonly currentPeriod: SessionPeriod;
}

/** 下單彈窗：近 15 拍（約 5 個交易日）大圓點折線圖，零買賣暗示 */
export function renderPriceChartSvg({
  priceHistory,
  currentDay,
  currentPeriod,
}: PriceChartParams): string {
  const safeHistory = priceHistory.length > 0 ? priceHistory : [100];
  // 取最近 15 拍（約近 5 日 × 3 拍）
  const recent = safeHistory.slice(-15);
  const count = recent.length;

  const width = 620;
  const height = 156;
  const padLeft = 48;
  const padRight = 30;
  const padTop = 30;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const dataMin = Math.min(...recent);
  const dataMax = Math.max(...recent);
  const minY = Math.max(GAME_CONFIG.minStockPrice, Math.floor((dataMin - 20) / 10) * 10);
  const maxY = Math.min(GAME_CONFIG.maxStockPrice, Math.ceil((dataMax + 20) / 10) * 10);
  const spanY = Math.max(40, maxY - minY);

  const mapY = (price: number): number => {
    const clamped = Math.min(maxY, Math.max(minY, price));
    return padTop + ((maxY - clamped) / spanY) * plotH;
  };

  const mapX = (idx: number): number => {
    if (count === 1) return padLeft + plotW / 2;
    return padLeft + (idx / (count - 1)) * plotW;
  };

  const midTick = Math.round(((minY + maxY) / 2) / 10) * 10;
  const yTicks = Array.from(new Set([minY, midTick, maxY]));
  const gridLines = yTicks
    .map((tick) => {
      const y = mapY(tick);
      return `<line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="var(--border-soft)" stroke-width="1.5" stroke-dasharray="4 4"/>
        <text x="${padLeft - 8}" y="${y + 4}" text-anchor="end" font-size="12" font-weight="800" fill="var(--ink-secondary)">$${tick}</text>`;
    })
    .join('');

  const points = recent.map((price, idx) => ({
    x: mapX(idx),
    y: mapY(price),
    price,
  }));

  const maxIdx = recent.lastIndexOf(dataMax);
  const minIdx = recent.lastIndexOf(dataMin);

  const polyline =
    points.length > 1
      ? `<polyline
          fill="none"
          stroke="var(--brand-deep)"
          stroke-width="3.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          points="${points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"
        />`
      : '';

  const nodes = points
    .map((p, idx) => {
      const isLatest = idx === count - 1;
      const isMax = count > 1 && idx === maxIdx && dataMax !== dataMin;
      const isMin = count > 1 && idx === minIdx && dataMax !== dataMin;

      let badgeHtml = '';
      if (isMax) {
        const bx = Math.min(width - 68, Math.max(padLeft + 36, p.x));
        const by = Math.max(4, p.y - 30);
        badgeHtml = `<g data-testid="chart-badge-high">
          <rect x="${bx - 36}" y="${by}" width="72" height="20" rx="10" fill="var(--brand-deep)"/>
          <text x="${bx}" y="${by + 14}" text-anchor="middle" font-size="11" font-weight="800" fill="#FFFFFF">最高 $${p.price}</text>
        </g>`;
      } else if (isMin) {
        const bx = Math.min(width - 68, Math.max(padLeft + 36, p.x));
        const by = Math.min(height - padBottom - 20, p.y + 10);
        badgeHtml = `<g data-testid="chart-badge-low">
          <rect x="${bx - 36}" y="${by}" width="72" height="20" rx="10" fill="var(--flat-text)"/>
          <text x="${bx}" y="${by + 14}" text-anchor="middle" font-size="11" font-weight="800" fill="#FFFFFF">最低 $${p.price}</text>
        </g>`;
      } else if (isLatest || count <= 6) {
        const labelY = p.y - 12 < 16 ? p.y + 20 : p.y - 11;
        badgeHtml = `<text x="${p.x}" y="${labelY}" text-anchor="middle" font-size="12" font-weight="900" fill="var(--ink-primary)">$${p.price}</text>`;
      }

      const radius = isLatest ? 6.5 : count > 10 ? 4.5 : 6;
      return `<g>
        <circle cx="${p.x}" cy="${p.y}" r="${radius}" fill="${isLatest ? 'var(--cta-primary)' : 'var(--bg-surface)'}" stroke="var(--brand-deep)" stroke-width="3"/>
        ${badgeHtml}
      </g>`;
    })
    .join('');

  const periodZh = currentPeriod === 'OPEN' ? '開盤' : currentPeriod === 'MIDDAY' ? '盤中' : '收盤';
  const axisSummary = `<text x="${padLeft}" y="${height - 5}" text-anchor="start" font-size="12" font-weight="800" fill="var(--ink-secondary)">近 ${count} 拍走勢起點</text>
    <text x="${width - padRight}" y="${height - 5}" text-anchor="end" font-size="12" font-weight="800" fill="var(--ink-secondary)">第 ${currentDay} 天（${periodZh}）</text>`;

  return `<svg
    class="trade-chart-svg"
    viewBox="0 0 ${width} ${height}"
    role="img"
    aria-label="近 ${count} 拍股價走勢圖，最高 ${dataMax} 元，最低 ${dataMin} 元"
    data-testid="price-chart-svg"
  >
    ${gridLines}
    ${polyline}
    ${nodes}
    ${axisSummary}
  </svg>`;
}
