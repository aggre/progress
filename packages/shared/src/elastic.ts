import { Temporal } from '@js-temporal/polyfill';
import { clamp } from 'ramda';
import { defaultSpeciesForSeed, isCreatureSpecies, type CreatureSpeciesId } from './creatures';
import { safeTimeZone } from './mascot';

export type BlockRole = 'anchor' | 'protected' | 'flexible' | 'absorbent';
export type BlockKind = 'activity' | 'video_call';
export type RunStatus = 'pending' | 'running' | 'done';
export type ComputedBlockState = 'normal' | 'shrunk' | 'ghost' | 'over-full';

export interface DaySettings {
  readonly wakeTimeMin: number;
  readonly bedtimeMin: number;
  readonly timeZone: string;
}

export interface DayBlock {
  readonly id: string;
  readonly title: string;
  readonly emoji: string;
  readonly color: string;
  readonly role: BlockRole;
  readonly kind: BlockKind;
  readonly plannedStartMin: number;
  readonly plannedDurationMin: number;
  readonly minDurationMin: number;
  readonly sortOrder: number;
  readonly activeDay: string | null;
  readonly rewardYen: number;
  readonly creatureSpecies: CreatureSpeciesId;
}

export interface DayBlockRun {
  readonly blockId: string;
  readonly dayKey: string;
  readonly status: RunStatus;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly actualDurationMin: number | null;
}

export interface DayStatePayload {
  readonly dayKey: string;
  readonly settings: DaySettings;
  readonly blocks: Readonly<ArrayLike<DayBlock>>;
  readonly runs: Readonly<ArrayLike<DayBlockRun>>;
}

export interface ElasticBlockInput {
  readonly id: string;
  readonly title: string;
  readonly emoji: string;
  readonly color: string;
  readonly role: BlockRole;
  readonly kind?: BlockKind;
  readonly plannedStartMin: number;
  readonly plannedDurationMin: number;
  readonly minDurationMin: number;
  readonly status?: RunStatus;
  readonly rewardYen?: number;
  readonly creatureSpecies?: CreatureSpeciesId;
}

export interface RecomputeDayInput {
  readonly wakeTimeMin: number;
  readonly bedtimeMin: number;
  readonly blocks: Readonly<ArrayLike<ElasticBlockInput>>;
  readonly nowMin: number;
  readonly runningBlockId: string | null;
  readonly overrunMin: number;
}

export interface ComputedBlock {
  readonly id: string;
  readonly title: string;
  readonly emoji: string;
  readonly color: string;
  readonly role: BlockRole;
  readonly kind: BlockKind;
  readonly plannedStartMin: number;
  readonly plannedDurationMin: number;
  readonly minDurationMin: number;
  readonly startMin: number;
  readonly durationMin: number;
  readonly endMin: number;
  readonly shrunkByMin: number;
  readonly state: ComputedBlockState;
  readonly isRunning: boolean;
  readonly isDone: boolean;
  readonly rewardYen: number;
  readonly creatureSpecies: CreatureSpeciesId;
}

export interface BorrowedTimeReadout {
  readonly runningBlockId: string;
  readonly runningTitle: string;
  readonly overrunMin: number;
  readonly label: string;
  readonly shrinkingBlockId: string | null;
  readonly shrinkingTitle: string | null;
  readonly ghostedTitles: Readonly<ArrayLike<string>>;
  readonly bedtimeSlipMin: number;
}

export interface ElasticDayLayout {
  readonly wakeTimeMin: number;
  readonly bedtimeMin: number;
  readonly totalSpanMin: number;
  readonly blocks: Readonly<ArrayLike<ComputedBlock>>;
  readonly ghosts: Readonly<ArrayLike<ComputedBlock>>;
  readonly overFull: boolean;
  readonly bedtimeSlipMin: number;
  readonly borrowed: BorrowedTimeReadout | null;
}

export interface DayBlockInput {
  readonly title: string;
  readonly emoji: string;
  readonly color: string;
  readonly role: BlockRole;
  readonly kind: BlockKind;
  readonly plannedStartMin: number;
  readonly plannedDurationMin: number;
  readonly minDurationMin: number;
  readonly activeDay: string | null;
  readonly rewardYen: number;
  readonly creatureSpecies: CreatureSpeciesId;
}

export type VideoCallPhase = 'idle' | 'running' | 'warning-5m' | 'time-to-finish';

export interface VideoCallStatus {
  readonly phase: VideoCallPhase;
  readonly elapsedMin: number;
  readonly remainingMin: number;
  readonly overrunMin: number;
}

