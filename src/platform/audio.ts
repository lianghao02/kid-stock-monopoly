import type { SfxEvent } from '../core/types.ts';

/**
 * Web Audio API 程式合成童趣音效模組（零 mp3、零網路依賴）
 * 對齊 v2 新聞交易室 9 種 SfxEvent，支援 iPadOS Safari pointerdown 解鎖與 interrupted 喚醒。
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

export class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private unlocked = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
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

  /**
   * 須於使用者真實手勢（pointerdown / click）內同步呼叫，解鎖 iPadOS Safari AudioContext
   */
  public unlock(): boolean {
    const Ctor = getAudioContextConstructor();
    if (!Ctor) return false;

    try {
      if (!this.ctx) {
        this.ctx = new Ctor();
      }
      const state = this.ctx.state as string;
      if (state === 'suspended' || state === 'interrupted') {
        void this.ctx.resume();
      }
      if (!this.unlocked) {
        const silentBuffer = this.ctx.createBuffer(1, 1, 22050);
        const source = this.ctx.createBufferSource();
        source.buffer = silentBuffer;
        source.connect(this.ctx.destination);
        source.start(0);
        this.unlocked = true;
      }
      return true;
    } catch {
      return false;
    }
  }

  /** 播放指定遊戲事件合成音效（靜音或環境不支援時安全靜默） */
  public play(event: SfxEvent): void {
    if (this.muted) return;
    if (!this.ctx) {
      if (!this.unlock() || !this.ctx) return;
    }

    const ctx = this.ctx;
    try {
      const state = ctx.state as string;
      if (state === 'suspended' || state === 'interrupted') {
        void ctx.resume();
      }
      if (ctx.state === 'closed') return;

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
    } catch {
      // 音效播放失敗絕不中斷主遊戲流程
    }
  }
}
