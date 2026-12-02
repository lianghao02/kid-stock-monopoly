import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NEED_LIFE_CARDS, WANT_LIFE_CARDS } from '../../src/core/lifeCards.ts';
import type { EventCategory } from '../../src/core/types.ts';
import {
  BGM_AUDIO_PATH,
  GameAudioEngine,
  SFX_AUDIO_PATHS,
} from '../../src/platform/audio.ts';
import {
  loadUserPreferences,
  saveUserPreferences,
  type StorageLike,
} from '../../src/platform/storage.ts';
import {
  renderBadgeArt,
  renderLifeCardArt,
  renderNewsCategoryArt,
  renderPiggyArt,
  renderStockSplitArt,
} from '../../src/ui/icons.ts';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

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

function extractRelativeSrc(html: string): string {
  const match = html.match(/src="(\.\/[^"]+)"/);
  expect(match).not.toBeNull();
  return match![1]!;
}

describe('30 項新圖片與 MP3 音訊資產整合與備援驗證', () => {
  it('17 張新 WebP 插圖皆採相對路徑 ./art/*.webp 且磁碟檔案存在', () => {
    const renderedPaths = new Set<string>();

    // 6 張生活消費卡插圖
    for (const card of [...WANT_LIFE_CARDS, ...NEED_LIFE_CARDS]) {
      renderedPaths.add(extractRelativeSrc(renderLifeCardArt(card.id)));
    }
    // 2 張撲滿插圖
    renderedPaths.add(extractRelativeSrc(renderPiggyArt(false)));
    renderedPaths.add(extractRelativeSrc(renderPiggyArt(true)));
    // 1 張拆股插圖
    renderedPaths.add(extractRelativeSrc(renderStockSplitArt()));
    // 2 張結算貼紙插圖
    renderedPaths.add(extractRelativeSrc(renderBadgeArt('happy')));
    renderedPaths.add(extractRelativeSrc(renderBadgeArt('shield')));
    // 6 張新聞分類插圖
    const cats: EventCategory[] = [
      'INTERNATIONAL',
      'DISASTER',
      'MANMADE',
      'POLITICS',
      'ECONOMY',
      'CORPORATE',
    ];
    for (const cat of cats) {
      renderedPaths.add(extractRelativeSrc(renderNewsCategoryArt(cat)));
    }

    expect(renderedPaths.size).toBe(17);
    for (const rel of renderedPaths) {
      expect(rel.startsWith('./art/')).toBe(true);
      const absPath = path.join(PUBLIC_DIR, rel.slice(2));
      expect(fs.existsSync(absPath)).toBe(true);
    }
  });

  it('12 支短音效與 1 首 BGM 皆採相對路徑 ./audio/*.mp3 且磁碟檔案存在', () => {
    const allAudio = [...Object.values(SFX_AUDIO_PATHS), BGM_AUDIO_PATH];
    expect(allAudio.length).toBe(13);
    for (const rel of allAudio) {
      expect(rel.startsWith('./audio/')).toBe(true);
      expect(rel.endsWith('.mp3')).toBe(true);
      const absPath = path.join(PUBLIC_DIR, rel.slice(2));
      expect(fs.existsSync(absPath)).toBe(true);
    }
  });

  it('音效與背景音樂獨立開關運作正常、偏好正確持久化且無瀏覽器音訊時安全容錯', () => {
    const storage = createMemoryStorage();
    expect(loadUserPreferences(storage)).toEqual({
      muted: false,
      bgmMuted: false,
      voiceMuted: false,
      readingMode: 'MANUAL',
    });

    expect(
      saveUserPreferences(
        { muted: false, bgmMuted: true, readingMode: 'MANUAL' },
        storage,
      ),
    ).toBe(true);
    expect(loadUserPreferences(storage)).toEqual({
      muted: false,
      bgmMuted: true,
      voiceMuted: false,
      readingMode: 'MANUAL',
    });

    const engine = new GameAudioEngine(false, false);
    expect(engine.isMuted()).toBe(false);
    expect(engine.isBgmMuted()).toBe(false);
    expect(engine.toggleBgmMuted()).toBe(true);
    expect(engine.isMuted()).toBe(false); // 獨立開關互不干擾
    expect(engine.toggleMuted()).toBe(true);
    expect(engine.isBgmMuted()).toBe(true);

    // Node 環境無 AudioContext 時呼叫 unlock / play / dispose 皆絕不拋例外
    expect(() => engine.unlock()).not.toThrow();
    expect(() => engine.play('SPLIT')).not.toThrow();
    expect(() => engine.play('LIFE_CARD')).not.toThrow();
    expect(() => engine.play('HAPPY')).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });
});
