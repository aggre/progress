import { Hono } from 'hono';
import { always } from 'ramda';
import type { User } from '@little/shared/api';
import {
  DEFAULT_BEDTIME_MIN,
  DEFAULT_WAKE_TIME_MIN,
  MAX_DAY_BLOCKS,
  STARTER_DAY_BLOCKS,
  validateDayBlockInput,
  validateDaySettings,
  type BlockKind,
  type BlockRole,
  type DayBlock,
  type DayBlockRun,
  type DaySettings,
  type DayStatePayload,
  type RunStatus,
} from '@little/shared/elastic';
import { localDayKey, safeTimeZone } from '@little/shared/mascot';
import { jsonObject, requireAuth, throttle } from './security';
import { creditBlockCompletion, loadWalletState } from './wallet';
import type { AppEnv } from './types';

type WriteResult = Readonly<{ meta: Readonly<{ changes: number }> }>;

interface SettingsRow {
  readonly family_id: string;
  readonly wake_time_min: number;
  readonly bedtime_min: number;
  readonly time_zone: string;
  readonly updated_at: string;
}

interface BlockRow {
  readonly id: string;
  readonly family_id: string;
  readonly created_by: string;
  readonly title: string;
  readonly emoji: string;
  readonly color: string;
  readonly role: BlockRole;
  readonly kind: BlockKind;
  readonly planned_start_min: number;
  readonly planned_duration_min: number;
  readonly min_duration_min: number;
  readonly sort_order: number;
  readonly active_day: string | null;
  readonly reward_yen?: number;
}

interface RunRow {
  readonly block_id: string;
  readonly day_key: string;
  readonly status: RunStatus;
  readonly started_at: string | null;
  readonly completed_at: string | null;
  readonly actual_duration_min: number | null;
}

function mapSettings(row: SettingsRow): DaySettings {
  return {
    wakeTimeMin: row.wake_time_min,
    bedtimeMin: row.bedtime_min,
    timeZone: row.time_zone,
  };
}

function mapBlock(row: BlockRow): DayBlock {
  return {
    id: row.id,
    title: row.title,
    emoji: row.emoji,
    color: row.color,
    role: row.role,
    kind: row.kind,
    plannedStartMin: row.planned_start_min,
    plannedDurationMin: row.planned_duration_min,
    minDurationMin: row.min_duration_min,
    sortOrder: row.sort_order,
    activeDay: row.active_day,
    rewardYen: row.reward_yen ?? 0,
  };
}

function mapRun(row: RunRow): DayBlockRun {
  return {
    blockId: row.block_id,
    dayKey: row.day_key,
    status: row.status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    actualDurationMin: row.actual_duration_min,
  };
}

function validationFailure(error: unknown): Readonly<{ error: string }> {
  return { error: error instanceof Error ? error.message : 'Invalid request.' };
}

// eslint-disable-next-line functional/prefer-immutable-types -- Lazily initialize family day settings and starter blocks in D1 on first access.
async function ensureDaySettings(db: D1Database, user: Readonly<User>, requestedTz: unknown): Promise<SettingsRow> {
  const existing = await db.prepare('SELECT * FROM day_settings WHERE family_id = ?')
    .bind(user.familyId).first<SettingsRow>();
  const zone = safeTimeZone(requestedTz, existing?.time_zone ?? 'Asia/Tokyo');
  const stamp = new Date().toISOString();

  // eslint-disable-next-line functional/no-conditional-statements -- Seed initial family day settings and starter schedule once in D1.
  if (!existing) {
    // eslint-disable-next-line functional/prefer-immutable-types -- Construct prepared statements for atomic D1 seeding batch.
    const starterStatements = Array.from(STARTER_DAY_BLOCKS).map((block, index) =>
      db.prepare(`
        INSERT INTO day_blocks (
          id, family_id, created_by, title, emoji, color, role, kind,
          planned_start_min, planned_duration_min, min_duration_min, reward_yen, sort_order, active_day, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
      `).bind(
        crypto.randomUUID(), user.familyId, user.id, block.title, block.emoji, block.color,
        block.role, block.kind, block.plannedStartMin, block.plannedDurationMin, block.minDurationMin,
        block.rewardYen, index, stamp, stamp,
      ));
    // eslint-disable-next-line functional/no-expression-statements -- Execute atomic D1 batch to create default family settings and starter blocks.
    await db.batch([
      db.prepare(`
        INSERT OR IGNORE INTO day_settings (family_id, wake_time_min, bedtime_min, time_zone, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `).bind(user.familyId, DEFAULT_WAKE_TIME_MIN, DEFAULT_BEDTIME_MIN, zone, stamp),
      ...starterStatements,
    ]);
    const created = await db.prepare('SELECT * FROM day_settings WHERE family_id = ?')
      .bind(user.familyId).first<SettingsRow>();
    return created ?? {
      family_id: user.familyId,
      wake_time_min: DEFAULT_WAKE_TIME_MIN,
      bedtime_min: DEFAULT_BEDTIME_MIN,
      time_zone: zone,
      updated_at: stamp,
    };
  }

  return existing;
}

