import { clamp } from 'ramda';
import type { BlockRole } from './elastic';

export type WalletTxKind = 'credit' | 'bonus' | 'payout';

export interface WalletTransaction {
  readonly id: string;
  readonly kind: WalletTxKind;
  readonly amountYen: number;
  readonly label: string;
  readonly dayKey: string;
  readonly createdAt: string;
}

export interface WalletSettings {
  readonly dayCompleteBonusYen: number;
  readonly goalName: string;
  readonly goalEmoji: string;
  readonly goalTargetYen: number;
}

export interface WalletStatePayload {
  readonly balanceYen: number;
  readonly settings: WalletSettings;
  readonly transactions: Readonly<ArrayLike<WalletTransaction>>;
}

export interface WalletGoalInput {
  readonly goalName: string;
  readonly goalEmoji: string;
  readonly goalTargetYen: number;
  readonly dayCompleteBonusYen?: number;
}

export interface WalletPayoutInput {
  readonly amountYen: number;
  readonly label: string;
}

export interface GoalProgress {
  readonly balanceYen: number;
  readonly targetYen: number;
  readonly remainingYen: number;
  readonly percent: number;
  readonly reached: boolean;
}

export interface GoalPreset {
  readonly emoji: string;
  readonly name: string;
  readonly targetYen: number;
}

export const DEFAULT_DAY_COMPLETE_BONUS_YEN = 50;
export const MAX_REWARD_YEN = 100_000;
export const MAX_GOAL_YEN = 1_000_000;

export const GOAL_PRESETS: Readonly<ArrayLike<GoalPreset>> = [
  { emoji: '🎀', name: 'Stickers & pens', targetYen: 300 },
  { emoji: '🍦', name: 'Ice cream treat', targetYen: 500 },
  { emoji: '📚', name: 'New book', targetYen: 1000 },
  { emoji: '🎨', name: 'Craft kit', targetYen: 1500 },
  { emoji: '🧸', name: 'Special toy', targetYen: 3000 },
];

export function computeWalletBalance(
  transactions: Readonly<ArrayLike<Pick<WalletTransaction, 'kind' | 'amountYen'>>>,
): number {
  const total = Array.from(transactions).reduce(
    (sum, tx) => tx.kind === 'payout' ? sum - tx.amountYen : sum + tx.amountYen,
    0,
  );
  return Math.max(0, total);
}

export function computeGoalProgress(balanceYen: number, targetYen: number): GoalProgress {
  const safeBalance = Math.max(0, Math.floor(balanceYen));
  const safeTarget = Math.max(0, Math.floor(targetYen));
  const remainingYen = Math.max(0, safeTarget - safeBalance);
  const percent = safeTarget <= 0 ? 0 : clamp(0, 100, Math.round((safeBalance / safeTarget) * 100));
  return {
    balanceYen: safeBalance,
    targetYen: safeTarget,
    remainingYen,
    percent,
    reached: safeTarget > 0 && safeBalance >= safeTarget,
  };
}

export function isDayCompleteEligible(
  blocks: Readonly<ArrayLike<Readonly<{ id: string; role: BlockRole }>>>,
  completedBlockIds: Readonly<ArrayLike<string>>,
): boolean {
  const planned: Readonly<ArrayLike<Readonly<{ id: string; role: BlockRole }>>> =
    Array.from(blocks).filter(block => block.role !== 'anchor');
  const completed: Readonly<ArrayLike<string>> = Array.from(completedBlockIds);
  return planned.length > 0 && Array.from(planned).every(block => Array.from(completed).includes(block.id));
}

export function formatYen(amount: number): string {
  return `¥${Math.max(0, Math.round(amount)).toLocaleString('en-US')}`;
}

export function validateWalletGoal(raw: unknown): WalletGoalInput | Readonly<{ error: string }> {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Readonly<Record<string, unknown>> : null;
  const allowed: Readonly<ArrayLike<string>> = ['goalName', 'goalEmoji', 'goalTargetYen', 'dayCompleteBonusYen'];
  const name = obj?.goalName;
  const emoji = obj?.goalEmoji === undefined ? '🎁' : obj.goalEmoji;
  const target = obj?.goalTargetYen;
  const bonus = obj?.dayCompleteBonusYen;

  return !obj || Object.keys(obj).some(key => !Array.from(allowed).includes(key))
    ? { error: 'Provide goalName, goalEmoji, goalTargetYen, and optional dayCompleteBonusYen only.' }
    : typeof name !== 'string' || name.trim().length > 60
      ? { error: 'Use a savings goal name up to 60 characters.' }
    : typeof emoji !== 'string' || !emoji.trim() || [...emoji.trim()].length > 16
      ? { error: 'Choose an emoji for the savings goal.' }
    : typeof target !== 'number' || !Number.isInteger(target) || target < 0 || target > MAX_GOAL_YEN
      ? { error: `Choose a savings target between 0 and ${MAX_GOAL_YEN.toLocaleString('en-US')} yen.` }
    : bonus !== undefined && (typeof bonus !== 'number' || !Number.isInteger(bonus) || bonus < 0 || bonus > MAX_REWARD_YEN)
      ? { error: `Choose a daily bonus between 0 and ${MAX_REWARD_YEN.toLocaleString('en-US')} yen.` }
    : {
      goalName: name.trim(),
      goalEmoji: emoji.trim(),
      goalTargetYen: target,
      ...(bonus !== undefined ? { dayCompleteBonusYen: bonus } : {}),
    };
}

export function validateWalletPayout(
  raw: unknown,
  currentBalanceYen: number,
): WalletPayoutInput | Readonly<{ error: string }> {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Readonly<Record<string, unknown>> : null;
  const allowed: Readonly<ArrayLike<string>> = ['amountYen', 'label'];
  const amount = obj?.amountYen;
  const rawLabel = obj?.label === undefined || obj.label === '' ? 'Cash payout' : obj.label;

  return !obj || Object.keys(obj).some(key => !Array.from(allowed).includes(key))
    ? { error: 'Provide amountYen and optional label only.' }
    : typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1
      ? { error: 'Enter a payout amount of at least 1 yen.' }
    : amount > currentBalanceYen
      ? { error: `Cannot pay out more than the current balance (${formatYen(currentBalanceYen)}).` }
    : typeof rawLabel !== 'string' || !rawLabel.trim() || rawLabel.trim().length > 100
      ? { error: 'Use a payout note up to 100 characters.' }
    : {
      amountYen: amount,
      label: rawLabel.trim(),
    };
}