export const MAX_DAY_BLOCKS = 32;
export const DEFAULT_WAKE_TIME_MIN = 7 * 60; // 07:00
export const DEFAULT_BEDTIME_MIN = 20 * 60 + 30; // 20:30
export const VIDEO_CALL_WARNING_MIN = 5;
export const VIDEO_CALL_PRESET_MINUTES: Readonly<ArrayLike<number>> = [15, 30, 45, 60];

export const BLOCK_ROLES: Readonly<ArrayLike<BlockRole>> = ['anchor', 'protected', 'flexible', 'absorbent'];
export const BLOCK_KINDS: Readonly<ArrayLike<BlockKind>> = ['activity', 'video_call'];

export const STARTER_DAY_BLOCKS: Readonly<ArrayLike<DayBlockInput>> = [
  {
    title: 'Leave for school',
    emoji: '🎒',
    color: '#f9e4af',
    role: 'anchor',
    kind: 'activity',
    plannedStartMin: 8 * 60,
    plannedDurationMin: 15,
    minDurationMin: 15,
    activeDay: null,
    rewardYen: 0,
    creatureSpecies: 'seal',
  },
  {
    title: 'Homework',
    emoji: '✏️',
    color: '#f2f6bd',
    role: 'flexible',
    kind: 'activity',
    plannedStartMin: 16 * 60,
    plannedDurationMin: 30,
    minDurationMin: 15,
    activeDay: null,
    rewardYen: 0,
    creatureSpecies: 'capybara',
  },
  {
    title: 'Crafts',
    emoji: '🎨',
    color: '#f8daae',
    role: 'flexible',
    kind: 'activity',
    plannedStartMin: 17 * 60,
    plannedDurationMin: 30,
    minDurationMin: 15,
    activeDay: null,
    rewardYen: 0,
    creatureSpecies: 'mochi',
  },
  {
    title: 'Dinner',
    emoji: '🍽️',
    color: '#f6c7af',
    role: 'anchor',
    kind: 'activity',
    plannedStartMin: 18 * 60,
    plannedDurationMin: 30,
    minDurationMin: 30,
    activeDay: null,
    rewardYen: 0,
    creatureSpecies: 'seal',
  },
  {
    title: 'Dance practice',
    emoji: '💃',
    color: '#dfd6ec',
    role: 'protected',
    kind: 'activity',
    plannedStartMin: 18 * 60 + 45,
    plannedDurationMin: 30,
    minDurationMin: 30,
    activeDay: null,
    rewardYen: 0,
    creatureSpecies: 'squirrel',
  },
  {
    title: 'Free play',
    emoji: '🧸',
    color: '#d2e7b9',
    role: 'absorbent',
    kind: 'activity',
    plannedStartMin: 19 * 60 + 15,
    plannedDurationMin: 45,
    minDurationMin: 0,
    activeDay: null,
    rewardYen: 0,
    creatureSpecies: 'bunny',
  },
  {
    title: 'Bedtime',
    emoji: '🌙',
    color: '#f4b8b1',
    role: 'anchor',
    kind: 'activity',
    plannedStartMin: 20 * 60 + 30,
    plannedDurationMin: 0,
    minDurationMin: 0,
    activeDay: null,
    rewardYen: 0,
    creatureSpecies: 'seal',
  },
];

interface IndexedBlock {
  readonly block: ElasticBlockInput;
  readonly index: number;
}

interface AbsorbState {
  readonly remaining: number;
  readonly durations: Readonly<Record<string, number>>;
  readonly ghosts: Readonly<Record<string, boolean>>;
  readonly shrinkingId: string | null;
}

interface PlacementAcc {
  readonly cursor: number;
  readonly placed: Readonly<Record<string, Readonly<{ startMin: number; endMin: number }>>>;
}

interface AnchorSpan {
  readonly id: string;
  readonly startMin: number;
  readonly endMin: number;
}

function resolveAnchorCollisions(
  startMin: number,
  durationMin: number,
  anchors: Readonly<ArrayLike<AnchorSpan>>,
): number {
  return Array.from(anchors).reduce(
    (candidateStart, anchor) =>
      anchor.endMin > anchor.startMin && candidateStart < anchor.endMin && candidateStart + durationMin > anchor.startMin
        ? anchor.endMin
        : candidateStart,
    startMin,
  );
}

