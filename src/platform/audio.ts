import type { SfxEvent } from '../core/types.ts';

/**
 * 雙層音訊引擎（Web Audio API MP3 預載解碼 ＋ 合成音自動備援 ＋ 獨立背景音樂循環）
 * - 全相對路徑 `./audio/*.mp3`，完整相容 GitHub Pages 子路徑與離線 PWA 預快取。
 * - iPadOS Safari 首次真實手勢（pointerdown / click）同步解鎖 AudioContext，
 *   並於切回前景（visibilitychange / pageshow）自動喚醒 suspended / interrupted 狀態。
 * - 任一 MP3 尚未載入完成或解碼失敗時，自動無縫降級回內建合成音（絕不拋例外中斷遊戲）。
 */

interface WebkitAudioWindow {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

interface ToneNote {
  readonly freq: number;
  readonly startOffset: number;
  readonly duration: number;
  readonly type: OscillatorType;
  readonly gain: number;
  readonly slideToFreq?: number;
}

export const SFX_AUDIO_PATHS: Readonly<Record<SfxEvent, string>> = {
  CLICK: './audio/sfx-click.mp3',
  NEWS: './audio/sfx-news.mp3',
  BUY: './audio/sfx-buy.mp3',
  SELL: './audio/sfx-sell.mp3',
  MARKET_UP: './audio/sfx-market-up.mp3',
  MARKET_DOWN: './audio/sfx-market-down.mp3',
  DIVIDEND: './audio/sfx-dividend.mp3',
  SPLIT: './audio/sfx-split.mp3',
  LIFE_CARD: './audio/sfx-life-card.mp3',
  HAPPY: './audio/sfx-happy.mp3',
  WARNING: './audio/sfx-warning.mp3',
  VICTORY: './audio/sfx-victory.mp3',
};

export const BGM_AUDIO_PATH = './audio/bgm-newsroom.mp3';

/** 合成音備援波形（當 MP3 尚未預載完成、離線缺失或環境無解碼器時自動啟用） */
const SFX_PATTERNS: Readonly<Record<SfxEvent, readonly ToneNote[]>> = {
  CLICK: [{ freq: 520, startOffset: 0, duration: 0.045, type: 'triangle', gain: 0.12 }],
  NEWS: [
    { freq: 587.33, startOffset: 0, duration: 0.06, type: 'triangle', gain: 0.14 },
    { freq: 783.99, startOffset: 0.065, duration: 0.06, type: 'triangle', gain: 0.14 },
    { freq: 880, startOffset: 0.13, duration: 0.11, type: 'sine', gain: 0.15 },
  ],
  BUY: [
    { freq: 523.25, startOffset: 0, duration: 0.08, type: 'triangle', gain: 0.16 },
    { freq: 659.25, startOffset: 0.075, duration: 0.12, type: 'triangle', gain: 0.18 },
  ],
  SELL: [
    { freq: 587.33, startOffset: 0, duration: 0.08, type: 'sine', gain: 0.15 },
    { freq: 493.88, startOffset: 0.08, duration: 0.12, type: 'sine', gain: 0.15 },
  ],
  MARKET_UP: [
    { freq: 523.25, startOffset: 0, duration: 0.09, type: 'triangle', gain: 0.16 },
    { freq: 659.25, startOffset: 0.08, duration: 0.09, type: 'triangle', gain: 0.16 },
    { freq: 783.99, startOffset: 0.16, duration: 0.18, type: 'triangle', gain: 0.19 },
  ],
  MARKET_DOWN: [
    { freq: 415.3, startOffset: 0, duration: 0.12, type: 'sine', gain: 0.15, slideToFreq: 369.99 },
    { freq: 329.63, startOffset: 0.13, duration: 0.2, type: 'sine', gain: 0.16, slideToFreq: 277.18 },
  ],
  DIVIDEND: [
    { freq: 880, startOffset: 0, duration: 0.07, type: 'sine', gain: 0.16 },
    { freq: 1174.66, startOffset: 0.07, duration: 0.12, type: 'sine', gain: 0.18 },
    { freq: 1318.51, startOffset: 0.16, duration: 0.18, type: 'triangle', gain: 0.16 },
  ],
  SPLIT: [
    { freq: 523.25, startOffset: 0, duration: 0.08, type: 'triangle', gain: 0.18 },
    { freq: 659.25, startOffset: 0.07, duration: 0.08, type: 'triangle', gain: 0.18 },
    { freq: 783.99, startOffset: 0.14, duration: 0.1, type: 'triangle', gain: 0.19 },
    { freq: 1046.5, startOffset: 0.24, duration: 0.26, type: 'sine', gain: 0.2 },
  ],
  LIFE_CARD: [
    { freq: 493.88, startOffset: 0, duration: 0.07, type: 'triangle', gain: 0.14 },
    { freq: 659.25, startOffset: 0.08, duration: 0.14, type: 'sine', gain: 0.16 },
  ],
  HAPPY: [
    { freq: 659.25, startOffset: 0, duration: 0.08, type: 'triangle', gain: 0.16 },
    { freq: 880, startOffset: 0.08, duration: 0.12, type: 'sine', gain: 0.17 },
    { freq: 1046.5, startOffset: 0.18, duration: 0.18, type: 'sine', gain: 0.16 },
  ],
  WARNING: [
    { freq: 349.23, startOffset: 0, duration: 0.13, type: 'triangle', gain: 0.15 },
    { freq: 293.66, startOffset: 0.14, duration: 0.2, type: 'triangle', gain: 0.16 },
  ],
  VICTORY: [
    { freq: 523.25, startOffset: 0, duration: 0.11, type: 'triangle', gain: 0.18 },
    { freq: 659.25, startOffset: 0.11, duration: 0.11, type: 'triangle', gain: 0.18 },
    { freq: 783.99, startOffset: 0.22, duration: 0.11, type: 'triangle', gain: 0.19 },
    { freq: 1046.5, startOffset: 0.34, duration: 0.34, type: 'triangle', gain: 0.21 },
  ],
};

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as WebkitAudioWindow;
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export interface AudioDiagnostics {
  readonly unlocked: boolean;
  readonly muted: boolean;
  readonly bgmMuted: boolean;
  readonly bgmPlaying: boolean;
  readonly bgmLoaded: boolean;
  readonly loadedSfxCount: number;
  readonly fallbackCount: number;
}

export class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private bgmMuted: boolean;
  private unlocked = false;
  private preloadStarted = false;
  private disposed = false;