// eslint-disable-next-line functional/prefer-immutable-types -- Load the family's elastic day schedule and today's run state from D1.
export async function loadDayState(db: D1Database, user: Readonly<User>, requestedTz: unknown): Promise<DayStatePayload> {
  const settingsRow = await ensureDaySettings(db, user, requestedTz);
  const zone = safeTimeZone(requestedTz, settingsRow.time_zone);
  const dayKey = localDayKey(Date.now(), zone);

  const blocks: Readonly<ArrayLike<DayBlock>> = (await db.prepare(`
    SELECT * FROM day_blocks
    WHERE family_id = ? AND (active_day IS NULL OR active_day = ?)
    ORDER BY planned_start_min, sort_order, id
  `).bind(user.familyId, dayKey).all<BlockRow>()).results.map(mapBlock);

  const runs: Readonly<ArrayLike<DayBlockRun>> = (await db.prepare(`
    SELECT block_id, day_key, status, started_at, completed_at, actual_duration_min
    FROM day_block_runs
    WHERE family_id = ? AND day_key = ?
  `).bind(user.familyId, dayKey).all<RunRow>()).results.map(mapRun);

  return {
    dayKey,
    settings: mapSettings(settingsRow),
    blocks,
    runs,
  };
}

// eslint-disable-next-line functional/prefer-immutable-types -- Retain the native Hono router instance to register elastic day endpoints.
export const day = new Hono<AppEnv>();
// eslint-disable-next-line functional/no-expression-statements -- Require an authenticated session on all elastic day endpoints.
day.use('*', requireAuth);

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register the elastic day state read endpoint.
day.get('/', async c => {
  const user: Readonly<User> = c.get('identity').user;
  return c.json(await loadDayState(c.env.DB, user, c.req.query('tz')));
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register the day settings update endpoint (wake-up, bedtime, timezone).
day.put('/settings', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'day-write', 60, 60, user.id);
  const input = allowed ? await jsonObject(c).then(validateDaySettings).catch(validationFailure)
    : { error: 'Please slow down.' } as const;
  // eslint-disable-next-line functional/no-conditional-statements -- Return validation or throttle errors before writing to D1.
  if (!allowed || 'error' in input) return c.json(input, allowed ? 400 : 429);

  // eslint-disable-next-line functional/no-expression-statements -- Ensure settings row exists before updating in D1.
  await ensureDaySettings(c.env.DB, user, input.timeZone);
  const stamp = new Date().toISOString();
  // eslint-disable-next-line functional/no-expression-statements -- Persist updated family day settings in D1.
  await c.env.DB.prepare(`
    UPDATE day_settings
    SET wake_time_min = ?, bedtime_min = ?, time_zone = ?, updated_at = ?
    WHERE family_id = ?
  `).bind(input.wakeTimeMin, input.bedtimeMin, input.timeZone, stamp, user.familyId).run();

  return c.json(await loadDayState(c.env.DB, user, input.timeZone));
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register day block creation endpoint.
day.post('/blocks', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'day-write', 60, 60, user.id);
  const input = allowed ? await jsonObject(c).then(validateDayBlockInput).catch(validationFailure)
    : { error: 'Please slow down.' } as const;
  // eslint-disable-next-line functional/no-conditional-statements -- Reject invalid or throttled requests before touching D1.
  if (!allowed || 'error' in input) return c.json(input, allowed ? 400 : 429);

  // eslint-disable-next-line functional/no-expression-statements -- Ensure default settings exist before adding a custom block.
  await ensureDaySettings(c.env.DB, user, c.req.query('tz'));
  const id = crypto.randomUUID(), stamp = new Date().toISOString();
  const result: WriteResult = await c.env.DB.prepare(`
    INSERT INTO day_blocks (
      id, family_id, created_by, title, emoji, color, role, kind,
      planned_start_min, planned_duration_min, min_duration_min, reward_yen, sort_order, active_day, created_at, updated_at
    )
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM day_blocks WHERE family_id = ?), 0), ?, ?, ?
    WHERE (SELECT COUNT(*) FROM day_blocks WHERE family_id = ? AND (active_day IS NULL OR active_day = COALESCE(?, ''))) < ?
  `).bind(
    id, user.familyId, user.id, input.title, input.emoji, input.color, input.role, input.kind,
    input.plannedStartMin, input.plannedDurationMin, input.minDurationMin, input.rewardYen,
    user.familyId, input.activeDay, stamp, stamp,
    user.familyId, input.activeDay, MAX_DAY_BLOCKS,
  ).run();

  return !result.meta.changes
    ? c.json({ error: `A family day can have up to ${MAX_DAY_BLOCKS} blocks.` }, 409)
    : c.json({
      block: {
        id,
        ...input,
        sortOrder: 0,
      } satisfies DayBlock,
      state: await loadDayState(c.env.DB, user, c.req.query('tz')),
    }, 201);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register day block update endpoint.
day.put('/blocks/:id', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'day-write', 60, 60, user.id);
  const input = allowed ? await jsonObject(c).then(validateDayBlockInput).catch(validationFailure)
    : { error: 'Please slow down.' } as const;
  // eslint-disable-next-line functional/no-conditional-statements -- Reject invalid or throttled updates before writing to D1.
  if (!allowed || 'error' in input) return c.json(input, allowed ? 400 : 429);

  const id = c.req.param('id');
  const stamp = new Date().toISOString();
  const result: WriteResult = await c.env.DB.prepare(`
    UPDATE day_blocks
    SET title = ?, emoji = ?, color = ?, role = ?, kind = ?,
        planned_start_min = ?, planned_duration_min = ?, min_duration_min = ?, reward_yen = ?, active_day = ?, updated_at = ?
    WHERE id = ? AND family_id = ?
  `).bind(
    input.title, input.emoji, input.color, input.role, input.kind,
    input.plannedStartMin, input.plannedDurationMin, input.minDurationMin, input.rewardYen, input.activeDay, stamp,
    id, user.familyId,
  ).run();

  return !result.meta.changes
    ? c.json({ error: 'This block no longer exists.' }, 404)
    : c.json(await loadDayState(c.env.DB, user, c.req.query('tz')));
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register day block deletion endpoint.
day.delete('/blocks/:id', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'day-write', 60, 60, user.id);
  const result: WriteResult | null = allowed
    ? await c.env.DB.prepare('DELETE FROM day_blocks WHERE id = ? AND family_id = ?').bind(c.req.param('id'), user.familyId).run()
    : null;
  return !allowed ? c.json({ error: 'Please slow down.' }, 429)
    : result?.meta.changes ? c.json({ ok: true }) : c.json({ error: 'This block no longer exists.' }, 404);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Start a day block for today, clearing any previously running block.
day.post('/blocks/:id/start', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'day-write', 90, 60, user.id);
  // eslint-disable-next-line functional/no-conditional-statements -- Reject throttled start requests.
  if (!allowed) return c.json({ error: 'Please slow down.' }, 429);

  const body = await jsonObject(c).catch(always<Readonly<Record<string, unknown>>>({}));
  const settings = await ensureDaySettings(c.env.DB, user, body.tz);
  const zone = safeTimeZone(body.tz, settings.time_zone);
  const dayKey = localDayKey(Date.now(), zone);
  const blockId = c.req.param('id');

  const block = await c.env.DB.prepare('SELECT id FROM day_blocks WHERE id = ? AND family_id = ?')
    .bind(blockId, user.familyId).first<Readonly<{ id: string }>>();
  // eslint-disable-next-line functional/no-conditional-statements -- Return 404 when block is not in this family.
  if (!block) return c.json({ error: 'This block no longer exists.' }, 404);

  const stamp = new Date().toISOString();
  // eslint-disable-next-line functional/no-expression-statements -- Stop other running blocks for today and start the selected block atomically in D1.
  await c.env.DB.batch([
    c.env.DB.prepare(`
      UPDATE day_block_runs
      SET status = 'pending', started_at = NULL
      WHERE family_id = ? AND day_key = ? AND status = 'running' AND block_id != ?
    `).bind(user.familyId, dayKey, blockId),
    c.env.DB.prepare(`
      INSERT INTO day_block_runs (family_id, day_key, block_id, status, started_at, completed_at, actual_duration_min)
      VALUES (?, ?, ?, 'running', ?, NULL, NULL)
      ON CONFLICT(family_id, day_key, block_id)
      DO UPDATE SET status = 'running', started_at = excluded.started_at, completed_at = NULL, actual_duration_min = NULL
    `).bind(user.familyId, dayKey, blockId, stamp),
  ]);

  return c.json(await loadDayState(c.env.DB, user, zone));
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Stop/reset a block run back to pending without penalty.
day.post('/blocks/:id/stop', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'day-write', 90, 60, user.id);
  // eslint-disable-next-line functional/no-conditional-statements -- Reject throttled stop requests.
  if (!allowed) return c.json({ error: 'Please slow down.' }, 429);

  const body = await jsonObject(c).catch(always<Readonly<Record<string, unknown>>>({}));
  const settings = await ensureDaySettings(c.env.DB, user, body.tz);
  const zone = safeTimeZone(body.tz, settings.time_zone);
  const dayKey = localDayKey(Date.now(), zone);
  const blockId = c.req.param('id');

  // eslint-disable-next-line functional/no-expression-statements -- Reset the block's daily run record in D1.
  await c.env.DB.prepare('DELETE FROM day_block_runs WHERE family_id = ? AND day_key = ? AND block_id = ?')
    .bind(user.familyId, dayKey, blockId).run();

  return c.json(await loadDayState(c.env.DB, user, zone));
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Mark a block complete for today and credit positive allowance rewards idempotently.
day.post('/blocks/:id/complete', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'day-write', 90, 60, user.id);
  // eslint-disable-next-line functional/no-conditional-statements -- Reject throttled completion requests.
  if (!allowed) return c.json({ error: 'Please slow down.' }, 429);

  const body = await jsonObject(c).catch(always<Readonly<Record<string, unknown>>>({}));
  const settings = await ensureDaySettings(c.env.DB, user, body.tz);
  const zone = safeTimeZone(body.tz, settings.time_zone);
  const nowMs = Date.now();
  const dayKey = localDayKey(nowMs, zone);
  const blockId = c.req.param('id');

  const block = await c.env.DB.prepare('SELECT * FROM day_blocks WHERE id = ? AND family_id = ?')
    .bind(blockId, user.familyId).first<BlockRow>();
  // eslint-disable-next-line functional/no-conditional-statements -- Return 404 if block is not found in family.
  if (!block) return c.json({ error: 'This block no longer exists.' }, 404);

  const existingRun = await c.env.DB.prepare(`
    SELECT block_id, day_key, status, started_at, completed_at, actual_duration_min
    FROM day_block_runs WHERE family_id = ? AND day_key = ? AND block_id = ?
  `).bind(user.familyId, dayKey, blockId).first<RunRow>();

  const startedMs = existingRun?.started_at ? Date.parse(existingRun.started_at) : NaN;
  const actualDurationMin = Number.isFinite(startedMs)
    ? Math.max(1, Math.round((nowMs - startedMs) / 60_000))
    : block.planned_duration_min;
  const stamp = new Date(nowMs).toISOString();

  // eslint-disable-next-line functional/no-expression-statements -- Upsert completed run record in D1.
  await c.env.DB.prepare(`
    INSERT INTO day_block_runs (family_id, day_key, block_id, status, started_at, completed_at, actual_duration_min)
    VALUES (?, ?, ?, 'done', ?, ?, ?)
    ON CONFLICT(family_id, day_key, block_id)
    DO UPDATE SET status = 'done', completed_at = excluded.completed_at, actual_duration_min = excluded.actual_duration_min
  `).bind(user.familyId, dayKey, blockId, existingRun?.started_at ?? stamp, stamp, actualDurationMin).run();

  const nextState = await loadDayState(c.env.DB, user, zone);
  const completedIds: Readonly<ArrayLike<string>> = Array.from(nextState.runs)
    .filter(run => run.status === 'done')
    .map(run => run.blockId);
  const { creditedYen, bonusYen } = await creditBlockCompletion(
    c.env.DB,
    user,
    dayKey,
    { id: block.id, title: block.title, emoji: block.emoji, rewardYen: block.reward_yen ?? 0 },
    nextState.blocks,
    completedIds,
  );
  const walletState = await loadWalletState(c.env.DB, user.familyId);

  return c.json({
    creditedYen,
    bonusYen,
    state: nextState,
    wallet: walletState,
  });
});
