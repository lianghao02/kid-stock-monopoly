/** 同桌席次、動物電視台與五張公司卡。 */

import { GAME_CONFIG, STOCK_ORDER, getNextDividendDay, isDividendDay } from '../../core/config.ts';
import type { GameState, PlayerState, SessionPeriod, StockDefinition, StockId } from '../../core/types.ts';
import {
  SEAT_COLORS,
  escapeHtml,
  getPeriodMeta,
  getWeatherMeta,
  renderAvatarSvg,
  renderBookSvg,
  renderMusicSvg,
  renderPeriodIcon,
  renderPiggyArt,
  renderSoundSvg,
  renderStarsHtml,
  renderStockIconSvg,
  renderPriceChange,
  renderUiIcon,
  renderWeatherSvg,
} from '../icons.ts';
import { renderNewsTerminalHtml } from '../newsTerminal.ts';

export interface MainGameViewProps {
  readonly state: GameState;
  readonly stockDefs: Readonly<Record<StockId, StockDefinition>>;
  readonly muted: boolean;
  readonly bgmMuted: boolean;
  readonly stockFeedback: StockFeedback | null;
  readonly onEndTurn: () => void;
  readonly onSelectStock: (stockId: StockId) => void;
  readonly onToggleMute: () => void;
  readonly onToggleBgm: () => void;
  readonly onOpenRules: () => void;
}

export interface StockFeedback {
  readonly stockId: StockId;
  readonly text: string;
  readonly tone: 'trade' | 'rise' | 'fall';
}

function computeTotalAssets(player: PlayerState, state: GameState): number {
  let stockValue = 0;
  for (const id of STOCK_ORDER) {
    stockValue += player.holdings[id] * state.stocks[id].price;
  }
  return player.cash + stockValue;
}

function computeReturnRatePct(totalAssets: number): number {
  const raw = ((totalAssets - GAME_CONFIG.initialCash) / GAME_CONFIG.initialCash) * 100;
  return Math.round(raw * 10) / 10;
}

function formatReturnRate(pct: number): string {
  if (pct > 0) return `▲ +${pct.toFixed(1)}%`;
  if (pct < 0) return `▼ ${pct.toFixed(1)}%`;
  return '▬ 0.0%';
}

export class MainGameView {
  private readonly root: HTMLElement;
  private props: MainGameViewProps;
  private reviewedPeriod: SessionPeriod | null = null;
  private readonly lastCashByPlayer = new Map<string, number>();
  private cashPulseTimerId: number | null = null;
  private readonly handleClickBound: (ev: Event) => void;

  constructor(container: HTMLElement, props: MainGameViewProps) {
    this.root = container;
    this.props = props;
    this.handleClickBound = (ev) => this.handleClick(ev);
    this.root.addEventListener('click', this.handleClickBound);
    this.render();
  }

  public update(nextProps: MainGameViewProps): void {
    const before = this.props.state;
    const after = nextProps.state;
    if (
      before.day !== after.day ||
      before.period !== after.period ||
      before.activePlayerIndex !== after.activePlayerIndex ||
      after.phase !== 'PLAYER_TRADING'
    ) {
      this.reviewedPeriod = null;
    }
    this.props = nextProps;
    this.render();
  }

  public destroy(): void {
    if (this.cashPulseTimerId !== null) {
      window.clearTimeout(this.cashPulseTimerId);
      this.cashPulseTimerId = null;
    }
    this.root.removeEventListener('click', this.handleClickBound);
  }

  private isBoardInteractiveLocked(): boolean {
    const phase = this.props.state.phase;
    return (
      phase === 'OPEN_NEWS' ||
      phase === 'MIDDAY_NEWS' ||
      phase === 'CLOSE_SETTLE' ||
      phase === 'BOT_TRADING' ||
      phase === 'HANDOFF_MASK'
    );
  }

  private handleClick(ev: Event): void {
    const target = ev.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'toggle-mute') {
      this.props.onToggleMute();
      return;
    }
    if (action === 'toggle-bgm') {
      this.props.onToggleBgm();
      return;
    }
    if (action === 'open-rules') {
      this.props.onOpenRules();
      return;
    }

    if (this.isBoardInteractiveLocked()) return;

