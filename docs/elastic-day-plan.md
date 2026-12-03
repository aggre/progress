# Elastic Day Timeline & Allowance Wallet Plan

Implementation plan for adding the **Elastic Day Timeline** (Phase 1), **Allowance Wallet** (Phase 2), and **Video-Call Block** (Phase 3) to *Little by little*, preserving the existing QR login system, family model, countdowns, quick timers, roulettes, and Petal mascot.

---

## 1. Data Model Changes (Cloudflare D1)

All new tables are **family-scoped** (`family_id REFERENCES families(id)`) so parent and child devices see the same live schedule and allowance wallet, without touching `users`, `sessions`, `login_challenges`, or `events`.

### Migration `0007_elastic_day.sql` (Phase 1)

1. **`day_settings`** (one row per family, lazily created with defaults):
   - `family_id TEXT PRIMARY KEY REFERENCES families(id)`
   - `wake_time_min INTEGER NOT NULL DEFAULT 420 CHECK(wake_time_min BETWEEN 0 AND 1439)` (07:00)
   - `bedtime_min INTEGER NOT NULL DEFAULT 1230 CHECK(bedtime_min BETWEEN 1 AND 1440)` (20:30)
   - `time_zone TEXT NOT NULL DEFAULT 'Asia/Tokyo'`
   - `updated_at TEXT NOT NULL`

2. **`day_blocks`** (daily template blocks + optional single-day blocks):
   - `id TEXT PRIMARY KEY`
   - `family_id TEXT NOT NULL REFERENCES families(id)`
   - `created_by TEXT NOT NULL REFERENCES users(id)`
   - `title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 80)`
   - `emoji TEXT NOT NULL CHECK(length(emoji) BETWEEN 1 AND 16)`
   - `color TEXT NOT NULL` (hex `#rrggbb`)
   - `role TEXT NOT NULL CHECK(role IN ('anchor', 'protected', 'flexible', 'absorbent'))`
   - `kind TEXT NOT NULL DEFAULT 'activity' CHECK(kind IN ('activity', 'video_call'))`
   - `planned_start_min INTEGER NOT NULL CHECK(planned_start_min BETWEEN 0 AND 1439)`
   - `planned_duration_min INTEGER NOT NULL CHECK(planned_duration_min BETWEEN 0 AND 720)`
   - `min_duration_min INTEGER NOT NULL DEFAULT 0 CHECK(min_duration_min BETWEEN 0 AND 720)`
   - `sort_order INTEGER NOT NULL DEFAULT 0`
   - `active_day TEXT` (`NULL` = recurring daily template block; `'YYYY-MM-DD'` = one-off block for that day, e.g., an evening video call)
   - `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL`
   - Index: `day_blocks_family (family_id, planned_start_min, sort_order, id)`

3. **`day_block_runs`** (per-day live execution state, so running elapsed time stays synced across reloads/devices without polling):
   - `family_id TEXT NOT NULL REFERENCES families(id)`
   - `day_key TEXT NOT NULL` (`YYYY-MM-DD`, using the existing `localDayKey` helper)
   - `block_id TEXT NOT NULL REFERENCES day_blocks(id) ON DELETE CASCADE`
   - `status TEXT NOT NULL CHECK(status IN ('pending', 'running', 'done'))`
   - `started_at TEXT` (ISO instant while running / when started)
   - `completed_at TEXT` (ISO instant when finished)
   - `actual_duration_min INTEGER` (frozen duration once done)
   - `PRIMARY KEY (family_id, day_key, block_id)`

### Migration `0008_allowance_wallet.sql` (Phase 2)

1. Extend `day_blocks`:
   - `ALTER TABLE day_blocks ADD COLUMN reward_yen INTEGER NOT NULL DEFAULT 0 CHECK(reward_yen BETWEEN 0 AND 100000);`
2. **`wallet_settings`** (per family):
   - `family_id TEXT PRIMARY KEY REFERENCES families(id)`
   - `day_complete_bonus_yen INTEGER NOT NULL DEFAULT 50 CHECK(day_complete_bonus_yen BETWEEN 0 AND 100000)`
   - `goal_name TEXT NOT NULL DEFAULT '' CHECK(length(goal_name) <= 60)`
   - `goal_emoji TEXT NOT NULL DEFAULT '🎁' CHECK(length(goal_emoji) BETWEEN 1 AND 16)`
   - `goal_target_yen INTEGER NOT NULL DEFAULT 0 CHECK(goal_target_yen BETWEEN 0 AND 1000000)`
   - `updated_at TEXT NOT NULL`
