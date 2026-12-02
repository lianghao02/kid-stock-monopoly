import { describe, expect, it } from 'vitest';
import { DEFAULT_SEATS, GAME_CONFIG, STOCK_ORDER } from '../../src/core/config.ts';
import { drawMiddayFollowup, drawMiddayNews, drawOpeningEvent, MARKET_EVENTS } from '../../src/core/events.ts';
import { simulateMarketSeries } from '../../src/core/marketEngine.ts';
import { createRng } from '../../src/core/rng.ts';
import { createSetupState, hydrateState, runGameHeadless, transition } from '../../src/core/stateMachine.ts';
import { isStoryChainId, MARKET_STORIES } from '../../src/core/storyEvents.ts';
import type { GameState, TurnAction } from '../../src/core/types.ts';
import { isValidGameState, loadGameState, saveGameState, type StorageLike } from '../../src/platform/storage.ts';

const BANNED_TERMS = /做多|做空|偏多|偏空|多頭|空頭|利多|利空|除息|最大回撤|停損|均價|未實現|獲利了結/;
const chains = Object.keys(MARKET_STORIES).filter(isStoryChainId);

function apply(state: GameState, action: TurnAction): GameState {
  const result = transition(state, action);
  if (!result.ok) throw new Error(action.type + ' 遭拒：' + result.reason);
  return result.state;
}

