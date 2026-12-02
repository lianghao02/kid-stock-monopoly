/**
 * 全域覆層與過場快報彈窗（OverlayModals｜schemaVersion: 2）
 * 1. 直向鎖定防護遮罩（portrait-guard）
 * 2. 多名真人 1 秒交接遮罩（handoff-mask，前 350ms 防誤觸）
 * 3. 開盤新聞播報（OPEN_NEWS）、盤中分支快訊（MIDDAY_NEWS）、收盤結算與配息（CLOSE_SETTLE）
 * 4. 1 分鐘新聞交易室規則與系統選單（rules-modal）
 */

import {
  EVENT_CATEGORY_META,
  PHASE_TIMINGS_MS,
  STOCK_ORDER,
} from '../../core/config.ts';
import { ANCHOR_PROFILES, resolveAnchorId } from '../../core/flavorCopy.ts';
import { resolveNewsSceneAnim } from '../../core/sceneAnims.ts';
import type {
  EventCategory,
  GameState,
  PlayerState,
  ReadingMode,
  StockDefinition,
  StockId,
} from '../../core/types.ts';
import {
  SEAT_COLORS,
  escapeHtml,
  getBranchKindMeta,
  getWeatherMeta,
  renderAvatarSvg,
  renderCategoryIcon,
  renderLifeCardArt,
  renderMusicSvg,
  renderPiggyArt,
  renderStockSplitArt,
  renderUiIcon,
  renderRotateTabletSvg,
  renderSoundSvg,
  renderStockIconSvg,
  renderPriceChange,
  renderVoiceSvg,
  renderWeatherSvg,
} from '../icons.ts';
import { renderNewsSceneHtml } from '../newsSceneArt.ts';

export interface OverlayModalsProps {
  readonly state: GameState;
  readonly stockDefs: Readonly<Record<StockId, StockDefinition>>;
  readonly rulesOpen: boolean;
  readonly muted: boolean;
  readonly bgmMuted: boolean;
  readonly voiceMuted: boolean;
  readonly voiceSpeaking: boolean;
  readonly readingMode: ReadingMode;
  readonly onConfirmOpenNews: () => void;
  readonly onDismissHandoff: () => void;
  readonly onConfirmMiddayNews: () => void;
  readonly onConfirmCloseSettle: () => void;
  readonly onResolveLifeCard: (choice: 'BUY' | 'SKIP' | 'ACKNOWLEDGE') => void;
  readonly onCloseRules: () => void;
  readonly onToggleMute: () => void;
  readonly onToggleBgm: () => void;
  readonly onToggleVoice: () => void;
  readonly onReplayVoice: () => void;
  readonly onToggleReadingMode: () => void;
  readonly onResetToSetup: () => void;
}

const ALL_CATEGORIES: readonly EventCategory[] = [
  'INTERNATIONAL',
  'DISASTER',
  'MANMADE',
  'POLITICS',
  'ECONOMY',
  'CORPORATE',
] as const;

export class OverlayModals {
  private readonly root: HTMLElement;
  private props: OverlayModalsProps;
  private lastPhaseKey = '';
  private phaseEnteredAt = 0;
  private guardUnlockTimer: number | null = null;
  private guardReady = true;
  private confirmResetOpen = false;
  private readonly handleClickBound: (ev: Event) => void;
  private readonly handleResizeBound: () => void;

  constructor(container: HTMLElement, props: OverlayModalsProps) {
    this.root = container;
    this.props = props;
    this.handleClickBound = (ev) => this.handleClick(ev);
    this.handleResizeBound = () => this.syncPortraitGuard();
    this.root.addEventListener('click', this.handleClickBound);
    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('orientationchange', this.handleResizeBound);
    this.syncPhaseAndRender();
  }

  public update(nextProps: OverlayModalsProps): void {
    this.props = nextProps;
    if (!nextProps.rulesOpen) {
      this.confirmResetOpen = false;
    }
    this.syncPhaseAndRender();
  }

  public destroy(): void {
    this.clearGuardTimer();
    this.root.removeEventListener('click', this.handleClickBound);
    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('orientationchange', this.handleResizeBound);
  }

