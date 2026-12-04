import { Hono } from 'hono';
import { always } from 'ramda';
import type { User } from '@little/shared/api';
import {
  bonusSpeciesForDay,
  CREATURE_CATALOG,
  creatureSellValueYen,
  creatureStageInfo,
  isCreatureSpecies,
  MAX_CREATURE_LEVEL,
  MAX_INVENTORY_SLOTS,
  type CreatureSpeciesId,
  type CreatureStatus,
  type InventoryCreature,
  type InventoryStatePayload,
} from '@little/shared/creatures';
import type { BlockRole } from '@little/shared/elastic';
import { localDayKey, safeTimeZone } from '@little/shared/mascot';
import { isDayCompleteEligible } from '@little/shared/wallet';
import { jsonObject, requireAuth, throttle } from './security';
import type { AppEnv } from './types';
import { ensureWalletSettings, loadWalletState } from './wallet';

type WriteResult = Readonly<{ meta: Readonly<{ changes: number }> }>;

interface CreatureRow {
  readonly id: string;
  readonly family_id: string;
  readonly species: CreatureSpeciesId;
  readonly level: number;
  readonly source_key: string | null;
  readonly source_label: string;
  readonly source_day_key: string;
  readonly status: CreatureStatus;
  readonly sold_yen: number | null;
  readonly created_at: string;
}

interface StatsRow {
  readonly total_rescued: number | null;
  readonly total_merged: number | null;
  readonly total_sold_yen: number | null;
}

interface HighestRow {
  readonly species: CreatureSpeciesId;
  readonly max_level: number;
}

interface CountRow {
  readonly count: number | null;
}

function mapCreature(row: CreatureRow): InventoryCreature {
  return {
    id: row.id,
    species: isCreatureSpecies(row.species) ? row.species : 'capybara',
    level: row.level,
    sourceLabel: row.source_label,
    sourceDayKey: row.source_day_key,
    status: row.status,
    createdAt: row.created_at,
  };
}

// eslint-disable-next-line functional/prefer-immutable-types -- Read active inventory creatures and family collection statistics from D1.
export async function loadInventoryState(db: D1Database, familyId: string): Promise<InventoryStatePayload> {
  const items: Readonly<ArrayLike<InventoryCreature>> = (await db.prepare(`
    SELECT id, family_id, species, level, source_key, source_label, source_day_key, status, sold_yen, created_at
    FROM inventory_creatures
    WHERE family_id = ? AND status = 'in_inventory'
    ORDER BY level DESC, species ASC, created_at DESC
    LIMIT ?
  `).bind(familyId, MAX_INVENTORY_SLOTS).all<CreatureRow>()).results.map(mapCreature);

  const statsRow = await db.prepare(`
    SELECT
      SUM(CASE WHEN source_key IS NOT NULL THEN 1 ELSE 0 END) AS total_rescued,
      SUM(CASE WHEN source_key IS NULL THEN 1 ELSE 0 END) AS total_merged,
      COALESCE(SUM(CASE WHEN status = 'sold' THEN sold_yen ELSE 0 END), 0) AS total_sold_yen
    FROM inventory_creatures
    WHERE family_id = ?
  `).bind(familyId).first<StatsRow>();

  const highestRows: Readonly<ArrayLike<HighestRow>> = (await db.prepare(`
    SELECT species, MAX(level) AS max_level
    FROM inventory_creatures
    WHERE family_id = ?
    GROUP BY species
  `).bind(familyId).all<HighestRow>()).results;

  const highestBySpecies: Readonly<Record<string, number>> = Array.from(highestRows).reduce(
    (acc: Readonly<Record<string, number>>, row): Readonly<Record<string, number>> => ({ ...acc, [row.species]: Number(row.max_level) }),
    {},
  );

  return {
    items,
    maxSlots: MAX_INVENTORY_SLOTS,
    totalRescued: Number(statsRow?.total_rescued ?? 0),
    totalMerged: Number(statsRow?.total_merged ?? 0),
    totalSoldYen: Number(statsRow?.total_sold_yen ?? 0),
    highestBySpecies,
  };
}

