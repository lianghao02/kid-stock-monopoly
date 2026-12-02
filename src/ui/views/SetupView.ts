/**
 * 開局 4 席設定頁（SetupView｜schemaVersion: 2）
 * 支援 1024×680 Safari 與 1024×768 PWA 全頁零捲動、所有按鈕 >= 48×48px
 */

import { DEFAULT_SEATS, GAME_CONFIG, isGameLength } from '../../core/config.ts';
import type { BotRole, GameLength, ReadingMode, SeatConfig, SeatIndex, SessionPeriod } from '../../core/types.ts';
import {
  HUMAN_AVATAR_OPTIONS,
  SEAT_COLORS,
  escapeHtml,
  getPeriodMeta,
  renderAvatarSvg,
  renderBookSvg,
  renderMusicSvg,
  renderSoundSvg,
  renderUiIcon,
  renderVoiceSvg,
} from '../icons.ts';

export interface SavedGameSummary {
  readonly day: number;
  readonly maxDays: GameLength;
  readonly period?: SessionPeriod;
  readonly playerNames: readonly string[];
}

export interface SetupViewProps {
  readonly initialSeats?: readonly SeatConfig[];
  readonly savedSummary: SavedGameSummary | null;
  readonly muted: boolean;
  readonly bgmMuted: boolean;
  readonly voiceMuted: boolean;
  readonly readingMode: ReadingMode;
  readonly offlineReady: boolean;
  readonly onStartGame: (seats: readonly SeatConfig[], maxDays: GameLength) => void;
  readonly onResumeGame: () => void;
  readonly onClearSave: () => void;
  readonly onToggleMute: () => void;
  readonly onToggleBgm: () => void;
  readonly onToggleVoice: () => void;
  readonly onToggleReadingMode: () => void;
  readonly onOpenRules: () => void;
}

const BOT_META: Readonly<
  Record<
    BotRole,
    { readonly name: string; readonly avatarId: string; readonly short: string; readonly desc: string }
  >
> = {
  BOT_RABBIT: {
    name: '衝衝兔',
    avatarId: 'rabbit',
    short: '衝衝兔',
    desc: '喜歡買會大漲大跌的股票。跌了有時會急著賣。',
  },
  BOT_BEAR: {
    name: '平衡熊',
    avatarId: 'bear',
    short: '平衡熊',
    desc: '幾家公司都買一些。壞消息多時，先把錢留在手上。',
  },
  BOT_TURTLE: {
    name: '穩穩龜',
    avatarId: 'turtle',
    short: '穩穩龜',
    desc: '留很多現金，喜歡價格起伏小、會發股息的股票。',
  },
};

const BOT_ORDER: readonly BotRole[] = ['BOT_RABBIT', 'BOT_BEAR', 'BOT_TURTLE'] as const;

export class SetupView {
  private maxDays: GameLength = GAME_CONFIG.maxDays;
  private readonly root: HTMLElement;
  private props: SetupViewProps;
  private seats: SeatConfig[];
  private confirmAction: 'START_OVERWRITE' | 'CLEAR_SAVE' | null = null;
  private readonly handleClickBound: (ev: Event) => void;
  private readonly handleInputBound: (ev: Event) => void;

  constructor(container: HTMLElement, props: SetupViewProps) {
    this.root = container;
    this.props = props;
    this.seats = (props.initialSeats ?? DEFAULT_SEATS).map((s) => ({ ...s }));
    this.handleClickBound = (ev) => this.handleClick(ev);
    this.handleInputBound = (ev) => this.handleInput(ev);
    this.root.addEventListener('click', this.handleClickBound);
    this.root.addEventListener('input', this.handleInputBound);
    this.render();
  }

  public update(nextProps: SetupViewProps): void {
    this.props = nextProps;
    this.render();
  }

  public markOfflineReady(): void {
    this.props = { ...this.props, offlineReady: true };
    const status = this.root.querySelector<HTMLElement>('[data-testid="offline-ready"]');
    if (status) status.hidden = false;
  }

  public destroy(): void {
    this.root.removeEventListener('click', this.handleClickBound);
    this.root.removeEventListener('input', this.handleInputBound);
  }

