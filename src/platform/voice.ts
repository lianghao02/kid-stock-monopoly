import type { AnchorId } from '../core/types.ts';

/**
 * A+B 雙層新聞語音播報引擎（預錄 MP3 優先 ＋ 瀏覽器台灣繁中語音自動備援）
 * - 優先層（A）：集中由 PRE_RECORDED_VOICE_IDS 宣告已存在於 public/audio/voice/{id}.mp3 的配音檔，
 *   命中即播放預錄 MP3（零無效 404 請求）；載入或播放失敗自動降級至備援層。
 * - 備援與全覆蓋層（B）：使用瀏覽器內建 Web Speech API（優先挑選 zh-TW 台灣繁中語音），
 *   並依四位動物主播微調語速與音調，全部新聞立即開箱即念、0 KB 額外快取負擔。
 * - 支援播報時自動壓低背景音樂（Audio Ducking）、切頁與切背景立即停止不搶話。
 */

/** 目前已有預錄 MP3 的事件 ID 清單（日後新增 public/audio/voice/{id}.mp3 後直接加入此陣列即可無痛升級） */
export const PRE_RECORDED_VOICE_IDS: readonly string[] = [] as const;

export interface AnchorVoiceProfile {
  readonly rate: number;
  readonly pitch: number;
}

/** 四位動物主播專屬語速與音調（適合國小親子清晰聆聽） */
export const ANCHOR_VOICE_PROFILES: Readonly<Record<AnchorId, AnchorVoiceProfile>> = {
  owl: { rate: 0.96, pitch: 0.94 }, // 貓頭鷹主播：沉穩清晰
  fox: { rate: 1.03, pitch: 1.08 }, // 狐狸主播：活潑輕快
  penguin: { rate: 1.0, pitch: 1.12 }, // 企鵝主播：清脆響亮
  shiba: { rate: 1.02, pitch: 1.02 }, // 柴犬主播：元氣親切
};

export interface VoiceSpeakRequest {
  readonly id: string;
  readonly text: string;
  readonly anchorId: AnchorId;
}

export type VoiceStateListener = (speaking: boolean) => void;

export function getPreRecordedVoicePath(eventId: string): string {
  return `./audio/voice/${eventId}.mp3`;
}

function pickTaiwanVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const normalized = voices.map((v) => ({
    voice: v,
    lang: (v.lang || '').toLowerCase().replace('_', '-'),
    name: (v.name || '').toLowerCase(),
  }));

  // 1. 優先挑選台灣繁中本機語音（iPadOS Meijia / Windows HsiaoChen / Google 國語）
  const twLocal = normalized.find(
    (x) => x.lang === 'zh-tw' && x.voice.localService,
  );
  if (twLocal) return twLocal.voice;

  const twAny = normalized.find((x) => x.lang === 'zh-tw');
  if (twAny) return twAny.voice;

  const hant = normalized.find(
    (x) => x.lang.startsWith('zh-hant') || x.name.includes('taiwan') || x.name.includes('meijia'),
  );
  if (hant) return hant.voice;

  const zhAny = normalized.find((x) => x.lang.startsWith('zh'));
  return zhAny ? zhAny.voice : null;
}

export class NewsVoiceAnnouncer {
  private muted: boolean;
  private speaking = false;
  private disposed = false;
  private speakSeq = 0;
  private activeAudioEl: HTMLAudioElement | null = null;
  private readonly onDuckingChange?: (ducked: boolean) => void;
  private readonly listeners = new Set<VoiceStateListener>();
  private readonly preRecordedSet: ReadonlySet<string>;
  private readonly handleVisibilityBound: () => void;

  constructor(
    initialMuted = false,
    onDuckingChange?: (ducked: boolean) => void,
    preRecordedIds: readonly string[] = PRE_RECORDED_VOICE_IDS,
  ) {
    this.muted = initialMuted;
    this.onDuckingChange = onDuckingChange;
    this.preRecordedSet = new Set(preRecordedIds);
    this.handleVisibilityBound = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.stop();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityBound);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public isSupported(): boolean {
    if (this.preRecordedSet.size > 0) return true;
    return typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';
  }