3. **`wallet_transactions`** (**append-only ledger** — no `UPDATE` or `DELETE` endpoints):
   - `id TEXT PRIMARY KEY`
   - `family_id TEXT NOT NULL REFERENCES families(id)`
   - `kind TEXT NOT NULL CHECK(kind IN ('credit', 'bonus', 'payout'))`
   - `amount_yen INTEGER NOT NULL CHECK(amount_yen > 0)` (always positive; balance sums `+credit`, `+bonus`, `-payout`)
   - `label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 100)`
   - `day_key TEXT NOT NULL`
   - `source_key TEXT` (`block:<day_key>:<block_id>` or `day-bonus:<day_key>`; `NULL` for payouts)
   - `created_by TEXT NOT NULL REFERENCES users(id)`
   - `created_at TEXT NOT NULL`
   - Unique index: `wallet_tx_source ON wallet_transactions(family_id, source_key)` (prevents double-crediting on retries/double taps)
   - Index: `wallet_tx_family_created ON wallet_transactions(family_id, created_at DESC, id)`

---

## 2. Shared Pure Logic (`packages/shared`)

All domain math and validation live in pure, side-effect-free TypeScript modules adhering to the repo's strict functional lint rules.

### `packages/shared/src/elastic.ts` (Phase 1 & Phase 3)

- **Types**: `BlockRole`, `BlockKind`, `ComputedBlockState` (`'normal' | 'shrunk' | 'ghost' | 'over-full'`), `ElasticBlockInput`, `RecomputeDayInput`, `ComputedBlock`, `BorrowedTimeReadout`, `ElasticDayLayout`.
- **Core function**: `recomputeElasticDay(input: RecomputeDayInput): ElasticDayLayout`
  1. Sort blocks by `plannedStartMin` (stable by original order).
  2. Locate `runningBlock` (if `runningBlockId` is set). Expand its duration to `plannedDurationMin + Math.max(0, overrunMin)`.
  3. Collect absorbable blocks scheduled **after** `runningBlock` that are neither `done`, `anchor`, nor `protected`.
  4. Absorb `remainingOverrun = Math.max(0, overrunMin)` in strict priority passes (later blocks in the same tier absorb first so the immediate next block stays intact until needed):
     - **Pass 1a**: Shrink `absorbent` blocks down to `minDurationMin`. Any block hitting `0` immediately becomes `state: 'ghost'`.
     - **Pass 1b**: If overrun remains, drop remaining `absorbent` blocks (those with `minDurationMin > 0`) to `0` (`state: 'ghost'`), releasing their remaining `minDurationMin`.
     - **Pass 2a**: If overrun remains, shrink unprotected `flexible` blocks down to `minDurationMin`. Any block hitting `0` becomes `state: 'ghost'`.
     - **Pass 2b**: If overrun remains, drop remaining `flexible` blocks squeezed below their minimum to `0` (`state: 'ghost'`), releasing their remaining `minDurationMin`.
     - **`protected` blocks and `anchor`s never shrink.**
  5. **Chronological packing**:
     - Anchors keep `startMin = plannedStartMin` unconditionally.
     - Non-ghost blocks after `runningBlock` pack starting from `runningBlock.endMin` (never earlier than their own `plannedStartMin`). If a flexible/protected block cannot fit before an upcoming anchor, it flows immediately after that anchor.
  6. **Over-full & bedtime slip**:
     - Compute `maxEndMin` across all non-ghost blocks (excluding zero-duration bedtime marker).
     - `bedtimeSlipMin = Math.max(0, Math.round(maxEndMin - bedtimeMin))`.
     - `overFull = bedtimeSlipMin > 0`. Any non-ghost block with `endMin > bedtimeMin` gets `state: 'over-full'`.
  7. **Borrowed-time readout**:
     - When `runningBlock` has `overrunMin > 0`, return `BorrowedTimeReadout`: `overrunMin` (formatted as `+<N> min`), `shrinkingBlockId` / `shrinkingTitle` (the activity currently shrinking, or the latest affected one), `ghostedTitles`, and `bedtimeSlipMin`.
