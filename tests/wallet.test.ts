import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeGoalProgress,
  computeWalletBalance,
  formatYen,
  isDayCompleteEligible,
  validateWalletGoal,
  validateWalletPayout,
} from '@little/shared/wallet';

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register append-only balance and goal progress tests.
await test('append-only wallet transactions compute balance accurately and never drop below zero', () => {
  const balance = computeWalletBalance([
    { kind: 'credit', amountYen: 30 },
    { kind: 'credit', amountYen: 20 },
    { kind: 'bonus', amountYen: 50 },
    { kind: 'payout', amountYen: 40 },
  ]);
  const progress = computeGoalProgress(balance, 200);
  const reached = computeGoalProgress(500, 300);

  return void [
    assert.equal(balance, 60),
    assert.equal(computeWalletBalance([{ kind: 'payout', amountYen: 100 }]), 0),
    assert.deepEqual(progress, { balanceYen: 60, targetYen: 200, remainingYen: 140, percent: 30, reached: false }),
    assert.deepEqual(reached, { balanceYen: 500, targetYen: 300, remainingYen: 0, percent: 100, reached: true }),
    assert.equal(formatYen(1250), '¥1,250'),
  ];
});

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register day-complete bonus eligibility tests.
await test('day-complete bonus requires every non-anchor planned block to be done', () => {
  const blocks: Readonly<ArrayLike<Readonly<{ id: string; role: 'anchor' | 'flexible' | 'protected' | 'absorbent' }>>> = [
    { id: 'school', role: 'anchor' },
    { id: 'crafts', role: 'flexible' },
    { id: 'dance', role: 'protected' },
    { id: 'play', role: 'absorbent' },
    { id: 'bedtime', role: 'anchor' },
  ];

  return void [
    assert.equal(isDayCompleteEligible(blocks, ['crafts', 'dance']), false),
    assert.equal(isDayCompleteEligible(blocks, ['crafts', 'dance', 'play']), true),
    assert.equal(isDayCompleteEligible([{ id: 'bedtime', role: 'anchor' as const }], []), false),
  ];
});

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register wallet goal and payout validator tests.
await test('wallet goal and payout validators enforce positive bounds and current balance limits', () => {
  const validGoal = validateWalletGoal({ goalName: ' Craft kit ', goalEmoji: '🎨', goalTargetYen: 1500, dayCompleteBonusYen: 50 });
  const validPayout = validateWalletPayout({ amountYen: 200, label: 'Sunday cash' }, 350);
  const overPayout = validateWalletPayout({ amountYen: 400 }, 350);

  return void [
    assert.deepEqual(validGoal, { goalName: 'Craft kit', goalEmoji: '🎨', goalTargetYen: 1500, dayCompleteBonusYen: 50 }),
    assert.deepEqual(validPayout, { amountYen: 200, label: 'Sunday cash' }),
    assert.equal('error' in overPayout, true),
    assert.equal('error' in validateWalletPayout({ amountYen: 0 }, 350), true),
    assert.equal('error' in validateWalletGoal({ goalName: 'Ok', goalTargetYen: -10 }), true),
  ];
});