  private clearGuardTimer(): void {
    if (this.guardUnlockTimer !== null) {
      window.clearTimeout(this.guardUnlockTimer);
      this.guardUnlockTimer = null;
    }
  }

  private getGuardDurationMs(): number {
    const phase = this.props.state.phase;
    if (
      phase === 'HANDOFF_MASK' ||
      phase === 'OPEN_NEWS' ||
      phase === 'MIDDAY_NEWS' ||
      phase === 'CLOSE_SETTLE'
    ) {
      return PHASE_TIMINGS_MS.skipUnlockMs; // 350ms
    }
    return 0;
  }

  private syncPhaseAndRender(): void {
    const { state } = this.props;
    const key = `${state.phase}:${state.actionSeq}`;
    if (key !== this.lastPhaseKey) {
      this.lastPhaseKey = key;
      this.phaseEnteredAt = performance.now();
      this.clearGuardTimer();
      const guardMs = this.getGuardDurationMs();
      if (guardMs > 0) {
        this.guardReady = false;
        this.guardUnlockTimer = window.setTimeout(() => {
          this.guardUnlockTimer = null;
          this.guardReady = true;
          this.render();
        }, guardMs);
      } else {
        this.guardReady = true;
      }
    }
    this.render();
  }

  private isGuardPassed(): boolean {
    if (this.guardReady) return true;
    return performance.now() - this.phaseEnteredAt >= this.getGuardDurationMs();
  }

  private syncPortraitGuard(): void {
    const guardEl = this.root.querySelector<HTMLElement>('[data-testid="portrait-guard"]');
    if (!guardEl) return;
    const isPortrait = window.innerHeight > window.innerWidth;
    guardEl.classList.toggle('portrait-guard--visible', isPortrait);
  }

  private handleClick(ev: Event): void {
    const target = ev.target;
    if (!(target instanceof Element)) return;

    if (target instanceof HTMLElement && target.dataset.backdrop === 'rules-modal') {
      this.props.onCloseRules();
      return;
    }

    const btn = target.closest<HTMLElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'close-rules') {
      this.props.onCloseRules();
      return;
    }
    if (action === 'toggle-mute') {
      this.props.onToggleMute();
      return;
    }
    if (action === 'toggle-bgm') {
      this.props.onToggleBgm();
      return;
    }
    if (action === 'toggle-voice') {
      this.props.onToggleVoice();
      return;
    }
    if (action === 'replay-voice') {
      this.props.onReplayVoice();
      return;
    }
    if (action === 'toggle-reading-mode') {
      this.props.onToggleReadingMode();
      return;
    }
    if (action === 'ask-reset') {
      this.confirmResetOpen = true;
      this.render();
      return;
    }
    if (action === 'cancel-reset') {
      this.confirmResetOpen = false;
      this.render();
      return;
    }
    if (action === 'confirm-reset') {
      this.confirmResetOpen = false;
      this.props.onResetToSetup();
      return;
    }

    if (!this.isGuardPassed()) {
      return;
    }