- **Additional helpers**:
  - `computeRunningOverrunMin(block, startedAtMs, nowMs)`: derives live elapsed & overrun minutes from absolute `startedAt`.
  - `previewWhatIfDay(input, targetBlockId, hypotheticalDurationMin)`: reuses `recomputeElasticDay` with `overrunMin = Math.max(0, hypotheticalDurationMin - plannedDurationMin)`.
  - `videoCallPhase(block, layout, startedAtMs, nowMs)` (Phase 3): returns `'idle' | 'running' | 'warning-5m' | 'time-to-finish'` (5-minute gentle warning before planned end; `'time-to-finish'` when planned or elastic-available duration is reached).
  - `validateDaySettings`, `validateDayBlockInput`, `STARTER_DAY_BLOCKS`.

### `packages/shared/src/wallet.ts` (Phase 2)

- Pure helpers: `computeWalletBalance(transactions)`, `computeGoalProgress(balanceYen, targetYen)`, `isDayCompleteEligible(blocks, completedIds)` (checks all non-anchor planned blocks for today are done), `validateWalletGoal`, `validateWalletPayout`.

### Unit Tests (`tests/elastic.test.ts`, `tests/wallet.test.ts`)

- **Phase 1 acceptance test**: Bedtime anchored at 20:30, 30-min video call at 17:00, crafts 30 min (min 15, flexible), dance 30 min (protected), free play 30 min (min 0, absorbent). Call still running at 18:15 (+45 min) → free play is `ghost`, crafts is `shrunk` at 15 min, dance is `normal` at 30 min, borrowed readout shows `+45 min` and `Crafts` shrinking.
- Additional tests: squeezing crafts below min turns it into a ghost; protected blocks overflowing past bedtime produce `overFull: true` and exact `bedtimeSlipMin`; fixed mid-day anchors (school/dinner) never move; what-if preview; video-call 5-min warning & finish phases.
- **Phase 2 tests**: append-only balance math, goal progress clamping, day-complete bonus eligibility, overruns never deducting balance.

---

## 3. API Changes (`apps/api`)

All new routes are mounted in `apps/api/src/index.ts`, guarded by `requireAuth`, and rate-limited via `throttle`. No auth routes or login logic change.

### `/api/day` (`apps/api/src/day.ts` — Phase 1, extended in Phase 2)

- `GET /api/day?tz=<iana>` — returns `{ settings, blocks, runs, dayKey }` (lazily seeds default `day_settings` and starter blocks on first visit for the family).
- `PUT /api/day/settings` — updates `wakeTimeMin`, `bedtimeMin`, `timeZone` (and `dayCompleteBonusYen` in Phase 2).
- `POST /api/day/blocks` — creates a daily template block or today-only block (e.g., Video Call).
- `PUT /api/day/blocks/:id` — updates a block (title, emoji, color, role, planned start/duration, min duration, reward yen).
- `DELETE /api/day/blocks/:id` — deletes a block.
- `POST /api/day/blocks/:id/start` — starts a block run for `dayKey` (sets `status = 'running'`, `started_at = now`; ensures at most one running block at a time by pausing/completing any previously running block if specified).
- `POST /api/day/blocks/:id/stop` — cancels/resets a running block back to `pending` (no penalty).
- `POST /api/day/blocks/:id/complete` — marks a block `done` with `completed_at` and `actual_duration_min`.
  - **Phase 2 integration**: if `reward_yen > 0`, atomically inserts an idempotent `'credit'` row into `wallet_transactions` (`source_key = 'block:<day_key>:<block_id>'`). If all non-anchor planned blocks for today are now `done` and `day_complete_bonus_yen > 0`, also inserts an idempotent `'bonus'` row (`source_key = 'day-bonus:<day_key>'`). Returns `{ state, creditedYen, bonusYen }`.

### `/api/wallet` (`apps/api/src/wallet.ts` — Phase 2)

- `GET /api/wallet` — returns `{ balanceYen, settings, transactions }` (recent history, newest first).
- `PUT /api/wallet/goal` — updates savings goal (`goalName`, `goalEmoji`, `goalTargetYen`) and optional `dayCompleteBonusYen`.
- `POST /api/wallet/payout` — appends a `'payout'` transaction (`amountYen <= balanceYen`, optional note/label) and returns the updated wallet payload. Rejects over-payouts (`400`).

