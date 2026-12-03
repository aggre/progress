import { Hono } from 'hono';
import type { User } from '@little/shared/api';
import type { BlockRole } from '@little/shared/elastic';
import { localDayKey } from '@little/shared/mascot';
import {
  DEFAULT_DAY_COMPLETE_BONUS_YEN,
  isDayCompleteEligible,
  validateWalletGoal,
  validateWalletPayout,
  type WalletSettings,
  type WalletStatePayload,
  type WalletTransaction,
  type WalletTxKind,
} from '@little/shared/wallet';
import { jsonObject, requireAuth, throttle } from './security';
import type { AppEnv } from './types';

type WriteResult = Readonly<{ meta: Readonly<{ changes: number }> }>;

interface WalletSettingsRow {
  readonly family_id: string;
  readonly day_complete_bonus_yen: number;
  readonly goal_name: string;
  readonly goal_emoji: string;
  readonly goal_target_yen: number;
  readonly updated_at: string;
}

interface WalletTxRow {
  readonly id: string;
  readonly kind: WalletTxKind;
  readonly amount_yen: number;
  readonly label: string;
  readonly day_key: string;
  readonly created_at: string;
}

interface BalanceRow {
  readonly balance: number | null;
}

function mapSettings(row: WalletSettingsRow): WalletSettings {
  return {
    dayCompleteBonusYen: row.day_complete_bonus_yen,
    goalName: row.goal_name,
    goalEmoji: row.goal_emoji,
    goalTargetYen: row.goal_target_yen,
  };
}

function mapTx(row: WalletTxRow): WalletTransaction {
  return {
    id: row.id,
    kind: row.kind,
    amountYen: row.amount_yen,
    label: row.label,
    dayKey: row.day_key,
    createdAt: row.created_at,
  };
}

function validationFailure(error: unknown): Readonly<{ error: string }> {
  return { error: error instanceof Error ? error.message : 'Invalid request.' };
}

// eslint-disable-next-line functional/prefer-immutable-types -- Lazily create default wallet settings for a family in D1.
export async function ensureWalletSettings(db: D1Database, familyId: string): Promise<WalletSettingsRow> {
  const existing = await db.prepare('SELECT * FROM wallet_settings WHERE family_id = ?')
    .bind(familyId).first<WalletSettingsRow>();
  // eslint-disable-next-line functional/no-conditional-statements -- Return existing family wallet settings without writing.
  if (existing) return existing;

  const stamp = new Date().toISOString();
  // eslint-disable-next-line functional/no-expression-statements -- Insert initial wallet settings idempotently in D1.
  await db.prepare(`
    INSERT OR IGNORE INTO wallet_settings (family_id, day_complete_bonus_yen, goal_name, goal_emoji, goal_target_yen, updated_at)
    VALUES (?, ?, '', '🎁', 0, ?)
  `).bind(familyId, DEFAULT_DAY_COMPLETE_BONUS_YEN, stamp).run();

  const created = await db.prepare('SELECT * FROM wallet_settings WHERE family_id = ?')
    .bind(familyId).first<WalletSettingsRow>();
  return created ?? {
    family_id: familyId,
    day_complete_bonus_yen: DEFAULT_DAY_COMPLETE_BONUS_YEN,
    goal_name: '',
    goal_emoji: '🎁',
    goal_target_yen: 0,
    updated_at: stamp,
  };
}