  private getHumanCount(): number {
    return this.seats.filter((s) => s.role === 'HUMAN').length;
  }

  private getBotCount(): number {
    return this.seats.filter((s) => s.role.startsWith('BOT_')).length;
  }

  private normalizeSeatsForStart(): SeatConfig[] {
    return this.seats.map((seat) => {
      const trimmed = seat.name.trim().slice(0, 6);
      if (seat.role === 'HUMAN') {
        return {
          ...seat,
          name: trimmed.length > 0 ? trimmed : `玩家 ${seat.seatIndex + 1}`,
        };
      }
      if (seat.role === 'CLOSED') {
        return { ...seat, name: '空席' };
      }
      const meta = BOT_META[seat.role];
      return { ...seat, name: meta.name, avatarId: meta.avatarId };
    });
  }

  private handleInput(ev: Event): void {
    const target = ev.target;
    if (!(target instanceof HTMLInputElement)) return;
    const seatIdxStr = target.dataset.seatNameInput;
    if (seatIdxStr === undefined) return;
    const seatIdx = Number(seatIdxStr) as SeatIndex;
    const seat = this.seats[seatIdx];
    if (!seat || seat.role !== 'HUMAN') return;
    this.seats[seatIdx] = { ...seat, name: target.value.slice(0, 6) };
  }

  private handleClick(ev: Event): void {
    const target = ev.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'choose-game-length') {
      const maxDays = Number(btn.dataset.days);
      if (isGameLength(maxDays) && maxDays !== this.maxDays) {
        this.maxDays = maxDays;
        this.render();
        this.root.querySelector<HTMLButtonElement>(`[data-testid="game-length-${maxDays}"]`)?.focus();
      }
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
    if (action === 'toggle-reading-mode') {
      this.props.onToggleReadingMode();
      return;
    }
    if (action === 'open-rules') {
      this.props.onOpenRules();
      return;
    }
    if (action === 'resume-save') {
      this.props.onResumeGame();
      return;
    }
    if (action === 'request-clear-save') {
      this.confirmAction = 'CLEAR_SAVE';
      this.render();
      return;
    }
    if (action === 'cancel-confirm') {
      this.confirmAction = null;
      this.render();
      return;
    }
    if (action === 'confirm-overwrite') {
      const act = this.confirmAction;
      this.confirmAction = null;
      if (act === 'CLEAR_SAVE') {
        this.props.onClearSave();
      } else if (act === 'START_OVERWRITE') {
        this.props.onStartGame(this.normalizeSeatsForStart(), this.maxDays);
      }
      return;
    }
    if (action === 'start-game') {
      if (this.getHumanCount() < 1) return;
      if (this.props.savedSummary) {
        this.confirmAction = 'START_OVERWRITE';
        this.render();
      } else {
        this.props.onStartGame(this.normalizeSeatsForStart(), this.maxDays);
      }
      return;
    }

    const seatIdxStr = btn.dataset.seat;
    if (seatIdxStr === undefined) return;
    const seatIdx = Number(seatIdxStr) as SeatIndex;
    const current = this.seats[seatIdx];
    if (!current) return;

    if (action === 'set-mode') {
      const mode = btn.dataset.mode;
      const isLastHuman = current.role === 'HUMAN' && this.getHumanCount() <= 1;
      if (mode === 'HUMAN') {
        const defaultAvatar = HUMAN_AVATAR_OPTIONS[seatIdx % HUMAN_AVATAR_OPTIONS.length]?.id ?? 'fox';
        const keepName =
          current.role === 'HUMAN' && current.name.trim().length > 0
            ? current.name
            : seatIdx === 0
              ? '小小股神'
              : `玩家 ${seatIdx + 1}`;
        this.seats[seatIdx] = {
          seatIndex: seatIdx,
          role: 'HUMAN',
          name: keepName,
          avatarId: HUMAN_AVATAR_OPTIONS.some((a) => a.id === current.avatarId)
            ? current.avatarId
            : defaultAvatar,
        };
      } else if (mode === 'BOT' && !isLastHuman) {
        const botRole: BotRole =
          current.role === 'BOT_RABBIT' || current.role === 'BOT_BEAR' || current.role === 'BOT_TURTLE'
            ? current.role
            : BOT_ORDER[seatIdx % BOT_ORDER.length] ?? 'BOT_BEAR';
        const meta = BOT_META[botRole];
        this.seats[seatIdx] = {
          seatIndex: seatIdx,
          role: botRole,
          name: meta.name,
          avatarId: meta.avatarId,
        };
      } else if (mode === 'CLOSED' && !isLastHuman) {
        this.seats[seatIdx] = {
          seatIndex: seatIdx,
          role: 'CLOSED',
          name: '空席',
          avatarId: 'fox',
        };
      }
      this.render();
      return;
    }

    if (action === 'set-avatar' && current.role === 'HUMAN') {
      const avatarId = btn.dataset.avatar ?? 'fox';
      this.seats[seatIdx] = { ...current, avatarId };
      this.render();
      return;
    }

    if (action === 'set-bot-role' && current.role.startsWith('BOT_')) {
      const botRole = btn.dataset.botRole as BotRole | undefined;
      if (!botRole || !(botRole in BOT_META)) return;
      const meta = BOT_META[botRole];
      this.seats[seatIdx] = {
        ...current,
        role: botRole,
        name: meta.name,
        avatarId: meta.avatarId,
      };
      this.render();
    }
  }

