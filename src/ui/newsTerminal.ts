/** 動物電視台，保留當前報導、可回看的當日新聞與操作提示。 */

import { EVENT_CATEGORY_META, PHASE_TIMINGS_MS, STOCK_ORDER } from '../core/config.ts';
import { resolveAnchorId } from '../core/flavorCopy.ts';
import type {
  GameState,
  PlayerState,
  SessionPeriod,
  StockDefinition,
  StockId,
  WeatherType,
} from '../core/types.ts';
import {
  escapeHtml,
  getBranchKindMeta,
  getPeriodMeta,
  getWeatherMeta,
  renderAvatarSvg,
  renderCategoryIcon,
  renderPeriodIcon,
  renderUiIcon,
  renderWeatherSvg,
} from './icons.ts';

export interface NewsTerminalRenderParams {
  readonly state: GameState;
  readonly stockDefs: Readonly<Record<StockId, StockDefinition>>;
  readonly reviewedPeriod: SessionPeriod | null;
}

const PERIOD_SEQUENCE: readonly SessionPeriod[] = ['OPEN', 'MIDDAY', 'CLOSE'] as const;

function renderSessionStepper(state: GameState, selectedPeriod: SessionPeriod): string {
  const currentIdx = PERIOD_SEQUENCE.indexOf(state.period);
  const items = PERIOD_SEQUENCE.map((period, idx) => {
    const meta = getPeriodMeta(period);
    const isDone = idx < currentIdx;
    const isSelected = period === selectedPeriod;
    const canReview = state.phase === 'PLAYER_TRADING' &&
      (period === 'OPEN' || (period === 'MIDDAY' && state.currentMidday !== null));
    const cls = [
      'session-step',
      isDone ? 'session-step--done' : '',
      isSelected ? 'session-step--active' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const content = `
      ${isDone ? renderUiIcon('check', 15) : renderPeriodIcon(period, 15)}
      <span>${meta.label}</span>`;
    return canReview
      ? `<button type="button" class="${cls}" data-action="review-news" data-period="${period}" data-testid="session-step-${period}" aria-label="重看${meta.label}新聞" aria-pressed="${isSelected}">${content}</button>`
      : `<span class="${cls}" data-testid="session-step-${period}"${idx === currentIdx ? ' aria-current="step"' : ''}>${content}</span>`;
  }).join('');

  return `<div class="session-stepper" data-testid="session-stepper" role="group" aria-label="今日的三段報導">
    ${items}
  </div>`;
}

function renderImpactChips(
  weatherMap: Readonly<Record<StockId, WeatherType>>,
  stockDefs: Readonly<Record<StockId, StockDefinition>>,
): string {
  return STOCK_ORDER.map((id) => {
    const def = stockDefs[id];
    const meta = getWeatherMeta(weatherMap[id]);
    return `<span class="news-impact-chip" title="${escapeHtml(def.name)}：${meta.label}">
      ${renderWeatherSvg(weatherMap[id], 15)}
      <span>${escapeHtml(def.name.slice(0, 2))}</span>
    </span>`;
  }).join('');
}

function renderTimelineHtml(
  state: GameState,
  stockDefs: Readonly<Record<StockId, StockDefinition>>,
  selectedPeriod: SessionPeriod,
): string {
  const event = state.currentEvent;
  if (!event) {
    return `<div class="news-timeline" data-testid="news-timeline">
      <article class="news-story-card news-story-card--primary">
        <h2 class="news-story__headline">小鎮早報印刷中…</h2>
        <p class="news-story__summary">每天有三段新聞，讀完再決定怎麼做。</p>
      </article>
    </div>`;
  }

  const catMeta = EVENT_CATEGORY_META[event.category];
  const anchorId = resolveAnchorId(event.anchorId, event.anchorAnimal);
  const primaryCard = `<article class="news-story-card news-story-card--primary" data-testid="news-card-open">
    <div class="news-story__meta">
      <div class="news-story__left">
        <div class="news-story__anchor" data-anchor-id="${anchorId}">${renderAvatarSvg(anchorId, 32)}</div>
        <span
          class="category-badge"
          style="color:${catMeta.color};background:${catMeta.bg};"
          data-testid="event-category-badge"
        >${renderCategoryIcon(event.category)} ${escapeHtml(catMeta.label)}${event.storyChainId ? '・接續昨天' : ''}</span>
      </div>
      <span class="news-story__edition">開盤</span>
    </div>
    <h2 class="news-story__headline">${escapeHtml(event.headline)}</h2>
    <p class="news-story__summary">${escapeHtml(event.summary)}</p>
    <div class="news-impacts-row">${renderImpactChips(event.openWeatherByStock, stockDefs)}</div>
  </article>`;

  const midday = state.currentMidday;
  let middayCard = '';
  if (midday) {
    const branchMeta = getBranchKindMeta(midday.kind);
    middayCard = `<article class="news-story-card news-story-card--followup" data-testid="news-card-midday">
      <div class="news-story__meta">
        <div class="news-story__left">
          <div class="news-story__anchor" data-anchor-id="${anchorId}">${renderAvatarSvg(anchorId, 32)}</div>
          <span class="branch-badge branch-badge--${midday.kind}" data-testid="midday-branch-badge">
            ${renderUiIcon('bolt', 15)} ${branchMeta.label}
          </span>
        </div>
        <span class="news-story__edition">盤中</span>
      </div>
      <h3 class="news-story__headline">${escapeHtml(midday.headline)}</h3>
      <p class="news-story__summary">${escapeHtml(midday.summary)}</p>
      <div class="news-impacts-row">${renderImpactChips(midday.weatherByStock, stockDefs)}</div>
    </article>`;
  } else {
    middayCard = `<article class="news-story-card news-story-card--pending" data-testid="news-card-midday-pending">
      <p class="news-story__summary">大家買賣完，就播盤中快訊。</p>
    </article>`;
  }

  let closeCard = '';
  if (state.period === 'CLOSE' && state.turnTransient.closeHeadline) {
    closeCard = `<article class="news-story-card news-story-card--close" data-testid="news-card-close">
      <div class="news-story__meta">
        <span class="news-story__edition">收盤</span>
      </div>
      <h3 class="news-story__headline">${escapeHtml(
        state.turnTransient.closeHeadline,
      )}</h3>
      <p class="news-story__summary">${escapeHtml(state.turnTransient.closeSummary ?? '')}</p>
    </article>`;
  }

  const currentCard = selectedPeriod === 'CLOSE' && closeCard
    ? closeCard
    : selectedPeriod === 'MIDDAY' && midday ? middayCard : primaryCard;
  const relatedHeadlines = [
    ...(selectedPeriod !== 'OPEN' ? [{ period: '開盤', headline: event.headline }] : []),
    ...(midday && selectedPeriod !== 'MIDDAY' ? [{ period: '盤中', headline: midday.headline }] : []),
  ];
  return `<div class="news-timeline" data-testid="news-timeline">
    ${currentCard}
    ${midday ? relatedHeadlines.map(({ period, headline }) => `
      <div class="news-edition-note"><span>${period}</span><strong>${escapeHtml(headline)}</strong></div>`
    ).join('') : middayCard}
  </div>`;
}

function renderStatusBarHtml(state: GameState, activePlayer: PlayerState | null): string {
  const { phase, turnTransient, period } = state;

  if (phase === 'BOT_TRADING') {
    const lines = turnTransient.botSummaryLines;
    const durationMs = turnTransient.botTurnDurationMs ?? PHASE_TIMINGS_MS.botTurnAutoMs;
    const factText =
      lines.length > 0
        ? lines.slice(1).join(' ｜ ') || lines[0] || '先等等'
        : `${activePlayer?.name ?? '電腦對手'} 正在想怎麼做…`;
    return `<div class="terminal-status-bar terminal-status-bar--bot" data-testid="bot-summary-bar" data-duration-ms="${durationMs}">
      <div class="terminal-status-bar__text">${escapeHtml(factText)}</div>
      <div class="terminal-status-bar__track">
        <div class="terminal-status-bar__fill" style="animation-duration:${durationMs}ms;"></div>
      </div>
    </div>`;
  }

  if (phase === 'PLAYER_TRADING' && activePlayer) {
    const pLabel = getPeriodMeta(period).label;
    return `<div class="terminal-status-bar" data-testid="terminal-status-bar">
      <div class="terminal-status-bar__text">
        輪到 <strong>${escapeHtml(activePlayer.name)}</strong>（${pLabel}）。點一家公司，可以買進或賣出。
      </div>
    </div>`;
  }

  const phaseHint =
    phase === 'OPEN_NEWS'
      ? '早盤新聞播報與開盤跳價中…'
      : phase === 'MIDDAY_NEWS'
        ? '盤中突發快訊與盤中跳價中…'
        : phase === 'CLOSE_SETTLE'
          ? '收盤結算中（收盤時段不開放下單）…'
          : '切換行動玩家中…';

  return `<div class="terminal-status-bar" data-testid="terminal-status-bar">
    <div class="terminal-status-bar__text">${escapeHtml(phaseHint)}</div>
  </div>`;
}

function renderMainActionHtml(state: GameState, activePlayer: PlayerState | null): string {
  const { phase, period } = state;
  const periodLabel = getPeriodMeta(period).label;

  if (phase === 'PLAYER_TRADING' && activePlayer?.role === 'HUMAN') {
    return `<div class="terminal-action-wrap">
      <button
        type="button"
        class="ksm-btn ksm-btn--end terminal-action-btn"
        data-action="end-turn"
        data-testid="btn-end-turn"
      >${renderUiIcon('chevron', 20)} 先等等／結束${periodLabel}操作</button>
    </div>`;
  }

  return '';
}

export function renderNewsTerminalHtml({
  state,
  stockDefs,
  reviewedPeriod,
}: NewsTerminalRenderParams): string {
  const activePlayer = state.players[state.activePlayerIndex] ?? null;
  const selectedPeriod = reviewedPeriod ?? state.period;
  const onAir = state.phase === 'OPEN_NEWS' || state.phase === 'MIDDAY_NEWS' || state.phase === 'CLOSE_SETTLE';

  return `<section class="news-terminal" data-testid="news-terminal" aria-label="動物電視台">
    <header class="news-terminal__masthead">
      <h2 class="news-terminal__title">${renderUiIcon('television', 22)} 動物電視台</h2>
      ${onAir ? '<span class="news-live" data-testid="news-live">播報中</span>' : ''}
    </header>
    ${renderSessionStepper(state, selectedPeriod)}
    ${renderTimelineHtml(state, stockDefs, selectedPeriod)}
    ${renderStatusBarHtml(state, activePlayer)}
    ${renderMainActionHtml(state, activePlayer)}
  </section>`;
}