function shrinkTierToMin(
  state: AbsorbState,
  candidates: Readonly<ArrayLike<ElasticBlockInput>>,
): AbsorbState {
  return Array.from(candidates).reduce((acc, block): AbsorbState => {
    const current = acc.durations[block.id] ?? block.plannedDurationMin;
    const minDur = clamp(0, block.plannedDurationMin, block.minDurationMin);
    const shrinkable = Math.max(0, current - minDur);
    const cut = acc.remaining > 0 && !acc.ghosts[block.id] ? Math.min(acc.remaining, shrinkable) : 0;
    const nextDur = current - cut;
    const becameGhost = cut > 0 && nextDur <= 0;
    return cut <= 0
      ? acc
      : {
        remaining: acc.remaining - cut,
        durations: { ...acc.durations, [block.id]: nextDur },
        ghosts: becameGhost ? { ...acc.ghosts, [block.id]: true } : acc.ghosts,
        shrinkingId: becameGhost ? acc.shrinkingId : block.id,
      };
  }, state);
}

function ghostTierRemaining(
  state: AbsorbState,
  candidates: Readonly<ArrayLike<ElasticBlockInput>>,
): AbsorbState {
  return Array.from(candidates).reduce((acc, block): AbsorbState => {
    const current = acc.durations[block.id] ?? block.plannedDurationMin;
    const shouldGhost = acc.remaining > 0 && !acc.ghosts[block.id] && current > 0;
    return !shouldGhost
      ? acc
      : {
        remaining: Math.max(0, acc.remaining - current),
        durations: { ...acc.durations, [block.id]: 0 },
        ghosts: { ...acc.ghosts, [block.id]: true },
        shrinkingId: acc.shrinkingId === block.id ? null : acc.shrinkingId,
      };
  }, state);
}

