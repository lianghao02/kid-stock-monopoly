/**
 * 小股神新聞交易室前端總控，負責狀態轉換、v4 殘局續玩及畫面同步。
 */

import { DEFAULT_SEATS, GAME_CONFIG, PHASE_TIMINGS_MS } from '../core/config.ts';
import { resolveAnchorId } from '../core/flavorCopy.ts';
import { createSetupState, hydrateState, transition } from '../core/stateMachine.ts';
import { STOCK_DEFINITIONS } from '../core/stocks.ts';
import type {
  GameLength,
  GameState,
  PersistedEnvelope,
  ReadingMode,
  SeatConfig,
  StockId,
  TurnAction,
} from '../core/types.ts';
import { GameAudioEngine } from '../platform/audio.ts';
import { initPwaSupport } from '../platform/pwa.ts';
import { NewsVoiceAnnouncer } from '../platform/voice.ts';
import {
  clearSavedGame,
  loadGameState,
  loadUserPreferences,
  saveGameState,
  saveUserPreferences,
} from '../platform/storage.ts';
import { MainGameView, type StockFeedback } from './views/MainGameView.ts';
import { OverlayModals } from './views/OverlayModals.ts';
import { SetupView, type SavedGameSummary } from './views/SetupView.ts';
import { SummaryView } from './views/SummaryView.ts';
import { TradeModal } from './views/TradeModal.ts';

type ActiveScreenKind = 'SETUP' | 'MAIN' | 'SUMMARY';

/** 產生非 Math.random() 之 uint32 開局種子（支援 URL ?seed= 供自動化實測重現） */
function generateGameSeed(): number {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawSeed = params.get('seed');
      if (rawSeed !== null && /^\d+$/.test(rawSeed)) {
        return Number(rawSeed) >>> 0;
      }
    } catch {
      // 忽略異常 URL 查詢參數
    }
    if (
      typeof window.crypto !== 'undefined' &&
      typeof window.crypto.getRandomValues === 'function'
    ) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0]! >>> 0;
    }
  }
  const now = Date.now() >>> 0;
  const perf = typeof performance !== 'undefined' ? Math.floor(performance.now() * 1000) >>> 0 : 0;
  return (now ^ perf) >>> 0;
}

function buildSeatsFromState(state: GameState): SeatConfig[] {
  const bySeat = new Map(state.players.map((p) => [p.seatIndex, p]));
  const seats: SeatConfig[] = [];
  for (const idx of [0, 1, 2, 3] as const) {
    const p = bySeat.get(idx);
    if (p) {
      seats.push({
        seatIndex: idx,
        role: p.role,
        name: p.name,
        avatarId: p.avatarId,
      });
    } else {
      seats.push({
        seatIndex: idx,
        role: 'CLOSED',
        name: '空席',
        avatarId: 'fox',
      });
    }
  }
  return seats;
}

export class AppController {
  private readonly mountEl: HTMLElement;
  private readonly pageContainer: HTMLElement;
  private readonly tradeContainer: HTMLElement;
  private readonly overlayContainer: HTMLElement;
  private readonly toastEl: HTMLElement;

  private readonly audio: GameAudioEngine;
  private readonly voice: NewsVoiceAnnouncer;
  private cleanupVoiceListener: (() => void) | null = null;
  private cleanupPwa: (() => void) | null = null;

  private state: GameState;
  private savedEnvelope: PersistedEnvelope | null = null;
  private lastSeats: readonly SeatConfig[];
  private readingMode: ReadingMode;
  private offlineReady = false;
  private selectedStockId: StockId | null = null;
  private rulesOpen = false;
  private stockFeedback: StockFeedback | null = null;

  private activeScreen: ActiveScreenKind | null = null;
  private setupView: SetupView | null = null;
  private mainGameView: MainGameView | null = null;
  private summaryView: SummaryView | null = null;
  private readonly tradeModal: TradeModal;
  private readonly overlayModals: OverlayModals;

  private phaseTimerId: number | null = null;
  private flashTimerId: number | null = null;
  private toastTimerId: number | null = null;
  private readonly handlePointerUnlockBound: () => void;

