import { clamp } from 'ramda';

export type CreatureSpeciesId = 'capybara' | 'mochi' | 'squirrel' | 'chick' | 'bunny' | 'cat' | 'seal';
export type CreatureStatus = 'in_inventory' | 'merged' | 'sold';

export interface CreatureStage {
  readonly level: number;
  readonly name: string;
  readonly badge: string;
  readonly sellYen: number;
}

export interface CreatureSpeciesSpec {
  readonly id: CreatureSpeciesId;
  readonly label: string;
  readonly emoji: string;
  readonly accent: string;
  readonly tint: string;
  readonly stages: Readonly<ArrayLike<CreatureStage>>;
}

export interface InventoryCreature {
  readonly id: string;
  readonly species: CreatureSpeciesId;
  readonly level: number;
  readonly sourceLabel: string;
  readonly sourceDayKey: string;
  readonly status: CreatureStatus;
  readonly createdAt: string;
}

export interface InventoryStatePayload {
  readonly items: Readonly<ArrayLike<InventoryCreature>>;
  readonly maxSlots: number;
  readonly totalRescued: number;
  readonly totalMerged: number;
  readonly totalSoldYen: number;
  readonly highestBySpecies: Readonly<Record<string, number>>;
}

export interface MergeablePair {
  readonly firstId: string;
  readonly secondId: string;
  readonly species: CreatureSpeciesId;
  readonly level: number;
}

export const MAX_CREATURE_LEVEL = 5;
export const MAX_INVENTORY_SLOTS = 24;

export const CREATURE_SELL_YEN: Readonly<Record<number, number>> = {
  1: 10,
  2: 25,
  3: 60,
  4: 140,
  5: 320,
};

export const CREATURE_SPECIES_LIST: Readonly<ArrayLike<CreatureSpeciesId>> = [
  'capybara',
  'mochi',
  'squirrel',
  'bunny',
  'chick',
  'cat',
];

export const CREATURE_CATALOG: Readonly<Record<CreatureSpeciesId, CreatureSpeciesSpec>> = {
  capybara: {
    id: 'capybara',
    label: 'Capybara',
    emoji: '🦫',
    accent: '#c99b72',
    tint: '#f8eadc',
    stages: [
      { level: 1, name: 'Baby Capy', badge: '🌱', sellYen: 10 },
      { level: 2, name: 'Adult Capy', badge: '🌿', sellYen: 25 },
      { level: 3, name: 'Yuzu Capy', badge: '🍊', sellYen: 60 },
      { level: 4, name: 'Tub Capy', badge: '🛁', sellYen: 140 },
      { level: 5, name: 'Onsen Capy', badge: '♨️', sellYen: 320 },
    ],
  },
  mochi: {
    id: 'mochi',
    label: 'Bun & Pudding',
    emoji: '🥟',
    accent: '#e7a9b8',
    tint: '#fff0f3',
    stages: [
      { level: 1, name: 'Steamed Bun', badge: '☁️', sellYen: 10 },
      { level: 2, name: 'Warm Bun', badge: '♨️', sellYen: 25 },
      { level: 3, name: 'Sakura Pudding', badge: '🍮', sellYen: 60 },
      { level: 4, name: 'Royal Pudding', badge: '👑', sellYen: 140 },
      { level: 5, name: 'Rainbow Pudding', badge: '🌈', sellYen: 320 },
    ],
  },
  squirrel: {
    id: 'squirrel',
    label: 'Squirrel',
    emoji: '🐿️',
    accent: '#d58b5c',
    tint: '#fcece1',
    stages: [
      { level: 1, name: 'Forest Squirrel', badge: '🌰', sellYen: 10 },
      { level: 2, name: 'Acorn Squirrel', badge: '🥜', sellYen: 25 },
      { level: 3, name: 'Pastry Squirrel', badge: '🧁', sellYen: 60 },
      { level: 4, name: 'Royal Squirrel', badge: '👑', sellYen: 140 },
      { level: 5, name: 'Starlight Squirrel', badge: '🌟', sellYen: 320 },
    ],
  },
  chick: {
    id: 'chick',
    label: 'Bath Duck',
    emoji: '🐥',
    accent: '#eac25a',
    tint: '#fef8dc',
    stages: [
      { level: 1, name: 'Bath Duck', badge: '🫧', sellYen: 10 },
      { level: 2, name: 'Yuzu Duck', badge: '🍊', sellYen: 25 },
      { level: 3, name: 'Onsen Duck', badge: '♨️', sellYen: 60 },
      { level: 4, name: 'Royal Duck', badge: '👑', sellYen: 140 },
      { level: 5, name: 'Starlight Duck', badge: '✨', sellYen: 320 },
    ],
  },
  bunny: {
    id: 'bunny',
    label: 'Bunny',
    emoji: '🐰',
    accent: '#c7a4d6',
    tint: '#f6effa',
    stages: [
      { level: 1, name: 'Forest Bunny', badge: '🌸', sellYen: 10 },
      { level: 2, name: 'Clover Bunny', badge: '🍀', sellYen: 25 },
      { level: 3, name: 'Tea Bunny', badge: '🫖', sellYen: 60 },
      { level: 4, name: 'Royal Bunny', badge: '👑', sellYen: 140 },
      { level: 5, name: 'Starlight Bunny', badge: '💫', sellYen: 320 },
    ],
  },
  cat: {
    id: 'cat',
    label: 'Glasses Cat',
    emoji: '🐱',
    accent: '#9b8ec4',
    tint: '#f2effa',
    stages: [
      { level: 1, name: 'Glasses Cat', badge: '👓', sellYen: 10 },
      { level: 2, name: 'Dash Cat', badge: '⚡', sellYen: 25 },
      { level: 3, name: 'Ace Cat', badge: '🏅', sellYen: 60 },
      { level: 4, name: 'Royal Cat', badge: '👑', sellYen: 140 },
      { level: 5, name: 'Rainbow Cat', badge: '🌈', sellYen: 320 },
    ],
  },
  seal: {
    id: 'seal',
    label: 'Glasses Cat',
    emoji: '🐱',
    accent: '#8cb8cc',
    tint: '#ebf5fa',
    stages: [
      { level: 1, name: 'Glasses Cat', badge: '👓', sellYen: 10 },
      { level: 2, name: 'Dash Cat', badge: '⚡', sellYen: 25 },
      { level: 3, name: 'Ace Cat', badge: '🏅', sellYen: 60 },
      { level: 4, name: 'Royal Cat', badge: '👑', sellYen: 140 },
      { level: 5, name: 'Rainbow Cat', badge: '🌈', sellYen: 320 },
    ],
  },
};

