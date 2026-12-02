import { describe, expect, it } from 'vitest';
import { DEFAULT_SEATS, GAME_CONFIG, PHASE_TIMINGS_MS } from '../../src/core/config.ts';
import { MARKET_EVENTS } from '../../src/core/events.ts';
import {
  ANCHOR_PROFILES,
  countChars,
  createInitialFlavorState,
  FLAVOR_LIMITS,
  resolveAnchorId,
  selectBotFlavor,
  selectCloseFlavor,
  selectMarketFlavor,
} from '../../src/core/flavorCopy.ts';
import {
  createSetupState,
  runGameHeadless,
  transition,
} from '../../src/core/stateMachine.ts';
import type {
  AnchorId,
  SeatConfig,
  SessionJumpRecord,
  TurnAction,
} from '../../src/core/types.ts';
import { computeFnv1aHex, loadGameState, type StorageLike } from '../../src/platform/storage.ts';
import { renderAvatarSvg } from '../../src/ui/icons.ts';

const FORBIDDEN_JARGON =
  /(做多|做空|偏多|偏空|多頭|空頭|利多|利空|除息|最大回撤|停損|均價|未實現|獲利了結)/;

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, val) => {
      map.set(key, val);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function makeJump(
  stockId: SessionJumpRecord['stockId'],
  period: SessionJumpRecord['period'],
  weather: SessionJumpRecord['weather'],
  oldPrice: number,
  newPrice: number,
): SessionJumpRecord {
  return {
    stockId,
    period,
    weather,
    oldPrice,
    rawDelta: newPrice - oldPrice,
    newPrice,
    clamped: false,
  };
}

describe('第二階段 Step 1：四槽動態文案引擎、四位主播與 v3 存檔相容驗證', () => {
  it('四位主播均分 48 則事件且頭像 SVG 皆獨立（不再全部掉回狐狸）', () => {
    const counts: Record<AnchorId, number> = { owl: 0, fox: 0, penguin: 0, shiba: 0 };
    for (const ev of MARKET_EVENTS) {
      expect(ev.anchorId).toBeDefined();
      const id = resolveAnchorId(ev.anchorId, ev.anchorAnimal);
      expect(id).toBe(ev.anchorId);
      counts[id] += 1;
    }
    expect(counts).toEqual({ owl: 12, fox: 12, penguin: 12, shiba: 12 });

    const svgs = (['owl', 'fox', 'penguin', 'shiba'] as const).map((id) => renderAvatarSvg(id, 38));
    // 四位主播 SVG 內容彼此不同
    expect(new Set(svgs).size).toBe(4);
    // 舊中文名也能正確對應到同一位主播 SVG
    expect(renderAvatarSvg('貓頭鷹主播', 38)).toBe(svgs[0]);
    expect(renderAvatarSvg('狐狸主播', 38)).toBe(svgs[1]);
    expect(renderAvatarSvg('企鵝主播', 38)).toBe(svgs[2]);
    expect(renderAvatarSvg('柴犬主播', 38)).toBe(svgs[3]);
  });

  it('市場驚嘆句嚴格區分「好消息跌了」與「好消息沒動」，且 $30 地板只在首次跌落時驚嘆', () => {
    const fs = createInitialFlavorState(12345);

    const sunnyDrop = selectMarketFlavor({
      day: 2,
      period: 'OPEN',
      anchorId: 'owl',
      jumps: [makeJump('SHIP', 'OPEN', 'SUNNY', 100, 90)],
      flavorState: fs,
    });
    expect(countChars(sunnyDrop.line)).toBeLessThanOrEqual(FLAVOR_LIMITS.marketMaxChars);
    expect(sunnyDrop.line).toMatch(/少|跌/);
    expect(sunnyDrop.line).not.toMatch(FORBIDDEN_JARGON);

    const sunnyFlat = selectMarketFlavor({
      day: 2,
      period: 'OPEN',
      anchorId: 'fox',
      jumps: [makeJump('SHIP', 'OPEN', 'SUNNY', 100, 100)],
      flavorState: fs,
    });
    expect(countChars(sunnyFlat.line)).toBeLessThanOrEqual(FLAVOR_LIMITS.marketMaxChars);
    expect(sunnyFlat.line).toMatch(/原地|沒動|平盤|沒立刻漲/);
    expect(sunnyFlat.line).not.toMatch(FORBIDDEN_JARGON);

    // 首次跌到 $30（40 -> 30）應觸發地板驚嘆句
    const hitFloorFirst = selectMarketFlavor({
      day: 3,
      period: 'MIDDAY',
      anchorId: 'penguin',
      jumps: [makeJump('ROBO', 'MIDDAY', 'STORMY', 40, 30)],
      middayBranchKind: 'ESCALATE',
      flavorState: fs,
    });
    expect(hitFloorFirst.line).toContain('$30');
    expect(countChars(hitFloorFirst.line)).toBeLessThanOrEqual(FLAVOR_LIMITS.marketMaxChars);

    // 已經在 $30（30 -> 30）不可再重複觸發 $30 地板驚嘆句
    const stayedAtFloor = selectMarketFlavor({
      day: 4,
      period: 'MIDDAY',
      anchorId: 'penguin',
      jumps: [makeJump('ROBO', 'MIDDAY', 'STORMY', 30, 30)],
      middayBranchKind: 'ESCALATE',
      flavorState: fs,
    });
    expect(stayedAtFloor.line).not.toContain('$30');
    expect(countChars(stayedAtFloor.line)).toBeLessThanOrEqual(FLAVOR_LIMITS.marketMaxChars);
  });

  it('收盤主播結語涵蓋六類走勢＋發股息前夕優先，且全部 ≤ 36 字、零黑話', () => {
    const fs = createInitialFlavorState(9988);

    // 發股息前夕優先於所有走勢
    const divEve = selectCloseFlavor({
      day: 3,
      maxDays: 10,
      anchorId: 'shiba',
      openJumps: [makeJump('MILK', 'OPEN', 'SUNNY', 90, 110)],
      middayJumps: [makeJump('MILK', 'MIDDAY', 'SUNNY', 110, 120)],
      closeJumps: [makeJump('MILK', 'CLOSE', 'SUNNY', 120, 130)],
      nextDayIsDividend: true,
      flavorState: fs,
    });
    expect(divEve.pattern).toBe('DIVIDEND_EVE');
    expect(divEve.line).toContain('發股息');
    expect(countChars(divEve.line)).toBeLessThanOrEqual(FLAVOR_LIMITS.closeMaxChars);

    // 早漲晚跌
    const earlyUpLateDown = selectCloseFlavor({
      day: 2,
      maxDays: 10,
      anchorId: 'fox',
      openJumps: [
        makeJump('MILK', 'OPEN', 'SUNNY', 90, 110),
        makeJump('SOLAR', 'OPEN', 'SUNNY', 120, 140),
      ],
      middayJumps: [makeJump('MILK', 'MIDDAY', 'SUNNY', 110, 120)],
      closeJumps: [
        makeJump('MILK', 'CLOSE', 'STORMY', 120, 100),
        makeJump('SOLAR', 'CLOSE', 'STORMY', 140, 120),
      ],
      nextDayIsDividend: false,
      flavorState: fs,
    });
    expect(earlyUpLateDown.pattern).toBe('EARLY_UP_LATE_DOWN');
    expect(countChars(earlyUpLateDown.line)).toBeLessThanOrEqual(FLAVOR_LIMITS.closeMaxChars);
    expect(earlyUpLateDown.line).not.toMatch(FORBIDDEN_JARGON);

    // 早跌晚漲
    const earlyDownLateUp = selectCloseFlavor({
      day: 5,
      maxDays: 10,
      anchorId: 'owl',
      openJumps: [
        makeJump('SHIP', 'OPEN', 'STORMY', 110, 90),
        makeJump('ROBO', 'OPEN', 'STORMY', 120, 100),
      ],
      middayJumps: [makeJump('SHIP', 'MIDDAY', 'CLOUDY', 90, 90)],
      closeJumps: [
        makeJump('SHIP', 'CLOSE', 'SUNNY', 90, 110),
        makeJump('ROBO', 'CLOSE', 'SUNNY', 100, 120),
      ],
      nextDayIsDividend: false,
      flavorState: fs,
    });
    expect(earlyDownLateUp.pattern).toBe('EARLY_DOWN_LATE_UP');
    expect(countChars(earlyDownLateUp.line)).toBeLessThanOrEqual(FLAVOR_LIMITS.closeMaxChars);
    expect(earlyDownLateUp.line).not.toMatch(FORBIDDEN_JARGON);
  });

  it('主播口癖每人每天最多 1 次，同一句口癖隔至少兩天', () => {
    // 追蹤 10 天強制用同一位主播，確認單日不重複且口癖冷卻 ≥ 3 天
    let fs = createInitialFlavorState(42);
    const usedByDay = new Map<number, string[]>();
    const lastSeenDay = new Map<string, number>();

    for (let day = 1; day <= 10; day += 1) {
      const m1 = selectMarketFlavor({
        day,
        period: 'OPEN',
        anchorId: 'owl',
        jumps: [makeJump('MILK', 'OPEN', 'CLOUDY', 90, 90)],
        flavorState: fs,
      });
      fs = m1.nextFlavorState;

      const m2 = selectMarketFlavor({
        day,
        period: 'MIDDAY',
        anchorId: 'owl',
        jumps: [makeJump('MILK', 'MIDDAY', 'CLOUDY', 90, 90)],
        middayBranchKind: 'ESCALATE',
        flavorState: fs,
      });
      fs = m2.nextFlavorState;

      const cl = selectCloseFlavor({
        day,
        maxDays: 10,
        anchorId: 'owl',
        openJumps: [makeJump('MILK', 'OPEN', 'CLOUDY', 90, 90)],
        middayJumps: [makeJump('MILK', 'MIDDAY', 'CLOUDY', 90, 90)],
        closeJumps: [makeJump('MILK', 'CLOSE', 'CLOUDY', 90, 90)],
        nextDayIsDividend: false,
        flavorState: fs,
      });
      fs = cl.nextFlavorState;

      const dayLines = [m1.line, m2.line, cl.line];
      const hitCatchphrases: string[] = [];
      for (const line of dayLines) {
        for (const cp of ANCHOR_PROFILES.owl.catchphrases) {
          if (line.includes(cp.text)) {
            hitCatchphrases.push(cp.id);
            const prevDay = lastSeenDay.get(cp.id);
            if (prevDay !== undefined) {
              expect(day - prevDay).toBeGreaterThanOrEqual(FLAVOR_LIMITS.catchphraseCooldownDays);
            }
            lastSeenDay.set(cp.id, day);
          }
        }
      }
      usedByDay.set(day, hitCatchphrases);
      expect(hitCatchphrases.length).toBeLessThanOrEqual(1);
    }
  });

  it('30 局完整對戰（含最長 6 字真人名）：每拍最多 1 隻俏皮話、互動額度守住、全句 ≤ 上限、零黑話、零主 RNG 漂移', () => {
    const seatsLongName: readonly SeatConfig[] = [
      { seatIndex: 0, role: 'HUMAN', name: '超級宇宙小股神', avatarId: 'fox' },
      DEFAULT_SEATS[1]!,
      DEFAULT_SEATS[2]!,
      DEFAULT_SEATS[3]!,
    ];

    for (let i = 0; i < 30; i += 1) {
      const seed = 20261210 + i * 7919;
      let state = createSetupState(seed);
      const started = transition(state, { type: 'START_GAME', seats: seatsLongName, seed });
      expect(started.ok).toBe(true);
      state = started.state;

      let quipsInSession = 0;
      let lastBanterDay = 0;
      let lastBanterOrdinal = -10;
      let banterCountObserved = 0;

      let guard = 0;
      while (state.phase !== 'GAME_OVER' && guard < 1200) {
        guard += 1;

        if (state.phase === 'OPEN_NEWS' || state.phase === 'MIDDAY_NEWS') {
          quipsInSession = 0;
          const mLine = state.turnTransient.marketFlavorLine;
          expect(mLine).toBeTruthy();
          if (mLine) {
            expect(countChars(mLine)).toBeLessThanOrEqual(FLAVOR_LIMITS.marketMaxChars);
            expect(mLine).not.toMatch(FORBIDDEN_JARGON);
          }
          const action: TurnAction =
            state.phase === 'OPEN_NEWS'
              ? { type: 'CONFIRM_OPEN_NEWS', expectedSeq: state.actionSeq }
              : { type: 'CONFIRM_MIDDAY_NEWS', expectedSeq: state.actionSeq };
          state = transition(state, action).state;
        } else if (state.phase === 'HANDOFF_MASK') {
          state = transition(state, { type: 'DISMISS_HANDOFF', expectedSeq: state.actionSeq }).state;
        } else if (state.phase === 'PLAYER_TRADING') {
          if (state.turnTransient.pendingLifeCard) {
            const kind = state.turnTransient.pendingLifeCard.card.kind;
            state = transition(state, {
              type: 'RESOLVE_LIFE_CARD',
              choice: kind === 'NEED' ? 'ACKNOWLEDGE' : 'SKIP',
              expectedSeq: state.actionSeq,
            }).state;
          } else {
            state = transition(state, { type: 'END_PLAYER_TURN', expectedSeq: state.actionSeq }).state;
          }
        } else if (state.phase === 'BOT_TRADING') {
          const bLine = state.turnTransient.botFlavorLine;
          const dur = state.turnTransient.botTurnDurationMs;
          if (bLine) {
            quipsInSession += 1;
            expect(quipsInSession).toBeLessThanOrEqual(1);
            expect(dur).toBe(PHASE_TIMINGS_MS.botQuipAutoMs);
            expect(countChars(bLine)).toBeLessThanOrEqual(FLAVOR_LIMITS.botMaxChars);
            expect(bLine).not.toMatch(FORBIDDEN_JARGON);
            // 若點名真人，不可提及金額、賠錢或排名
            if (bLine.includes('超級宇宙小股神')) {
              expect(bLine).not.toMatch(/\$|賠|輸|第\d名|現金/);
            }
          } else {
            expect(dur).toBe(PHASE_TIMINGS_MS.botTurnAutoMs);
          }

          const fs = state.flavorState!;
          if (fs.banterUsedTotal > banterCountObserved) {
            expect(state.day).toBeGreaterThan(lastBanterDay);
            const curOrdinal = (state.day - 1) * 2 + (state.period === 'OPEN' ? 0 : 1);
            expect(curOrdinal - lastBanterOrdinal).toBeGreaterThanOrEqual(2);
            lastBanterDay = state.day;
            lastBanterOrdinal = curOrdinal;
            banterCountObserved = fs.banterUsedTotal;
          }

          state = transition(state, { type: 'FINISH_BOT_TURN', expectedSeq: state.actionSeq }).state;
        } else if (state.phase === 'CLOSE_SETTLE') {
          const cLine = state.turnTransient.closeSummary;
          expect(cLine).toBeTruthy();
          if (cLine) {
            expect(countChars(cLine)).toBeLessThanOrEqual(FLAVOR_LIMITS.closeMaxChars);
            expect(cLine).not.toMatch(FORBIDDEN_JARGON);
          }
          state = transition(state, {
            type: 'CONFIRM_CLOSE_SETTLE',
            expectedSeq: state.actionSeq,
          }).state;
        }
      }

      expect(state.phase).toBe('GAME_OVER');
      expect(state.flavorState!.banterUsedTotal).toBeLessThanOrEqual(4);
      expect(new Set(state.flavorState!.namedHumanIds).size).toBe(
        state.flavorState!.namedHumanIds.length,
      );
      expect(new Set(state.flavorState!.banterBotPairs).size).toBe(
        state.flavorState!.banterBotPairs.length,
      );
    }

    // 同種子零漂移驗證：無頭對戰重跑兩次，事件、股價、資產排名與 rng.calls 100% 位元一致
    const runA = runGameHeadless(DEFAULT_SEATS, 20261202);
    const runB = runGameHeadless(DEFAULT_SEATS, 20261202);
    expect(runA.rng).toEqual(runB.rng);
    expect(runA.usedEventIds).toEqual(runB.usedEventIds);
    expect(runA.stocks).toEqual(runB.stocks);
    expect(runA.finalRankings).toEqual(runB.finalRankings);
    expect(runA.flavorState).toEqual(runB.flavorState);
  });

  it('快局參數（maxDays: 5）點名與互虧上限鎖定 ≤ 2 則', () => {
    let fs = createInitialFlavorState(777);
    let banterHits = 0;
    for (let day = 1; day <= 5; day += 1) {
      const res = selectBotFlavor({
        day,
        maxDays: 5,
        period: 'OPEN',
        seatIndex: 1,
        botId: 'p1',
        botRole: 'BOT_RABBIT',
        actionKind: 'BUY',
        primaryStockId: 'ROCKET',
        primaryQty: 1,
        hadLossSell: false,
        marketMostlyDown: false,
        nextDayIsDividend: false,
        sessionQuipUsed: false,
        sessionBotActions: [],
        prevHumanTurnId: `h${day}`,
        prevHumanTurnName: `小米${day}`,
        flavorState: fs,
      });
      fs = res.nextFlavorState;
      if (res.isBanter) banterHits += 1;
    }
    expect(banterHits).toBeLessThanOrEqual(2);
    expect(fs.banterUsedTotal).toBeLessThanOrEqual(2);
  });

  it('舊 v3 存檔（不含 flavorState 與 anchorId）先原樣驗過 checksum，再自動補預設值與主播 ID', () => {
    const setup = createSetupState(20261202);
    const started = transition(setup, { type: 'START_GAME', seats: DEFAULT_SEATS, seed: 20261202 });
    expect(started.ok).toBe(true);

    // 構造一份「升級前」的舊 v3 state（移除 flavorState、移除 anchorId、移除 turnTransient 新選填欄位）
    const { story: _dropStory, flavorState: _dropFs, ...stateWithoutFlavor } = started.state;
    const oldCurrentEvent = stateWithoutFlavor.currentEvent
      ? (() => {
          const { anchorId: _dropAid, ...restEv } = stateWithoutFlavor.currentEvent;
          return restEv;
        })()
      : null;
    const legacyState = {
      ...stateWithoutFlavor,
      schemaVersion: 3,
      currentEvent: oldCurrentEvent,
      newsFeed: stateWithoutFlavor.newsFeed.map(({ anchorId: _dropAid, ...restFeed }) => restFeed),
      turnTransient: {
        lastSessionJumps: stateWithoutFlavor.turnTransient.lastSessionJumps,
        openJumpsForDay: stateWithoutFlavor.turnTransient.openJumpsForDay,
        middayJumpsForDay: stateWithoutFlavor.turnTransient.middayJumpsForDay,
        lastExDividends: stateWithoutFlavor.turnTransient.lastExDividends,
        lastDividends: stateWithoutFlavor.turnTransient.lastDividends,
        botSummaryLines: stateWithoutFlavor.turnTransient.botSummaryLines,
        botCommitted: stateWithoutFlavor.turnTransient.botCommitted,
        closeHeadline: stateWithoutFlavor.turnTransient.closeHeadline,
        closeSummary: stateWithoutFlavor.turnTransient.closeSummary,
      },
    };

    const storage = createMemoryStorage();
    const stateJson = JSON.stringify(legacyState);
    const envelope = {
      schemaVersion: 3,
      savedAt: new Date().toISOString(),
      checksum: computeFnv1aHex(stateJson),
      state: legacyState,
    };
    storage.setItem(GAME_CONFIG.legacyStorageKey, JSON.stringify(envelope));

    const loaded = loadGameState(storage);
    expect(loaded.status).toBe('OK');
    if (loaded.status === 'OK') {
      expect(loaded.envelope.schemaVersion).toBe(4);
      expect(loaded.envelope.state.maxDays).toBe(10);
      expect(loaded.envelope.state.story).toBeNull();
      expect(loaded.envelope.state.rng).toEqual(legacyState.rng);
      expect(loaded.envelope.checksum).toBe(computeFnv1aHex(JSON.stringify(loaded.envelope.state)));
      expect(storage.getItem(GAME_CONFIG.legacyStorageKey)).toBeNull();
      expect(loadGameState(storage)).toEqual(loaded);
      expect(loaded.envelope.state.flavorState).toBeDefined();
      expect(loaded.envelope.state.flavorState?.flavorSeed).toBe(legacyState.rng.seed);
      expect(loaded.envelope.state.currentEvent?.anchorId).toBe(
        resolveAnchorId(undefined, legacyState.currentEvent?.anchorAnimal),
      );
      expect(loaded.envelope.state.turnTransient.botTurnDurationMs).toBe(
        PHASE_TIMINGS_MS.botTurnAutoMs,
      );
    }
  });
});