  constructor(mountEl: HTMLElement) {
    this.mountEl = mountEl;

    // 1. 載入使用者偏好與殘局，必要時遷移 v3。
    const prefs = loadUserPreferences();
    this.audio = new GameAudioEngine(prefs.muted, prefs.bgmMuted ?? false);
    this.voice = new NewsVoiceAnnouncer(prefs.voiceMuted ?? false, (ducked) => {
      this.audio.setBgmDucking(ducked);
    });
    this.cleanupVoiceListener = this.voice.subscribe(() => {
      if (this.overlayModals) {
        this.overlayModals.update(this.buildOverlayProps());
      }
    });
    this.readingMode = prefs.readingMode;
    this.lastSeats =
      prefs.lastSeats && prefs.lastSeats.length === 4 ? prefs.lastSeats : DEFAULT_SEATS;
    this.state = createSetupState(generateGameSeed());

    let startupToast: string | null = null;
    const loaded = loadGameState();
    if (loaded.status === 'OK') {
      this.savedEnvelope = loaded.envelope;
    } else if (loaded.status === 'CORRUPT') {
      this.savedEnvelope = null;
      startupToast = '先前的存檔版本過舊或損毀，已為您準備全新交易室';
    }

    // 2. 建立獨立 DOM 分區掛載點（確保頁殼精準吃滿 100dvh、彈窗與遮罩零互相覆寫）
    this.mountEl.innerHTML = '';
    this.pageContainer = document.createElement('div');
    this.pageContainer.style.width = '100%';
    this.pageContainer.style.height = '100%';

    this.tradeContainer = document.createElement('div');
    this.overlayContainer = document.createElement('div');

    this.toastEl = document.createElement('div');
    this.toastEl.setAttribute('data-testid', 'app-toast');
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.toastEl.style.cssText = [
      'position:fixed',
      'left:50%',
      'bottom:16px',
      'transform:translateX(-50%)',
      'z-index:9500',
      'padding:10px 18px',
      'border-radius:999px',
      'border:1px solid #A87636',
      'background:#FFF3D4',
      'color:var(--ink-primary)',
      'font-size:14px',
      'font-weight:800',
      'box-shadow:var(--shadow-hard)',
      'pointer-events:none',
      'display:none',
    ].join(';');

    this.mountEl.append(
      this.pageContainer,
      this.tradeContainer,
      this.overlayContainer,
      this.toastEl,
    );

    // 3. 掛載全域觸控音效解鎖（確保首頁「開市／繼續」pointerdown 同步解鎖 iPadOS Safari AudioContext）
    this.handlePointerUnlockBound = () => {
      this.audio.unlock();
    };
    this.mountEl.addEventListener('pointerdown', this.handlePointerUnlockBound, { capture: true });

    // 4. 初始化常駐彈窗與覆層元件
    this.tradeModal = new TradeModal(this.tradeContainer, this.buildTradeModalProps());
    this.overlayModals = new OverlayModals(this.overlayContainer, this.buildOverlayProps());

    // 5. 初始化 PWA 離線就緒偵測與 iPad Safari 雙指縮放防護
    this.cleanupPwa = initPwaSupport({
      onOfflineReady: () => {
        this.offlineReady = true;
        this.setupView?.markOfflineReady();
      },
    });

    // 6. 首次渲染
    this.renderAll();
    if (startupToast) {
      this.showToast(startupToast, 4000);
    }
  }