---

## 4. UI Components (`apps/web/src/components/`)

All UI stays in English, using the existing warm pastel theme (`theme.css`), rounded Nunito typography, large readable labels, and minimal text suited for a 7-year-old.

### Phase 1: `ElasticDayTimeline.svelte`
- Accessible directly from the **Home Hub** (promoted feature tile + live preview dock) as the **"Today's Day"** view.
- **Responsive elastic bar**:
  - Horizontal bar on desktop/tablet spanning `wakeTimeMin` → `bedtimeMin` (with fixed anchor pins for school/dinner/bedtime and a live "now" marker).
  - Vertical timeline bar on narrow phone viewports (`@media (max-width: 680px)`), proportional block heights, smooth CSS transitions (`transition: width 320ms ease, height 320ms ease`).
- **Child-friendly visual states**:
  - **Normal**: warm pastel fill, big emoji + label + duration badge.
  - **Running**: live elapsed timer + prominent **Borrowed time pill** when overrunning (e.g., `+15 min · eating Free play` in high-contrast amber/coral).
  - **Shrunk**: striped/pulsing edge showing reduced duration (`15m` instead of `30m`).
  - **Ghosts tray ("No time left today")**: greyed-out cards right beside/below the bar so lost activities are unmistakable.
  - **Over-full banner**: bedtime anchor turns coral with `Bedtime +X min late`.
- **One-tap actions**: Start / Finish a block, plus a **"What if…?" preview control** (slider / `−5` `+5` stepper) on any upcoming block that previews shrinking & ghosts live on the bar before starting.
- **Edit Day drawer/modal** (for parents): add/edit/remove blocks, choose role (`Anchor`, `Protected`, `Flexible`, `Absorbent`), planned duration, min duration, wake/bedtime.

### Phase 2: `AllowanceWallet.svelte`
- Accessible from a new **"Wallet"** tile on the Home Hub and a compact balance pill inside **Today's Day**.
- **Child view**:
  - Big visual **Allowance Jar** with animated coin-fill level and large `¥<balance>` number.
  - **Savings Goal** card: child can pick/edit goal name, emoji, and target yen, with a colourful progress bar (`¥350 / ¥1,000`).
  - **Simple history**: date, emoji/label, `+¥50` (green) or `-¥300 Paid out` (neutral).
- **Parent view toggle** (no login changes; simple confirmation gate):
  - **"Pay out"** form: defaults to full current balance or custom yen amount; appends a payout entry and updates balance immediately.
  - Configure **day-complete bonus (¥)** and per-event **reward (¥)** inside the Day block editor.
- **Completion feedback**: tapping **Done!** on a day block (or confirming a finished timer with one tap) celebrates the `+¥` credit and day-complete bonus.

### Phase 3: Video-Call Block & Full-Screen Finish State
- One-tap **"📞 Video call"** button right in `ElasticDayTimeline.svelte` (adds an absorbent `video_call` block with quick duration presets like 15 / 30 / 45 min, `minDuration: 0`, and starts it immediately or schedules it).
- **5-minute gentle warning**: soft amber banner + gentle visual glow when `≤ 5 min` remain.
- **Full-screen "Time to finish!" overlay** (`VideoCallOverlay.svelte`): shown when the elastic timeline indicates the video call is over. Displays elapsed/overrun time (`+N min`) and what is currently shrinking or lost, with two clear buttons: **"We finished! ✓"** (completes the block) and **"Just a little longer"** (dismisses the overlay with no hard cut-off; live overrun stays visible on the bar).

---

## 5. Rollout & Verification

- **Phase 1**: Shared elastic logic + unit tests (including acceptance test) + D1 migration `0007` + `/api/day` + API tests + `ElasticDayTimeline.svelte` → run `npm run check` & `npm test` → commit.
- **Phase 2**: Shared wallet logic + unit tests + D1 migration `0008` + `/api/wallet` + completion credits + API tests + `AllowanceWallet.svelte` → run `npm run check` & `npm test` → commit.
- **Phase 3**: Video-call quick add + 5-min warning + `VideoCallOverlay.svelte` + unit tests → run `npm run check` & `npm test` → commit.
- No deployment commands will be executed.
