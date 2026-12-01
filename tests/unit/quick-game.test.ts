import { describe, expect, it } from 'vitest';
import { getBotCashReserve } from '../../src/core/botPolicies.ts';
import { DEFAULT_SEATS, GAME_CONFIG, getDividendDays, getTradingSessionCount } from '../../src/core/config.ts';
import { simulateMarketSeries } from '../../src/core/marketEngine.ts';
import { createSetupState, runGameHeadless, transition } from '../../src/core/stateMachine.ts';
import type { GameLength } from '../../src/core/types.ts';
import { computeFnv1aHex, isValidGameState, loadGameState, saveGameState, type StorageLike } from '../../src/platform/storage.ts';

function memoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
  };
}

describe('5 天快局與 v4 殘局', () => {
  it('依局長抽盤勢與結算，快局僅有第 3 天發股息', () => {
    const seed = 73523;
    const setup = createSetupState(seed);
    const start = (maxDays: GameLength) => transition(setup, { type: 'START_GAME', seats: DEFAULT_SEATS, seed, maxDays }).state;
    expect(start(5).phase).toBe('OPEN_NEWS');
    expect(start(5).marketRegime.secondHalf).toBeNull();
    expect(start(10).marketRegime.secondHalf).not.toBeNull();
    expect(start(10).rng.calls - start(5).rng.calls).toBe(1);
    expect(getBotCashReserve('BOT_TURTLE', 3, 'OPEN', 5)).toBeLessThan(
      getBotCashReserve('BOT_TURTLE', 4, 'OPEN', 5),
    );

    for (const maxDays of [5, 10] as const) {
      const result = runGameHeadless(DEFAULT_SEATS, seed, { maxDays });
      expect(result.phase).toBe('GAME_OVER');
      expect(result.day).toBe(maxDays);
      expect(result.daySummaries).toHaveLength(maxDays);
      expect(result.daySummaries.filter((day) => day.dividends.length > 0).map((day) => day.day))
        .toEqual(getDividendDays(maxDays));
      expect(result.daySummaries.flatMap((day) => [day.openJumps, day.middayJumps, day.closeJumps]))
        .toHaveLength(maxDays * 3);
      expect(result.players.every((p) => p.stats.lowCashSessions <= getTradingSessionCount(maxDays))).toBe(true);
      expect(result.daySummaries.map((day) => [day.eventId, day.middayBranchId]))
        .toEqual(simulateMarketSeries(seed, maxDays).days.map((day) => [day.eventId, day.middayBranchId]));
    }
  });

  it('快局殘局往返，擋下超出局長的日期與紀錄', () => {
    const seed = 42;
    const state = transition(createSetupState(seed), { type: 'START_GAME', seats: DEFAULT_SEATS, maxDays: 5 }).state;
    const storage = memoryStorage();
    expect(saveGameState(state, storage)).toEqual({ ok: true });
    const loaded = loadGameState(storage);
    expect(loaded.status).toBe('OK');
    if (loaded.status !== 'OK') throw new Error('應可載入快局');
    expect(loaded.envelope.state).toEqual(state);
    expect(isValidGameState({ ...state, day: 6 })).toBe(false);
    const player = state.players[0]!;
    expect(isValidGameState({
      ...state, players: [{ ...player, stats: { ...player.stats, lowCashSessions: 11 } }],
    })).toBe(false);
    expect(isValidGameState({ ...state, marketRegime: { ...state.marketRegime, secondHalf: 'BULL' } }))
      .toBe(false);
  });

  it('遷移寫入失敗時保留原 v3，後續可以重試', () => {
    const state = transition(createSetupState(196), { type: 'START_GAME', seats: DEFAULT_SEATS }).state;
    const { story: _story, ...rest } = state;
    const legacyState = { ...rest, schemaVersion: 3 };
    const storage = memoryStorage();
    const legacyRaw = JSON.stringify({
      schemaVersion: 3,
      savedAt: '2026-12-01T00:00:00.000Z',
      checksum: computeFnv1aHex(JSON.stringify(legacyState)),
      state: legacyState,
    });
    storage.setItem(GAME_CONFIG.legacyStorageKey, legacyRaw);
    const blockedStorage = {
      ...storage,
      setItem: () => { throw new Error('QuotaExceededError'); },
    };
    const loaded = loadGameState(blockedStorage);
    expect(loaded.status).toBe('OK');
    expect(storage.getItem(GAME_CONFIG.legacyStorageKey)).toBe(legacyRaw);
    expect(storage.getItem(GAME_CONFIG.storageKey)).toBeNull();
    expect(loadGameState(storage)).toEqual(loaded);
    expect(storage.getItem(GAME_CONFIG.legacyStorageKey)).toBeNull();
  });
});