  public subscribe(listener: VoiceStateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stop();
    }
  }

  public toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** 開始播報新聞（先打斷舊播報；有預錄 MP3 優先播 MP3，否則使用台灣繁中 Web Speech） */
  public speak(req: VoiceSpeakRequest, options?: { readonly force?: boolean }): boolean {
    if (this.disposed) return false;
    if (this.muted && !options?.force) return false;
    const cleanText = req.text.trim();
    if (!cleanText) return false;

    this.stop();
    const seq = ++this.speakSeq;

    if (this.preRecordedSet.has(req.id)) {
      const startedMp3 = this.tryPlayPreRecordedMp3(req, seq);
      if (startedMp3) return true;
    }

    return this.speakWithSpeechSynthesis(req, cleanText, seq);
  }

  /** 立即停止播報並恢復背景音樂音量 */
  public stop(): void {
    this.speakSeq += 1;
    if (this.activeAudioEl) {
      try {
        this.activeAudioEl.onended = null;
        this.activeAudioEl.onerror = null;
        this.activeAudioEl.pause();
        this.activeAudioEl.currentTime = 0;
      } catch {
        // 忽略瀏覽器音訊停止例外
      }
      this.activeAudioEl = null;
    }
    if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // 靜默容錯
      }
    }
    this.setSpeaking(false);
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    this.listeners.clear();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityBound);
    }
  }

  private setSpeaking(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    try {
      this.onDuckingChange?.(next);
    } catch {
      // 不讓回呼錯誤影響主流程
    }
    for (const listener of this.listeners) {
      try {
        listener(next);
      } catch {
        // 靜默容錯
      }
    }
  }

  private tryPlayPreRecordedMp3(req: VoiceSpeakRequest, seq: number): boolean {
    if (typeof Audio === 'undefined') return false;
    try {
      const audio = new Audio(getPreRecordedVoicePath(req.id));
      audio.preload = 'auto';
      this.activeAudioEl = audio;
      this.setSpeaking(true);

      audio.onended = () => {
        if (this.speakSeq !== seq) return;
        this.activeAudioEl = null;
        this.setSpeaking(false);
      };
      audio.onerror = () => {
        if (this.speakSeq !== seq) return;
        this.activeAudioEl = null;
        this.setSpeaking(false);
        // 預錄檔讀取失敗時無縫降級回內建台灣繁中語音
        this.speakWithSpeechSynthesis(req, req.text.trim(), seq);
      };

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (this.speakSeq !== seq) return;
          this.activeAudioEl = null;
          this.setSpeaking(false);
          this.speakWithSpeechSynthesis(req, req.text.trim(), seq);
        });
      }
      return true;
    } catch {
      this.activeAudioEl = null;
      this.setSpeaking(false);
      return false;
    }
  }

  private speakWithSpeechSynthesis(req: VoiceSpeakRequest, text: string, seq: number): boolean {
    if (
      typeof window === 'undefined' ||
      typeof window.speechSynthesis === 'undefined' ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return false;
    }
    try {
      const synth = window.speechSynthesis;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-TW';

      const profile = ANCHOR_VOICE_PROFILES[req.anchorId];
      utterance.rate = profile.rate;
      utterance.pitch = profile.pitch;

      const voice = pickTaiwanVoice(synth.getVoices());
      if (voice) {
        utterance.voice = voice;
      }

      utterance.onstart = () => {
        if (this.speakSeq !== seq) return;
        this.setSpeaking(true);
      };
      utterance.onend = () => {
        if (this.speakSeq !== seq) return;
        this.setSpeaking(false);
      };
      utterance.onerror = () => {
        if (this.speakSeq !== seq) return;
        this.setSpeaking(false);
      };

      this.setSpeaking(true);
      synth.speak(utterance);
      return true;
    } catch {
      this.setSpeaking(false);
      return false;
    }
  }
}
