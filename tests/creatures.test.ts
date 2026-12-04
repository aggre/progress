import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canMergeCreatures,
  creatureSellValueYen,
  creatureStageInfo,
  findMergeablePairs,
  mergeBonusDeltaYen,
  type InventoryCreature,
} from '@little/shared/creatures';

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register creature pricing and merge bonus progression tests.
await test('merging creatures increases per-creature yen value at every evolution tier', () => {
  return void [
    assert.equal(creatureSellValueYen(1), 10),
    assert.equal(creatureSellValueYen(2), 25),
    assert.equal(creatureSellValueYen(3), 60),
    assert.equal(creatureSellValueYen(4), 140),
    assert.equal(creatureSellValueYen(5), 320),
    assert.equal(mergeBonusDeltaYen(1), 5),
    assert.equal(mergeBonusDeltaYen(2), 10),
    assert.equal(mergeBonusDeltaYen(3), 20),
    assert.equal(mergeBonusDeltaYen(4), 40),
    assert.equal(mergeBonusDeltaYen(5), 0),
    assert.equal(creatureStageInfo('capybara', 3).name, 'Yuzu Capy'),
    assert.equal(creatureStageInfo('capybara', 5).name, 'Onsen Capy'),
    assert.equal(creatureStageInfo('mochi', 3).name, 'Sakura Pudding'),
    assert.equal(creatureStageInfo('cat', 1).name, 'Glasses Cat'),
    assert.equal(creatureStageInfo('squirrel', 5).name, 'Starlight Squirrel'),
  ];
});

// eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters -- Register creature merge eligibility and pair discovery tests.
await test('only distinct in-inventory creatures of the same species and level below max can merge', () => {
  const capyA: InventoryCreature = {
    id: 'c1', species: 'capybara', level: 1, sourceLabel: 'Homework', sourceDayKey: '2026-12-04',
    status: 'in_inventory', createdAt: '2026-12-04T01:00:00.000Z',
  };
  const capyB: InventoryCreature = {
    id: 'c2', species: 'capybara', level: 1, sourceLabel: 'Homework', sourceDayKey: '2026-12-05',
    status: 'in_inventory', createdAt: '2026-12-05T01:00:00.000Z',
  };
  const capyLv2: InventoryCreature = { ...capyB, id: 'c3', level: 2 };
  const capyMax: InventoryCreature = { ...capyB, id: 'c4', level: 5 };
  const capyMax2: InventoryCreature = { ...capyB, id: 'c5', level: 5 };
  const mochi: InventoryCreature = { ...capyB, id: 'm1', species: 'mochi' };
  const soldCapy: InventoryCreature = { ...capyB, id: 'c6', status: 'sold' };

  const pairs = findMergeablePairs([capyA, capyB, capyLv2, capyMax, capyMax2, mochi, soldCapy]);

  return void [
    assert.equal(canMergeCreatures(capyA, capyB), true),
    assert.equal(canMergeCreatures(capyA, capyA), false),
    assert.equal(canMergeCreatures(capyA, capyLv2), false),
    assert.equal(canMergeCreatures(capyA, mochi), false),
    assert.equal(canMergeCreatures(capyA, soldCapy), false),
    assert.equal(canMergeCreatures(capyMax, capyMax2), false),
    assert.equal(pairs.length, 1),
    assert.deepEqual(pairs[0], { firstId: 'c1', secondId: 'c2', species: 'capybara', level: 1 }),
  ];
});