  private renderSeatCard(seat: SeatConfig): string {
    const color = SEAT_COLORS[seat.seatIndex];
    const isHuman = seat.role === 'HUMAN';
    const isBot = seat.role.startsWith('BOT_');
    const isClosed = seat.role === 'CLOSED';
    const isLastHuman = isHuman && this.getHumanCount() <= 1;

    let bodyHtml = '';
    if (isHuman) {
      const avatarBtns = HUMAN_AVATAR_OPTIONS.map(
        (opt) => `<button
          type="button"
          class="seat-avatar-btn ${seat.avatarId === opt.id ? 'seat-avatar-btn--active' : ''}"
          data-action="set-avatar"
          data-seat="${seat.seatIndex}"
          data-avatar="${opt.id}"
          aria-label="選擇${opt.label}頭像"
          data-testid="btn-seat-${seat.seatIndex}-avatar-${opt.id}"
        >${renderAvatarSvg(opt.id, 32)}</button>`,
      ).join('');

      bodyHtml = `<input
          type="text"
          class="seat-name-input"
          maxlength="6"
          value="${escapeHtml(seat.name)}"
          placeholder="輸入暱稱（限6字）"
          aria-label="${color.label}玩家名稱"
          data-seat-name-input="${seat.seatIndex}"
          data-testid="input-seat-${seat.seatIndex}-name"
        />
        <div class="seat-avatar-picker">${avatarBtns}</div>`;
    } else if (isBot) {
      const currentBotRole = seat.role as BotRole;
      const meta = BOT_META[currentBotRole];
      const botBtns = BOT_ORDER.map(
        (role) => `<button
          type="button"
          class="seat-bot-btn ${currentBotRole === role ? 'seat-bot-btn--active' : ''}"
          data-action="set-bot-role"
          data-seat="${seat.seatIndex}"
          data-bot-role="${role}" aria-pressed="${currentBotRole === role}"
          data-testid="btn-seat-${seat.seatIndex}-${role}"
        >${BOT_META[role].short}</button>`,
      ).join('');

      bodyHtml = `<div class="seat-bot-picker">${botBtns}</div>
        <div class="seat-bot-desc">${escapeHtml(meta.desc)}</div>`;
    } else {
      bodyHtml = `<div class="seat-bot-desc" style="text-align:center;">空席（點上方按鈕加入玩家）</div>`;
    }

    const hintText = isLastHuman
      ? '至少留 1 位真人一起玩'
      : isHuman
        ? '起始資金 $1,000，比拚誰的總資產最多'
        : isBot
          ? '輪到電腦時會自動操作'
          : '本席不參與本局比賽';

    return `<article
      class="seat-card ${isClosed ? 'seat-card--closed' : ''}" style="--seat-paper:${color.soft};"
      data-testid="seat-card-${seat.seatIndex}"
    >
      <div class="seat-card__top" style="background:${isClosed ? '#94A3B8' : color.main};">
        <span>${color.label}</span>
        <span>${isHuman ? '真人' : isBot ? '電腦對手' : '關閉'}</span>
      </div>
      <div class="seat-card__avatar-wrap">
        <div class="seat-card__avatar">
          ${isClosed ? renderUiIcon('plus', 40) : renderAvatarSvg(seat.avatarId, 58)}
        </div>
      </div>
      <div class="seat-card__mode-row">
        <button
          type="button"
          class="seat-mode-btn ${isHuman ? 'seat-mode-btn--active' : ''}"
          data-action="set-mode"
          data-seat="${seat.seatIndex}"
          data-mode="HUMAN"
          aria-pressed="${isHuman}"
          data-testid="btn-seat-${seat.seatIndex}-human"
        >真人</button>
        <button
          type="button"
          class="seat-mode-btn ${isBot ? 'seat-mode-btn--active' : ''}"
          data-action="set-mode"
          data-seat="${seat.seatIndex}"
          data-mode="BOT"
          aria-pressed="${isBot}"
          ${isLastHuman ? 'disabled' : ''}
          data-testid="btn-seat-${seat.seatIndex}-bot"
        >電腦</button>
        <button
          type="button"
          class="seat-mode-btn ${isClosed ? 'seat-mode-btn--active' : ''}"
          data-action="set-mode"
          data-seat="${seat.seatIndex}"
          data-mode="CLOSED"
          aria-pressed="${isClosed}"
          ${isLastHuman ? 'disabled' : ''}
          data-testid="btn-seat-${seat.seatIndex}-closed"
        >關閉</button>
      </div>
      <div class="seat-card__body">${bodyHtml}</div>
      <div class="seat-card__hint">${hintText}</div>
    </article>`;
  }

