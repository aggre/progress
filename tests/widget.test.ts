import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DayStatePayload } from '@little/shared/elastic';
import type { WalletStatePayload } from '@little/shared/wallet';
import { buildWidgetSummary } from '@little/shared/widget';

const sampleDayState: DayStatePayload = {
  dayKey: '2026-12-03',
  settings: { wakeTimeMin: 420, bedtimeMin: 1260, timeZone: 'Asia/Tokyo' },
  blocks: [
    {
      id: 'b-school', title: 'School', emoji: '🏫', color: '#8ecae6', role: 'anchor', kind: 'activity',
      plannedStartMin: 510, plannedDurationMin: 300, minDurationMin: 300, sortOrder: 0, activeDay: null, rewardYen: 0, creatureSpecies: 'seal',
    },
    {
      id: 'b-homework', title: 'Homework', emoji: '✏️', color: '#f8daae', role: 'protected', kind: 'activity',
      plannedStartMin: 960, plannedDurationMin: 45, minDurationMin: 45, sortOrder: 1, activeDay: null, rewardYen: 30, creatureSpecies: 'capybara',
    },
    {
      id: 'b-call', title: 'Video call', emoji: '📞', color: '#f4b8b1', role: 'absorbent', kind: 'video_call',
      plannedStartMin: 1020, plannedDurationMin: 20, minDurationMin: 0, sortOrder: 2, activeDay: '2026-12-03', rewardYen: 0, creatureSpecies: 'chick',
    },
    {
      id: 'b-play', title: 'Free play', emoji: '🎮', color: '#d2e7b9', role: 'absorbent', kind: 'activity',
      plannedStartMin: 1050, plannedDurationMin: 60, minDurationMin: 0, sortOrder: 3, activeDay: null, rewardYen: 20, creatureSpecies: 'bunny',
    },
  ],
  runs: [
    { blockId: 'b-homework', dayKey: '2026-12-03', status: 'done', startedAt: null, completedAt: '2026-12-03T07:45:00.000Z', actualDurationMin: 45 },
    { blockId: 'b-call', dayKey: '2026-12-03', status: 'running', startedAt: '2026-12-03T08:00:00.000Z', completedAt: null, actualDurationMin: null },
  ],
};

const sampleWalletState: WalletStatePayload = {
  balanceYen: 450,
  settings: { dayCompleteBonusYen: 50, goalName: 'Ice cream treat', goalEmoji: '🍦', goalTargetYen: 500 },
  transactions: [],
};

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register shared widget summary builder tests.
await test('buildWidgetSummary computes current running block, next block, overrun, and wallet goal progress', () => {
  // 2026-12-03T08:30:00.000Z == 17:30 Asia/Tokyo (1050 min), 30 min after video call started -> +10 min overrun.
  const nowMs = Date.parse('2026-12-03T08:30:00.000Z');
  const summary = buildWidgetSummary({
    familyName: 'Little family',
    dayState: sampleDayState,
    walletState: sampleWalletState,
    nowMs,
  });

  return void [
    assert.equal(summary.dayKey, '2026-12-03'),
    assert.equal(summary.timeZone, 'Asia/Tokyo'),
    assert.equal(summary.familyName, 'Little family'),
    assert.equal(summary.day.nowMin, 1050),
    assert.equal(summary.day.overrunMin, 10),
    assert.equal(summary.day.completedCount, 1),
    assert.equal(summary.day.totalCount, 3),
    assert.equal(summary.day.currentBlock?.id, 'b-call'),
    assert.equal(summary.day.nextBlock?.id, 'b-play'),
    assert.deepEqual(summary.wallet, {
      balanceYen: 450,
      goalName: 'Ice cream treat',
      goalEmoji: '🍦',
      goalTargetYen: 500,
      remainingYen: 50,
      percent: 90,
      reached: false,
    }),
  ];
});

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register scheduled-time fallback test when no block is actively running.
await test('buildWidgetSummary falls back to scheduled current and next blocks when nothing is running', () => {
  const idleDayState: DayStatePayload = {
    ...sampleDayState,
    runs: [
      { blockId: 'b-homework', dayKey: '2026-12-03', status: 'done', startedAt: null, completedAt: '2026-12-03T07:45:00.000Z', actualDurationMin: 45 },
    ],
  };
  // 2026-12-03T08:05:00.000Z == 17:05 Asia/Tokyo (1025 min), inside b-call (1020..1040).
  const summary = buildWidgetSummary({
    familyName: 'Little family',
    dayState: idleDayState,
    walletState: { ...sampleWalletState, balanceYen: 600 },
    nowMs: Date.parse('2026-12-03T08:05:00.000Z'),
  });

  return void [
    assert.equal(summary.day.overrunMin, 0),
    assert.equal(summary.day.currentBlock?.id, 'b-call'),
    assert.equal(summary.day.nextBlock?.id, 'b-play'),
    assert.equal(summary.wallet.reached, true),
    assert.equal(summary.wallet.remainingYen, 0),
    assert.equal(summary.wallet.percent, 100),
  ];
});