    switch (action) {
      case 'dismiss-handoff':
        this.props.onDismissHandoff();
        break;
      case 'confirm-open-news':
        this.props.onConfirmOpenNews();
        break;
      case 'confirm-midday-news':
        this.props.onConfirmMiddayNews();
        break;
      case 'confirm-close-settle':
        this.props.onConfirmCloseSettle();
        break;
      case 'life-card-buy':
        this.props.onResolveLifeCard('BUY');
        break;
      case 'life-card-skip':
        this.props.onResolveLifeCard('SKIP');
        break;
      case 'life-card-ack':
        this.props.onResolveLifeCard('ACKNOWLEDGE');
        break;
    }
  }

  private findPlayer(playerId: string): PlayerState | undefined {
    return this.props.state.players.find((p) => p.id === playerId);
  }

  private renderPortraitGuardHtml(): string {
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    return `<div
      class="portrait-guard ${isPortrait ? 'portrait-guard--visible' : ''}"
      data-testid="portrait-guard"
      role="alert"
      aria-live="assertive"
    >
      <div class="portrait-guard__card">
        ${renderRotateTabletSvg()}
        <h2 class="portrait-guard__title">請將平板橫放遊玩</h2>
        <p class="portrait-guard__desc">橫向畫面才看得到完整新聞終端機與 5 檔股市看板喔！</p>
      </div>
    </div>`;
  }

  private renderHandoffMaskHtml(): string {
    const { state } = this.props;
    if (state.phase !== 'HANDOFF_MASK') return '';
    const activePlayer = state.players[state.activePlayerIndex];
    if (!activePlayer) return '';
    const seatColor = SEAT_COLORS[activePlayer.seatIndex];

    return `<div
      class="handoff-mask"
      data-action="dismiss-handoff"
      data-testid="handoff-mask"
      role="dialog"
      aria-modal="true"
      aria-label="換 ${escapeHtml(activePlayer.name)} 操作"
    >
      <div class="handoff-card" style="border-color:${seatColor.main};">
        <div class="handoff-card__avatar" style="border-color:${seatColor.main};background:${seatColor.soft};">
          ${renderAvatarSvg(activePlayer.avatarId, 66)}
        </div>
        <h2 class="handoff-card__title">換 ${escapeHtml(activePlayer.name)} 操作！</h2>
        <p class="handoff-card__sub">${
          this.guardReady ? '把平板傳給對方吧！（點一下可立即開始）' : '交接準備中…'
        }</p>
        <div class="progress-track">
          <div class="progress-track__fill" style="animation-duration:${PHASE_TIMINGS_MS.handoffAutoMs}ms;"></div>
        </div>
      </div>
    </div>`;
  }

  private renderSessionJumpRows(): string {
    const { state, stockDefs } = this.props;
    const jumps = state.turnTransient.lastSessionJumps;
    if (jumps.length === 0) {
      return STOCK_ORDER.map((id) => {
        const def = stockDefs[id];
        const rt = state.stocks[id];
        const wMeta = getWeatherMeta(rt.currentWeather);
        return `<div class="phase-row tabular-nums">
          <span style="display:inline-flex;align-items:center;gap:8px;">${renderStockIconSvg(id, 24)} ${escapeHtml(def.name)}</span>
          <span style="display:inline-flex;align-items:center;gap:4px;">${renderWeatherSvg(rt.currentWeather, 20)} ${wMeta.label}</span>
          <strong>$${rt.price}</strong>
        </div>`;
      }).join('');
    }

    return jumps
      .map((j) => {
        const def = stockDefs[j.stockId];
        const diff = j.newPrice - j.oldPrice;
        const wMeta = getWeatherMeta(j.weather);
        return `<div class="phase-row tabular-nums">
          <span style="display:inline-flex;align-items:center;gap:8px;">${renderStockIconSvg(j.stockId, 24)} ${escapeHtml(def.name)}</span>
          <span style="display:inline-flex;align-items:center;gap:4px;">${renderWeatherSvg(j.weather, 18)} ${wMeta.label}</span>
          <span>$${j.oldPrice} → <strong>$${j.newPrice}</strong></span>
          ${renderPriceChange(diff)}
        </div>`;
      })
      .join('');
  }

  private renderPhaseOverlayHtml(): string {
    const { state } = this.props;
    const { phase, turnTransient } = state;

    // 1. 早盤開盤新聞播報（OPEN_NEWS）
    if (phase === 'OPEN_NEWS') {
      const ev = state.currentEvent;
      const category = ev?.category ?? 'ECONOMY';
      const sceneAnim = resolveNewsSceneAnim(ev?.id, category);
      const catMeta = EVENT_CATEGORY_META[category];
      const anchorId = resolveAnchorId(ev?.anchorId, ev?.anchorAnimal);
      const anchorName = ANCHOR_PROFILES[anchorId].name;
      const isAuto = this.props.readingMode === 'AUTO';
      const { voiceSpeaking } = this.props;
      const flavorLine =
        turnTransient.marketFlavorLine ?? '這則新聞可能影響哪家公司？';
      return `<div class="modal-backdrop" ${isAuto ? 'data-action="confirm-open-news"' : ''} data-testid="open-news-overlay">
        <div class="modal-panel" style="max-width:610px;" role="dialog" aria-modal="true" aria-label="第 ${state.day} 天開盤頭條">
          <div class="modal-header modal-header--open">
            <h2 class="modal-header__title">
              <span class="modal-header__anchor">${renderAvatarSvg(anchorId, 38)}</span>
              <span>第 ${state.day} 天開盤快報</span>
              <span class="category-badge" style="color:${catMeta.color};background:${catMeta.bg};">${renderCategoryIcon(category, 16)} ${escapeHtml(catMeta.label)}${ev?.storyChainId ? '・接續昨天' : ''}</span>
            </h2>
          </div>
          <div class="modal-body">
            <div class="news-story-hero">
              <div class="news-story-hero__text">
                <h3 class="phase-story-title">${escapeHtml(ev?.headline ?? '今日開市')}</h3>
                <p class="phase-story-summary">${escapeHtml(ev?.summary ?? '')}</p>
              </div>
              <div class="news-story-hero__art" data-testid="open-news-art" data-scene-stage="true" data-scene-anim="${sceneAnim}">${renderNewsSceneHtml(sceneAnim)}</div>
            </div>
            ${this.renderStockSplitBannerHtml()}
            <div class="phase-overlay-list">${this.renderSessionJumpRows()}</div>
            <div class="market-flavor-line" data-testid="market-flavor-line">${renderUiIcon('chat', 17)} <strong>${escapeHtml(anchorName)}</strong>：${escapeHtml(flavorLine)}</div>
            ${
              isAuto
                ? `<div class="progress-track"><div class="progress-track__fill" style="animation-duration:${PHASE_TIMINGS_MS.openNewsAutoMs}ms;"></div></div>`
                : ''
            }
          </div>
          <div class="modal-footer" style="justify-content:space-between;">
            <button
              type="button"
              class="ksm-btn"
              data-action="replay-voice"
              data-testid="btn-replay-voice"
              aria-label="${voiceSpeaking ? '停止語音播報' : '聽主播念新聞'}"
            >${renderVoiceSvg(false, 19)} <span>${voiceSpeaking ? '停止播報' : '聽主播念'}</span></button>
            <button
              type="button"
              class="ksm-btn ksm-btn--primary"
              data-action="confirm-open-news"
              data-testid="btn-confirm-open-news"
              ${this.guardReady ? '' : 'disabled'}
            >${isAuto ? '進入開盤' : '讀完了，開始買賣'} ${renderUiIcon('chevron', 20)}</button>
          </div>
        </div>
      </div>`;
    }

    // 2. 盤中分支快訊（MIDDAY_NEWS）
    if (phase === 'MIDDAY_NEWS') {
      const ev = state.currentEvent;
      const midday = state.currentMidday;
      const category = ev?.category ?? 'ECONOMY';
      const sceneAnim = resolveNewsSceneAnim(midday?.id ?? ev?.id, category);
      const anchorId = resolveAnchorId(ev?.anchorId, ev?.anchorAnimal);
      const anchorName = ANCHOR_PROFILES[anchorId].name;
      const branchMeta = midday ? getBranchKindMeta(midday.kind) : null;
      const isAuto = this.props.readingMode === 'AUTO';
      const isBreaking = midday?.kind === 'BREAKING';
      const { voiceSpeaking } = this.props;
      const flavorLine =
        turnTransient.marketFlavorLine ?? '盤中變化來了，你想買進、賣出或先等等？';
      return `<div class="modal-backdrop" ${isAuto ? 'data-action="confirm-midday-news"' : ''} data-testid="midday-news-overlay" data-breaking="${isBreaking ? 'true' : 'false'}">
        <div class="modal-panel" style="max-width:610px;" role="dialog" aria-modal="true" aria-label="第 ${state.day} 天${isBreaking ? '突發插播' : '盤中快訊'}">
          <div class="modal-header ${isBreaking ? 'modal-header--breaking' : 'modal-header--midday'}">
            <h2 class="modal-header__title">
              <span class="modal-header__anchor">${renderAvatarSvg(anchorId, 38)}</span>
              <span>第 ${state.day} 天${isBreaking ? '突發插播' : '盤中快訊'}</span>
              ${
                midday && branchMeta
                  ? `<span class="branch-badge branch-badge--${midday.kind}">${renderUiIcon(isBreaking ? 'alert' : 'bolt', 15)} ${branchMeta.label}</span>`
                  : ''
              }
            </h2>
          </div>
          <div class="modal-body">
            <div class="news-story-hero">
              <div class="news-story-hero__text">
                <h3 class="phase-story-title">${escapeHtml(midday?.headline ?? '盤中快訊')}</h3>
                <p class="phase-story-summary">${escapeHtml(midday?.summary ?? '')}</p>
              </div>
              <div class="news-story-hero__art" data-testid="midday-news-art" data-scene-stage="true" data-scene-anim="${sceneAnim}">${renderNewsSceneHtml(sceneAnim)}</div>
            </div>
            ${this.renderStockSplitBannerHtml()}
            <div class="phase-overlay-list">${this.renderSessionJumpRows()}</div>
            <div class="market-flavor-line" data-testid="market-flavor-line">${renderUiIcon('chat', 17)} <strong>${escapeHtml(anchorName)}</strong>：${escapeHtml(flavorLine)}</div>
            ${
              isAuto
                ? `<div class="progress-track"><div class="progress-track__fill" style="animation-duration:${PHASE_TIMINGS_MS.middayNewsAutoMs}ms;"></div></div>`
                : ''
            }
          </div>
          <div class="modal-footer" style="justify-content:space-between;">
            <button
              type="button"
              class="ksm-btn"
              data-action="replay-voice"
              data-testid="btn-replay-voice"
              aria-label="${voiceSpeaking ? '停止語音播報' : '聽主播念新聞'}"
            >${renderVoiceSvg(false, 19)} <span>${voiceSpeaking ? '停止播報' : '聽主播念'}</span></button>
            <button
              type="button"
              class="ksm-btn ksm-btn--primary"
              data-action="confirm-midday-news"
              data-testid="btn-confirm-midday-news"
              ${this.guardReady ? '' : 'disabled'}
            >${isAuto ? '進入盤中' : '讀完了，繼續買賣'} ${renderUiIcon('chevron', 20)}</button>
          </div>
        </div>
      </div>`;
    }

    // 3. 收盤結果與簡化發股息入袋（CLOSE_SETTLE）
    if (phase === 'CLOSE_SETTLE') {
      const ev = state.currentEvent;
      const anchorId = resolveAnchorId(ev?.anchorId, ev?.anchorAnimal);
      const anchorName = ANCHOR_PROFILES[anchorId].name;
      const isFinalDay = state.day >= state.maxDays;
      const isAuto = this.props.readingMode === 'AUTO';
      const dividends = turnTransient.lastDividends;
      const exDividends = turnTransient.lastExDividends;
      const exLines = exDividends
        .map((ex) => {
          const name = this.props.stockDefs[ex.stockId].name;
          if (ex.cappedByFloor) {
            return `${name}實發 $${ex.actualPerShare}（股價近最低 $30，扣至 $${ex.priceAfter}）`;
          }
          return `${name}每張發 $${ex.actualPerShare}（股價 $${ex.priceBefore}→$${ex.priceAfter}）`;
        })
        .join('；');
      const piggyInterests = turnTransient.lastPiggyInterests ?? [];
      const piggyLine =
        piggyInterests.length > 0
          ? `<div class="dividend-detail piggy-interest-row" data-testid="close-piggy-interest-line">${renderPiggyArt(false, 22)}<span><strong>撲滿存錢利息：</strong>${piggyInterests
              .map((p) => `${escapeHtml(this.findPlayer(p.playerId)?.name ?? p.playerId)} +$${p.amount}`)
              .join(' ｜ ')}（滿 $200 領 $10、滿 $600 領 $20）</span></div>`
          : '';
      const dividendBlock =
        exDividends.length > 0 || piggyInterests.length > 0
          ? `<div class="cushion-status cushion-status--safe" style="border:2px solid var(--safe-border);display:flex;flex-direction:column;gap:4px;" data-testid="close-dividend-box">
              <div class="dividend-title">${renderUiIcon('coins', 20)} <strong>第 ${state.day} 天發股息：</strong>${dividends
                .map((d) => `${escapeHtml(this.findPlayer(d.playerId)?.name ?? d.playerId)} +$${d.totalAmount}`)
                .join(' ｜ ')}</div>
              <div class="dividend-detail">${escapeHtml(exLines)}</div>
              ${piggyLine}
              <div class="dividend-detail">股息進了口袋，股價扣同樣的金額；留著的現金也會領撲滿小利息。</div>
            </div>`
          : '';
      const closeFlavorLine =
        turnTransient.closeSummary ?? '今日三段交易結束，看看各檔收盤價吧。';

      return `<div class="modal-backdrop" ${isAuto ? 'data-action="confirm-close-settle"' : ''} data-testid="close-settle-overlay">
        <div class="modal-panel" style="max-width:630px;" role="dialog" aria-modal="true" aria-label="第 ${state.day} 天收盤結果">
          <div class="modal-header modal-header--close">
            <h2 class="modal-header__title">
              <span class="modal-header__anchor">${renderAvatarSvg(anchorId, 38)}</span>
              <span>第 ${state.day} 天收盤結果</span>
            </h2>
          </div>
          <div class="modal-body">
            <div class="close-flavor-line" data-testid="close-flavor-line">${renderUiIcon('chat', 17)} <strong>${escapeHtml(anchorName)}</strong>：${escapeHtml(closeFlavorLine)}</div>
            ${this.renderStockSplitBannerHtml()}
            <div class="phase-overlay-list">${this.renderSessionJumpRows()}</div>
            ${dividendBlock}
            ${
              isAuto
                ? `<div class="progress-track"><div class="progress-track__fill" style="animation-duration:${PHASE_TIMINGS_MS.closeSettleAutoMs}ms;"></div></div>`
                : ''
            }
          </div>
          <div class="modal-footer">
            <button
              type="button"
              class="ksm-btn ${isFinalDay ? 'ksm-btn--primary' : 'ksm-btn--end'}"
              data-action="confirm-close-settle"
              data-testid="btn-confirm-close-settle"
              ${this.guardReady ? '' : 'disabled'}
            >${isFinalDay ? `看 ${state.maxDays} 天最後成績單` : `進入第 ${state.day + 1} 天`} ${renderUiIcon('chevron', 20)}</button>
          </div>
        </div>
      </div>`;
    }

    return '';
  }

  private renderStockSplitBannerHtml(): string {
    const splits = this.props.state.turnTransient.lastStockSplits ?? [];
    if (splits.length === 0) return '';
    const desc = splits
      .map((s) => {
        const name = this.props.stockDefs[s.stockId].name;
        return `${name} 1 張變 2 張（$${s.priceBeforeSplit}→$${s.priceAfterSplit}）`;
      })
      .join('、');
    return `<div class="cushion-status cushion-status--info stock-split-row" style="border:2px solid var(--info-border);font-weight:800;" data-testid="stock-split-banner">${renderStockSplitArt(68, 42)}<span>公司大成長拆股！${escapeHtml(desc)}，持股張數翻倍！</span></div>`;
  }

  private renderLifeCardModalHtml(): string {
    const { state } = this.props;
    if (state.phase !== 'PLAYER_TRADING') return '';
    const pending = state.turnTransient.pendingLifeCard;
    if (!pending) return '';
    const activePlayer = state.players[state.activePlayerIndex];
    if (!activePlayer || activePlayer.role !== 'HUMAN') return '';
    if (pending.outcomes.some((o) => o.playerId === activePlayer.id)) return '';

    const { card, outcomes } = pending;
    const isWant = card.kind === 'WANT';
    const canAfford = activePlayer.cash >= card.cost;
    const seatColor = SEAT_COLORS[activePlayer.seatIndex];

    const peerSummary =
      outcomes.length > 0
        ? outcomes
            .map((o) => {
              const name = this.findPlayer(o.playerId)?.name ?? o.playerId;
              if (o.chosen === 'BUY') return `${name} 買下來了`;
              if (o.chosen === 'SKIP') return `${name} 省下來存錢`;
              if (o.chosen === 'COVERED') return `${name} 用預備金付清`;
              return `${name} 預備金不夠`;
            })
            .join(' ｜ ')
        : '';

    const actionsHtml = isWant
      ? `<button
            type="button"
            class="ksm-btn ksm-btn--end"
            data-action="life-card-skip"
            data-testid="btn-life-card-skip"
          >${escapeHtml(card.skipLabel)}</button>
          <button
            type="button"
            class="ksm-btn ksm-btn--primary"
            data-action="life-card-buy"
            data-testid="btn-life-card-buy"
            ${canAfford ? '' : 'disabled'}
          >${canAfford ? escapeHtml(card.buyLabel) : `現金不足 $${card.cost}，先存錢吧`}</button>`
      : `<button
            type="button"
            class="ksm-btn ksm-btn--primary"
            data-action="life-card-ack"
            data-testid="btn-life-card-ack"
          >${canAfford ? escapeHtml(card.buyLabel) : escapeHtml(card.skipLabel)}</button>`;

    const badgeText = isWant ? '想要花費・自由決定' : '需要花費・預備金考驗';
    const statusHint = isWant
      ? `目前手上現金 $${activePlayer.cash}。買了會在成績單留下快樂貼紙（不加減投資排名），省下來就有更多本金！`
      : canAfford
        ? `目前手上現金 $${activePlayer.cash}，夠付 $${card.cost}！平時留緊急預備金派上用場了。`
        : `目前手上現金只有 $${activePlayer.cash}（不夠 $${card.cost}），先付手邊現金且不會強賣你的股票，記下來下次多留預備金！`;

    return `<div class="modal-backdrop" data-testid="life-card-modal">
      <div class="modal-panel" style="max-width:600px;" role="dialog" aria-modal="true" aria-label="生活消費小卡">
        <div class="modal-header ${isWant ? 'modal-header--midday' : 'modal-header--open'}">
          <h2 class="modal-header__title">
            <span class="modal-header__anchor" style="border-color:${seatColor.main};">${renderAvatarSvg(activePlayer.avatarId, 38)}</span>
            <span>${escapeHtml(activePlayer.name)} 的生活小卡片</span>
            <span class="category-badge" style="color:${isWant ? '#B45309' : '#BE123C'};background:${isWant ? '#FEF3C7' : '#FFE4E6'};">${badgeText}</span>
          </h2>
        </div>
        <div class="modal-body">
          <div class="life-card-hero">
            <div class="life-card-hero__art" data-testid="life-card-art">${renderLifeCardArt(card.id, 86)}</div>
            <div class="life-card-hero__text">
              <h3 class="phase-story-title">${escapeHtml(card.title)}</h3>
              <p class="phase-story-summary">${escapeHtml(card.description)}</p>
            </div>
          </div>
          <div class="cushion-status ${isWant || canAfford ? 'cushion-status--safe' : 'cushion-status--warn'}" style="border:2px solid ${isWant || canAfford ? 'var(--safe-border)' : 'var(--warn-border)'};font-weight:800;">
            ${escapeHtml(statusHint)}
          </div>
          ${
            peerSummary
              ? `<div style="font-size:13px;font-weight:700;color:var(--ink-secondary);" data-testid="life-card-peers">同桌反應：${escapeHtml(peerSummary)}</div>`
              : ''
          }
        </div>
        <div class="modal-footer" style="gap:10px;flex-wrap:wrap;justify-content:flex-end;">
          ${actionsHtml}
        </div>
      </div>
    </div>`;
  }

  private renderRulesModalHtml(): string {
    if (!this.props.rulesOpen) return '';
    const { muted, bgmMuted, voiceMuted, state } = this.props;

    const categoryChips = ALL_CATEGORIES.map((cat) => {
      const meta = EVENT_CATEGORY_META[cat];
      return `<span class="category-badge" style="color:${meta.color};background:${meta.bg};">${renderCategoryIcon(cat)} ${meta.label}</span>`;
    }).join('');

    const resetArea =
      state.phase !== 'SETUP'
        ? this.confirmResetOpen
          ? `<div style="display:flex;align-items:center;gap:8px;">
              <span style="font-size:13px;font-weight:800;color:var(--danger-text);">確定回到開局頁？</span>
              <button type="button" class="ksm-btn" data-action="cancel-reset" data-testid="btn-cancel-reset">取消</button>
              <button type="button" class="ksm-btn ksm-btn--danger" data-action="confirm-reset" data-testid="btn-confirm-reset">確定返回</button>
            </div>`
          : `<button type="button" class="ksm-btn ksm-btn--danger" data-action="ask-reset" data-testid="btn-request-reset">回開局設定</button>`
        : '<span></span>';

    return `<div class="modal-backdrop" data-backdrop="rules-modal" data-testid="rules-modal">
      <div class="modal-panel" style="max-width:680px;" role="dialog" aria-modal="true" aria-label="1 分鐘新聞交易室規則">
        <div class="modal-header">
          <h2 class="modal-header__title">${renderUiIcon('book', 27)} 怎麼玩</h2>
          <button type="button" class="ksm-btn ksm-btn--icon" data-action="close-rules" data-testid="btn-close-rules" aria-label="關閉規則">${renderUiIcon('close', 20)}</button>
        </div>
        <div class="modal-body">
          <ol class="rules-guide" aria-label="今天怎麼玩">
            <li class="rules-guide__step">
              <div class="rules-guide__icon">${renderUiIcon('paper', 31)}</div>
              <h3>先讀開盤新聞</h3>
              <p>看看發生什麼事，哪些公司可能受影響。好消息也可能沒有漲。</p>
            </li>
            <li class="rules-guide__step">
              <div class="rules-guide__icon">${renderUiIcon('wallet', 31)}</div>
              <h3>輪流買、賣或等等</h3>
              <p>每人先拿 <strong>$1,000</strong>。開盤和盤中都能買賣，每家公司最多買 10 張。</p>
            </li>
            <li class="rules-guide__step">
              <div class="rules-guide__icon">${renderUiIcon('sunset', 31)}</div>
              <h3>收盤看結果</h3>
              <p>收盤只看結果。最後把現金和股票的價值加起來，總資產最多的人得第一名。</p>
            </li>
          </ol>
          <div class="rules-guide__detail">
            <section>
              <h3>哪天會發股息與撲滿息？</h3>
              <p>快局第 3 天、雙週局第 4、8 天收盤。股息入袋同時股價扣同金額；手邊現金滿 $200 領 $10、滿 $600 領 $20 撲滿利息。</p>
            </section>
            <section>
              <h3>留預備金與生活小卡</h3>
              <p>現金少於 $200 會亮黃燈；途中會遇到「想要／需要」生活消費卡，漲破 $250 還會觸發 1 張變 2 張！</p>
            </section>
          </div>
          <div class="rules-cats-strip" aria-label="新聞類別">${categoryChips}</div>
        </div>
        <div class="modal-footer" style="justify-content:space-between;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="ksm-btn" data-action="toggle-reading-mode" data-testid="btn-rules-reading-mode">
              <span>${renderUiIcon(this.props.readingMode === 'MANUAL' ? 'book' : 'bolt', 16)} ${this.props.readingMode === 'MANUAL' ? '翻頁：手動' : '翻頁：自動'}</span>
            </button>
            <button type="button" class="ksm-btn" data-action="toggle-voice" data-testid="btn-rules-voice">
              ${renderVoiceSvg(voiceMuted, 19)}
              <span>${voiceMuted ? '播報：已關閉' : '播報：已開啟'}</span>
            </button>
            <button type="button" class="ksm-btn" data-action="toggle-bgm" data-testid="btn-rules-bgm">
              ${renderMusicSvg(bgmMuted, 19)}
              <span>${bgmMuted ? '音樂：已關閉' : '音樂：已開啟'}</span>
            </button>
            <button type="button" class="ksm-btn" data-action="toggle-mute" data-testid="btn-rules-mute">
              ${renderSoundSvg(muted, 20)}
              <span>${muted ? '音效：已關閉' : '音效：已開啟'}</span>
            </button>
            ${resetArea}
          </div>
          <button type="button" class="ksm-btn ksm-btn--end" data-action="close-rules" data-testid="btn-rules-done">我知道了</button>
        </div>
      </div>
    </div>`;
  }

  private render(): void {
    this.root.innerHTML = `${this.renderPortraitGuardHtml()}
      ${this.renderHandoffMaskHtml()}
      ${this.renderPhaseOverlayHtml()}
      ${this.renderLifeCardModalHtml()}
      ${this.renderRulesModalHtml()}`;
    this.syncPortraitGuard();
  }
}