export function recomputeElasticDay(input: RecomputeDayInput): ElasticDayLayout {
  const wakeTimeMin = clamp(0, 1439, Math.round(input.wakeTimeMin));
  const bedtimeMin = clamp(wakeTimeMin + 60, 1440, Math.round(input.bedtimeMin));
  const overrunMin = Math.max(0, Number.isFinite(input.overrunMin) ? Math.round(input.overrunMin) : 0);

  const sortedList: Readonly<ArrayLike<ElasticBlockInput>> = Array.from(input.blocks)
    .map((block, index): IndexedBlock => ({ block, index }))
    .sort((a, b) => a.block.plannedStartMin - b.block.plannedStartMin || a.index - b.index)
    .map(item => item.block);

  const runningIndex = input.runningBlockId
    ? Array.from(sortedList).findIndex(block => block.id === input.runningBlockId)
    : -1;
  const runningBlock = runningIndex >= 0 ? sortedList[runningIndex] : null;
  const afterRunning: Readonly<ArrayLike<ElasticBlockInput>> = runningIndex >= 0
    ? Array.from(sortedList).slice(runningIndex + 1)
    : [];

  const initialDurations: Readonly<Record<string, number>> = Array.from(sortedList).reduce(
    (acc, block): Readonly<Record<string, number>> => ({
      ...acc,
      [block.id]: runningBlock && block.id === runningBlock.id
        ? block.plannedDurationMin + overrunMin
        : block.plannedDurationMin,
    }),
    {},
  );

  // Within each tier, later blocks absorb first so the immediate next activity stays intact as long as possible.
  const absorbentAfter: Readonly<ArrayLike<ElasticBlockInput>> = Array.from(afterRunning)
    .filter(block => block.role === 'absorbent' && block.status !== 'done')
    .reverse();
  const flexibleAfter: Readonly<ArrayLike<ElasticBlockInput>> = Array.from(afterRunning)
    .filter(block => block.role === 'flexible' && block.status !== 'done')
    .reverse();

  const initialAbsorb: AbsorbState = {
    remaining: runningBlock ? overrunMin : 0,
    durations: initialDurations,
    ghosts: {},
    shrinkingId: null,
  };

  const afterAbsorbentShrink = shrinkTierToMin(initialAbsorb, absorbentAfter);
  const afterAbsorbentGhost = ghostTierRemaining(afterAbsorbentShrink, absorbentAfter);
  const afterFlexibleShrink = shrinkTierToMin(afterAbsorbentGhost, flexibleAfter);
  const absorbed = ghostTierRemaining(afterFlexibleShrink, flexibleAfter);

  const anchorsAfter: Readonly<ArrayLike<AnchorSpan>> = Array.from(afterRunning)
    .filter(block => block.role === 'anchor' && block.plannedDurationMin > 0)
    .map((block): AnchorSpan => ({
      id: block.id,
      startMin: block.plannedStartMin,
      endMin: block.plannedStartMin + block.plannedDurationMin,
    }));

  const runningEndMin = runningBlock
    ? runningBlock.plannedStartMin + (absorbed.durations[runningBlock.id] ?? runningBlock.plannedDurationMin)
    : wakeTimeMin;

  const placement = Array.from(afterRunning).reduce<PlacementAcc>(
    (acc, block): PlacementAcc => {
      const isGhost = Boolean(absorbed.ghosts[block.id]);
      const dur = absorbed.durations[block.id] ?? block.plannedDurationMin;
      const anchorStart = block.plannedStartMin;
      const anchorEnd = anchorStart + block.plannedDurationMin;
      const nonAnchorStart = resolveAnchorCollisions(Math.max(acc.cursor, block.plannedStartMin), dur, anchorsAfter);
      const nonAnchorEnd = nonAnchorStart + dur;
      return isGhost
        ? {
          cursor: acc.cursor,
          placed: { ...acc.placed, [block.id]: { startMin: block.plannedStartMin, endMin: block.plannedStartMin } },
        }
        : block.role === 'anchor'
          ? {
            cursor: Math.max(acc.cursor, anchorEnd),
            placed: { ...acc.placed, [block.id]: { startMin: anchorStart, endMin: anchorEnd } },
          }
          : {
            cursor: nonAnchorEnd,
            placed: { ...acc.placed, [block.id]: { startMin: nonAnchorStart, endMin: nonAnchorEnd } },
          };
    },
    { cursor: runningEndMin, placed: {} },
  );

  const provisionalBlocks: Readonly<ArrayLike<ComputedBlock>> = Array.from(sortedList).map((block): ComputedBlock => {
    const isGhost = Boolean(absorbed.ghosts[block.id]);
    const isRunning = Boolean(runningBlock && block.id === runningBlock.id);
    const isDone = block.status === 'done';
    const dur = isGhost ? 0 : (absorbed.durations[block.id] ?? block.plannedDurationMin);
    const placedPos = placement.placed[block.id];
    const startMin = placedPos ? placedPos.startMin : block.plannedStartMin;
    const endMin = placedPos ? placedPos.endMin : startMin + dur;
    const shrunkByMin = isRunning ? 0 : Math.max(0, block.plannedDurationMin - dur);
    const state: ComputedBlockState = isGhost ? 'ghost'
      : shrunkByMin > 0 ? 'shrunk'
      : 'normal';
    return {
      id: block.id,
      title: block.title,
      emoji: block.emoji,
      color: block.color,
      role: block.role,
      kind: block.kind ?? 'activity',
      plannedStartMin: block.plannedStartMin,
      plannedDurationMin: block.plannedDurationMin,
      minDurationMin: block.minDurationMin,
      startMin,
      durationMin: dur,
      endMin,
      shrunkByMin,
      state,
      isRunning,
      isDone,
      rewardYen: block.rewardYen ?? 0,
      creatureSpecies: block.creatureSpecies ?? defaultSpeciesForSeed(block.id || block.title),
    };
  });

  const maxEndMin = Array.from(provisionalBlocks).reduce(
    (maxEnd, block) =>
      block.state === 'ghost' || (block.role === 'anchor' && block.plannedDurationMin === 0)
        ? maxEnd
        : Math.max(maxEnd, block.endMin),
    bedtimeMin,
  );

  const bedtimeSlipMin = Math.max(0, Math.round(maxEndMin - bedtimeMin));
  const overFull = bedtimeSlipMin > 0;

  const finalBlocks: Readonly<ArrayLike<ComputedBlock>> = Array.from(provisionalBlocks).map((block): ComputedBlock =>
    overFull && block.state !== 'ghost' && block.endMin > bedtimeMin && !(block.role === 'anchor' && block.plannedDurationMin === 0)
      ? { ...block, state: 'over-full' }
      : block,
  );

  const ghosts: Readonly<ArrayLike<ComputedBlock>> = Array.from(finalBlocks).filter(block => block.state === 'ghost');
  const shrinkingBlock = absorbed.shrinkingId
    ? Array.from(finalBlocks).find(block => block.id === absorbed.shrinkingId) ?? null
    : Array.from(finalBlocks).find(block => block.state === 'shrunk') ?? null;

  const borrowed: BorrowedTimeReadout | null = runningBlock && overrunMin > 0
    ? {
      runningBlockId: runningBlock.id,
      runningTitle: runningBlock.title,
      overrunMin,
      label: `+${overrunMin} min`,
      shrinkingBlockId: shrinkingBlock ? shrinkingBlock.id : null,
      shrinkingTitle: shrinkingBlock ? shrinkingBlock.title : null,
      ghostedTitles: Array.from(ghosts).map(block => block.title),
      bedtimeSlipMin,
    }
    : null;

  return {
    wakeTimeMin,
    bedtimeMin,
    totalSpanMin: Math.max(60, Math.max(bedtimeMin, maxEndMin) - wakeTimeMin),
    blocks: finalBlocks,
    ghosts,
    overFull,
    bedtimeSlipMin,
    borrowed,
  };
}