describe('第二階段 Step 3：兩日連續劇情', () => {
  it.each(chains)('%s 只在指定盤中分支開場，兩種結局隔天才抽', (chainId) => {
    const definition = MARKET_STORIES[chainId];
    const event = MARKET_EVENTS.find((candidate) => candidate.id === definition.triggerEventId)!;
    const firstDaySeed = Array.from({ length: 128 }, (_, i) => i).find((seed) =>
      drawMiddayFollowup(createRng(seed), event).followup.id === definition.triggerBranchId,
    );
    expect(firstDaySeed).toBeDefined();
    expect(definition.outcomes).toHaveLength(2);
    expect(definition.lead.headline + definition.lead.summary).not.toMatch(BANNED_TERMS);

    for (const maxDays of [5, 10] as const) {
      const rng = createRng(firstDaySeed!);
      const lead = drawMiddayNews(rng, event, maxDays - 1, maxDays, { status: 'AVAILABLE' });
      const plain = drawMiddayFollowup(rng, event);
      expect(lead.followup.id).toBe(plain.followup.id);
      expect(lead.followup.weatherByStock).toEqual(plain.followup.weatherByStock);
      expect(lead.followup.summary).toBe(definition.lead.summary);
      expect(lead.rng).toEqual(plain.rng);
      expect(lead.story).toEqual({ status: 'PENDING', chainId, startedDay: maxDays - 1 });
      const lastDayDraw = drawMiddayNews(rng, event, maxDays, maxDays, { status: 'AVAILABLE' });
      expect(lastDayDraw.story).toEqual({ status: 'AVAILABLE' });
      expect(lastDayDraw.followup.kind === 'BREAKING' || lastDayDraw.followup.id === plain.followup.id).toBe(true);
      expect(drawMiddayNews(rng, event, 1, maxDays, null)).toEqual({ ...plain, story: null });
      const completeDraw = drawMiddayNews(rng, event, 1, maxDays, { status: 'COMPLETE' });
      expect(completeDraw.story).toEqual({ status: 'COMPLETE' });
      expect(completeDraw.followup.kind === 'BREAKING' || completeDraw.followup.id === plain.followup.id).toBe(true);

      const found = new Set<string>();
      for (let seed = 0; seed < 64; seed += 1) {
        const resolved = drawOpeningEvent(createRng(seed), [event.id], 'NEUTRAL', maxDays, lead.story);
        expect(resolved.event.storyChainId).toBe(chainId);
        expect(resolved.story).toEqual({ status: 'COMPLETE' });
        expect(resolved.rng.calls).toBe(1);
        found.add(resolved.event.id);
      }
      expect(found).toEqual(new Set(definition.outcomes.map(({ value }) => value.id)));
    }

    for (const { value } of definition.outcomes) {
      expect(value.summary).toContain('昨天');
      expect(value.headline + value.summary).not.toMatch(BANNED_TERMS);
      expect(Object.keys(value.openWeatherByStock)).toEqual(STOCK_ORDER);
      expect(value.middayBranches).toHaveLength(3);
      expect(value.middayBranches.reduce((sum, branch) => sum + branch.weight, 0)).toBe(100);
      for (const branch of value.middayBranches) {
        expect(branch.headline + branch.summary).not.toMatch(BANNED_TERMS);
        expect(Object.keys(branch.weatherByStock)).toEqual(STOCK_ORDER);
      }
    }
  });

  it('待續與隔日頭條可重載，盤面模擬與正式狀態機共用種子結果', () => {
    const maxDays = 5;
    // 動態尋找第一個在第 2 天觸發兩日事件鏈的種子（不綁死固定事件庫大小）
    const foundChain = Array.from({ length: 600 }, (_, i) => i + 1)
      .map((candidateSeed) => {
        const sim = simulateMarketSeries(candidateSeed, maxDays);
        const day3 = sim.days[2];
        return day3?.eventId.startsWith('STORY_')
          ? { seed: candidateSeed, outcomeId: day3.eventId }
          : null;
      })
      .find((item) => item !== null);
    expect(foundChain).toBeDefined();
    const seed = foundChain!.seed;
    const expectedOutcomeId = foundChain!.outcomeId;
    const expectedChainId = chains.find((cid) =>
      MARKET_STORIES[cid].outcomes.some((o) => o.value.id === expectedOutcomeId),
    )!;
    const wrongChainId = chains.find((cid) => cid !== expectedChainId)!;

    let state = apply(createSetupState(seed), {
      type: 'START_GAME', seats: DEFAULT_SEATS.slice(0, 1), seed, maxDays,
    });
    const finishTradingDay = (current: GameState): GameState => {
      let turn = apply(current, { type: 'CONFIRM_OPEN_NEWS', expectedSeq: current.actionSeq });
      if (turn.turnTransient.pendingLifeCard) {
        turn = apply(turn, {
          type: 'RESOLVE_LIFE_CARD',
          choice: turn.turnTransient.pendingLifeCard.card.kind === 'NEED' ? 'ACKNOWLEDGE' : 'SKIP',
          expectedSeq: turn.actionSeq,
        });
      }
      turn = apply(turn, { type: 'END_PLAYER_TURN', expectedSeq: turn.actionSeq });
      turn = apply(turn, { type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: turn.actionSeq });
      return apply(turn, { type: 'END_PLAYER_TURN', expectedSeq: turn.actionSeq });
    };

    state = finishTradingDay(state);
    state = apply(state, { type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: state.actionSeq });
    const pending = finishTradingDay(state);
    expect(pending.day).toBe(2);
    expect(pending.story).toEqual({ status: 'PENDING', chainId: expectedChainId, startedDay: 2 });
    expect(pending.currentEvent?.storyChainId).toBeUndefined();
    expect(isValidGameState({ ...pending, story: { ...pending.story, chainId: wrongChainId } }))
      .toBe(false);
    for (const { value } of MARKET_STORIES[expectedChainId].outcomes) {
      expect(pending.newsFeed.every((item) => item.headline !== value.headline)).toBe(true);
    }

    const values = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => { values.set(key, value); },
      removeItem: (key) => { values.delete(key); },
    };
    const roundTrip = (input: GameState): GameState => {
      expect(saveGameState(input, storage).ok).toBe(true);
      const stored = loadGameState(storage);
      if (stored.status !== 'OK') throw new Error('無法續玩事件鏈測試殘局');
      return hydrateState(stored.envelope.state);
    };
    const nextDay = { type: 'CONFIRM_CLOSE_SETTLE', expectedSeq: pending.actionSeq } as const;
    const expected = apply(pending, nextDay);
    const resumed = apply(roundTrip(pending), nextDay);
    expect(resumed).toEqual(expected);
    expect(resumed.day).toBe(3);
    expect(resumed.currentEvent?.id).toBe(expectedOutcomeId);
    expect(resumed.story).toEqual({ status: 'COMPLETE' });
    expect(roundTrip(resumed)).toEqual(resumed);
    expect(transition(resumed, nextDay).ok).toBe(false);
    expect(resumed.rng.calls - pending.rng.calls).toBe(1 + STOCK_ORDER.length);
    expect(values.has(GAME_CONFIG.storageKey)).toBe(true);

    const short = runGameHeadless(DEFAULT_SEATS, seed, { maxDays });
    const market = simulateMarketSeries(seed, maxDays);
    expect(short.usedEventIds).toEqual(market.days.map((day) => day.eventId));
    expect(short.usedEventIds.filter((id) => id.startsWith('STORY_'))).toEqual([expectedOutcomeId]);
    expect(runGameHeadless(DEFAULT_SEATS, seed, { maxDays, storiesEnabled: false }).usedEventIds)
      .not.toContain('STORY_PORT_OPEN');
  });
});
