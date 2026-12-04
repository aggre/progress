import {
  computeRunningOverrunMin,
  localMinutesOfDay,
  recomputeElasticDay,
  type BlockKind,
  type BlockRole,
  type ComputedBlock,
  type ComputedBlockState,
  type DayBlock,
  type DayBlockRun,
  type DayStatePayload,
  type ElasticBlockInput,
} from './elastic';
import { computeGoalProgress, type WalletStatePayload } from './wallet';

export interface WidgetBlockItem {
  readonly id: string;
  readonly title: string;
  readonly emoji: string;
  readonly color: string;
  readonly role: BlockRole;
  readonly kind: BlockKind;
  readonly startMin: number;
  readonly endMin: number;
  readonly durationMin: number;
  readonly state: ComputedBlockState;
  readonly isRunning: boolean;
  readonly isDone: boolean;
  readonly rewardYen: number;
}

export interface WidgetDaySummary {
  readonly wakeTimeMin: number;
  readonly bedtimeMin: number;
  readonly nowMin: number;
  readonly overFull: boolean;
  readonly bedtimeSlipMin: number;
  readonly overrunMin: number;
  readonly completedCount: number;
  readonly totalCount: number;
  readonly currentBlock: WidgetBlockItem | null;
  readonly nextBlock: WidgetBlockItem | null;
  readonly blocks: Readonly<ArrayLike<WidgetBlockItem>>;
}

export interface WidgetWalletSummary {
  readonly balanceYen: number;
  readonly goalName: string;
  readonly goalEmoji: string;
  readonly goalTargetYen: number;
  readonly remainingYen: number;
  readonly percent: number;
  readonly reached: boolean;
}

export interface WidgetSummaryPayload {
  readonly generatedAt: string;
  readonly dayKey: string;
  readonly timeZone: string;
  readonly familyName: string;
  readonly day: WidgetDaySummary;
  readonly wallet: WidgetWalletSummary;
}

export interface BuildWidgetSummaryInput {
  readonly familyName: string;
  readonly dayState: DayStatePayload;
  readonly walletState: WalletStatePayload;
  readonly nowMs: number;
}

function toWidgetBlock(block: ComputedBlock): WidgetBlockItem {
  return {
    id: block.id,
    title: block.title,
    emoji: block.emoji,
    color: block.color,
    role: block.role,
    kind: block.kind,
    startMin: block.startMin,
    endMin: block.endMin,
    durationMin: block.durationMin,
    state: block.state,
    isRunning: block.isRunning,
    isDone: block.isDone,
    rewardYen: block.rewardYen,
  };
}

function toElasticInput(
  block: DayBlock,
  runs: Readonly<ArrayLike<DayBlockRun>>,
): ElasticBlockInput {
  const run = Array.from(runs).find(entry => entry.blockId === block.id);
  return {
    id: block.id,
    title: block.title,
    emoji: block.emoji,
    color: block.color,
    role: block.role,
    kind: block.kind,
    plannedStartMin: block.plannedStartMin,
    plannedDurationMin: block.plannedDurationMin,
    minDurationMin: block.minDurationMin,
    status: run?.status ?? 'pending',
    rewardYen: block.rewardYen,
  };
}

function isSubstantiveBlock(block: Readonly<Pick<WidgetBlockItem, 'role' | 'state'>>): boolean {
  return block.role !== 'anchor' && block.state !== 'ghost';
}

export function buildWidgetSummary(input: BuildWidgetSummaryInput): WidgetSummaryPayload {
  const { familyName, dayState, walletState, nowMs } = input;
  const runningRun = Array.from(dayState.runs).find(run => run.status === 'running') ?? null;
  const runningSource = runningRun
    ? Array.from(dayState.blocks).find(block => block.id === runningRun.blockId) ?? null
    : null;
  const overrunMin = runningSource && runningRun
    ? computeRunningOverrunMin(runningSource.plannedDurationMin, runningRun.startedAt, nowMs)
    : 0;
  const nowMin = Math.round(localMinutesOfDay(nowMs, dayState.settings.timeZone));

  const layout = recomputeElasticDay({
    wakeTimeMin: dayState.settings.wakeTimeMin,
    bedtimeMin: dayState.settings.bedtimeMin,
    blocks: Array.from(dayState.blocks).map(block => toElasticInput(block, dayState.runs)),
    nowMin,
    runningBlockId: runningSource ? runningSource.id : null,
    overrunMin,
  });

  const widgetBlocks: Readonly<ArrayLike<WidgetBlockItem>> = Array.from(layout.blocks).map(toWidgetBlock);
  const substantive: Readonly<ArrayLike<WidgetBlockItem>> = Array.from(widgetBlocks).filter(isSubstantiveBlock);
  const plannedNonAnchors: Readonly<ArrayLike<WidgetBlockItem>> = Array.from(widgetBlocks).filter(block => block.role !== 'anchor');

  const currentBlock = Array.from(widgetBlocks).find(block => block.isRunning)
    ?? Array.from(substantive).find(block => !block.isDone && block.startMin <= nowMin && nowMin < block.endMin)
    ?? null;

  const nextBlock = Array.from(substantive).find(block =>
    block.id !== currentBlock?.id
    && !block.isDone
    && block.startMin >= (currentBlock ? currentBlock.startMin : nowMin)
    && block.endMin > nowMin,
  ) ?? null;

  const progress = computeGoalProgress(walletState.balanceYen, walletState.settings.goalTargetYen);

  return {
    generatedAt: new Date(nowMs).toISOString(),
    dayKey: dayState.dayKey,
    timeZone: dayState.settings.timeZone,
    familyName,
    day: {
      wakeTimeMin: layout.wakeTimeMin,
      bedtimeMin: layout.bedtimeMin,
      nowMin,
      overFull: layout.overFull,
      bedtimeSlipMin: layout.bedtimeSlipMin,
      overrunMin,
      completedCount: Array.from(plannedNonAnchors).filter(block => block.isDone).length,
      totalCount: Array.from(plannedNonAnchors).length,
      currentBlock,
      nextBlock,
      blocks: widgetBlocks,
    },
    wallet: {
      balanceYen: progress.balanceYen,
      goalName: walletState.settings.goalName,
      goalEmoji: walletState.settings.goalEmoji,
      goalTargetYen: progress.targetYen,
      remainingYen: progress.remainingYen,
      percent: progress.percent,
      reached: progress.reached,
    },
  };
}
