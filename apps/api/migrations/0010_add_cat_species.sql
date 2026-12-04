PRAGMA defer_foreign_keys = ON;

CREATE TABLE day_blocks_new (
 id TEXT PRIMARY KEY,
 family_id TEXT NOT NULL REFERENCES families(id),
 created_by TEXT NOT NULL REFERENCES users(id),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 80),
 emoji TEXT NOT NULL CHECK(length(emoji) BETWEEN 1 AND 16),
 color TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('anchor', 'protected', 'flexible', 'absorbent')),
 kind TEXT NOT NULL DEFAULT 'activity' CHECK(kind IN ('activity', 'video_call')),
 planned_start_min INTEGER NOT NULL CHECK(planned_start_min BETWEEN 0 AND 1439),
 planned_duration_min INTEGER NOT NULL CHECK(planned_duration_min BETWEEN 0 AND 720),
 min_duration_min INTEGER NOT NULL DEFAULT 0 CHECK(min_duration_min BETWEEN 0 AND 720),
 sort_order INTEGER NOT NULL DEFAULT 0,
 active_day TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 reward_yen INTEGER NOT NULL DEFAULT 0 CHECK(reward_yen BETWEEN 0 AND 100000),
 creature_species TEXT NOT NULL DEFAULT 'capybara' CHECK(creature_species IN ('capybara', 'mochi', 'squirrel', 'chick', 'bunny', 'cat', 'seal'))
);

INSERT INTO day_blocks_new (
 id, family_id, created_by, title, emoji, color, role, kind,
 planned_start_min, planned_duration_min, min_duration_min, sort_order, active_day,
 created_at, updated_at, reward_yen, creature_species
)
SELECT
 id, family_id, created_by, title, emoji, color, role, kind,
 planned_start_min, planned_duration_min, min_duration_min, sort_order, active_day,
 created_at, updated_at, reward_yen, creature_species
FROM day_blocks;

DROP TABLE day_blocks;
ALTER TABLE day_blocks_new RENAME TO day_blocks;
CREATE INDEX day_blocks_family ON day_blocks(family_id, planned_start_min, sort_order, id);

CREATE TABLE inventory_creatures_new (
 id TEXT PRIMARY KEY,
 family_id TEXT NOT NULL REFERENCES families(id),
 species TEXT NOT NULL CHECK(species IN ('capybara', 'mochi', 'squirrel', 'chick', 'bunny', 'cat', 'seal')),
 level INTEGER NOT NULL DEFAULT 1 CHECK(level BETWEEN 1 AND 5),
 source_key TEXT,
 source_label TEXT NOT NULL DEFAULT '',
 source_day_key TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'in_inventory' CHECK(status IN ('in_inventory', 'merged', 'sold')),
 merged_into_id TEXT REFERENCES inventory_creatures_new(id),
 sold_yen INTEGER,
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);

INSERT INTO inventory_creatures_new (
 id, family_id, species, level, source_key, source_label, source_day_key,
 status, merged_into_id, sold_yen, created_by, created_at, updated_at
)
SELECT
 id, family_id, species, level, source_key, source_label, source_day_key,
 status, merged_into_id, sold_yen, created_by, created_at, updated_at
FROM inventory_creatures;

DROP TABLE inventory_creatures;
ALTER TABLE inventory_creatures_new RENAME TO inventory_creatures;
CREATE UNIQUE INDEX inventory_creatures_source ON inventory_creatures(family_id, source_key);
CREATE INDEX inventory_creatures_family_status ON inventory_creatures(family_id, status, level DESC, created_at DESC);
