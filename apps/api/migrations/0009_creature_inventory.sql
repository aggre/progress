ALTER TABLE day_blocks ADD COLUMN creature_species TEXT NOT NULL DEFAULT 'capybara' CHECK(creature_species IN ('capybara', 'mochi', 'squirrel', 'chick', 'bunny', 'seal'));

CREATE TABLE inventory_creatures (
 id TEXT PRIMARY KEY,
 family_id TEXT NOT NULL REFERENCES families(id),
 species TEXT NOT NULL CHECK(species IN ('capybara', 'mochi', 'squirrel', 'chick', 'bunny', 'seal')),
 level INTEGER NOT NULL DEFAULT 1 CHECK(level BETWEEN 1 AND 5),
 source_key TEXT,
 source_label TEXT NOT NULL DEFAULT '',
 source_day_key TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'in_inventory' CHECK(status IN ('in_inventory', 'merged', 'sold')),
 merged_into_id TEXT REFERENCES inventory_creatures(id),
 sold_yen INTEGER,
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX inventory_creatures_source ON inventory_creatures(family_id, source_key);
CREATE INDEX inventory_creatures_family_status ON inventory_creatures(family_id, status, level DESC, created_at DESC);
