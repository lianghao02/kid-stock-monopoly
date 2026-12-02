import { describe, expect, it } from 'vitest';
import { MARKET_EVENTS, MIDDAY_BREAKING_EVENTS } from '../../src/core/events.ts';
import {
  ALL_NEWS_SCENE_ANIMS,
  EVENT_SCENE_ANIM_MAP,
  resolveNewsSceneAnim,
} from '../../src/core/sceneAnims.ts';
import { MARKET_STORIES } from '../../src/core/storyEvents.ts';
import type { NewsSceneAnim, StoryChainId } from '../../src/core/types.ts';
import { loadUserPreferences, saveUserPreferences, type StorageLike } from '../../src/platform/storage.ts';
import {
  ANCHOR_VOICE_PROFILES,
  getPreRecordedVoicePath,
  NewsVoiceAnnouncer,
} from '../../src/platform/voice.ts';
import { renderNewsSceneHtml } from '../../src/ui/newsSceneArt.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('新聞動態場景映射與 A+B 雙層語音播報引擎', () => {
  it('全部 48 則主新聞、12 則突發插播與 6 則故事鏈結局皆有精準場景映射，且 12 組場景全數覆蓋', () => {
    const validSet = new Set<NewsSceneAnim>(ALL_NEWS_SCENE_ANIMS);
    expect(ALL_NEWS_SCENE_ANIMS.length).toBe(12);

    const usedScenes = new Set<NewsSceneAnim>();
    for (const ev of MARKET_EVENTS) {
      const mapped = EVENT_SCENE_ANIM_MAP[ev.id];
      expect(mapped).toBeDefined();
      expect(validSet.has(mapped!)).toBe(true);
      usedScenes.add(mapped!);

      // 盤中一般分支應自動繼承母事件場景
      for (const b of ev.middayBranches) {
        expect(resolveNewsSceneAnim(b.id, ev.category)).toBe(mapped);
      }
    }

    for (const breaking of MIDDAY_BREAKING_EVENTS) {
      const mapped = EVENT_SCENE_ANIM_MAP[breaking.id];
      expect(mapped).toBeDefined();
      expect(validSet.has(mapped!)).toBe(true);
      usedScenes.add(mapped!);
      expect(resolveNewsSceneAnim(breaking.id, 'ECONOMY')).toBe(mapped);
    }

    const chainIds = Object.keys(MARKET_STORIES) as StoryChainId[];
    for (const cid of chainIds) {
      for (const outcome of MARKET_STORIES[cid].outcomes) {
        const mapped = EVENT_SCENE_ANIM_MAP[outcome.value.id];
        expect(mapped).toBeDefined();
        expect(validSet.has(mapped!)).toBe(true);
        usedScenes.add(mapped!);
      }
    }

    // 確保 12 組場景動畫每一組都有實際事件對應，且皆能正確輸出向量 SVG 小劇場
    expect(usedScenes.size).toBe(12);
    for (const scene of ALL_NEWS_SCENE_ANIMS) {
      const html = renderNewsSceneHtml(scene);
      expect(html).toContain(`data-scene-anim="${scene}"`);
      expect(html).toContain('<svg');
    }
    // 未知 ID 應依分類安全降級
    expect(validSet.has(resolveNewsSceneAnim('UNKNOWN_EVENT', 'DISASTER'))).toBe(true);
  });

  it('A+B 雙層語音引擎：相對路徑相容子路徑、四主播聲線設定完整且無瀏覽器環境零拋錯', () => {
    expect(getPreRecordedVoicePath('B01')).toBe('./audio/voice/B01.mp3');
    expect(Object.keys(ANCHOR_VOICE_PROFILES).sort()).toEqual(['fox', 'owl', 'penguin', 'shiba']);
    for (const profile of Object.values(ANCHOR_VOICE_PROFILES)) {
      expect(profile.rate).toBeGreaterThanOrEqual(0.8);
      expect(profile.rate).toBeLessThanOrEqual(1.25);
      expect(profile.pitch).toBeGreaterThanOrEqual(0.8);
      expect(profile.pitch).toBeLessThanOrEqual(1.3);
    }

    const duckEvents: boolean[] = [];
    const voice = new NewsVoiceAnnouncer(false, (ducked) => duckEvents.push(ducked));
    expect(voice.isMuted()).toBe(false);
    expect(voice.isSpeaking()).toBe(false);

    // Node 環境無 speechSynthesis 時應靜默回傳 false 不拋例外
    expect(voice.speak({ id: 'E01', text: '跨海運河大塞船', anchorId: 'owl' })).toBe(false);
    expect(voice.toggleMuted()).toBe(true);
    expect(voice.isMuted()).toBe(true);
    voice.stop();
    voice.dispose();
  });

  it('voiceMuted 偏好與 muted／bgmMuted 各自獨立持久化並相容舊格式', () => {
    const storage = createMemoryStorage();
    expect(loadUserPreferences(storage)).toEqual({
      muted: false,
      bgmMuted: false,
      voiceMuted: false,
      readingMode: 'MANUAL',
    });

    saveUserPreferences(
      { muted: false, bgmMuted: true, voiceMuted: true, readingMode: 'MANUAL' },
      storage,
    );
    expect(loadUserPreferences(storage)).toEqual({
      muted: false,
      bgmMuted: true,
      voiceMuted: true,
      readingMode: 'MANUAL',
    });
  });
});