  private readonly sfxBuffers = new Map<SfxEvent, AudioBuffer>();
  private readonly sfxFailed = new Set<SfxEvent>();
  private bgmBuffer: AudioBuffer | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmLoading = false;
  private bgmFailed = false;
  private bgmDucked = false;
  private fallbackCount = 0;

  private readonly handleVisibilityBound: () => void;
  private readonly handlePageShowBound: () => void;

  constructor(initialMuted = false, initialBgmMuted = false) {
    this.muted = initialMuted;
    this.bgmMuted = initialBgmMuted;

    this.handleVisibilityBound = () => {
      if (this.disposed) return;
      if (typeof document !== 'undefined' && document.hidden) {
        this.pauseBgmSource();
      } else {
        this.resumeContextIfNeeded();
        if (this.unlocked && !this.bgmMuted) {
          this.ensureBgmPlaying();
        }
      }
    };
    this.handlePageShowBound = () => {
      if (this.disposed) return;
      this.resumeContextIfNeeded();
      if (this.unlocked && !this.bgmMuted) {
        this.ensureBgmPlaying();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityBound);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', this.handlePageShowBound);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMuted(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  /** 主播開口播報新聞時柔和壓低背景音樂（Audio Ducking），結束後自動升回 */
  public setBgmDucking(ducked: boolean): void {
    this.bgmDucked = ducked;
    if (!this.ctx || !this.bgmGain || this.ctx.state === 'closed') return;
    try {
      const targetGain = ducked ? 0.15 : 0.55;
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
      this.bgmGain.gain.linearRampToValueAtTime(targetGain, now + 0.18);
    } catch {
      // 靜默容錯
    }
  }

  public isBgmMuted(): boolean {
    return this.bgmMuted;
  }

  public setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    if (muted) {
      this.pauseBgmSource();
    } else if (this.unlocked) {
      this.resumeContextIfNeeded();
      this.ensureBgmPlaying();
    }
  }

  public toggleBgmMuted(): boolean {
    this.setBgmMuted(!this.bgmMuted);
    return this.bgmMuted;
  }

  public getDiagnostics(): AudioDiagnostics {
    return {
      unlocked: this.unlocked,
      muted: this.muted,
      bgmMuted: this.bgmMuted,
      bgmPlaying: this.bgmSource !== null,
      bgmLoaded: this.bgmBuffer !== null,
      loadedSfxCount: this.sfxBuffers.size,
      fallbackCount: this.fallbackCount,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.pauseBgmSource();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityBound);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pageshow', this.handlePageShowBound);
    }
    try {
      void this.ctx?.close();
    } catch {
      // 忽略關閉例外
    }
    this.ctx = null;
  }