  public destroy(): void {
    this.clearPhaseTimer();
    this.clearFlashTimer();
    this.clearToastTimer();
    this.mountEl.removeEventListener('pointerdown', this.handlePointerUnlockBound, {
      capture: true,
    });
    this.destroyActiveScreen();
    this.tradeModal.destroy();
    this.overlayModals.destroy();
    this.cleanupVoiceListener?.();
    this.cleanupVoiceListener = null;
    this.voice.dispose();
    this.audio.dispose();
    this.cleanupPwa?.();
    this.cleanupPwa = null;
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimerId !== null) {
      window.clearTimeout(this.phaseTimerId);
      this.phaseTimerId = null;
    }
  }

  private clearFlashTimer(): void {
    if (this.flashTimerId !== null) {
      window.clearTimeout(this.flashTimerId);
      this.flashTimerId = null;
    }
  }

  private clearToastTimer(): void {
    if (this.toastTimerId !== null) {
      window.clearTimeout(this.toastTimerId);
      this.toastTimerId = null;
    }
  }

  private showToast(message: string, durationMs = 2800): void {
    this.clearToastTimer();
    this.toastEl.textContent = message;
    this.toastEl.style.display = 'block';
    this.toastTimerId = window.setTimeout(() => {
      this.toastEl.style.display = 'none';
      this.toastTimerId = null;
    }, durationMs);
  }

  private flashStock(feedback: StockFeedback): void {
    this.clearFlashTimer();
    this.stockFeedback = feedback;
    this.flashTimerId = window.setTimeout(() => {
      this.stockFeedback = null;
      this.flashTimerId = null;
      this.renderActiveScreen();
    }, 1400);
  }

  private getSavedSummary(): SavedGameSummary | null {
    if (!this.savedEnvelope) return null;
    const savedState = this.savedEnvelope.state;
    if (savedState.phase === 'SETUP' || savedState.players.length === 0) {
      return null;
    }
    return {
      day: savedState.day,
      maxDays: savedState.maxDays,
      period: savedState.period,
      playerNames: savedState.players.map((p) => p.name),
    };
  }

  private dispatch(action: TurnAction): boolean {
    const prevPhase = this.state.phase;
    const prevSeq = this.state.actionSeq;
    const prevPlayerIndex = this.state.activePlayerIndex;
    const res = transition(this.state, action);
    if (!res.ok) {
      return false;
    }

    this.state = res.state;
    if (this.state.phase !== prevPhase || this.state.activePlayerIndex !== prevPlayerIndex) {
      this.clearFlashTimer();
      this.stockFeedback = null;
    }

    // 任一狀態或序號推進前立即清除舊計時器，絕不殘留跨態自動觸發
    if (this.state.phase !== prevPhase || this.state.actionSeq !== prevSeq) {
      this.clearPhaseTimer();
    }
    if (this.state.phase !== prevPhase) {
      this.voice.stop();
    }

    for (const effect of res.effects) {
      switch (effect.type) {
        case 'CLOSE_TRADE_MODAL':
          this.selectedStockId = null;
          break;
        case 'PLAY_SFX':
          this.audio.play(effect.sfx);
          break;
        case 'PERSIST_STATE': {
          const saveRes = saveGameState(this.state);
          if (saveRes.ok) {
            this.savedEnvelope = {
              schemaVersion: GAME_CONFIG.schemaVersion,
              savedAt: new Date().toISOString(),
              checksum: '',
              state: this.state,
            };
          } else if (saveRes.reason === 'QUOTA_OR_WRITE_ERROR') {
            this.showToast('本機存檔空間不足，本局仍可繼續遊玩', 3000);
          }
          break;
        }
        case 'CLEAR_SAVE':
          clearSavedGame();
          this.savedEnvelope = null;
          this.selectedStockId = null;
          this.stockFeedback = null;
          break;
      }
    }

    // 非個人交易階段確保下單彈窗關閉
    if (this.state.phase !== 'PLAYER_TRADING') {
      this.selectedStockId = null;
    }

    // 公開新聞翻頁後，只提示這一拍變動最大的一家公司。
    const openedTrading =
      ((action.type === 'CONFIRM_OPEN_NEWS' || action.type === 'CONFIRM_MIDDAY_NEWS') &&
        this.state.phase !== 'HANDOFF_MASK') ||
      (action.type === 'DISMISS_HANDOFF' && this.state.activePlayerIndex === 0);
    if (openedTrading) {
      let largestChange = 0;
      let stockId: StockId | undefined;
      for (const jump of this.state.turnTransient.lastSessionJumps) {
        const change = jump.newPrice - jump.oldPrice;
        if (Math.abs(change) > Math.abs(largestChange)) {
          largestChange = change;
          stockId = jump.stockId;
        }
      }
      if (stockId) {
        this.flashStock({
          stockId,
          text: largestChange > 0 ? `這一拍漲 ${largestChange} 元` : `這一拍跌 ${-largestChange} 元`,
          tone: largestChange > 0 ? 'rise' : 'fall',
        });
      }
    }

    this.renderAll();
    this.schedulePhaseTimer();
    if (
      this.state.phase !== prevPhase &&
      (this.state.phase === 'OPEN_NEWS' || this.state.phase === 'MIDDAY_NEWS')
    ) {
      this.announceCurrentNews(false);
    }
    return true;
  }

  /**
   * 依 v2 8 狀態 FSM 排程過場自動計時器（與 PHASE_TIMINGS_MS 精確對齊）
   */
  private schedulePhaseTimer(): void {
    this.clearPhaseTimer();

    // 玩家查閱 1 分鐘規則期間暫停自動倒數，關閉後恢復
    if (this.rulesOpen) {
      return;
    }

    const { phase, actionSeq } = this.state;

    switch (phase) {
      case 'OPEN_NEWS':
        if (this.readingMode === 'AUTO') {
          this.phaseTimerId = window.setTimeout(() => {
            this.dispatch({ type: 'CONFIRM_OPEN_NEWS', expectedSeq: actionSeq });
          }, PHASE_TIMINGS_MS.openNewsAutoMs);
        }
        break;

      case 'HANDOFF_MASK':
        this.phaseTimerId = window.setTimeout(() => {
          this.dispatch({ type: 'DISMISS_HANDOFF', expectedSeq: actionSeq });
        }, PHASE_TIMINGS_MS.handoffAutoMs);
        break;

      case 'BOT_TRADING': {
        const botDuration =
          this.state.turnTransient.botTurnDurationMs ?? PHASE_TIMINGS_MS.botTurnAutoMs;
        this.phaseTimerId = window.setTimeout(() => {
          this.dispatch({ type: 'FINISH_BOT_TURN', expectedSeq: actionSeq });
        }, botDuration);
        break;
      }

      case 'MIDDAY_NEWS':
        if (this.readingMode === 'AUTO') {
          this.phaseTimerId = window.setTimeout(() => {
            this.dispatch({ type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: actionSeq });
          }, PHASE_TIMINGS_MS.middayNewsAutoMs);
        }
        break;

      case 'CLOSE_SETTLE':
        if (this.readingMode === 'AUTO') {
          this.phaseTimerId = window.setTimeout(() => {
            this.dispatch({ type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: actionSeq });
          }, PHASE_TIMINGS_MS.closeSettleAutoMs);
        }
        break;

      case 'SETUP':
      case 'PLAYER_TRADING':
      case 'GAME_OVER':
        // 純手動互動階段不設自動計時
        break;
    }
  }

  private handleStartGame(seats: readonly SeatConfig[], maxDays: GameLength): void {
    this.audio.unlock();
    this.lastSeats = seats.map((s) => ({ ...s }));
    this.persistPrefs();
    this.rulesOpen = false;
    this.selectedStockId = null;
    this.stockFeedback = null;

    const seed = generateGameSeed();
    if (this.state.phase !== 'SETUP') {
      this.state = createSetupState(seed);
    }
    this.dispatch({ type: 'START_GAME', seats: this.lastSeats, seed, maxDays });
  }

  private handleResumeGame(): void {
    this.audio.unlock();
    const loaded = loadGameState();
    const envelope = loaded.status === 'OK' ? loaded.envelope : this.savedEnvelope;
    if (!envelope) {
      this.savedEnvelope = null;
      this.showToast('找不到可續玩的存檔，請開始新局', 2600);
      this.renderAll();
      return;
    }

    const hydrated = hydrateState(envelope.state);
    this.state = hydrated;
    this.lastSeats = buildSeatsFromState(hydrated);
    this.selectedStockId = null;
    this.rulesOpen = false;
    this.stockFeedback = null;

    // 若 Hydrator 將過渡態（例如 BOT_TRADING）推進至下一穩定點，立即覆寫存檔
    if (hydrated !== envelope.state) {
      saveGameState(hydrated);
    }

    this.audio.play('CLICK');
    this.renderAll();
    this.schedulePhaseTimer();
  }

  private handleClearSave(): void {
    clearSavedGame();
    this.savedEnvelope = null;
    this.audio.play('CLICK');
    this.renderAll();
  }

  private persistPrefs(): void {
    saveUserPreferences({
      muted: this.audio.isMuted(),
      bgmMuted: this.audio.isBgmMuted(),
      voiceMuted: this.voice.isMuted(),
      readingMode: this.readingMode,
      lastSeats: this.lastSeats,
    });
  }

  private announceCurrentNews(force: boolean): void {
    const ev = this.state.currentEvent;
    if (!ev) return;
    const anchorId = resolveAnchorId(ev.anchorId, ev.anchorAnimal);
    if (this.state.phase === 'OPEN_NEWS') {
      this.voice.speak(
        { id: ev.id, text: `${ev.headline}。${ev.summary}`, anchorId },
        { force },
      );
      return;
    }
    if (this.state.phase === 'MIDDAY_NEWS' && this.state.currentMidday) {
      const m = this.state.currentMidday;
      this.voice.speak(
        { id: m.id, text: `${m.headline}。${m.summary}`, anchorId },
        { force },
      );
    }
  }

  private handleToggleMute(): void {
    this.audio.unlock();
    const muted = this.audio.toggleMuted();
    this.persistPrefs();
    if (!muted) {
      this.audio.play('CLICK');
    }
    this.renderAll();
  }

  private handleToggleBgm(): void {
    this.audio.unlock();
    this.audio.toggleBgmMuted();
    this.persistPrefs();
    this.audio.play('CLICK');
    this.renderAll();
  }

  private handleToggleVoice(): void {
    this.audio.unlock();
    this.voice.toggleMuted();
    this.persistPrefs();
    this.audio.play('CLICK');
    this.renderAll();
  }

  private handleReplayVoice(): void {
    this.audio.unlock();
    if (this.voice.isSpeaking()) {
      this.voice.stop();
      this.overlayModals.update(this.buildOverlayProps());
      return;
    }
    this.announceCurrentNews(true);
    this.overlayModals.update(this.buildOverlayProps());
  }

  private handleToggleReadingMode(): void {
    this.audio.unlock();
    this.readingMode = this.readingMode === 'MANUAL' ? 'AUTO' : 'MANUAL';
    this.persistPrefs();
    this.audio.play('CLICK');
    this.renderAll();
    this.schedulePhaseTimer();
  }

  private handleOpenRules(): void {
    this.rulesOpen = true;
    this.clearPhaseTimer();
    this.voice.stop();
    this.audio.play('CLICK');
    this.overlayModals.update(this.buildOverlayProps());
  }

  private handleCloseRules(): void {
    this.rulesOpen = false;
    this.audio.play('CLICK');
    this.overlayModals.update(this.buildOverlayProps());
    this.schedulePhaseTimer();
  }

  private handleSelectStock(stockId: StockId): void {
    const activePlayer = this.state.players[this.state.activePlayerIndex];
    if (!activePlayer || activePlayer.role !== 'HUMAN') return;
    const pendingLife = this.state.turnTransient.pendingLifeCard;
    if (pendingLife && !pendingLife.outcomes.some((o) => o.playerId === activePlayer.id)) {
      return;
    }
    if (
      this.state.phase !== 'PLAYER_TRADING' ||
      (this.state.period !== 'OPEN' && this.state.period !== 'MIDDAY')
    ) {
      return;
    }

    this.audio.play('CLICK');
    this.selectedStockId = stockId;
    this.tradeModal.update(this.buildTradeModalProps());
  }

  private handleCommitTrade(stockId: StockId, deltaShares: number): void {
    const ok = this.dispatch({
      type: 'TRADE_COMMIT',
      stockId,
      deltaShares,
      expectedSeq: this.state.actionSeq,
    });
    if (ok) {
      this.flashStock({
        stockId,
        text: `${deltaShares > 0 ? '買進' : '賣出'} ${Math.abs(deltaShares)} 張`,
        tone: 'trade',
      });
      this.renderActiveScreen();
    } else {
      this.tradeModal.update(this.buildTradeModalProps());
    }
  }

  private handleResetToSetup(): void {
    this.rulesOpen = false;
    this.selectedStockId = null;
    this.clearPhaseTimer();
    this.clearFlashTimer();
    const ok = this.dispatch({ type: 'RESET_TO_SETUP' });
    if (!ok) {
      clearSavedGame();
      this.savedEnvelope = null;
      this.state = createSetupState(generateGameSeed());
      this.renderAll();
    }
  }

  private handlePlayAgainSameSeats(): void {
    const seats = this.state.players.length > 0 ? buildSeatsFromState(this.state) : this.lastSeats;
    this.handleStartGame(seats, this.state.maxDays);
  }

  private buildTradeModalProps() {
    return {
      state: this.state,
      stockId: this.selectedStockId,
      stockDefs: STOCK_DEFINITIONS,
      onCommitTrade: (stockId: StockId, deltaShares: number) =>
        this.handleCommitTrade(stockId, deltaShares),
      onClose: () => {
        this.selectedStockId = null;
        this.tradeModal.update(this.buildTradeModalProps());
      },
    };
  }

  private buildOverlayProps() {
    return {
      state: this.state,
      stockDefs: STOCK_DEFINITIONS,
      rulesOpen: this.rulesOpen,
      muted: this.audio.isMuted(),
      bgmMuted: this.audio.isBgmMuted(),
      voiceMuted: this.voice.isMuted(),
      voiceSpeaking: this.voice.isSpeaking(),
      readingMode: this.readingMode,
      onConfirmOpenNews: () => {
        this.dispatch({ type: 'CONFIRM_OPEN_NEWS', expectedSeq: this.state.actionSeq });
      },
      onDismissHandoff: () => {
        this.dispatch({ type: 'DISMISS_HANDOFF', expectedSeq: this.state.actionSeq });
      },
      onConfirmMiddayNews: () => {
        this.dispatch({ type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: this.state.actionSeq });
      },
      onConfirmCloseSettle: () => {
        this.dispatch({ type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: this.state.actionSeq });
      },
      onResolveLifeCard: (choice: 'BUY' | 'SKIP' | 'ACKNOWLEDGE') => {
        this.dispatch({
          type: 'RESOLVE_LIFE_CARD',
          choice,
          expectedSeq: this.state.actionSeq,
        });
      },
      onCloseRules: () => this.handleCloseRules(),
      onToggleMute: () => this.handleToggleMute(),
      onToggleBgm: () => this.handleToggleBgm(),
      onToggleVoice: () => this.handleToggleVoice(),
      onReplayVoice: () => this.handleReplayVoice(),
      onToggleReadingMode: () => this.handleToggleReadingMode(),
      onResetToSetup: () => this.handleResetToSetup(),
    };
  }

  private destroyActiveScreen(): void {
    if (this.setupView) {
      this.setupView.destroy();
      this.setupView = null;
    }
    if (this.mainGameView) {
      this.mainGameView.destroy();
      this.mainGameView = null;
    }
    if (this.summaryView) {
      this.summaryView.destroy();
      this.summaryView = null;
    }
    this.activeScreen = null;
  }

  private renderActiveScreen(): void {
    const targetKind: ActiveScreenKind =
      this.state.phase === 'SETUP'
        ? 'SETUP'
        : this.state.phase === 'GAME_OVER'
          ? 'SUMMARY'
          : 'MAIN';

    if (this.activeScreen !== targetKind) {
      this.destroyActiveScreen();
      this.pageContainer.innerHTML = '';
      this.activeScreen = targetKind;
    }

    if (targetKind === 'SETUP') {
      const props = {
        initialSeats: this.lastSeats,
        savedSummary: this.getSavedSummary(),
        muted: this.audio.isMuted(),
        bgmMuted: this.audio.isBgmMuted(),
        voiceMuted: this.voice.isMuted(),
        readingMode: this.readingMode,
        offlineReady: this.offlineReady,
        onStartGame: (seats: readonly SeatConfig[], maxDays: GameLength) => this.handleStartGame(seats, maxDays),
        onResumeGame: () => this.handleResumeGame(),
        onClearSave: () => this.handleClearSave(),
        onToggleMute: () => this.handleToggleMute(),
        onToggleBgm: () => this.handleToggleBgm(),
        onToggleVoice: () => this.handleToggleVoice(),
        onToggleReadingMode: () => this.handleToggleReadingMode(),
        onOpenRules: () => this.handleOpenRules(),
      };
      if (!this.setupView) {
        this.setupView = new SetupView(this.pageContainer, props);
      } else {
        this.setupView.update(props);
      }
      return;
    }

    if (targetKind === 'SUMMARY') {
      const props = {
        state: this.state,
        onPlayAgainSameSeats: () => this.handlePlayAgainSameSeats(),
        onBackToSetup: () => this.handleResetToSetup(),
      };
      if (!this.summaryView) {
        this.summaryView = new SummaryView(this.pageContainer, props);
      } else {
        this.summaryView.update(props);
      }
      return;
    }

    const mainProps = {
      state: this.state,
      stockDefs: STOCK_DEFINITIONS,
      muted: this.audio.isMuted(),
      bgmMuted: this.audio.isBgmMuted(),
      stockFeedback: this.stockFeedback,
      onEndTurn: () => {
        this.dispatch({ type: 'END_PLAYER_TURN', expectedSeq: this.state.actionSeq });
      },
      onSelectStock: (stockId: StockId) => this.handleSelectStock(stockId),
      onToggleMute: () => this.handleToggleMute(),
      onToggleBgm: () => this.handleToggleBgm(),
      onOpenRules: () => this.handleOpenRules(),
    };

    if (!this.mainGameView) {
      this.mainGameView = new MainGameView(this.pageContainer, mainProps);
    } else {
      this.mainGameView.update(mainProps);
    }
  }

  private renderAll(): void {
    this.renderActiveScreen();
    this.tradeModal.update(this.buildTradeModalProps());
    this.overlayModals.update(this.buildOverlayProps());
  }
}
