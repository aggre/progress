import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildVideoCallBlockInput,
  computeRunningElapsedMin,
  computeRunningOverrunMin,
  formatMinutesClock,
  parseClockMinutes,
  previewWhatIfDay,
  recomputeElasticDay,
  STARTER_DAY_BLOCKS,
  validateDayBlockInput,
  validateDaySettings,
  videoCallStatus,
  type ComputedBlock,
  type ElasticBlockInput,
} from '@little/shared/elastic';

function byId(blocks: Readonly<ArrayLike<ComputedBlock>>, id: string): ComputedBlock {
  const found = Array.from(blocks).find(block => block.id === id);
  return found ?? {
    id: 'missing',
    title: 'Missing',
    emoji: '❓',
    color: '#000000',
    role: 'flexible',
    kind: 'activity',
    plannedStartMin: 0,
    plannedDurationMin: 0,
    minDurationMin: 0,
    startMin: 0,
    durationMin: 0,
    endMin: 0,
    shrunkByMin: 0,
    state: 'normal',
    isRunning: false,
    isDone: false,
    rewardYen: 0,
  };
}

const acceptanceBlocks: Readonly<ArrayLike<ElasticBlockInput>> = [
  {
    id: 'call',
    title: 'Video call',
    emoji: '📞',
    color: '#f4b8b1',
    role: 'absorbent',
    kind: 'video_call',
    plannedStartMin: 17 * 60, // 17:00
    plannedDurationMin: 30,
    minDurationMin: 0,
    status: 'running',
  },
  {
    id: 'crafts',
    title: 'Crafts',
    emoji: '🎨',
    color: '#f8daae',
    role: 'flexible',
    kind: 'activity',
    plannedStartMin: 17 * 60 + 30, // 17:30
    plannedDurationMin: 30,
    minDurationMin: 15,
  },
  {
    id: 'dance',
    title: 'Dance practice',
    emoji: '💃',
    color: '#dfd6ec',
    role: 'protected',
    kind: 'activity',
    plannedStartMin: 18 * 60, // 18:00
    plannedDurationMin: 30,
    minDurationMin: 30,
  },
  {
    id: 'free-play',
    title: 'Free play',
    emoji: '🧸',
    color: '#d2e7b9',
    role: 'absorbent',
    kind: 'activity',
    plannedStartMin: 18 * 60 + 30, // 18:30
    plannedDurationMin: 30,
    minDurationMin: 0,
  },
  {
    id: 'bedtime',
    title: 'Bedtime',
    emoji: '🌙',
    color: '#f4b8b1',
    role: 'anchor',
    kind: 'activity',
    plannedStartMin: 20 * 60 + 30, // 20:30
    plannedDurationMin: 0,
    minDurationMin: 0,
  },
];

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register Phase 1 acceptance test assertions.
await test('Phase 1 acceptance: +45 min video call overrun ghosts free play, shrinks crafts to 15 min, keeps dance at 30 min, and reports +45 min', () => {
  const layout = recomputeElasticDay({
    wakeTimeMin: 7 * 60,
    bedtimeMin: 20 * 60 + 30,
    blocks: acceptanceBlocks,
    nowMin: 18 * 60 + 15, // 18:15
    runningBlockId: 'call',
    overrunMin: 45,
  });

  const call = byId(layout.blocks, 'call');
  const crafts = byId(layout.blocks, 'crafts');
  const dance = byId(layout.blocks, 'dance');
  const freePlay = byId(layout.blocks, 'free-play');
  const bedtime = byId(layout.blocks, 'bedtime');

  return void [
    assert.equal(call.durationMin, 75),
    assert.equal(call.startMin, 17 * 60),
    assert.equal(call.endMin, 18 * 60 + 15),
    assert.equal(freePlay.state, 'ghost'),
    assert.equal(freePlay.durationMin, 0),
    assert.equal(Array.from(layout.ghosts).map(g => g.id).includes('free-play'), true),
    assert.equal(crafts.state, 'shrunk'),
    assert.equal(crafts.durationMin, 15),
    assert.equal(crafts.shrunkByMin, 15),
    assert.equal(dance.state, 'normal'),
    assert.equal(dance.durationMin, 30),
    assert.equal(bedtime.startMin, 20 * 60 + 30),
    assert.equal(layout.overFull, false),
    assert.equal(layout.bedtimeSlipMin, 0),
    assert.equal(layout.borrowed?.overrunMin, 45),
    assert.equal(layout.borrowed?.label, '+45 min'),
    assert.equal(layout.borrowed?.shrinkingBlockId, 'crafts'),
    assert.equal(layout.borrowed?.shrinkingTitle, 'Crafts'),
    assert.deepEqual(Array.from(layout.borrowed?.ghostedTitles ?? []), ['Free play']),
  ];
});

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register test for squeezing an unprotected block below its minimum duration into a ghost.
await test('squeezing an unprotected block below its minimum turns it into a ghost while protected blocks never shrink', () => {
  const layout = recomputeElasticDay({
    wakeTimeMin: 7 * 60,
    bedtimeMin: 19 * 60, // tightly packed evening ending at 19:00
    blocks: Array.from(acceptanceBlocks).slice(0, 4),
    nowMin: 18 * 60 + 20,
    runningBlockId: 'call',
    overrunMin: 50,
  });

  const crafts = byId(layout.blocks, 'crafts');
  const dance = byId(layout.blocks, 'dance');
  const freePlay = byId(layout.blocks, 'free-play');

  return void [
    assert.equal(freePlay.state, 'ghost'),
    assert.equal(crafts.state, 'ghost'),
    assert.equal(crafts.durationMin, 0),
    assert.equal(dance.durationMin, 30),
    assert.equal(dance.state, 'normal'),
    assert.equal(dance.endMin, 18 * 60 + 50),
    assert.equal(layout.overFull, false),
  ];
});

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register test for over-full bedtime slip when protected blocks cannot absorb the overrun.
await test('unabsorbable overrun marks the day over-full and reports exact bedtime slip minutes', () => {
  const layout = recomputeElasticDay({
    wakeTimeMin: 7 * 60,
    bedtimeMin: 19 * 60,
    blocks: Array.from(acceptanceBlocks).slice(0, 4),
    nowMin: 18 * 60 + 45,
    runningBlockId: 'call',
    overrunMin: 75, // call ends at 18:45; dance (30 min protected) ends at 19:15 -> +15 min past 19:00 bedtime
  });

  const dance = byId(layout.blocks, 'dance');
  const crafts = byId(layout.blocks, 'crafts');
  const freePlay = byId(layout.blocks, 'free-play');

  return void [
    assert.equal(freePlay.state, 'ghost'),
    assert.equal(crafts.state, 'ghost'),
    assert.equal(dance.durationMin, 30),
    assert.equal(dance.state, 'over-full'),
    assert.equal(dance.endMin, 19 * 60 + 15),
    assert.equal(layout.overFull, true),
    assert.equal(layout.bedtimeSlipMin, 15),
    assert.equal(layout.borrowed?.bedtimeSlipMin, 15),
  ];
});

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register test confirming mid-day anchors never move and flexible blocks flow around them.
await test('mid-day anchors keep their fixed start time while flexible and protected blocks flow around them', () => {
  const blocksWithDinner: Readonly<ArrayLike<ElasticBlockInput>> = [
    { id: 'call', title: 'Video call', emoji: '📞', color: '#f4b8b1', role: 'absorbent', plannedStartMin: 17 * 60, plannedDurationMin: 30, minDurationMin: 0 },
    { id: 'crafts', title: 'Crafts', emoji: '🎨', color: '#f8daae', role: 'flexible', plannedStartMin: 17 * 60 + 30, plannedDurationMin: 30, minDurationMin: 15 },
    { id: 'dinner', title: 'Dinner', emoji: '🍽️', color: '#f6c7af', role: 'anchor', plannedStartMin: 18 * 60 + 30, plannedDurationMin: 30, minDurationMin: 30 },
    { id: 'dance', title: 'Dance', emoji: '💃', color: '#dfd6ec', role: 'protected', plannedStartMin: 19 * 60, plannedDurationMin: 30, minDurationMin: 30 },
    { id: 'play', title: 'Free play', emoji: '🧸', color: '#d2e7b9', role: 'absorbent', plannedStartMin: 19 * 60 + 30, plannedDurationMin: 30, minDurationMin: 0 },
  ];

  const layout = recomputeElasticDay({
    wakeTimeMin: 7 * 60,
    bedtimeMin: 20 * 60 + 30,
    blocks: blocksWithDinner,
    nowMin: 18 * 60 + 15,
    runningBlockId: 'call',
    overrunMin: 45,
  });

  const crafts = byId(layout.blocks, 'crafts');
  const dinner = byId(layout.blocks, 'dinner');
  const dance = byId(layout.blocks, 'dance');
  const play = byId(layout.blocks, 'play');

  return void [
    assert.equal(play.state, 'ghost'),
    assert.equal(crafts.durationMin, 15),
    assert.equal(crafts.startMin, 18 * 60 + 15),
    assert.equal(crafts.endMin, 18 * 60 + 30),
    assert.equal(dinner.startMin, 18 * 60 + 30),
    assert.equal(dinner.durationMin, 30),
    assert.equal(dinner.state, 'normal'),
    assert.equal(dance.startMin, 19 * 60),
    assert.equal(dance.durationMin, 30),
  ];
});

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register test for what-if preview, live elapsed/overrun helpers, clock formatting, and validation.
await test('what-if preview, live overrun helpers, clock formatting, and validators behave accurately', () => {
  const preview60 = previewWhatIfDay(
    { wakeTimeMin: 7 * 60, bedtimeMin: 20 * 60 + 30, blocks: acceptanceBlocks, nowMin: 16 * 60 + 50 },
    'call',
    60,
  );
  const startIso = '2026-12-03T08:00:00.000Z';
  const now75mLater = Date.parse(startIso) + 75 * 60_000;
  const validBlock = validateDayBlockInput({
    title: ' Video call ',
    emoji: '📞',
    color: '#F4B8B1',
    role: 'absorbent',
    kind: 'video_call',
    plannedStartMin: 1020,
    plannedDurationMin: 30,
    minDurationMin: 0,
  });

  return void [
    assert.equal(byId(preview60.blocks, 'free-play').state, 'ghost'),
    assert.equal(byId(preview60.blocks, 'crafts').durationMin, 30),
    assert.equal(preview60.borrowed?.label, '+30 min'),
    assert.equal(computeRunningElapsedMin(startIso, now75mLater), 75),
    assert.equal(computeRunningOverrunMin(30, startIso, now75mLater), 45),
    assert.equal(formatMinutesClock(17 * 60 + 5), '17:05'),
    assert.equal(parseClockMinutes('20:30'), 1230),
    assert.equal(parseClockMinutes('25:00'), null),
    assert.equal('error' in validBlock, false),
    assert.equal('error' in validateDaySettings({ wakeTimeMin: 420, bedtimeMin: 1230, timeZone: 'Asia/Tokyo' }), false),
    assert.equal('error' in validateDaySettings({ wakeTimeMin: 1200, bedtimeMin: 1230 }), true),
    assert.equal(Array.from(STARTER_DAY_BLOCKS).every(block => !('error' in validateDayBlockInput(block))), true),
  ];
});

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register video-call 5-minute warning and full-screen finish state assertions.
await test('videoCallStatus reports running, 5-minute warning, and time-to-finish phases and builder produces a valid absorbent block', () => {
  const startIso = '2026-12-03T08:00:00.000Z';
  const startMs = Date.parse(startIso);
  const runningCall: Readonly<{ kind: 'video_call'; plannedDurationMin: number; isRunning: boolean; state: 'normal' }> = {
    kind: 'video_call', plannedDurationMin: 30, isRunning: true, state: 'normal',
  };
  const built = buildVideoCallBlockInput(17 * 60, 30, '2026-12-03', 'Call with Mia');

  return void [
    assert.equal(videoCallStatus({ ...runningCall, isRunning: false }, startIso, startMs + 10 * 60_000).phase, 'idle'),
    assert.equal(videoCallStatus(runningCall, startIso, startMs + 20 * 60_000).phase, 'running'),
    assert.equal(videoCallStatus(runningCall, startIso, startMs + 25 * 60_000).phase, 'warning-5m'),
    assert.equal(videoCallStatus(runningCall, startIso, startMs + 28 * 60_000).phase, 'warning-5m'),
    assert.equal(videoCallStatus(runningCall, startIso, startMs + 30 * 60_000).phase, 'time-to-finish'),
    assert.equal(videoCallStatus(runningCall, startIso, startMs + 45 * 60_000).overrunMin, 15),
    assert.equal(videoCallStatus({ ...runningCall, state: 'over-full' }, startIso, startMs + 10 * 60_000).phase, 'time-to-finish'),
    assert.equal(built.role, 'absorbent'),
    assert.equal(built.kind, 'video_call'),
    assert.equal(built.minDurationMin, 0),
    assert.equal('error' in validateDayBlockInput(built), false),
  ];
});