export interface RescueOutcome {
  readonly rescued: InventoryCreature | null;
  readonly bonusCreature: InventoryCreature | null;
  readonly inventoryFull: boolean;
}

/**
 * Rescue a block's creature into the family inventory idempotently when completed
 * without being eaten (ghosted). Awards an extra Lv.2 bonus creature when every
 * non-anchor block for the day is finished without any ghosts.
 */
export async function rescueCreatureForBlock(
  // eslint-disable-next-line functional/prefer-immutable-types -- Native Cloudflare D1 handle used for idempotent creature inserts.
  db: D1Database,
  user: Readonly<User>,
  dayKey: string,
  completedBlock: Readonly<{ id: string; title: string; role: BlockRole; creatureSpecies: CreatureSpeciesId }>,
  todayBlocks: Readonly<ArrayLike<Readonly<{ id: string; role: BlockRole }>>>,
  completedIds: Readonly<ArrayLike<string>>,
  eatenBlockIds: Readonly<ArrayLike<string>>,
// eslint-disable-next-line functional/prefer-immutable-types -- Return native D1 persistence completion Promise.
): Promise<RescueOutcome> {
  // eslint-disable-next-line functional/no-conditional-statements -- Anchors and eaten (ghost) blocks do not yield creatures.
  if (completedBlock.role === 'anchor' || Array.from(eatenBlockIds).includes(completedBlock.id)) {
    return { rescued: null, bonusCreature: null, inventoryFull: false };
  }

  const stamp = new Date().toISOString();
  const activeCountRow = await db.prepare(`
    SELECT COUNT(*) AS count FROM inventory_creatures
    WHERE family_id = ? AND status = 'in_inventory'
  `).bind(user.familyId).first<CountRow>();
  const currentCount = Number(activeCountRow?.count ?? 0);

  const primaryId = crypto.randomUUID();
  const primarySourceKey = `block:${dayKey}:${completedBlock.id}`;
  const primarySpecies = isCreatureSpecies(completedBlock.creatureSpecies) ? completedBlock.creatureSpecies : 'capybara';
  const primaryInsert: WriteResult = currentCount < MAX_INVENTORY_SLOTS
    ? await db.prepare(`
      INSERT OR IGNORE INTO inventory_creatures (
        id, family_id, species, level, source_key, source_label, source_day_key, status, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, 1, ?, ?, ?, 'in_inventory', ?, ?, ?)
    `).bind(
      primaryId, user.familyId, primarySpecies, primarySourceKey,
      completedBlock.title.slice(0, 80), dayKey, user.id, stamp, stamp,
    ).run()
    : { meta: { changes: 0 } };

  const rescued: InventoryCreature | null = primaryInsert.meta.changes
    ? {
      id: primaryId,
      species: primarySpecies,
      level: 1,
      sourceLabel: completedBlock.title.slice(0, 80),
      sourceDayKey: dayKey,
      status: 'in_inventory',
      createdAt: stamp,
    }
    : null;

  const afterPrimaryCount = currentCount + (rescued ? 1 : 0);
  const allDoneClean = eatenBlockIds.length === 0 && isDayCompleteEligible(todayBlocks, completedIds);
  const bonusId = crypto.randomUUID();
  const bonusSpecies = bonusSpeciesForDay(dayKey);
  const bonusSourceKey = `day-bonus:${dayKey}`;
  const bonusInsert: WriteResult = allDoneClean && afterPrimaryCount < MAX_INVENTORY_SLOTS
    ? await db.prepare(`
      INSERT OR IGNORE INTO inventory_creatures (
        id, family_id, species, level, source_key, source_label, source_day_key, status, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, 2, ?, '🌟 Full Day Rescue Bonus', ?, 'in_inventory', ?, ?, ?)
    `).bind(
      bonusId, user.familyId, bonusSpecies, bonusSourceKey, dayKey, user.id, stamp, stamp,
    ).run()
    : { meta: { changes: 0 } };

  const bonusCreature: InventoryCreature | null = bonusInsert.meta.changes
    ? {
      id: bonusId,
      species: bonusSpecies,
      level: 2,
      sourceLabel: '🌟 Full Day Rescue Bonus',
      sourceDayKey: dayKey,
      status: 'in_inventory',
      createdAt: stamp,
    }
    : null;

  return {
    rescued,
    bonusCreature,
    inventoryFull: currentCount >= MAX_INVENTORY_SLOTS,
  };
}