  private renderConfirmOverwriteModal(): string {
    if (!this.confirmAction || !this.props.savedSummary) return '';
    const isClear = this.confirmAction === 'CLEAR_SAVE';
    const title = isClear ? '清除上次進度？' : '開始全新挑戰？';
    const saved = this.props.savedSummary;
    const desc = `目前保留著第 ${saved.day}/${saved.maxDays} 天的進度（${saved.playerNames.join('、')}），${
      isClear ? '清除後無法復原喔！' : '開始新局將會覆蓋這筆舊進度，確定嗎？'
    }`;
    const confirmLabel = isClear ? '確定清除進度' : '確定覆蓋並開新局';

    return `<div class="modal-backdrop" data-testid="confirm-overwrite-modal">
      <div class="modal-panel" style="max-width:480px;" role="dialog" aria-modal="true" aria-label="${title}">
        <div class="modal-header modal-header--danger">
          <h2 class="modal-header__title">${renderUiIcon('alert', 23)} ${title}</h2>
        </div>
        <div class="modal-body">
          <p style="margin:0;font-size:16px;font-weight:800;line-height:1.45;">${escapeHtml(desc)}</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="ksm-btn" data-action="cancel-confirm" data-testid="btn-cancel-overwrite">先保留進度</button>
          <button type="button" class="ksm-btn ksm-btn--primary" data-action="confirm-overwrite" data-testid="btn-confirm-overwrite">${confirmLabel}</button>
        </div>
      </div>
    </div>`;
  }