export function isCreatureSpecies(value: unknown): value is CreatureSpeciesId {
  return typeof value === 'string' && value in CREATURE_CATALOG;
}

export function normalizeCreatureLevel(level: number): number {
  return clamp(1, MAX_CREATURE_LEVEL, Math.floor(Number.isFinite(level) ? level : 1));
}

export function creatureSellValueYen(level: number): number {
  const safeLevel = normalizeCreatureLevel(level);
  return CREATURE_SELL_YEN[safeLevel] ?? 10;
}

export function creatureStageInfo(species: CreatureSpeciesId, level: number): CreatureStage {
  const spec = CREATURE_CATALOG[species] ?? CREATURE_CATALOG.capybara;
  const safeLevel = normalizeCreatureLevel(level);
  return spec.stages[safeLevel - 1] ?? spec.stages[0];
}

export function mergeBonusDeltaYen(level: number): number {
  const safeLevel = normalizeCreatureLevel(level);
  return safeLevel >= MAX_CREATURE_LEVEL
    ? 0
    : creatureSellValueYen(safeLevel + 1) - creatureSellValueYen(safeLevel) * 2;
}

export function canMergeCreatures(
  first: Readonly<Pick<InventoryCreature, 'id' | 'species' | 'level' | 'status'>>,
  second: Readonly<Pick<InventoryCreature, 'id' | 'species' | 'level' | 'status'>>,
): boolean {
  return first.id !== second.id
    && first.status === 'in_inventory'
    && second.status === 'in_inventory'
    && first.species === second.species
    && first.level === second.level
    && first.level >= 1
    && first.level < MAX_CREATURE_LEVEL;
}

export function findMergeablePairs(
  items: Readonly<ArrayLike<InventoryCreature>>,
): Readonly<ArrayLike<MergeablePair>> {
  const active: Readonly<ArrayLike<InventoryCreature>> = Array.from(items).filter(
    item => item.status === 'in_inventory' && item.level < MAX_CREATURE_LEVEL,
  );
  const grouped: Readonly<Record<string, Readonly<ArrayLike<InventoryCreature>>>> = Array.from(active).reduce(
    (
      acc: Readonly<Record<string, Readonly<ArrayLike<InventoryCreature>>>>,
      item,
    ): Readonly<Record<string, Readonly<ArrayLike<InventoryCreature>>>> => {
      const key = `${item.species}:${item.level}`;
      const existing: Readonly<ArrayLike<InventoryCreature>> = acc[key] ?? [];
      return { ...acc, [key]: [...Array.from(existing), item] };
    },
    {},
  );
  return Object.values(grouped)
    .filter(group => group.length >= 2)
    .map((group): MergeablePair => ({
      firstId: group[0].id,
      secondId: group[1].id,
      species: group[0].species,
      level: group[0].level,
    }));
}

export function defaultSpeciesForSeed(seed: string): CreatureSpeciesId {
  const hash = Array.from(seed).reduce((acc, ch) => ((acc * 31) + ch.charCodeAt(0)) >>> 0, 7);
  return CREATURE_SPECIES_LIST[hash % CREATURE_SPECIES_LIST.length] ?? 'capybara';
}

export function bonusSpeciesForDay(dayKey: string): CreatureSpeciesId {
  return defaultSpeciesForSeed(`bonus:${dayKey}`);
}