    if (action === 'review-news') {
      const period = btn.dataset.period;
      if (period === 'OPEN' || (period === 'MIDDAY' && this.props.state.currentMidday)) {
        this.reviewedPeriod = period;
        this.render();
        this.root.querySelector<HTMLButtonElement>(`[data-action="review-news"][data-period="${period}"]`)?.focus();
      }
      return;
    }

    if (action === 'end-turn') {
      this.props.onEndTurn();
      return;
    }
    if (action === 'select-stock') {
      const stockId = btn.dataset.stockId as StockId | undefined;
      if (stockId && STOCK_ORDER.includes(stockId)) {
        this.props.onSelectStock(stockId);
      }
    }
  }

  private renderTopHud(activePlayer: PlayerState, cashChanged: boolean): string {
    const { state, muted, bgmMuted } = this.props;
    const periodMeta = getPeriodMeta(state.period);
    const isYellow = activePlayer.cash < GAME_CONFIG.cashYellowThreshold;
    const totalAssets = computeTotalAssets(activePlayer, state);
    const returnPct = computeReturnRatePct(totalAssets);
    const returnCls =
      returnPct > 0
        ? 'hud-return-pill--up'
        : returnPct < 0
          ? 'hud-return-pill--down'
          : 'hud-return-pill--flat';

    const nextDivDay = getNextDividendDay(state.day + (state.period === 'CLOSE' ? 1 : 0), state.maxDays);
    const divLabel =
      nextDivDay === state.day
        ? '今天收盤'
        : nextDivDay !== null
          ? `第 ${nextDivDay} 天`
          : '已發完';

    const dayDots = Array.from({ length: state.maxDays }, (_, idx) => {
      const d = idx + 1;
      const isDiv = isDividendDay(d, state.maxDays);
      const cls = [
        'hud-day-dot',
        d < state.day ? 'hud-day-dot--done' : '',
        d === state.day ? 'hud-day-dot--current' : '',
        isDiv ? 'hud-day-dot--dividend' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<span class="${cls}" title="第 ${d} 天${isDiv ? '（發股息日）' : ''}"></span>`;
    }).join('');

    return `<header class="top-hud" data-testid="top-hud">
      <div class="hud-card hud-card--col" data-testid="hud-day-card">
        <div class="hud-day-row">
          <span class="hud-day-title tabular-nums">第 ${state.day}/${state.maxDays} 天</span>
          <span class="hud-period-pill" style="background:${periodMeta.color};" data-testid="hud-period-badge">
            ${renderPeriodIcon(state.period, 15)} ${periodMeta.label}
          </span>
        </div>
        <div class="hud-day-dots" aria-hidden="true">${dayDots}</div>
      </div>

      <div
        class="hud-card hud-cash-card ${isYellow ? 'hud-cash-card--warn' : ''}"
        data-testid="hud-cash-card"
        data-yellow-warning="${isYellow ? 'true' : 'false'}"
        ${cashChanged ? 'data-cash-changed="true"' : ''}
      >
        <span class="hud-cash-card__pig" data-testid="cash-piggy" data-piggy-state="${isYellow ? 'low' : 'ok'}">${renderPiggyArt(isYellow, 40)}</span>
        <div class="hud-cash-card__value">
          <span class="hud-label">可用現金</span>
          <strong class="hud-money-value tabular-nums" data-testid="hud-cash-value">$${activePlayer.cash}</strong>
        </div>
        ${isYellow ? `<span class="hud-cash-sub hud-cash-sub--warn">${renderUiIcon('alert', 15)} 少於 $200</span>` : ''}
      </div>

      <div class="hud-card hud-card--col" data-testid="hud-assets-card">
        <div class="hud-assets-row">
          <span class="hud-label">總資產</span>
          <span class="hud-return-pill tabular-nums ${returnCls}" data-testid="hud-return-rate">
            ${formatReturnRate(returnPct)}
          </span>
        </div>
        <div class="hud-money-value tabular-nums" data-testid="hud-assets-value">$${totalAssets}</div>
      </div>

      <div class="hud-card" data-testid="hud-tools-card">
        <div class="hud-div-hint">
          <span class="hud-label">發股息日</span>
          <span class="hud-div-val">${divLabel}</span>
        </div>
        <div style="display:flex;gap:4px;flex-shrink:0;">
          <button
            type="button"
            class="ksm-btn ksm-btn--icon"
            data-action="toggle-bgm"
            data-testid="btn-toggle-bgm"
            aria-label="${bgmMuted ? '開啟背景音樂' : '關閉背景音樂'}"
            title="${bgmMuted ? '背景音樂：已關閉' : '背景音樂：已開啟'}"
          >${renderMusicSvg(bgmMuted, 22)}</button>
          <button
            type="button"
            class="ksm-btn ksm-btn--icon"
            data-action="toggle-mute"
            data-testid="btn-toggle-mute"
            aria-label="${muted ? '開啟音效' : '關閉音效'}"
            title="${muted ? '音效：已關閉' : '音效：已開啟'}"
          >${renderSoundSvg(muted, 22)}</button>
          <button
            type="button"
            class="ksm-btn ksm-btn--icon"
            data-action="open-rules"
            data-testid="btn-open-rules"
            aria-label="規則與選單"
          >${renderBookSvg(22)}</button>
        </div>
      </div>
    </header>`;
  }

  private renderSeats(): string {
    const { state } = this.props;
    const { phase, activePlayerIndex, players, turnTransient } = state;
    const hasTurn = phase === 'PLAYER_TRADING' || phase === 'BOT_TRADING' || phase === 'HANDOFF_MASK';
    const heroIdx = activePlayerIndex >= 0 && activePlayerIndex < players.length ? activePlayerIndex : 0;
    const hero = players[heroIdx];
    if (!hero) return '';

    const heroColor = SEAT_COLORS[hero.seatIndex];
    const heroIsHuman = hero.role === 'HUMAN';
    const heroLowCash = hero.cash < GAME_CONFIG.cashYellowThreshold;
    const heroStatus = hasTurn
      ? heroIsHuman ? '輪到你' : '操作中'
      : heroIsHuman ? '本局玩家' : '電腦';

    let heroDetailHtml = '';
    if (heroIsHuman) {
      heroDetailHtml = `<div class="seat-hero__cash${heroLowCash ? ' seat-hero__cash--warn' : ''}" data-testid="hero-cash-pill">
        ${renderPiggyArt(heroLowCash, 22)}
        <span class="seat-hero__cash-label">可用現金</span>
        <strong class="seat-hero__cash-amount tabular-nums">$${hero.cash}</strong>
        ${heroLowCash ? '<span class="seat-hero__cash-warn">低水位</span>' : ''}
      </div>`;
    } else if (phase === 'BOT_TRADING' && turnTransient.botFlavorLine) {
      heroDetailHtml = `<p class="seat-hero__bubble" data-testid="bot-flavor-line" data-speaker-seat="${hero.seatIndex}">${escapeHtml(turnTransient.botFlavorLine)}</p>`;
    } else {
      heroDetailHtml = `<span class="seat-hero__bot-hint">正在看新聞決定買賣…</span>`;
    }

    const peersHtml = players
      .map((player, index) => {
        if (index === heroIdx) return '';
        const seatColor = SEAT_COLORS[player.seatIndex];
        return `<li class="seat-peer" style="--seat-color:${seatColor.main};--seat-paper:${seatColor.soft};" data-testid="table-seat-${player.seatIndex}">
          <span class="seat-peer__ring">${renderAvatarSvg(player.avatarId, 34)}</span>
          <span class="seat-peer__name">${escapeHtml(player.name)}</span>
        </li>`;
      })
      .join('');

    return `<section class="table-seats" aria-label="遊戲桌的座位" data-testid="table-seats">
      <div class="seat-hero${hasTurn ? ' table-seat--active' : ''}" style="--seat-color:${heroColor.main};--seat-paper:${heroColor.soft};" data-testid="table-seat-${hero.seatIndex}"${hasTurn ? ' aria-current="true"' : ''}>
        <span class="seat-hero__ring">
          ${renderAvatarSvg(hero.avatarId, 46)}
        </span>
        <div class="seat-hero__body">
          <div class="seat-hero__head">
            <strong class="seat-hero__name">${escapeHtml(hero.name)}</strong>
            <span class="seat-hero__badge${hasTurn ? ' seat-hero__badge--live' : ''}">${heroStatus}</span>
          </div>
          ${heroDetailHtml}
        </div>
      </div>
      <ul class="seat-peers" aria-label="其他同桌角色">
        ${peersHtml}
      </ul>
    </section>`;
  }

  private renderStockCard(stockId: StockId, activePlayer: PlayerState): string {
    const { state, stockDefs, stockFeedback } = this.props;
    const def = stockDefs[stockId];
    const rt = state.stocks[stockId];
    const shares = activePlayer.holdings[stockId];
    const weatherMeta = getWeatherMeta(rt.currentWeather);

    const holdCls =
      shares >= GAME_CONFIG.maxSharesPerStock
        ? 'hold-pill--max'
        : shares > 0
          ? 'hold-pill--owned'
          : 'hold-pill--empty';
    const holdText =
      shares >= GAME_CONFIG.maxSharesPerStock ? `已滿 ${shares} 張` : `持有 ${shares} 張`;

    const canTrade =
      state.phase === 'PLAYER_TRADING' &&
      activePlayer.role === 'HUMAN' &&
      (state.period === 'OPEN' || state.period === 'MIDDAY');
    const feedback = stockFeedback?.stockId === stockId ? stockFeedback : null;

    return `<button
      type="button"
      class="stock-card${feedback ? ` stock-card--${feedback.tone}` : ''}"
      data-action="select-stock"
      data-stock-id="${stockId}"
      data-testid="stock-card-${stockId}"
      ${canTrade ? '' : 'disabled'}
    >
      <div class="stock-card__id">
        <div class="stock-card__icon">${renderStockIconSvg(stockId, 50)}</div>
        <div class="stock-card__meta">
          <div class="stock-card__name">${escapeHtml(def.name)}</div>
          <div class="stock-card__stars">${renderStarsHtml(def.stars)}</div>
        </div>
      </div>

      <div class="stock-card__price-col">
        <div class="stock-card__price tabular-nums" data-testid="stock-price-${stockId}">$${rt.price}</div>
        ${renderPriceChange(rt.dayDelta, stockId)}
        <span class="stock-card__receipt">${feedback ? `<span class="stock-card__flash" data-testid="stock-flash-${stockId}">${escapeHtml(feedback.text)}</span>` : ''}</span>
      </div>

      <div class="stock-card__footer">
        <span class="stock-card__weather stock-card__weather--${rt.currentWeather}">
          ${renderWeatherSvg(rt.currentWeather, 16)} ${weatherMeta.label}
        </span>
        <span class="hold-pill tabular-nums ${holdCls}" data-testid="stock-hold-${stockId}">${holdText}</span>
      </div>
    </button>`;
  }

  private render(): void {
    const { state, stockDefs } = this.props;
    const activePlayer = state.players[state.activePlayerIndex] ?? state.players[0];
    if (!activePlayer) return;

    const prevCash = this.lastCashByPlayer.get(activePlayer.id);
    const cashChanged = prevCash !== undefined && prevCash !== activePlayer.cash;
    this.lastCashByPlayer.set(activePlayer.id, activePlayer.cash);

    if (this.cashPulseTimerId !== null) {
      window.clearTimeout(this.cashPulseTimerId);
      this.cashPulseTimerId = null;
    }

    const locked = this.isBoardInteractiveLocked();

    this.root.innerHTML = `<main class="page-shell trading-table" data-testid="main-game-view" data-period="${state.period}">
      ${this.renderTopHud(activePlayer, cashChanged)}
      ${this.renderSeats()}
      <div class="main-stage" ${locked ? 'data-locked="true"' : ''}>
        ${renderNewsTerminalHtml({ state, stockDefs, reviewedPeriod: this.reviewedPeriod })}
        <section class="stocks-panel" data-testid="stocks-panel" aria-label="五張公司卡">
          <div class="stocks-panel__header">
            <h2 class="stocks-panel__title">${renderUiIcon('trend', 22)} 公司看板</h2>
            <span class="stocks-panel__legend">${locked ? '今日漲跌' : '今日漲跌 · 點公司看走勢與買賣'}</span>
          </div>
          <div class="stocks-list">
            ${STOCK_ORDER.map((id) => this.renderStockCard(id, activePlayer)).join('')}
          </div>
        </section>
      </div>
    </main>`;

    if (cashChanged) {
      this.cashPulseTimerId = window.setTimeout(() => {
        this.root
          .querySelector<HTMLElement>('[data-testid="hud-cash-card"]')
          ?.removeAttribute('data-cash-changed');
        this.cashPulseTimerId = null;
      }, 450);
    }
  }
}