// eslint-disable-next-line functional/prefer-immutable-types -- Retain the native Hono router instance to register creature inventory endpoints.
export const inventory = new Hono<AppEnv>();
// eslint-disable-next-line functional/no-expression-statements -- Require an authenticated session on all creature inventory endpoints.
inventory.use('*', requireAuth);

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- List creatures currently in the family inventory with collection stats.
inventory.get('/', async c => {
  const user: Readonly<User> = c.get('identity').user;
  return c.json(await loadInventoryState(c.env.DB, user.familyId));
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Atomically merge two identical-species, identical-level creatures into one evolved creature.
inventory.post('/merge', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'inventory-write', 90, 60, user.id);
  // eslint-disable-next-line functional/no-conditional-statements -- Reject throttled merge requests.
  if (!allowed) return c.json({ error: 'Please slow down.' }, 429);

  const body = await jsonObject(c).catch(always<Readonly<Record<string, unknown>>>({}));
  const firstId = typeof body.firstId === 'string' ? body.firstId.trim() : '';
  const secondId = typeof body.secondId === 'string' ? body.secondId.trim() : '';
  // eslint-disable-next-line functional/no-conditional-statements -- Require two distinct creature IDs before querying D1.
  if (!firstId || !secondId || firstId === secondId) {
    return c.json({ error: 'Pick two different creatures to merge.' }, 400);
  }

  const rows: Readonly<ArrayLike<CreatureRow>> = (await c.env.DB.prepare(`
    SELECT id, family_id, species, level, source_key, source_label, source_day_key, status, sold_yen, created_at
    FROM inventory_creatures
    WHERE family_id = ? AND status = 'in_inventory' AND id IN (?, ?)
  `).bind(user.familyId, firstId, secondId).all<CreatureRow>()).results;

  const first = Array.from(rows).find(row => row.id === firstId);
  const second = Array.from(rows).find(row => row.id === secondId);
  // eslint-disable-next-line functional/no-conditional-statements -- Reject missing, mismatched, or max-level creatures.
  if (!first || !second) return c.json({ error: 'One of those creatures is no longer in your inventory.' }, 404);
  // eslint-disable-next-line functional/no-conditional-statements -- Only matching species and level can merge.
  if (first.species !== second.species || first.level !== second.level) {
    return c.json({ error: 'Only matching creatures of the same level can merge.' }, 400);
  }
  // eslint-disable-next-line functional/no-conditional-statements -- Prevent merging beyond maximum evolution level.
  if (first.level >= MAX_CREATURE_LEVEL) {
    return c.json({ error: 'This creature is already at maximum level!' }, 400);
  }

  const nextLevel = first.level + 1;
  const mergedId = crypto.randomUUID();
  const stamp = new Date().toISOString();
  const stage = creatureStageInfo(first.species, nextLevel);

  // Atomically consume both source creatures only if both are still in_inventory with the same species/level.
  const consumeResult: WriteResult = await c.env.DB.prepare(`
    UPDATE inventory_creatures
    SET status = 'merged', updated_at = ?
    WHERE family_id = ? AND status = 'in_inventory' AND id IN (?, ?)
      AND species = ? AND level = ?
      AND (
        SELECT COUNT(*) FROM inventory_creatures
        WHERE family_id = ? AND status = 'in_inventory' AND id IN (?, ?)
          AND species = ? AND level = ?
      ) = 2
  `).bind(
    stamp, user.familyId, firstId, secondId, first.species, first.level,
    user.familyId, firstId, secondId, first.species, first.level,
  ).run();

  // eslint-disable-next-line functional/no-conditional-statements -- Reject concurrent double-merge attempts cleanly.
  if (consumeResult.meta.changes !== 2) {
    return c.json({ error: 'Those creatures were already merged or sold.' }, 409);
  }

  // eslint-disable-next-line functional/no-expression-statements -- Insert the evolved creature and link merged parents atomically.
  await c.env.DB.batch([
    c.env.DB.prepare(`
      INSERT INTO inventory_creatures (
        id, family_id, species, level, source_key, source_label, source_day_key, status, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, 'in_inventory', ?, ?, ?)
    `).bind(
      mergedId, user.familyId, first.species, nextLevel,
      `Merged into ${stage.name}`, first.source_day_key || stamp.slice(0, 10), user.id, stamp, stamp,
    ),
    c.env.DB.prepare(`
      UPDATE inventory_creatures SET merged_into_id = ? WHERE family_id = ? AND id IN (?, ?)
    `).bind(mergedId, user.familyId, firstId, secondId),
  ]);

  const merged: InventoryCreature = {
    id: mergedId,
    species: first.species,
    level: nextLevel,
    sourceLabel: `Merged into ${stage.name}`,
    sourceDayKey: first.source_day_key || stamp.slice(0, 10),
    status: 'in_inventory',
    createdAt: stamp,
  };
  const state = await loadInventoryState(c.env.DB, user.familyId);
  return c.json({ merged, inventory: state }, 201);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Sell an inventory creature for allowance yen and append a wallet credit transaction.
inventory.post('/:id/sell', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'inventory-write', 90, 60, user.id);
  // eslint-disable-next-line functional/no-conditional-statements -- Reject throttled sell requests.
  if (!allowed) return c.json({ error: 'Please slow down.' }, 429);

  const creatureId = c.req.param('id');
  const body = await jsonObject(c).catch(always<Readonly<Record<string, unknown>>>({}));
  const zone = safeTimeZone(body.tz ?? c.req.query('tz'), 'Asia/Tokyo');
  const nowMs = Date.now();
  const dayKey = localDayKey(nowMs, zone);
  const stamp = new Date(nowMs).toISOString();

  const row = await c.env.DB.prepare(`
    SELECT id, family_id, species, level, source_key, source_label, source_day_key, status, sold_yen, created_at
    FROM inventory_creatures
    WHERE id = ? AND family_id = ? AND status = 'in_inventory'
  `).bind(creatureId, user.familyId).first<CreatureRow>();

  // eslint-disable-next-line functional/no-conditional-statements -- Return 404 when creature is absent or already sold/merged.
  if (!row) return c.json({ error: 'This creature is no longer in your inventory.' }, 404);

  const sellYen = creatureSellValueYen(row.level);
  const sellResult: WriteResult = await c.env.DB.prepare(`
    UPDATE inventory_creatures
    SET status = 'sold', sold_yen = ?, updated_at = ?
    WHERE id = ? AND family_id = ? AND status = 'in_inventory'
  `).bind(sellYen, stamp, row.id, user.familyId).run();

  // eslint-disable-next-line functional/no-conditional-statements -- Prevent double-selling under concurrent requests.
  if (!sellResult.meta.changes) {
    return c.json({ error: 'This creature was already sold or merged.' }, 409);
  }

  const species: CreatureSpeciesId = isCreatureSpecies(row.species) ? row.species : 'capybara';
  const spec = CREATURE_CATALOG[species];
  const stage = creatureStageInfo(species, row.level);
  const label = `${spec.emoji} Sold ${stage.name} (Lv.${row.level})`.slice(0, 100);

  // eslint-disable-next-line functional/no-expression-statements -- Ensure wallet settings exist and append the sale transaction idempotently.
  await ensureWalletSettings(c.env.DB, user.familyId);
  // eslint-disable-next-line functional/no-expression-statements -- Record positive allowance yen earned from selling the evolved creature.
  await c.env.DB.prepare(`
    INSERT OR IGNORE INTO wallet_transactions (
      id, family_id, kind, amount_yen, label, day_key, source_key, created_by, created_at
    ) VALUES (?, ?, 'credit', ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID(),
    user.familyId,
    sellYen,
    label,
    dayKey,
    `creature-sale:${row.id}`,
    user.id,
    stamp,
  ).run();

  const [state, wallet] = await Promise.all([
    loadInventoryState(c.env.DB, user.familyId),
    loadWalletState(c.env.DB, user.familyId),
  ]);

  return c.json({
    soldYen: sellYen,
    creature: { ...mapCreature(row), status: 'sold' as const },
    inventory: state,
    wallet,
  });
});
