ALTER TABLE day_blocks ADD COLUMN reward_yen INTEGER NOT NULL DEFAULT 0 CHECK(reward_yen BETWEEN 0 AND 100000);

CREATE TABLE wallet_settings (
 family_id TEXT PRIMARY KEY REFERENCES families(id),
 day_complete_bonus_yen INTEGER NOT NULL DEFAULT 50 CHECK(day_complete_bonus_yen BETWEEN 0 AND 100000),
 goal_name TEXT NOT NULL DEFAULT '' CHECK(length(goal_name) <= 60),
 goal_emoji TEXT NOT NULL DEFAULT '🎁' CHECK(length(goal_emoji) BETWEEN 1 AND 16),
 goal_target_yen INTEGER NOT NULL DEFAULT 0 CHECK(goal_target_yen BETWEEN 0 AND 1000000),
 updated_at TEXT NOT NULL
);

CREATE TABLE wallet_transactions (
 id TEXT PRIMARY KEY,
 family_id TEXT NOT NULL REFERENCES families(id),
 kind TEXT NOT NULL CHECK(kind IN ('credit', 'bonus', 'payout')),
 amount_yen INTEGER NOT NULL CHECK(amount_yen > 0),
 label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 100),
 day_key TEXT NOT NULL,
 source_key TEXT,
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX wallet_tx_source ON wallet_transactions(family_id, source_key);
CREATE INDEX wallet_tx_family_created ON wallet_transactions(family_id, created_at DESC, id);