// eslint-disable-next-line functional/prefer-immutable-types -- Compute the exact current balance from the append-only wallet_transactions table in D1.
export async function queryWalletBalance(db: D1Database, familyId: string): Promise<number> {
  const row = await db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN kind = 'payout' THEN -amount_yen ELSE amount_yen END), 0) AS balance
    FROM wallet_transactions
    WHERE family_id = ?
  `).bind(familyId).first<BalanceRow>();
  return Math.max(0, Number(row?.balance ?? 0));
}

// eslint-disable-next-line functional/prefer-immutable-types -- Load balance, goal settings, and recent append-only wallet history from D1.
export async function loadWalletState(db: D1Database, familyId: string): Promise<WalletStatePayload> {
  const settingsRow = await ensureWalletSettings(db, familyId);
  const balanceYen = await queryWalletBalance(db, familyId);
  const transactions: Readonly<ArrayLike<WalletTransaction>> = (await db.prepare(`
    SELECT id, kind, amount_yen, label, day_key, created_at
    FROM wallet_transactions
    WHERE family_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT 100
  `).bind(familyId).all<WalletTxRow>()).results.map(mapTx);

  return {
    balanceYen,
    settings: mapSettings(settingsRow),
    transactions,
  };
}

/**
 * Append idempotent positive rewards when a day block is completed.
 * Never deducts money for overruns; transactions are strictly append-only.
 */
export async function creditBlockCompletion(
  // eslint-disable-next-line functional/prefer-immutable-types -- Native Cloudflare D1 handle used for transactional writes.
  db: D1Database,
  user: Readonly<User>,
  dayKey: string,
  completedBlock: Readonly<{ id: string; title: string; emoji: string; rewardYen: number }>,
  todayBlocks: Readonly<ArrayLike<Readonly<{ id: string; role: BlockRole }>>>,
  completedIds: Readonly<ArrayLike<string>>,
// eslint-disable-next-line functional/prefer-immutable-types -- Return native D1 persistence completion Promise.
): Promise<Readonly<{ creditedYen: number; bonusYen: number }>> {
  const settings = await ensureWalletSettings(db, user.familyId);
  const stamp = new Date().toISOString();

  const creditInserted: WriteResult | null = completedBlock.rewardYen > 0
    ? await db.prepare(`
      INSERT OR IGNORE INTO wallet_transactions (id, family_id, kind, amount_yen, label, day_key, source_key, created_by, created_at)
      VALUES (?, ?, 'credit', ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      user.familyId,
      completedBlock.rewardYen,
      `${completedBlock.emoji} ${completedBlock.title}`.slice(0, 100),
      dayKey,
      `block:${dayKey}:${completedBlock.id}`,
      user.id,
      stamp,
    ).run()
    : null;

  const creditedYen = creditInserted?.meta.changes ? completedBlock.rewardYen : 0;

  const allDone = isDayCompleteEligible(todayBlocks, completedIds);
  const bonusInserted: WriteResult | null = allDone && settings.day_complete_bonus_yen > 0
    ? await db.prepare(`
      INSERT OR IGNORE INTO wallet_transactions (id, family_id, kind, amount_yen, label, day_key, source_key, created_by, created_at)
      VALUES (?, ?, 'bonus', ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      user.familyId,
      settings.day_complete_bonus_yen,
      '🌟 Finished the whole day!',
      dayKey,
      `day-bonus:${dayKey}`,
      user.id,
      stamp,
    ).run()
    : null;

  const bonusYen = bonusInserted?.meta.changes ? settings.day_complete_bonus_yen : 0;
  return { creditedYen, bonusYen };
}

// eslint-disable-next-line functional/prefer-immutable-types -- Retain the native Hono router instance to register wallet endpoints.
export const wallet = new Hono<AppEnv>();
// eslint-disable-next-line functional/no-expression-statements -- Require an authenticated session on all allowance wallet endpoints.
wallet.use('*', requireAuth);

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register wallet balance, goal, and history read endpoint.
wallet.get('/', async c => {
  const user: Readonly<User> = c.get('identity').user;
  return c.json(await loadWalletState(c.env.DB, user.familyId));
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register savings goal and configurable day-complete bonus update endpoint.
wallet.put('/goal', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'wallet-write', 60, 60, user.id);
  const input = allowed ? await jsonObject(c).then(validateWalletGoal).catch(validationFailure)
    : { error: 'Please slow down.' } as const;
  // eslint-disable-next-line functional/no-conditional-statements -- Reject invalid or throttled goal updates before writing to D1.
  if (!allowed || 'error' in input) return c.json(input, allowed ? 400 : 429);

  const current = await ensureWalletSettings(c.env.DB, user.familyId);
  const nextBonus = input.dayCompleteBonusYen !== undefined ? input.dayCompleteBonusYen : current.day_complete_bonus_yen;
  const stamp = new Date().toISOString();

  // eslint-disable-next-line functional/no-expression-statements -- Persist updated family wallet savings goal and daily bonus in D1.
  await c.env.DB.prepare(`
    UPDATE wallet_settings
    SET goal_name = ?, goal_emoji = ?, goal_target_yen = ?, day_complete_bonus_yen = ?, updated_at = ?
    WHERE family_id = ?
  `).bind(input.goalName, input.goalEmoji, input.goalTargetYen, nextBonus, stamp, user.familyId).run();

  return c.json(await loadWalletState(c.env.DB, user.familyId));
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Append a parent cash payout entry to the immutable wallet ledger.
wallet.post('/payout', async c => {
  const user: Readonly<User> = c.get('identity').user;
  const allowed = await throttle(c, 'wallet-write', 30, 60, user.id);
  // eslint-disable-next-line functional/no-conditional-statements -- Reject throttled payout requests.
  if (!allowed) return c.json({ error: 'Please slow down.' }, 429);

  const balanceYen = await queryWalletBalance(c.env.DB, user.familyId);
  const input = await jsonObject(c)
    .then(body => validateWalletPayout(body, balanceYen))
    .catch(validationFailure);
  // eslint-disable-next-line functional/no-conditional-statements -- Reject invalid or excessive payouts before writing to D1.
  if ('error' in input) return c.json(input, 400);

  const nowMs = Date.now();
  const stamp = new Date(nowMs).toISOString();
  const dayKey = localDayKey(nowMs, c.req.query('tz') ?? 'Asia/Tokyo');
  // Atomic check in SQL prevents racing payouts from driving balance negative.
  const inserted: WriteResult = await c.env.DB.prepare(`
    INSERT INTO wallet_transactions (id, family_id, kind, amount_yen, label, day_key, source_key, created_by, created_at)
    SELECT ?, ?, 'payout', ?, ?, ?, NULL, ?, ?
    WHERE COALESCE((SELECT SUM(CASE WHEN kind = 'payout' THEN -amount_yen ELSE amount_yen END) FROM wallet_transactions WHERE family_id = ?), 0) >= ?
  `).bind(
    crypto.randomUUID(),
    user.familyId,
    input.amountYen,
    input.label,
    dayKey,
    user.id,
    stamp,
    user.familyId,
    input.amountYen,
  ).run();

  return !inserted.meta.changes
    ? c.json({ error: 'Balance changed before payout completed. Please refresh.' }, 409)
    : c.json(await loadWalletState(c.env.DB, user.familyId), 201);
});