  private resumeContextIfNeeded(): void {
    if (!this.ctx) return;
    const state = this.ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      void this.ctx.resume().catch(() => {
        // 靜默容錯
      });
    }
  }

  /**
   * 須於使用者真實手勢（pointerdown / click）內同步呼叫，解鎖 iPadOS Safari AudioContext，
   * 並啟動所有短音效與背景音樂之背景預載解碼。
   */
  public unlock(): boolean {
    const Ctor = getAudioContextConstructor();
    if (!Ctor) return false;

    try {
      if (!this.ctx) {
        this.ctx = new Ctor();
      }
      this.resumeContextIfNeeded();
      if (!this.unlocked) {
        const silentBuffer = this.ctx.createBuffer(1, 1, 22050);
        const source = this.ctx.createBufferSource();
        source.buffer = silentBuffer;
        source.connect(this.ctx.destination);
        source.start(0);
        this.unlocked = true;
      }
      this.preloadAllAssets();
      if (!this.bgmMuted) {
        this.ensureBgmPlaying();
      }
      return true;
    } catch {
      return false;
    }
  }

  private preloadAllAssets(): void {
    if (this.preloadStarted || !this.ctx || typeof fetch !== 'function') return;
    this.preloadStarted = true;

    const events = Object.keys(SFX_AUDIO_PATHS) as SfxEvent[];
    for (const ev of events) {
      void this.loadSfxBuffer(ev);
    }
    void this.loadBgmBuffer();
  }

  private async decodeUrlToBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx || typeof fetch !== 'function') return null;
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      const arrayBuf = await response.arrayBuffer();
      if (this.disposed || !this.ctx) return null;
      return await this.ctx.decodeAudioData(arrayBuf.slice(0));
    } catch {
      return null;
    }
  }

  private async loadSfxBuffer(event: SfxEvent): Promise<void> {
    if (this.sfxBuffers.has(event) || this.sfxFailed.has(event)) return;
    const decoded = await this.decodeUrlToBuffer(SFX_AUDIO_PATHS[event]);
    if (this.disposed) return;
    if (decoded) {
      this.sfxBuffers.set(event, decoded);
    } else {
      this.sfxFailed.add(event);
    }
  }

  private async loadBgmBuffer(): Promise<void> {
    if (this.bgmBuffer || this.bgmLoading || this.bgmFailed) return;
    this.bgmLoading = true;
    const decoded = await this.decodeUrlToBuffer(BGM_AUDIO_PATH);
    this.bgmLoading = false;
    if (this.disposed) return;
    if (decoded) {
      this.bgmBuffer = decoded;
      if (this.unlocked && !this.bgmMuted && (typeof document === 'undefined' || !document.hidden)) {
        this.ensureBgmPlaying();
      }
    } else {
      this.bgmFailed = true;
    }
  }

  private ensureBgmPlaying(): void {
    if (this.disposed || this.bgmMuted || !this.ctx || !this.unlocked) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!this.bgmBuffer) {
      void this.loadBgmBuffer();
      return;
    }
    if (this.bgmSource) return;

    try {
      this.resumeContextIfNeeded();
      if (this.ctx.state === 'closed') return;

      const gain = this.ctx.createGain();
      const targetGain = this.bgmDucked ? 0.15 : 0.55;
      gain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      gain.gain.linearRampToValueAtTime(targetGain, this.ctx.currentTime + 0.35);
      gain.connect(this.ctx.destination);

      const source = this.ctx.createBufferSource();
      source.buffer = this.bgmBuffer;
      source.loop = true;
      source.connect(gain);
      source.onended = () => {
        if (this.bgmSource === source) {
          this.bgmSource = null;
        }
      };
      source.start(0);

      this.bgmGain = gain;
      this.bgmSource = source;
    } catch {
      this.bgmSource = null;
    }
  }

  private pauseBgmSource(): void {
    if (this.bgmSource) {
      try {
        this.bgmSource.onended = null;
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch {
        // 忽略重複停止
      }
      this.bgmSource = null;
    }
    if (this.bgmGain) {
      try {
        this.bgmGain.disconnect();
      } catch {
        // 靜默容錯
      }
      this.bgmGain = null;
    }
  }

  /** 播放指定遊戲事件音效：優先播已解碼 MP3，否則無縫降級回合成音備援 */
  public play(event: SfxEvent): void {
    if (this.muted || this.disposed) return;
    if (!this.ctx) {
      if (!this.unlock() || !this.ctx) return;
    }

    const ctx = this.ctx;
    try {
      this.resumeContextIfNeeded();
      if (ctx.state === 'closed') return;

      const mp3Buffer = this.sfxBuffers.get(event);
      if (mp3Buffer) {
        const source = ctx.createBufferSource();
        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(0.85, ctx.currentTime);
        source.buffer = mp3Buffer;
        source.connect(gainNode);
        gainNode.connect(ctx.destination);
        source.start(0);
        return;
      }

      // 尚在載入或解碼失敗時立即播放合成音備援，同時嘗試觸發載入供下次使用
      if (!this.sfxFailed.has(event)) {
        void this.loadSfxBuffer(event);
      }
      this.playSynthFallback(ctx, event);
    } catch {
      // 音效播放失敗絕不中斷主遊戲流程
    }
  }

  private playSynthFallback(ctx: AudioContext, event: SfxEvent): void {
    this.fallbackCount += 1;
    const notes = SFX_PATTERNS[event];
    const baseTime = ctx.currentTime + 0.005;

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      const startTime = baseTime + note.startOffset;
      const endTime = startTime + note.duration;

      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, startTime);
      if (note.slideToFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(note.slideToFreq, endTime);
      }

      gainNode.gain.setValueAtTime(0.0001, startTime);
      gainNode.gain.linearRampToValueAtTime(
        note.gain,
        startTime + Math.min(0.012, note.duration * 0.25),
      );
      gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(endTime + 0.01);
    }
  }
}