  private render(): void {
    const humanCount = this.getHumanCount();
    const botCount = this.getBotCount();
    const totalActive = humanCount + botCount;
    const saved = this.props.savedSummary;

    const savedPeriodText = saved?.period ? `・${getPeriodMeta(saved.period).label}` : '';
    const resumeBannerHtml = saved
      ? `<section class="setup-resume-banner" data-testid="resume-banner">
          <div class="setup-resume-banner__info">
            ${renderUiIcon('save', 21)}
            <span class="setup-resume-banner__text">上次玩到第 ${saved.day}/${saved.maxDays} 天${savedPeriodText}（${escapeHtml(
              saved.playerNames.join('、'),
            )}）</span>
          </div>
          <div class="setup-resume-banner__actions">
            <button type="button" class="ksm-btn ksm-btn--end" data-action="resume-save" data-testid="btn-resume-save">${renderUiIcon('play', 17)} 繼續遊玩</button>
            <button type="button" class="ksm-btn" data-action="request-clear-save" data-testid="btn-clear-save">重開</button>
          </div>
        </section>`
      : '';

    this.root.innerHTML = `<main class="page-shell setup-page${saved ? ' setup-page--resume' : ''}" data-testid="setup-view">
      <header class="setup-header">
        <img class="setup-header__illustration" src="./art/newsroom.webp" alt="" fetchpriority="high" />
        <div class="setup-header__brand">
          <div class="setup-header__series" aria-hidden="true">${renderUiIcon('paper', 21)} 小股神</div>
          <h1 class="setup-header__title" aria-label="小股神新聞交易室">新聞交易室</h1>
          <p class="setup-header__sub">看完新聞，你想買進、賣出，<br />還是先等等？</p>
        </div>
        <div class="setup-header__actions">
          <button
            type="button"
            class="ksm-btn"
            data-action="toggle-reading-mode"
            data-testid="btn-toggle-reading-mode"
            title="切換新聞快報為手動翻頁或自動倒數"
          >${renderUiIcon(this.props.readingMode === 'MANUAL' ? 'book' : 'bolt', 18)} ${this.props.readingMode === 'MANUAL' ? '手動翻頁' : '自動翻頁'}</button>
          <button
            type="button"
            class="ksm-btn ksm-btn--icon"
            data-action="toggle-voice"
            data-testid="btn-toggle-voice"
            aria-label="${this.props.voiceMuted ? '開啟新聞語音播報' : '關閉新聞語音播報'}"
            title="${this.props.voiceMuted ? '主播語音播報：已關閉' : '主播語音播報：已開啟'}"
          >${renderVoiceSvg(this.props.voiceMuted, 22)}</button>
          <button
            type="button"
            class="ksm-btn ksm-btn--icon"
            data-action="toggle-bgm"
            data-testid="btn-toggle-bgm"
            aria-label="${this.props.bgmMuted ? '開啟背景音樂' : '關閉背景音樂'}"
            title="${this.props.bgmMuted ? '背景音樂：已關閉' : '背景音樂：已開啟'}"
          >${renderMusicSvg(this.props.bgmMuted, 22)}</button>
          <button
            type="button"
            class="ksm-btn ksm-btn--icon"
            data-action="toggle-mute"
            data-testid="btn-toggle-mute"
            aria-label="${this.props.muted ? '開啟音效' : '關閉音效'}"
            title="${this.props.muted ? '音效：已關閉' : '音效：已開啟'}"
          >${renderSoundSvg(this.props.muted, 24)}</button>
          <button
            type="button"
            class="ksm-btn"
            data-action="open-rules"
            data-testid="btn-open-rules"
          >${renderBookSvg(20)}<span>怎麼玩</span></button>
        </div>
      </header>

      ${resumeBannerHtml}

      <section class="setup-seats-grid" aria-label="4 席玩家設定">
        ${this.seats.map((seat) => this.renderSeatCard(seat)).join('')}
      </section>

      <footer class="setup-footer">
        <div class="setup-footer__summary" data-testid="setup-seat-summary">
          <span>${humanCount} 位真人 ＋ ${botCount} 位電腦（共 ${totalActive} 位）</span>
          <small class="setup-offline-ready" role="status" data-testid="offline-ready" ${this.props.offlineReady ? '' : 'hidden'}>${renderUiIcon('check', 14)} 可以離線玩</small>
        </div>
        <div class="setup-length-options" role="group" aria-label="選擇玩幾天">
          ${([5, 10] as const).map((days) => `
            <button type="button" class="ksm-btn ${this.maxDays === days ? 'ksm-btn--end' : ''}"
              aria-pressed="${this.maxDays === days}" data-action="choose-game-length" data-days="${days}"
              data-testid="game-length-${days}">${days === 5 ? '5 天快局' : '10 天雙週局'}</button>
          `).join('')}
        </div>
        <button
          type="button"
          class="ksm-btn ksm-btn--primary setup-start-btn"
          data-action="start-game"
          data-testid="btn-start-game"
          ${humanCount < 1 ? 'disabled' : ''}
        >${renderUiIcon('play', 20)} 開始 ${this.maxDays} 天挑戰</button>
      </footer>
    </main>
    ${this.renderConfirmOverwriteModal()}`;
  }
}