export function previewWhatIfDay(
  input: Omit<RecomputeDayInput, 'runningBlockId' | 'overrunMin'>,
  targetBlockId: string,
  hypotheticalDurationMin: number,
): ElasticDayLayout {
  const target = Array.from(input.blocks).find(block => block.id === targetBlockId);
  const safeHypothetical = Math.max(0, Math.round(hypotheticalDurationMin));
  const overrunMin = target ? Math.max(0, safeHypothetical - target.plannedDurationMin) : 0;
  return recomputeElasticDay({
    ...input,
    runningBlockId: target ? target.id : null,
    overrunMin,
  });
}

export function formatMinutesClock(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(normalized / 60).toString().padStart(2, '0');
  const mm = (normalized % 60).toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export function parseClockMinutes(value: string): number | null {
  const match: Readonly<ArrayLike<string>> | null = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function localMinutesOfDay(nowMs: number, timeZone: string): number {
  const zone = safeTimeZone(timeZone);
  const { hour, minute, second }: Readonly<{ hour: number; minute: number; second: number }> =
    Temporal.Instant.fromEpochMilliseconds(nowMs).toZonedDateTimeISO(zone);
  return hour * 60 + minute + second / 60;
}

export function computeRunningElapsedMin(startedAt: string | null, nowMs: number): number {
  const startMs = startedAt ? Date.parse(startedAt) : NaN;
  return !Number.isFinite(startMs) ? 0 : Math.max(0, (nowMs - startMs) / 60_000);
}

export function computeRunningOverrunMin(
  plannedDurationMin: number,
  startedAt: string | null,
  nowMs: number,
): number {
  const elapsed = computeRunningElapsedMin(startedAt, nowMs);
  return Math.max(0, Math.floor(elapsed - plannedDurationMin));
}

export function isBlockRole(value: unknown): value is BlockRole {
  return Array.from(BLOCK_ROLES).includes(value as BlockRole);
}

export function isBlockKind(value: unknown): value is BlockKind {
  return Array.from(BLOCK_KINDS).includes(value as BlockKind);
}

export function validateDaySettings(raw: unknown): DaySettings | Readonly<{ error: string }> {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Readonly<Record<string, unknown>> : null;
  const allowed: Readonly<ArrayLike<string>> = ['wakeTimeMin', 'bedtimeMin', 'timeZone'];
  const wake = obj?.wakeTimeMin;
  const bed = obj?.bedtimeMin;
  return !obj || Object.keys(obj).some(key => !Array.from(allowed).includes(key))
    ? { error: 'Provide wakeTimeMin, bedtimeMin, and optional timeZone only.' }
    : typeof wake !== 'number' || !Number.isInteger(wake) || wake < 0 || wake > 1380
      ? { error: 'Choose a valid wake-up time.' }
    : typeof bed !== 'number' || !Number.isInteger(bed) || bed < 60 || bed > 1440
      ? { error: 'Choose a valid bedtime.' }
    : bed - wake < 60
      ? { error: 'Bedtime must be at least 1 hour after wake-up time.' }
    : {
      wakeTimeMin: wake,
      bedtimeMin: bed,
      timeZone: safeTimeZone(obj.timeZone, 'Asia/Tokyo'),
    };
}

export function validateDayBlockInput(raw: unknown): DayBlockInput | Readonly<{ error: string }> {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Readonly<Record<string, unknown>> : null;
  const allowed: Readonly<ArrayLike<string>> = [
    'title', 'emoji', 'color', 'role', 'kind',
    'plannedStartMin', 'plannedDurationMin', 'minDurationMin', 'activeDay', 'rewardYen', 'creatureSpecies',
  ];
  const role = obj?.role;
  const kind = obj?.kind === undefined ? 'activity' : obj.kind;
  const start = obj?.plannedStartMin;
  const dur = obj?.plannedDurationMin;
  const minDur = obj?.minDurationMin === undefined
    ? (role === 'anchor' || role === 'protected' ? dur : 0)
    : obj.minDurationMin;
  const activeDay = obj?.activeDay === undefined || obj.activeDay === '' ? null : obj.activeDay;
  const rewardYen = obj?.rewardYen === undefined ? 0 : obj.rewardYen;
  const rawSpecies = obj?.creatureSpecies;
  const resolvedTitle = typeof obj?.title === 'string' ? obj.title.trim() : '';
  const creatureSpecies = rawSpecies === undefined || rawSpecies === ''
    ? defaultSpeciesForSeed(resolvedTitle || 'activity')
    : rawSpecies;

  return !obj || Object.keys(obj).some(key => !Array.from(allowed).includes(key))
    ? { error: 'Unexpected fields in day block.' }
    : typeof obj.title !== 'string' || !obj.title.trim() || obj.title.trim().length > 80
      ? { error: 'Use an activity name between 1 and 80 characters.' }
    : typeof obj.emoji !== 'string' || !obj.emoji.trim() || [...obj.emoji.trim()].length > 16
      ? { error: 'Choose an emoji for this activity.' }
    : typeof obj.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(obj.color)
      ? { error: 'Choose a valid six-digit color.' }
    : !isBlockRole(role)
      ? { error: 'Choose anchor, protected, flexible, or absorbent.' }
    : !isBlockKind(kind)
      ? { error: 'Choose activity or video_call.' }
    : !isCreatureSpecies(creatureSpecies)
      ? { error: 'Choose a valid creature companion.' }
    : typeof start !== 'number' || !Number.isInteger(start) || start < 0 || start > 1439
      ? { error: 'Choose a valid start time.' }
    : typeof dur !== 'number' || !Number.isInteger(dur) || dur < 0 || dur > 720
      ? { error: 'Choose a duration between 0 and 720 minutes.' }
    : role !== 'anchor' && dur < 5
      ? { error: 'Flexible activities need at least 5 minutes.' }
    : typeof minDur !== 'number' || !Number.isInteger(minDur) || minDur < 0 || minDur > dur
      ? { error: 'Minimum duration must be between 0 and the planned duration.' }
    : activeDay !== null && (typeof activeDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(activeDay))
      ? { error: 'Invalid date key.' }
    : typeof rewardYen !== 'number' || !Number.isInteger(rewardYen) || rewardYen < 0 || rewardYen > 100_000
      ? { error: 'Reward must be between 0 and 100,000 yen.' }
    : {
      title: obj.title.trim(),
      emoji: obj.emoji.trim(),
      color: obj.color.toLowerCase(),
      role,
      kind,
      plannedStartMin: start,
      plannedDurationMin: dur,
      minDurationMin: role === 'anchor' || role === 'protected' ? dur : minDur,
      activeDay,
      rewardYen,
      creatureSpecies,
    };
}

export function videoCallStatus(
  block: Readonly<Pick<ComputedBlock, 'kind' | 'plannedDurationMin' | 'isRunning' | 'state'>>,
  startedAt: string | null,
  nowMs: number,
): VideoCallStatus {
  const active = block.isRunning && block.kind === 'video_call';
  const elapsedMin = active ? computeRunningElapsedMin(startedAt, nowMs) : 0;
  const remainingMin = active ? Math.max(0, block.plannedDurationMin - elapsedMin) : block.plannedDurationMin;
  const overrunMin = active ? Math.max(0, Math.floor(elapsedMin - block.plannedDurationMin)) : 0;
  const phase: VideoCallPhase = !active ? 'idle'
    : elapsedMin >= block.plannedDurationMin || block.state === 'over-full' ? 'time-to-finish'
    : remainingMin <= VIDEO_CALL_WARNING_MIN ? 'warning-5m'
    : 'running';
  return { phase, elapsedMin, remainingMin, overrunMin };
}

export function buildVideoCallBlockInput(
  plannedStartMin: number,
  durationMin: number,
  dayKey: string,
  title = 'Video call',
): DayBlockInput {
  return {
    title: title.trim() || 'Video call',
    emoji: '📞',
    color: '#f4b8b1',
    role: 'absorbent',
    kind: 'video_call',
    plannedStartMin: clamp(0, 1439, Math.round(plannedStartMin)),
    plannedDurationMin: clamp(5, 240, Math.round(durationMin)),
    minDurationMin: 0,
    activeDay: dayKey,
    rewardYen: 0,
    creatureSpecies: 'chick',
  };
}

