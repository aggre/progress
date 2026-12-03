CREATE TABLE day_settings (
 family_id TEXT PRIMARY KEY REFERENCES families(id),
 wake_time_min INTEGER NOT NULL DEFAULT 420 CHECK(wake_time_min BETWEEN 0 AND 1380),
 bedtime_min INTEGER NOT NULL DEFAULT 1230 CHECK(bedtime_min BETWEEN 60 AND 1440),
 time_zone TEXT NOT NULL DEFAULT 'Asia/Tokyo',
 updated_at TEXT NOT NULL
);

CREATE TABLE day_blocks (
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
 updated_at TEXT NOT NULL
);

CREATE INDEX day_blocks_family ON day_blocks(family_id, planned_start_min, sort_order, id);

CREATE TABLE day_block_runs (
 family_id TEXT NOT NULL REFERENCES families(id),
 day_key TEXT NOT NULL,
 block_id TEXT NOT NULL REFERENCES day_blocks(id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('pending', 'running', 'done')),
 started_at TEXT,
 completed_at TEXT,
 actual_duration_min INTEGER,
 PRIMARY KEY (family_id, day_key, block_id)
);

CREATE INDEX day_block_runs_day ON day_block_runs(family_id, day_key);
