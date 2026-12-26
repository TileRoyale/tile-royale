import { Pool } from "pg";
import { createHash, randomUUID } from "crypto";

// ─── Connection ────────────────────────────────────────────────────────────────
// DATABASE_URL is set as a Railway environment variable.
// If not set, the server runs without DB (stats are not persisted).

let pool: Pool | null = null;
let dbAvailable = false;
let dbError: string | null = null;
let dbUrlDetected = false;

// A failed start-up must never leave the server running without its database. Creating/altering the
// tables can deadlock with the previous container, which still serves players while a deploy
// switches over (2026-12-12: one such deadlock turned the database off until the next restart and
// every cloud save was refused). Any failure is therefore retried until it succeeds: the first
// attempts are awaited, later ones continue in the background so the HTTP server can start.
const DB_INIT_AWAITED_ATTEMPTS = 5;

export async function initDb(
  attempt: () => Promise<void> = _initDbOnce,
  ready: () => boolean = () => dbAvailable || !dbUrlDetected,
  delayMs: (n: number) => number = n => Math.min(30000, 1000 * n),
): Promise<void> {
  const wait = (n: number) => new Promise<void>(r => setTimeout(r, delayMs(n)));
  let n = 1;
  await attempt();
  while (!ready() && n < DB_INIT_AWAITED_ATTEMPTS) {
    await wait(n++);
    console.warn(`[DB] Retrying start-up, attempt ${n}`);
    await attempt();
  }
  if (ready()) return;
  void (async () => {
    while (!ready()) {
      await wait(n++);
      console.warn(`[DB] Retrying start-up in the background, attempt ${n}`);
      await attempt();
    }
  })().catch(err => console.error("[DB] Background retry stopped:", err?.message || err));
}

async function _initDbOnce(): Promise<void> {
  const url = process.env.DATABASE_URL;
  dbUrlDetected = !!url;

  console.log("[DB] DATABASE_URL detected:", dbUrlDetected ? "YES" : "NO");

  if (!url) {
    console.warn("[DB] Waiting for DATABASE_URL — add a PostgreSQL database in Railway dashboard");
    dbError = "DATABASE_URL not set";
    return;
  }

  // Log host only (never the password)
  try {
    const parsed = new URL(url);
    console.log(`[DB] Connecting to host: ${parsed.hostname}:${parsed.port || 5432}`);
  } catch {
    console.log("[DB] Connecting (URL parse failed — malformed?)");
  }

  pool = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false }, // required on Railway
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

  // CRITICAL: node-postgres emits 'error' on the Pool whenever an IDLE client in the pool loses
  // its connection in the background (a brief network blip on Railway's internal Postgres link,
  // completely unrelated to any query currently in flight). An EventEmitter 'error' with no
  // listener is fatal in Node — it crashes the entire process, bypassing every query()-level
  // try/catch in this file entirely, since those only guard queries actually awaited in request
  // handlers, never this background event. Root cause of the 2026-10-09 production outage: no
  // listener existed, so a single dropped idle connection took the whole server down for ~1 day
  // until manually noticed. This listener alone fixes it — the pool recovers the dropped
  // connection on its own; it just needs the 'error' event to not go unhandled.
  pool.on("error", (err) => {
    console.error("[DB] Pool error on idle client (recovered, not fatal):", err?.message || err);
  });

  try {
    const result = await pool.query("SELECT version()");
    dbAvailable = true;
    dbError = null;
    console.log("[DB] ✅ Connected:", result.rows[0]?.version?.split(" ").slice(0,2).join(" ") || "PostgreSQL");
    await createTables();
    await migratePlayerTags();
  } catch (err: any) {
    dbAvailable = false;
    dbError = err?.message || String(err);
    console.error("[DB] ❌ Connection failed:", dbError);
    if (err?.code)     console.error("[DB]    pg error code:", err.code);
    if (err?.table)    console.error("[DB]    table:", err.table);
    if (err?.column)   console.error("[DB]    column:", err.column);
    if (err?.position) console.error("[DB]    position:", err.position);
    if (err?.hint)     console.error("[DB]    hint:", err.hint);
    if (err?.where)    console.error("[DB]    where:", err.where);
    const failed = pool;
    pool = null;
    failed?.end().catch(() => {});
  }
}

export function isDbAvailable(): boolean {
  return dbAvailable;
}

export function getDbStatus(): { available: boolean; urlDetected: boolean; error: string | null } {
  return { available: dbAvailable, urlDetected: dbUrlDetected, error: dbError };
}

// Safe query wrapper — returns null if DB unavailable rather than throwing
export async function query(sql: string, params?: any[]): Promise<any[] | null> {
  if (!pool || !dbAvailable) return null;
  try {
    const result = await pool.query(sql, params);
    return result.rows;
  } catch (err) {
    console.error("[DB] Query error:", err);
    return null;
  }
}

// ─── Schema ────────────────────────────────────────────────────────────────────

async function createTables(): Promise<void> {
  await pool!.query(`
    CREATE TABLE IF NOT EXISTS players (
      id            BIGSERIAL    PRIMARY KEY,
      player_id     UUID         UNIQUE NOT NULL,
      player_name   TEXT         NOT NULL,
      avatar        TEXT         NOT NULL DEFAULT '🔥',
      created_at    TIMESTAMPTZ  DEFAULT now(),
      last_seen_at  TIMESTAMPTZ  DEFAULT now(),
      mmr           REAL         DEFAULT 1000,
      peak_mmr      REAL         DEFAULT 1000
    );

    CREATE TABLE IF NOT EXISTS game_results (
      id               BIGSERIAL    PRIMARY KEY,
      player_id        UUID         NOT NULL REFERENCES players(player_id),
      placement        INTEGER      NOT NULL,
      total_players    INTEGER      NOT NULL,
      mode             TEXT         NOT NULL DEFAULT 'rush',
      played_at        TIMESTAMPTZ  DEFAULT now(),
      tiles_tapped     INTEGER      DEFAULT 0,
      avg_reaction_ms  INTEGER      DEFAULT 0,
      best_reaction_ms INTEGER      DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_game_results_player_id     ON game_results(player_id);
    CREATE INDEX IF NOT EXISTS idx_game_results_played_at     ON game_results(played_at);
    CREATE INDEX IF NOT EXISTS idx_game_results_player_played ON game_results(player_id, played_at);

    -- Idempotent: add new columns to existing tables if they were created without them
    ALTER TABLE game_results ADD COLUMN IF NOT EXISTS tiles_tapped     INTEGER DEFAULT 0;
    ALTER TABLE game_results ADD COLUMN IF NOT EXISTS avg_reaction_ms  INTEGER DEFAULT 0;
    ALTER TABLE game_results ADD COLUMN IF NOT EXISTS best_reaction_ms INTEGER DEFAULT 0;
    ALTER TABLE game_results ADD COLUMN IF NOT EXISTS is_bot_match     BOOLEAN DEFAULT false;

    -- Player tag: permanent 4-digit identifier (1000–9999), unique per player
    ALTER TABLE players ADD COLUMN IF NOT EXISTS player_tag INTEGER;

    -- Trophy Road + Achievement summary (synced from client, used in public profiles)
    ALTER TABLE players ADD COLUMN IF NOT EXISTS trophy_points          INTEGER  DEFAULT 0;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS achievement_count      INTEGER  DEFAULT 0;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS achievement_total      INTEGER  DEFAULT 108;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS unlocked_achievements  TEXT[]   DEFAULT '{}';

    -- Diamond balance (synced from client for percentile ranking)
    ALTER TABLE players ADD COLUMN IF NOT EXISTS diamonds INTEGER DEFAULT 0;

    -- News & Announcements feed
    CREATE TABLE IF NOT EXISTS news_posts (
      id          BIGSERIAL    PRIMARY KEY,
      title       TEXT         NOT NULL,
      body        TEXT         NOT NULL,
      type        TEXT         NOT NULL DEFAULT 'news',
      image_url   TEXT,
      created_at  TIMESTAMPTZ  DEFAULT now(),
      expires_at  TIMESTAMPTZ,
      pinned      BOOLEAN      DEFAULT false
    );

    -- Friends: bi-directional friend requests with status tracking
    CREATE TABLE IF NOT EXISTS friends (
      id                   BIGSERIAL PRIMARY KEY,
      requester_player_id  UUID NOT NULL REFERENCES players(player_id),
      target_player_id     UUID NOT NULL REFERENCES players(player_id),
      status               TEXT NOT NULL DEFAULT 'pending',
      created_at           TIMESTAMPTZ DEFAULT now()
    );

    -- Player Inbox: personal notifications (rewards, friend accepts, admin messages)
    CREATE TABLE IF NOT EXISTS player_notifications (
      id            BIGSERIAL    PRIMARY KEY,
      player_id     TEXT         NOT NULL,
      title         TEXT         NOT NULL,
      body          TEXT         NOT NULL,
      type          TEXT         NOT NULL DEFAULT 'message',
      reward_type   TEXT,
      reward_amount INTEGER,
      read_at       TIMESTAMPTZ,
      claimed_at    TIMESTAMPTZ,
      created_at    TIMESTAMPTZ  DEFAULT now()
    );

    -- Cloud Save: one row per player, UPSERT on every save
    CREATE TABLE IF NOT EXISTS player_save_data (
      player_id    UUID         PRIMARY KEY,
      save_json    TEXT         NOT NULL,
      save_version INTEGER      NOT NULL DEFAULT 1,
      updated_at   TIMESTAMPTZ  DEFAULT now()
    );
    ALTER TABLE player_save_data ADD COLUMN IF NOT EXISTS save_version INTEGER NOT NULL DEFAULT 1;

    -- Patient Angler save data (keyed by Firebase UID)
    CREATE TABLE IF NOT EXISTS pa_save_data (
      uid          TEXT         PRIMARY KEY,
      save_json    TEXT         NOT NULL,
      revision     INTEGER      NOT NULL DEFAULT 1,
      updated_at   TIMESTAMPTZ  DEFAULT now()
    );
    -- Multi-device conflict protection (owner request, 2026-10-30): monotonically increasing
    -- per-player revision counter. Every accepted /pa/save bumps it; a client's /pa/save is only
    -- accepted when its expectedRevision matches the current value (see savePASaveConditional()),
    -- so a stale device that missed another device's newer save gets HTTP 409 instead of silently
    -- overwriting it. Existing rows predating this column default to 1, which is safe: the first
    -- save attempt from any already-signed-in device will have fetched (and cached) the real
    -- current revision via /pa/load or /pa/save-revision before ever attempting a conditional save.
    ALTER TABLE pa_save_data ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;

    -- Open Seas Mythics: a real-time exponential timer plus authoritative copies.
    CREATE TABLE IF NOT EXISTS pa_mythic_state (
      uid TEXT PRIMARY KEY,
      fortune_level INTEGER NOT NULL DEFAULT 0,
      hazard_progress DOUBLE PRECISION NOT NULL DEFAULT 0,
      hazard_target DOUBLE PRECISION NOT NULL,
      last_eval_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      pending BOOLEAN NOT NULL DEFAULT false,
      pending_zone TEXT,
      cooldown_until TIMESTAMPTZ,
      active_zones_json TEXT NOT NULL DEFAULT '[]',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE pa_mythic_state ADD COLUMN IF NOT EXISTS pending_zone TEXT;
    ALTER TABLE pa_mythic_state ADD COLUMN IF NOT EXISTS cooldown_until TIMESTAMPTZ;
    ALTER TABLE pa_mythic_state ADD COLUMN IF NOT EXISTS active_zones_json TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE pa_mythic_state ADD COLUMN IF NOT EXISTS fortune_high_water INTEGER;
    -- Cthulhu Corruption: Corrupted Mythics. Own clock that runs only during eligible Corruption
    -- Patch time; found items share pa_mythic_items (ranks, item stats and the sell endpoint).
    CREATE TABLE IF NOT EXISTS pa_cc_mythic_state (
      uid TEXT PRIMARY KEY,
      hazard_progress DOUBLE PRECISION NOT NULL DEFAULT 0,
      hazard_target DOUBLE PRECISION NOT NULL,
      last_eval_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      pending BOOLEAN NOT NULL DEFAULT false,
      pending_zone TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    -- Route configuration confirmed at last_eval_at (audit 2026-12-06): eligible time counts only where
    -- the previous and the current configuration both catch in the Patch zone. NULL = not known yet.
    ALTER TABLE pa_cc_mythic_state ADD COLUMN IF NOT EXISTS route_cfg TEXT;
    CREATE TABLE IF NOT EXISTS pa_mythic_items (
      uid TEXT NOT NULL,
      item_id TEXT NOT NULL,
      caught INTEGER NOT NULL DEFAULT 0,
      available INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (uid, item_id)
    );
    -- Used by the "N players have ever found this" stat on the catch popup — one row per
    -- player per item, so COUNT(*) WHERE item_id=$1 is exactly the global discoverer count.
    CREATE INDEX IF NOT EXISTS idx_pa_mythic_items_item_id ON pa_mythic_items(item_id);
    -- Player request (Rakados, 2026-11-13): "what place was I when I caught it". The first catch
    -- time per player per item is kept here (never updated by duplicates or sells); the player's
    -- worldwide place is the number of earlier first catches + 1. Rows from before this column
    -- get their last update time as the best available estimate.
    ALTER TABLE pa_mythic_items ADD COLUMN IF NOT EXISTS first_caught_at TIMESTAMPTZ;
    UPDATE pa_mythic_items SET first_caught_at = updated_at WHERE first_caught_at IS NULL;
    ALTER TABLE pa_mythic_items ALTER COLUMN first_caught_at SET DEFAULT now();

    -- Rolling backup of the last 3 saves per player (auto-purged beyond 3)
    CREATE TABLE IF NOT EXISTS pa_save_history (
      id           SERIAL       PRIMARY KEY,
      uid          TEXT         NOT NULL,
      save_json    TEXT         NOT NULL,
      saved_at     TIMESTAMPTZ  DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS pa_save_history_uid_idx ON pa_save_history (uid, saved_at DESC);

    -- Admin corrections: one-time field overrides applied on next cloud save load, then deleted.
    CREATE TABLE IF NOT EXISTS pa_corrections (
      uid              TEXT         PRIMARY KEY,
      corrections_json TEXT         NOT NULL,
      created_at       TIMESTAMPTZ  DEFAULT now()
    );

    -- Angler's Canvas Bobber short share codes (2026-11-18): AT MOST ONE published design per
    -- player. Publishing a different design overwrites the player's row with a new share_code, so
    -- old codes stop working and rows never accumulate (see src/paCanvasBobber.ts).
    CREATE TABLE IF NOT EXISTS pa_canvas_bobbers (
      owner_uid    TEXT         PRIMARY KEY,
      share_code   TEXT         UNIQUE NOT NULL,
      design_data  TEXT         NOT NULL,
      design_hash  TEXT         NOT NULL,
      updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    );

    -- Patient Angler redeem code uses: one row per (code, uid) pair
    CREATE TABLE IF NOT EXISTS pa_codes_used (
      code        TEXT         NOT NULL,
      uid         TEXT         NOT NULL,
      redeemed_at TIMESTAMPTZ  DEFAULT now(),
      PRIMARY KEY (code, uid)
    );

    -- Patient Angler referral codes: one unique 6-char code per player
    CREATE TABLE IF NOT EXISTS pa_referral_codes (
      uid   TEXT PRIMARY KEY,
      code  TEXT UNIQUE NOT NULL
    );

    -- Patient Angler referral uses: one row per player who claimed a referral reward
    CREATE TABLE IF NOT EXISTS pa_referral_uses (
      uid          TEXT PRIMARY KEY,
      referrer_uid TEXT NOT NULL,
      code         TEXT NOT NULL,
      used_at      TIMESTAMPTZ DEFAULT now()
    );

    -- Migration: if pa_purchase_receipts was created with wrong column name, drop it so
    -- the CREATE TABLE below rebuilds it correctly. Table should be empty since all
    -- IAP verifications fail when the DB is unavailable due to this schema mismatch.
    DO $migration$
    BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema='public' AND table_name='pa_purchase_receipts')
         AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                         WHERE table_schema='public' AND table_name='pa_purchase_receipts'
                         AND column_name='player_id') THEN
        DROP TABLE pa_purchase_receipts;
      END IF;
    END $migration$;

    -- Patient Angler IAP receipts — separate from TR purchase_receipts because
    -- PA uses Firebase UIDs (TEXT), not UUID player IDs.
    CREATE TABLE IF NOT EXISTS pa_purchase_receipts (
      id             SERIAL       PRIMARY KEY,
      player_id      TEXT         NOT NULL,
      product_id     TEXT         NOT NULL,
      purchase_token TEXT         NOT NULL UNIQUE,
      order_id       TEXT         NOT NULL DEFAULT '',
      granted_json   TEXT         NOT NULL,
      purchased_at   TIMESTAMPTZ  DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS pa_purchase_receipts_player_idx ON pa_purchase_receipts (player_id);

    -- Voided PA purchases: tracks tokens whose grants have been reversed (prevents double-reversal)
    CREATE TABLE IF NOT EXISTS pa_voided_purchases (
      purchase_token TEXT        PRIMARY KEY,
      player_id      TEXT        NOT NULL DEFAULT '',
      product_id     TEXT        NOT NULL DEFAULT '',
      voided_at      TIMESTAMPTZ NOT NULL,
      processed_at   TIMESTAMPTZ DEFAULT now()
    );

    -- Push tokens: one row per FCM token (UNIQUE on token, indexed by player)
    CREATE TABLE IF NOT EXISTS push_tokens (
      id          SERIAL       PRIMARY KEY,
      player_id   UUID         NOT NULL,
      token       TEXT         NOT NULL,
      platform    TEXT         NOT NULL DEFAULT 'android',
      created_at  TIMESTAMPTZ  DEFAULT now(),
      updated_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- Promo code redemptions: one row per (code, player) pair
    CREATE TABLE IF NOT EXISTS promo_redemptions (
      id          SERIAL       PRIMARY KEY,
      code        TEXT         NOT NULL,
      player_id   UUID         NOT NULL,
      redeemed_at TIMESTAMPTZ  DEFAULT now()
    );

    -- Economy integrity: server-side diamond ceiling per player
    -- NULL = not yet bootstrapped (first save through validation system sets it)
    ALTER TABLE players ADD COLUMN IF NOT EXISTS trusted_diamonds INTEGER;

    -- KOTH daily reward claims: one per player per UTC day (server-side anti-replay)
    CREATE TABLE IF NOT EXISTS koth_daily_claims (
      id          BIGSERIAL    PRIMARY KEY,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      claim_date  DATE         NOT NULL,
      tier        TEXT         NOT NULL,
      diamonds    INTEGER      NOT NULL,
      claimed_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- KOTH weekly prize claims: one per player per week start date (server-side anti-replay)
    CREATE TABLE IF NOT EXISTS koth_prize_claims (
      id          BIGSERIAL    PRIMARY KEY,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      week_start  DATE         NOT NULL,
      rank        INTEGER      NOT NULL,
      prize       INTEGER      NOT NULL DEFAULT 0,
      claimed_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- Ring grants: one row per ring issued from the wheel.
    -- status: 'held' | 'in_trade' | 'traded'
    CREATE TABLE IF NOT EXISTS ring_grants (
      grant_id    TEXT         PRIMARY KEY,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      ring_id     TEXT         NOT NULL,
      rarity_id   TEXT         NOT NULL,
      spin_type   TEXT         NOT NULL DEFAULT 'free',
      status      TEXT         NOT NULL DEFAULT 'held',
      granted_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- Ring trades: active trade codes linking grants to potential claimers.
    -- status: 'active' | 'completed' | 'cancelled'
    CREATE TABLE IF NOT EXISTS ring_trades (
      trade_code  TEXT         PRIMARY KEY,
      grant_id    TEXT         NOT NULL REFERENCES ring_grants(grant_id),
      seller_id   UUID         NOT NULL REFERENCES players(player_id),
      ring_id     TEXT         NOT NULL,
      status      TEXT         NOT NULL DEFAULT 'active',
      created_at  TIMESTAMPTZ  DEFAULT now(),
      expires_at  TIMESTAMPTZ  DEFAULT (now() + interval '4 hours')
    );

    -- Practice mode scores: one row per player, UPSERT keeps personal bests only.
    CREATE TABLE IF NOT EXISTS practice_scores (
      player_id        UUID         PRIMARY KEY REFERENCES players(player_id),
      player_name      TEXT         NOT NULL,
      avatar           TEXT         NOT NULL DEFAULT '🔥',
      best_taps_30s    INTEGER      DEFAULT 0,
      best_reaction_ms INTEGER      DEFAULT 0,
      updated_at       TIMESTAMPTZ  DEFAULT now()
    );

    -- IAP purchase receipts: one row per purchase token (UNIQUE prevents double-delivery)
    -- granted_json stores the reward payload so restore can re-deliver the exact same items.
    CREATE TABLE IF NOT EXISTS purchase_receipts (
      id             BIGSERIAL    PRIMARY KEY,
      player_id      UUID         NOT NULL,
      product_id     TEXT         NOT NULL,
      purchase_token TEXT         UNIQUE NOT NULL,
      order_id       TEXT,
      granted_json   TEXT,
      verified_at    TIMESTAMPTZ  DEFAULT now()
    );

    -- Solo mode scores: personal best, one row per player (UPSERT on submit)
    CREATE TABLE IF NOT EXISTS solo_scores (
      player_id        UUID         PRIMARY KEY REFERENCES players(player_id),
      player_name      TEXT         NOT NULL,
      avatar           TEXT         NOT NULL DEFAULT '🔥',
      total_stars      INTEGER      NOT NULL DEFAULT 0,
      levels_completed INTEGER      NOT NULL DEFAULT 0,
      perfect_levels   INTEGER      NOT NULL DEFAULT 0,
      score            INTEGER      NOT NULL DEFAULT 0,
      updated_at       TIMESTAMPTZ  DEFAULT now()
    );

    -- Gauntlet MMR: one row per player, updated after each match
    CREATE TABLE IF NOT EXISTS gauntlet_mmr (
      player_id   UUID         PRIMARY KEY REFERENCES players(player_id),
      player_name TEXT         NOT NULL DEFAULT '',
      avatar      TEXT         NOT NULL DEFAULT '🔥',
      mmr         INTEGER      NOT NULL DEFAULT 0,
      peak_mmr    INTEGER      NOT NULL DEFAULT 0,
      total_games INTEGER      NOT NULL DEFAULT 0,
      total_wins  INTEGER      NOT NULL DEFAULT 0,
      updated_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- Gauntlet results: one row per player per session
    CREATE TABLE IF NOT EXISTS gauntlet_results (
      id          BIGSERIAL    PRIMARY KEY,
      session_id  TEXT         NOT NULL,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      placement   INTEGER      NOT NULL,
      score       INTEGER      NOT NULL DEFAULT 0,
      taps        INTEGER      NOT NULL DEFAULT 0,
      mmr_before  INTEGER      NOT NULL DEFAULT 0,
      mmr_delta   INTEGER      NOT NULL DEFAULT 0,
      played_at   TIMESTAMPTZ  DEFAULT now()
    );

    -- Daily login claims: one per player per calendar date (prevents re-claiming after localStorage wipe)
    CREATE TABLE IF NOT EXISTS daily_login_claims (
      id          BIGSERIAL    PRIMARY KEY,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      claim_date  DATE         NOT NULL,
      day_num     INTEGER      NOT NULL,
      claimed_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- Mission reward claims: one per player per (mission_id, period_key)
    CREATE TABLE IF NOT EXISTS mission_claims (
      id          BIGSERIAL    PRIMARY KEY,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      mission_id  TEXT         NOT NULL,
      period_key  TEXT         NOT NULL,
      claimed_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- Mode reward claims: one per player per (mode, period, period_key)
    CREATE TABLE IF NOT EXISTS mode_reward_claims (
      id          BIGSERIAL    PRIMARY KEY,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      mode        TEXT         NOT NULL,
      period      TEXT         NOT NULL,
      period_key  TEXT         NOT NULL,
      tier        TEXT         NOT NULL,
      tickets     INTEGER      NOT NULL DEFAULT 0,
      claimed_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- Gauntlet weekly prize claims: one per player per ISO week-start (Monday)
    CREATE TABLE IF NOT EXISTS gauntlet_weekly_claims (
      id          BIGSERIAL    PRIMARY KEY,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      week_start  DATE         NOT NULL,
      rank        INTEGER      NOT NULL,
      total       INTEGER      NOT NULL,
      spins       INTEGER      NOT NULL DEFAULT 0,
      diamonds    INTEGER      NOT NULL DEFAULT 0,
      claimed_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- Trophy Road milestone claims: one per player per milestone threshold
    CREATE TABLE IF NOT EXISTS trophy_milestone_claims (
      id            BIGSERIAL    PRIMARY KEY,
      player_id     UUID         NOT NULL REFERENCES players(player_id),
      milestone_pts INTEGER      NOT NULL,
      claimed_at    TIMESTAMPTZ  DEFAULT now()
    );

    -- Achievement unlocks (server-side idempotency — prevents re-unlock after save wipe)
    CREATE TABLE IF NOT EXISTS achievement_unlocks (
      id             BIGSERIAL    PRIMARY KEY,
      player_id      UUID         NOT NULL REFERENCES players(player_id),
      achievement_id TEXT         NOT NULL,
      unlocked_at    TIMESTAMPTZ  DEFAULT now()
    );

    -- Ad reward claims (1-hour server-enforced cooldown)
    CREATE TABLE IF NOT EXISTS ad_reward_claims (
      id           BIGSERIAL    PRIMARY KEY,
      player_id    UUID         NOT NULL REFERENCES players(player_id),
      reward_type  TEXT         NOT NULL DEFAULT 'tickets',
      claimed_at   TIMESTAMPTZ  DEFAULT now()
    );

    -- Offline reward claims: one per player per UTC calendar day
    CREATE TABLE IF NOT EXISTS offline_reward_claims (
      id           BIGSERIAL    PRIMARY KEY,
      player_id    UUID         NOT NULL REFERENCES players(player_id),
      claim_date   DATE         NOT NULL,
      amount       INTEGER      NOT NULL DEFAULT 0,
      claimed_at   TIMESTAMPTZ  DEFAULT now()
    );

    -- Daily Challenge claims: one per player per calendar date
    CREATE TABLE IF NOT EXISTS dc_claims (
      id             BIGSERIAL    PRIMARY KEY,
      player_id      UUID         NOT NULL REFERENCES players(player_id),
      challenge_date DATE         NOT NULL,
      challenge_id   TEXT         NOT NULL,
      claimed_at     TIMESTAMPTZ  DEFAULT now()
    );

    -- Anti-cheat reports: client-submitted suspicious-behaviour flags
    CREATE TABLE IF NOT EXISTS suspicious_reports (
      id          BIGSERIAL    PRIMARY KEY,
      player_id   UUID         NOT NULL,
      reason      TEXT         NOT NULL,
      reported_at TIMESTAMPTZ  DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_suspicious_reports_player ON suspicious_reports(player_id);

    -- Diamond spend audit log
    CREATE TABLE IF NOT EXISTS diamond_spends (
      id         BIGSERIAL    PRIMARY KEY,
      player_id  UUID         NOT NULL REFERENCES players(player_id),
      item_id    TEXT         NOT NULL,
      amount     INTEGER      NOT NULL,
      spent_at   TIMESTAMPTZ  DEFAULT now()
    );

    -- Surprise bonus grants: one per player per UTC calendar day
    CREATE TABLE IF NOT EXISTS surprise_grants (
      id           BIGSERIAL    PRIMARY KEY,
      player_id    UUID         NOT NULL REFERENCES players(player_id),
      grant_date   DATE         NOT NULL,
      granted_at   TIMESTAMPTZ  DEFAULT now()
    );

    -- Ticket events: audit log of every ticket spend (source = 'match') and earn
    CREATE TABLE IF NOT EXISTS ticket_events (
      id          BIGSERIAL    PRIMARY KEY,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      delta       INTEGER      NOT NULL,
      source      TEXT         NOT NULL,
      balance     INTEGER,
      created_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- KOTH fastest-clicker claims: one per player per claim_date per type ('daily'|'weekly')
    CREATE TABLE IF NOT EXISTS koth_fastest_claims (
      id          BIGSERIAL    PRIMARY KEY,
      player_id   UUID         NOT NULL REFERENCES players(player_id),
      claim_date  DATE         NOT NULL,
      claim_type  TEXT         NOT NULL,
      reaction_ms INTEGER      NOT NULL DEFAULT 0,
      diamonds    INTEGER      NOT NULL DEFAULT 0,
      claimed_at  TIMESTAMPTZ  DEFAULT now()
    );

    -- Solo milestone claims: one per player per milestone star threshold
    CREATE TABLE IF NOT EXISTS solo_milestone_claims (
      id           BIGSERIAL    PRIMARY KEY,
      player_id    UUID         NOT NULL REFERENCES players(player_id),
      milestone_pts INTEGER     NOT NULL,
      gems         INTEGER      NOT NULL DEFAULT 0,
      claimed_at   TIMESTAMPTZ  DEFAULT now()
    );

    -- Daily challenge swap records: one swap allowed per player per calendar date
    CREATE TABLE IF NOT EXISTS dc_swap_records (
      id           BIGSERIAL    PRIMARY KEY,
      player_id    UUID         NOT NULL REFERENCES players(player_id),
      swap_date    DATE         NOT NULL,
      swapped_at   TIMESTAMPTZ  DEFAULT now()
    );

    -- Level-up reward claims: one per player per level (prevents re-claiming after save wipe)
    CREATE TABLE IF NOT EXISTS level_up_claims (
      id         BIGSERIAL    PRIMARY KEY,
      player_id  UUID         NOT NULL REFERENCES players(player_id),
      level      INTEGER      NOT NULL,
      claimed_at TIMESTAMPTZ  DEFAULT now()
    );

    -- Solo level completion rewards: one per player per level number
    CREATE TABLE IF NOT EXISTS solo_level_claims (
      id         BIGSERIAL    PRIMARY KEY,
      player_id  UUID         NOT NULL REFERENCES players(player_id),
      level_num  INTEGER      NOT NULL,
      gem_reward INTEGER      NOT NULL DEFAULT 0,
      claimed_at TIMESTAMPTZ  DEFAULT now()
    );

    -- Patient Angler remote config: single-row key/value store
    CREATE TABLE IF NOT EXISTS pa_remote_config (
      key        TEXT         PRIMARY KEY,
      value      JSONB        NOT NULL,
      updated_at TIMESTAMPTZ  DEFAULT now()
    );

    -- Community Event: per-player contributions (one row per player per event)
    CREATE TABLE IF NOT EXISTS pa_community_contributions (
      player_id    TEXT         NOT NULL,
      event_id     TEXT         NOT NULL,
      contribution BIGINT       NOT NULL DEFAULT 0,
      display_name TEXT,
      last_updated TIMESTAMPTZ  DEFAULT now(),
      PRIMARY KEY (player_id, event_id)
    );

    -- Community Event: claimed milestone rewards (one row per player+event+milestone)
    CREATE TABLE IF NOT EXISTS pa_community_claims (
      player_id    TEXT         NOT NULL,
      event_id     TEXT         NOT NULL,
      milestone_pct INT         NOT NULL,
      claimed_at   TIMESTAMPTZ  DEFAULT now(),
      PRIMARY KEY (player_id, event_id, milestone_pct)
    );
    CREATE TABLE IF NOT EXISTS pa_community_lb_claims (
      player_id    TEXT         NOT NULL,
      event_id     TEXT         NOT NULL,
      tier_key     TEXT,
      claimed_at   TIMESTAMPTZ  DEFAULT now(),
      PRIMARY KEY (player_id, event_id)
    );
    -- Immutable event config archive — written once at event scheduling, never mutated
    CREATE TABLE IF NOT EXISTS pa_ce_event_archive (
      event_id     TEXT         PRIMARY KEY,
      config_json  JSONB        NOT NULL,
      archived_at  TIMESTAMPTZ  DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS ei_leaderboard (
      uid          TEXT         NOT NULL,
      event_id     TEXT         NOT NULL,
      display_name TEXT         NOT NULL DEFAULT '',
      catch_rate   REAL         NOT NULL DEFAULT 0,
      updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
      PRIMARY KEY (uid, event_id)
    );
    CREATE TABLE IF NOT EXISTS ei_lb_claims (
      uid        TEXT         NOT NULL,
      event_id   TEXT         NOT NULL,
      tokens     INT          NOT NULL DEFAULT 0,
      claimed_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
      PRIMARY KEY (uid, event_id)
    );
    -- Event Island save per player and event (owner 2026-12-07: island progress did not follow the
    -- player to another device). Kept apart from pa_save_data so it can never touch the main save.
    CREATE TABLE IF NOT EXISTS pa_ei_saves (
      uid        TEXT         NOT NULL,
      event_id   TEXT         NOT NULL,
      save_json  TEXT         NOT NULL,
      revision   INT          NOT NULL DEFAULT 1,
      updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
      PRIMARY KEY (uid, event_id)
    );

    -- ACI: global CE goal completion (set once when the ACI Community Event hits 100%)
    CREATE TABLE IF NOT EXISTS aci_goal (
      event_id  TEXT         PRIMARY KEY,
      set_at    TIMESTAMPTZ  DEFAULT now()
    );

    -- ACI: 24-hour leaderboard competitions (one active at a time)
    CREATE TABLE IF NOT EXISTS aci_competitions (
      comp_id           TEXT         PRIMARY KEY,
      name_index        INT          NOT NULL,
      name_pool_version TEXT         NOT NULL DEFAULT 'v0_1_14',
      starts_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
      ends_at           TIMESTAMPTZ  NOT NULL,
      prev_comp_id      TEXT
    );

    -- ACI: cast tokens — one active per player enforced by partial unique index below
    CREATE TABLE IF NOT EXISTS aci_cast_tokens (
      token         TEXT         PRIMARY KEY,
      uid           TEXT         NOT NULL,
      comp_id       TEXT         NOT NULL,
      used          BOOLEAN      NOT NULL DEFAULT false,
      bite_ready_at TIMESTAMPTZ,
      result_json   TEXT,
      created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
    );

    -- ACI: per-player personal best per competition (UPSERT keeps highest score_rank)
    CREATE TABLE IF NOT EXISTS aci_results (
      comp_id      TEXT         NOT NULL,
      uid          TEXT         NOT NULL,
      display_name TEXT         NOT NULL DEFAULT 'Anonymous Angler',
      score_rank   BIGINT       NOT NULL DEFAULT 0,
      fish_id      TEXT         NOT NULL DEFAULT '',
      result_json  TEXT         NOT NULL DEFAULT '{}',
      recorded_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
      PRIMARY KEY (comp_id, uid)
    );

    -- ACI: end-of-competition reward claims (one per player per competition)
    CREATE TABLE IF NOT EXISTS aci_reward_claims (
      comp_id    TEXT         NOT NULL,
      uid        TEXT         NOT NULL,
      bracket    TEXT         NOT NULL DEFAULT '',
      diamonds   INT          NOT NULL DEFAULT 0,
      tokens     INT          NOT NULL DEFAULT 0,
      claimed_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
      PRIMARY KEY (comp_id, uid)
    );
    -- 2026-11-02: how the reward was delivered. 'corrections' = old clients (pa_corrections, which a
    -- /pa/load peek can drop); 'direct' = new clients get the amounts in the claim response and apply
    -- them to their own save, then ack. Only 'direct' claims are ever re-sent to a client, so a reward
    -- an old client already received through corrections can never be paid a second time.
    ALTER TABLE aci_reward_claims ADD COLUMN IF NOT EXISTS delivery TEXT NOT NULL DEFAULT 'corrections';
    ALTER TABLE aci_reward_claims ADD COLUMN IF NOT EXISTS acked_at TIMESTAMPTZ;

    -- ACI: permanent trophy room — one row per competition where the player placed top1/top3/top5,
    -- written when they claim that competition's reward. Not retroactive: only competitions claimed
    -- after this table existed get a trophy. name_index/fish_id are denormalized copies (not FKs) so a
    -- trophy still displays correctly even if the source competition row is later purged.
    CREATE TABLE IF NOT EXISTS aci_trophies (
      id                     SERIAL       PRIMARY KEY,
      uid                    TEXT         NOT NULL,
      comp_id                TEXT         NOT NULL,
      name_index             INT          NOT NULL DEFAULT 0,
      bracket                TEXT         NOT NULL,   -- 'top1' | 'top3' | 'top5'
      rank                   INT          NOT NULL,
      total_participants     INT          NOT NULL,
      fish_id                TEXT         NOT NULL DEFAULT '',
      fish_size_q            INT          NOT NULL DEFAULT 0,   -- 1..3000, scaled by fish_max_display_size for mm
      fish_max_display_size  INT          NOT NULL DEFAULT 3000,
      fish_weight_mg         BIGINT       NOT NULL DEFAULT 0,
      score                  TEXT         NOT NULL DEFAULT '0', -- scoreRank (BigInt-safe string) — the value the rank was decided by
      awarded_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
      UNIQUE (uid, comp_id)
    );
    CREATE INDEX IF NOT EXISTS idx_aci_trophies_uid ON aci_trophies(uid, awarded_at DESC);

    -- ACI winner rotation: after three consecutive top-1% finishes, the immediately following
    -- competition is exhibition-only for that player. Rows are materialized from final results so
    -- claim timing cannot bypass the cooldown, while original competition results remain intact.
    CREATE TABLE IF NOT EXISTS aci_winner_cooldowns (
      uid         TEXT        NOT NULL,
      comp_id     TEXT        NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (uid, comp_id)
    );
    CREATE INDEX IF NOT EXISTS idx_aci_winner_cooldowns_comp ON aci_winner_cooldowns(comp_id);

    -- ACI: per-player cast total per competition, reported by the client (casts are rolled locally, so the
    -- server never sees them individually). Used for the "at least 25 casts" participation reward.
    CREATE TABLE IF NOT EXISTS aci_cast_counts (
      comp_id     TEXT         NOT NULL,
      uid         TEXT         NOT NULL,
      casts       INT          NOT NULL DEFAULT 0,
      updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
      PRIMARY KEY (comp_id, uid)
    );

    -- ACI: "Message in a Bottle" — one row per bottle a player opened (bottle_id is generated by the client
    -- when the bottle is found; the primary key makes an open idempotent and non-repeatable)
    CREATE TABLE IF NOT EXISTS aci_bottles (
      bottle_id  TEXT         PRIMARY KEY,
      uid        TEXT         NOT NULL,
      code       TEXT         NOT NULL,
      opened_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
    );

    -- ACI: single-use gift codes created by opening a bottle. The row is DELETED when the code is redeemed.
    CREATE TABLE IF NOT EXISTS pa_bottle_codes (
      code        TEXT         PRIMARY KEY,
      bottle_id   TEXT         NOT NULL,
      created_by  TEXT         NOT NULL,
      created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
    );

    -- Message in a Bottle: who originally FOUND each bottle (recorded the moment it drops, both
    -- ACI and ordinary manual fishing) — separate from aci_bottles.uid (whoever requested the open)
    -- and from redeemed_by_uid (whoever actually used the resulting code, possibly a gifted player).
    -- Lets a later feature compare finder vs. redeemer to see whether codes get given away.
    CREATE TABLE IF NOT EXISTS pa_bottle_finds (
      bottle_id  TEXT         PRIMARY KEY,
      uid        TEXT         NOT NULL,
      comp_id    TEXT,
      found_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
    );

    -- ACI monthly grand prize (2026-11-02). A month is finalized exactly once after it ends: its top 5
    -- are frozen here, so the result never shifts afterwards (late cooldown materialization, a changed
    -- player name or the same-day-only auto-clicker flag can no longer move it).
    CREATE TABLE IF NOT EXISTS aci_monthly_finalized (
      month_key     TEXT         PRIMARY KEY,   -- 'YYYY-MM' (UTC)
      finalized_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
    );
    -- One row per monthly winner = one diamond grant. Two-phase delivery like the Community Event
    -- leaderboard grants: the client applies the diamonds to its save, then acks; an unacked grant is
    -- simply returned again, and the client's own applied-grant list prevents paying it twice.
    CREATE TABLE IF NOT EXISTS aci_monthly_winners (
      grant_id      TEXT         PRIMARY KEY,
      month_key     TEXT         NOT NULL,
      uid           TEXT         NOT NULL,
      rank          INT          NOT NULL,
      display_name  TEXT         NOT NULL DEFAULT 'Anonymous Angler',
      points        INT          NOT NULL,
      days_counted  INT          NOT NULL,
      diamonds      INT          NOT NULL,
      created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
      ack_at        TIMESTAMPTZ,
      UNIQUE (month_key, uid),
      UNIQUE (month_key, rank)
    );
    CREATE INDEX IF NOT EXISTS idx_aci_monthly_winners_uid ON aci_monthly_winners(uid);

    -- Per-player anti-cheat drop cooldown overrides (admin-set, targets a single flagged
    -- account without affecting anyone else). Each *_cooldown_hours column, when set and > 0,
    -- means that uid must wait that many hours since their last drop of that item before the
    -- next one can roll at all — on top of (not instead of) the normal global rules. NULL/0/no
    -- row = no override, completely normal behavior (the default for every player).
    CREATE TABLE IF NOT EXISTS pa_player_drop_overrides (
      uid                    TEXT         PRIMARY KEY,
      geode_cooldown_hours   REAL,
      trophy_cooldown_hours  REAL,
      bottle_cooldown_hours  REAL,
      updated_at             TIMESTAMPTZ  NOT NULL DEFAULT now()
    );
    -- autoclicker_threshold: per-player override of AUTOCLICKER_TAPS_PER_24H_THRESHOLD (50000
    -- by default). NULL = no override, uses the global default. Set LOWER than the default to
    -- watch one specific account more closely (re-flags it sooner); set higher to relax it for a
    -- known-legitimate fast clicker. See isAutoClickerToday() in paAnalytics.ts.
    ALTER TABLE pa_player_drop_overrides ADD COLUMN IF NOT EXISTS autoclicker_threshold INTEGER;

    -- Temporary diagnostic log for the Depthlight Core "got it without Abyss Descent unlocked"
    -- investigation (2026-10-23): client reports every real Depthlight Core drop here with the
    -- exact zone context at the moment of the roll, so the next occurrence can be inspected
    -- directly instead of guessed at from static code review. Safe to drop once resolved.
    CREATE TABLE IF NOT EXISTS pa_depthlight_drop_log (
      id             BIGSERIAL    PRIMARY KEY,
      uid            TEXT         NOT NULL,
      catch_zone     TEXT,
      current_zone   TEXT,
      fi_active      BOOLEAN,
      fi_variant     TEXT,
      aci_active     BOOLEAN,
      ei_active      BOOLEAN,
      pet_source     BOOLEAN,
      logged_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
    );
  `);
  // Indexes created separately so IF NOT EXISTS works (constraints don't support it)
  await pool!.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_players_player_tag ON players(player_tag);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_friends_pair       ON friends(requester_player_id, target_player_id);
    CREATE        INDEX IF NOT EXISTS idx_purchase_receipts_player ON purchase_receipts(player_id);
    CREATE        INDEX IF NOT EXISTS idx_ring_grants_player       ON ring_grants(player_id);
    CREATE        INDEX IF NOT EXISTS idx_ring_trades_seller       ON ring_trades(seller_id);
    CREATE        INDEX IF NOT EXISTS idx_friends_requester  ON friends(requester_player_id);
    CREATE        INDEX IF NOT EXISTS idx_friends_target     ON friends(target_player_id);
    CREATE        INDEX IF NOT EXISTS idx_player_notifs      ON player_notifications(player_id, created_at DESC);
    CREATE        INDEX IF NOT EXISTS idx_player_save_data   ON player_save_data(player_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_push_tokens_token       ON push_tokens(token);
    CREATE        INDEX IF NOT EXISTS idx_push_tokens_player      ON push_tokens(player_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_redemptions_pair  ON promo_redemptions(code, player_id);
    CREATE        INDEX IF NOT EXISTS idx_promo_redemptions_code  ON promo_redemptions(code);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_koth_daily_claims       ON koth_daily_claims(player_id, claim_date);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_koth_prize_claims       ON koth_prize_claims(player_id, week_start);
    CREATE        INDEX IF NOT EXISTS idx_solo_scores_score       ON solo_scores(score DESC);
    CREATE        INDEX IF NOT EXISTS idx_gauntlet_mmr_mmr        ON gauntlet_mmr(mmr DESC);
    CREATE        INDEX IF NOT EXISTS idx_gauntlet_results_player ON gauntlet_results(player_id, played_at DESC);
    CREATE        INDEX IF NOT EXISTS idx_gauntlet_results_sess   ON gauntlet_results(session_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_gauntlet_weekly_claims  ON gauntlet_weekly_claims(player_id, week_start);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_login_claims       ON daily_login_claims(player_id, claim_date);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_mission_claims           ON mission_claims(player_id, mission_id, period_key);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_mode_reward_claims       ON mode_reward_claims(player_id, mode, period, period_key);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_trophy_milestone_claims  ON trophy_milestone_claims(player_id, milestone_pts);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_achievement_unlocks      ON achievement_unlocks(player_id, achievement_id);
    CREATE        INDEX IF NOT EXISTS idx_ad_reward_claims_player  ON ad_reward_claims(player_id, claimed_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_offline_reward_claims    ON offline_reward_claims(player_id, claim_date);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_dc_claims                ON dc_claims(player_id, challenge_date);
    CREATE        INDEX IF NOT EXISTS idx_diamond_spends_player    ON diamond_spends(player_id, spent_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_surprise_grants           ON surprise_grants(player_id, grant_date);
    CREATE        INDEX IF NOT EXISTS idx_ticket_events_player      ON ticket_events(player_id, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_koth_fastest_claims       ON koth_fastest_claims(player_id, claim_date, claim_type);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_solo_milestone_claims     ON solo_milestone_claims(player_id, milestone_pts);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_dc_swap_records           ON dc_swap_records(player_id, swap_date);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_level_up_claims           ON level_up_claims(player_id, level);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_solo_level_claims         ON solo_level_claims(player_id, level_num);
    CREATE        INDEX IF NOT EXISTS idx_ce_contributions_event    ON pa_community_contributions(event_id, contribution DESC);
    CREATE        INDEX IF NOT EXISTS idx_ei_leaderboard_event      ON ei_leaderboard(event_id, catch_rate DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_aci_cast_tokens_uid_active ON aci_cast_tokens(uid) WHERE used = FALSE;
    CREATE        INDEX IF NOT EXISTS idx_aci_cast_tokens_uid        ON aci_cast_tokens(uid, created_at DESC);
    CREATE        INDEX IF NOT EXISTS idx_aci_results_comp_score     ON aci_results(comp_id, score_rank DESC);
    CREATE        INDEX IF NOT EXISTS idx_aci_bottles_uid_opened     ON aci_bottles(uid, opened_at DESC);

    -- CE LB grant columns (two-phase delivery: calculate once, ack after client saves)
    ALTER TABLE pa_community_lb_claims ADD COLUMN IF NOT EXISTS grant_id    TEXT;
    ALTER TABLE pa_community_lb_claims ADD COLUMN IF NOT EXISTS reward_json JSONB;
    ALTER TABLE pa_community_lb_claims ADD COLUMN IF NOT EXISTS rank_num    INT;
    ALTER TABLE pa_community_lb_claims ADD COLUMN IF NOT EXISTS total_num   INT;
    ALTER TABLE pa_community_lb_claims ADD COLUMN IF NOT EXISTS ack_at      TIMESTAMPTZ;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_ce_lb_claims_grant ON pa_community_lb_claims(grant_id) WHERE grant_id IS NOT NULL;

    -- Bottle reward is now randomized per-open (was a fixed constant) — persist the exact rolled
    -- amounts alongside the code so redemption grants the SAME numbers the player was shown.
    ALTER TABLE pa_bottle_codes ADD COLUMN IF NOT EXISTS reward_json JSONB;

    -- Whoever actually redeemed the bottle's gift code (may differ from pa_bottle_finds.uid if the
    -- code was given to another player) — set once, when the single-use code is consumed.
    ALTER TABLE aci_bottles ADD COLUMN IF NOT EXISTS redeemed_by_uid TEXT;
    CREATE INDEX IF NOT EXISTS idx_bottle_finds_uid ON pa_bottle_finds(uid, found_at DESC);
  `);
  console.log("[DB] Tables ready");
}

// ─── Solo Scores ──────────────────────────────────────────────────────────────

export async function upsertSoloScore(
  playerId: string, playerName: string, avatar: string,
  totalStars: number, levelsCompleted: number, perfectLevels: number
): Promise<boolean> {
  if (!pool) return false;
  try {
    const score = totalStars * 10 + perfectLevels * 50 + levelsCompleted * 5;
    await pool.query(`
      INSERT INTO solo_scores (player_id, player_name, avatar, total_stars, levels_completed, perfect_levels, score, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,now())
      ON CONFLICT (player_id) DO UPDATE SET
        player_name      = EXCLUDED.player_name,
        avatar           = EXCLUDED.avatar,
        total_stars      = GREATEST(solo_scores.total_stars, EXCLUDED.total_stars),
        levels_completed = GREATEST(solo_scores.levels_completed, EXCLUDED.levels_completed),
        perfect_levels   = GREATEST(solo_scores.perfect_levels, EXCLUDED.perfect_levels),
        score            = GREATEST(solo_scores.score, EXCLUDED.score),
        updated_at       = now()
    `, [playerId, playerName, avatar, totalStars, levelsCompleted, perfectLevels, score]);
    return true;
  } catch (e: any) {
    console.error('[DB] upsertSoloScore error:', e?.message);
    return false;
  }
}

export async function getSoloLeaderboard(playerId?: string): Promise<any[] | null> {
  if (!pool) return null;
  try {
    const rows = await pool.query(`
      SELECT
        player_name, avatar, total_stars, levels_completed, perfect_levels, score,
        RANK() OVER (ORDER BY score DESC, total_stars DESC) AS rank,
        player_id = $1 AS is_me
      FROM solo_scores
      ORDER BY score DESC, total_stars DESC
      LIMIT 50
    `, [playerId || '']);
    return rows.rows;
  } catch (e: any) {
    console.error('[DB] getSoloLeaderboard error:', e?.message);
    return null;
  }
}

// Backfill tags for any existing players that joined before this feature shipped.
async function migratePlayerTags(): Promise<void> {
  if (!pool) return;
  try {
    const untagged = await pool.query(
      `SELECT player_id FROM players WHERE player_tag IS NULL ORDER BY created_at`
    );
    let count = 0;
    for (const row of untagged.rows) {
      for (let attempt = 0; attempt < 50; attempt++) {
        const tag = Math.floor(1000 + Math.random() * 9000);
        try {
          const result = await pool.query(
            `UPDATE players SET player_tag = $1 WHERE player_id = $2 AND player_tag IS NULL`,
            [tag, row.player_id]
          );
          if (result.rowCount && result.rowCount > 0) { count++; break; }
          break; // rowCount === 0 → player already tagged by concurrent call
        } catch (err: any) {
          if (err.code === '23505') continue; // unique collision, try another tag
          break;
        }
      }
    }
    if (count > 0) console.log(`[DB] Tagged ${count} existing player(s)`);
  } catch (err) {
    console.error('[DB] Tag migration error:', err);
  }
}

// ─── Player Operations ─────────────────────────────────────────────────────────

// Upsert player on every join — keeps name/avatar current; assigns permanent tag on first join
export async function upsertPlayer(
  playerId: string,
  playerName: string,
  avatar: string
): Promise<void> {
  await query(`
    INSERT INTO players (player_id, player_name, avatar)
    VALUES ($1, $2, $3)
    ON CONFLICT (player_id) DO UPDATE
      SET player_name  = $2,
          avatar       = $3,
          last_seen_at = now()
  `, [playerId, playerName, avatar]);

  // Assign a unique 4-digit tag if not already set; bypass query() wrapper to catch 23505
  if (!pool || !dbAvailable) return;
  for (let attempt = 0; attempt < 50; attempt++) {
    const tag = Math.floor(1000 + Math.random() * 9000);
    try {
      const result = await pool.query(
        `UPDATE players SET player_tag = $1 WHERE player_id = $2 AND player_tag IS NULL`,
        [tag, playerId]
      );
      if (!result.rowCount || result.rowCount === 0) return; // already tagged
      return; // success
    } catch (err: any) {
      if (err.code === '23505') continue; // unique collision, try another tag
      console.error('[DB] Tag assignment error:', err);
      return;
    }
  }
  console.error('[DB] Could not assign unique player tag after 50 attempts');
}

// Write one result row per human player at game end
export async function writeGameResult(
  playerId: string,
  placement: number,
  totalPlayers: number,
  mode: string,
  tapStats?: { tilesTapped: number; avgReactionMs: number; bestReactionMs: number },
  isBotMatch?: boolean
): Promise<void> {
  await query(`
    INSERT INTO game_results
      (player_id, placement, total_players, mode, tiles_tapped, avg_reaction_ms, best_reaction_ms, is_bot_match)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  `, [
    playerId, placement, totalPlayers, mode,
    tapStats?.tilesTapped   ?? 0,
    tapStats?.avgReactionMs ?? 0,
    tapStats?.bestReactionMs ?? 0,
    isBotMatch ?? false,
  ]);
}

// ─── Ranking Queries ───────────────────────────────────────────────────────────

// Shared CTE — computes aggregate stats for all players in a given time window.
// periodFilter: e.g. "AND gr.played_at >= date_trunc('week', now())" or ""
async function queryRankings(periodFilter: string): Promise<any[] | null> {
  return query(`
    WITH stats AS (
      SELECT
        p.player_id,
        p.player_name,
        p.avatar,
        p.player_tag,
        COUNT(*)                                            AS games,
        COUNT(*) FILTER (WHERE gr.placement = 1)           AS wins,
        COUNT(*) FILTER (WHERE gr.placement <= 3)          AS top3,
        COUNT(*) FILTER (WHERE gr.placement <= 5)          AS top5,
        ROUND(AVG(gr.placement)::NUMERIC, 2)               AS avg_placement
      FROM game_results gr
      JOIN players p ON gr.player_id = p.player_id
      WHERE (gr.is_bot_match IS NULL OR gr.is_bot_match = false) ${periodFilter}
      GROUP BY p.player_id, p.player_name, p.avatar, p.player_tag
    )
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY wins DESC, top3 DESC, avg_placement ASC
      )                                                     AS rank,
      player_id,
      player_name,
      player_tag,
      avatar,
      games::INT,
      wins::INT,
      top3::INT,
      top5::INT,
      avg_placement,
      ROUND(
        wins::NUMERIC / NULLIF(games, 0) * 100, 1
      )                                                     AS win_rate
    FROM stats
    ORDER BY rank
    LIMIT 50
  `);
}

export async function getRankingsWeekly(): Promise<any[] | null> {
  return queryRankings("AND gr.played_at >= date_trunc('week', now())");
}

export async function getRankingsAllTime(): Promise<any[] | null> {
  return queryRankings("");
}

// Single player stats + their global rank (all-time)
export async function getPlayerStats(playerId: string): Promise<any | null> {
  const rows = await query(`
    WITH player_stats AS (
      SELECT
        COUNT(*)                                             AS games,
        COUNT(*) FILTER (WHERE placement = 1)               AS wins,
        COUNT(*) FILTER (WHERE placement <= 3)              AS top3,
        COUNT(*) FILTER (WHERE placement <= 5)              AS top5,
        ROUND(AVG(placement)::NUMERIC, 2)                   AS avg_placement,
        SUM(tiles_tapped)                                   AS total_tiles_tapped,
        MIN(NULLIF(best_reaction_ms, 0))                    AS fastest_reaction_ms,
        ROUND(AVG(NULLIF(avg_reaction_ms, 0))::NUMERIC, 0)  AS overall_avg_reaction_ms
      FROM game_results
      WHERE player_id = $1
        AND (is_bot_match IS NULL OR is_bot_match = false)
    ),
    weekly_stats AS (
      SELECT
        COUNT(*)                                            AS weekly_games,
        COUNT(*) FILTER (WHERE placement = 1)              AS weekly_wins
      FROM game_results
      WHERE player_id = $1
        AND played_at >= date_trunc('week', now())
        AND (is_bot_match IS NULL OR is_bot_match = false)
    ),
    mode_stats AS (
      SELECT
        COUNT(*) FILTER (WHERE mode = 'rush')                        AS rush_games,
        COUNT(*) FILTER (WHERE mode = 'rush'    AND placement = 1)   AS rush_wins,
        COUNT(*) FILTER (WHERE mode = 'buckshot')                    AS buckshot_games,
        COUNT(*) FILTER (WHERE mode = 'buckshot' AND placement = 1)  AS buckshot_wins,
        COUNT(*) FILTER (WHERE mode = 'wild')                        AS wild_games,
        COUNT(*) FILTER (WHERE mode = 'wild'    AND placement = 1)   AS wild_wins
      FROM game_results
      WHERE player_id = $1
        AND (is_bot_match IS NULL OR is_bot_match = false)
    ),
    -- Compute best win streak from ordered real-player game history
    streaks AS (
      SELECT
        placement,
        played_at,
        SUM(CASE WHEN placement != 1 THEN 1 ELSE 0 END)
          OVER (ORDER BY played_at ROWS UNBOUNDED PRECEDING) AS streak_group
      FROM game_results
      WHERE player_id = $1
        AND (is_bot_match IS NULL OR is_bot_match = false)
    ),
    win_streaks AS (
      SELECT streak_group, COUNT(*) AS streak_len
      FROM streaks
      WHERE placement = 1
      GROUP BY streak_group
    ),
    all_ranks AS (
      SELECT
        p2.player_id,
        ROW_NUMBER() OVER (
          ORDER BY COUNT(*) FILTER (WHERE gr2.placement = 1) DESC,
                   COUNT(*) FILTER (WHERE gr2.placement <= 3) DESC
        ) AS rank
      FROM game_results gr2
      JOIN players p2 ON gr2.player_id = p2.player_id
      WHERE (gr2.is_bot_match IS NULL OR gr2.is_bot_match = false)
      GROUP BY p2.player_id
    ),
    weekly_ranks AS (
      SELECT
        p2.player_id,
        ROW_NUMBER() OVER (
          ORDER BY COUNT(*) FILTER (WHERE gr2.placement = 1) DESC
        ) AS weekly_rank
      FROM game_results gr2
      JOIN players p2 ON gr2.player_id = p2.player_id
      WHERE gr2.played_at >= date_trunc('week', now())
        AND (gr2.is_bot_match IS NULL OR gr2.is_bot_match = false)
      GROUP BY p2.player_id
    )
    SELECT
      p.player_id,
      p.player_name,
      p.player_tag,
      p.avatar,
      p.created_at,
      p.last_seen_at,
      p.mmr,
      p.peak_mmr,
      ps.games::INT,
      ps.wins::INT,
      ps.top3::INT,
      ps.top5::INT,
      ps.avg_placement,
      ROUND(ps.wins::NUMERIC / NULLIF(ps.games, 0) * 100, 1)  AS win_rate,
      COALESCE(ps.total_tiles_tapped, 0)::INT                  AS total_tiles_tapped,
      ps.fastest_reaction_ms::INT                              AS fastest_reaction_ms,
      ps.overall_avg_reaction_ms::INT                          AS overall_avg_reaction_ms,
      COALESCE((SELECT MAX(streak_len) FROM win_streaks), 0)::INT AS best_win_streak,
      ws.weekly_games::INT,
      ws.weekly_wins::INT,
      COALESCE(ar.rank, 9999)                                  AS rank,
      COALESCE(wr.weekly_rank, 9999)                           AS weekly_rank,
      COALESCE(p.trophy_points, 0)                             AS trophy_points,
      COALESCE(p.achievement_count, 0)                         AS achievement_count,
      COALESCE(p.achievement_total, 108)                       AS achievement_total,
      COALESCE(ms.rush_games,     0)::INT                      AS rush_games,
      COALESCE(ms.rush_wins,      0)::INT                      AS rush_wins,
      COALESCE(ms.buckshot_games, 0)::INT                      AS buckshot_games,
      COALESCE(ms.buckshot_wins,  0)::INT                      AS buckshot_wins,
      COALESCE(ms.wild_games,     0)::INT                      AS wild_games,
      COALESCE(ms.wild_wins,      0)::INT                      AS wild_wins
    FROM players p
    CROSS JOIN player_stats ps
    CROSS JOIN weekly_stats ws
    CROSS JOIN mode_stats ms
    LEFT JOIN all_ranks    ar ON ar.player_id = p.player_id
    LEFT JOIN weekly_ranks wr ON wr.player_id = p.player_id
    WHERE p.player_id = $1
  `, [playerId]);

  return rows && rows.length > 0 ? rows[0] : null;
}

// ─── Global Averages ───────────────────────────────────────────────────────────
// Averages computed per-player first to avoid heavy-game-count bias.
// win_streak omitted here — complex window function not needed for display.
export async function getGlobalStats(): Promise<any | null> {
  const rows = await query(`
    WITH per_player AS (
      SELECT
        player_id,
        COUNT(*)                                            AS games,
        COUNT(*) FILTER (WHERE placement = 1)              AS wins,
        ROUND(AVG(placement)::NUMERIC, 2)                  AS avg_placement,
        MIN(NULLIF(best_reaction_ms, 0))                   AS fastest_reaction_ms,
        SUM(tiles_tapped)                                  AS total_tiles_tapped
      FROM game_results
      GROUP BY player_id
    )
    SELECT
      COUNT(*)::INT                                                       AS total_players,
      SUM(games)::INT                                                     AS total_games,
      ROUND(AVG(wins::NUMERIC / NULLIF(games, 0) * 100), 1)              AS avg_win_rate,
      ROUND(AVG(avg_placement)::NUMERIC, 2)                              AS avg_placement,
      ROUND(AVG(fastest_reaction_ms)::NUMERIC, 0)                        AS avg_fastest_reaction_ms,
      ROUND(AVG(total_tiles_tapped)::NUMERIC, 0)                         AS avg_total_tiles_tapped
    FROM per_player
  `);
  return rows && rows.length > 0 ? rows[0] : null;
}

// ─── World Records ─────────────────────────────────────────────────────────────
// Five separate queries run in parallel — each gracefully returns null on no data.
export async function getWorldRecords(): Promise<any> {
  const [reaction, streak, wins, weeklyWins, tiles] = await Promise.all([
    query(`
      SELECT p.player_id, p.player_name, p.player_tag, p.avatar, MIN(gr.best_reaction_ms) AS best_reaction
      FROM game_results gr
      JOIN players p ON p.player_id = gr.player_id
      WHERE gr.best_reaction_ms > 0
      GROUP BY p.player_id, p.player_name, p.player_tag, p.avatar
      ORDER BY best_reaction ASC LIMIT 1
    `),
    query(`
      WITH streaks AS (
        SELECT player_id, placement, played_at,
          SUM(CASE WHEN placement != 1 THEN 1 ELSE 0 END)
            OVER (PARTITION BY player_id ORDER BY played_at ROWS UNBOUNDED PRECEDING) AS streak_group
        FROM game_results
      ),
      groups AS (
        SELECT player_id, streak_group, COUNT(*) AS streak_len
        FROM streaks WHERE placement = 1
        GROUP BY player_id, streak_group
      ),
      best AS (
        SELECT player_id, MAX(streak_len) AS best_streak
        FROM groups GROUP BY player_id
      )
      SELECT p.player_id, p.player_name, p.player_tag, p.avatar, b.best_streak
      FROM best b JOIN players p ON p.player_id = b.player_id
      ORDER BY b.best_streak DESC LIMIT 1
    `),
    query(`
      SELECT p.player_id, p.player_name, p.player_tag, p.avatar, COUNT(*) FILTER (WHERE gr.placement = 1)::INT AS wins
      FROM game_results gr
      JOIN players p ON p.player_id = gr.player_id
      GROUP BY p.player_id, p.player_name, p.player_tag, p.avatar
      ORDER BY wins DESC LIMIT 1
    `),
    query(`
      SELECT p.player_id, p.player_name, p.player_tag, p.avatar, COUNT(*) FILTER (WHERE gr.placement = 1)::INT AS weekly_wins
      FROM game_results gr
      JOIN players p ON p.player_id = gr.player_id
      WHERE gr.played_at >= date_trunc('week', now())
      GROUP BY p.player_id, p.player_name, p.player_tag, p.avatar
      ORDER BY weekly_wins DESC LIMIT 1
    `),
    query(`
      SELECT p.player_id, p.player_name, p.player_tag, p.avatar, SUM(gr.tiles_tapped)::BIGINT AS total_tiles
      FROM game_results gr
      JOIN players p ON p.player_id = gr.player_id
      GROUP BY p.player_id, p.player_name, p.player_tag, p.avatar
      ORDER BY total_tiles DESC LIMIT 1
    `),
  ]);

  return {
    fastest_reaction_ms:              reaction?.[0]?.best_reaction     ?? null,
    fastest_reaction_player:          reaction?.[0]?.player_name       ?? null,
    fastest_reaction_player_tag:      reaction?.[0]?.player_tag        ?? null,
    fastest_reaction_avatar:          reaction?.[0]?.avatar            ?? null,
    fastest_reaction_player_id:       reaction?.[0]?.player_id         ?? null,
    longest_win_streak:               streak?.[0]?.best_streak         ?? null,
    longest_win_streak_player:        streak?.[0]?.player_name         ?? null,
    longest_win_streak_player_tag:    streak?.[0]?.player_tag          ?? null,
    longest_win_streak_avatar:        streak?.[0]?.avatar              ?? null,
    longest_win_streak_player_id:     streak?.[0]?.player_id           ?? null,
    most_wins:                        wins?.[0]?.wins                  ?? null,
    most_wins_player:                 wins?.[0]?.player_name           ?? null,
    most_wins_player_tag:             wins?.[0]?.player_tag            ?? null,
    most_wins_avatar:                 wins?.[0]?.avatar                ?? null,
    most_wins_player_id:              wins?.[0]?.player_id             ?? null,
    most_weekly_wins:                 weeklyWins?.[0]?.weekly_wins     ?? null,
    most_weekly_wins_player:          weeklyWins?.[0]?.player_name     ?? null,
    most_weekly_wins_player_tag:      weeklyWins?.[0]?.player_tag      ?? null,
    most_weekly_wins_avatar:          weeklyWins?.[0]?.avatar          ?? null,
    most_weekly_wins_player_id:       weeklyWins?.[0]?.player_id       ?? null,
    most_tiles_tapped:                tiles?.[0]?.total_tiles          ?? null,
    most_tiles_tapped_player:         tiles?.[0]?.player_name          ?? null,
    most_tiles_tapped_player_tag:     tiles?.[0]?.player_tag           ?? null,
    most_tiles_tapped_avatar:         tiles?.[0]?.avatar               ?? null,
    most_tiles_tapped_player_id:      tiles?.[0]?.player_id            ?? null,
  };
}

// ─── Player Percentiles ────────────────────────────────────────────────────────
// Returns how each stat ranks vs all players.
// Wins/win_rate/tiles: 0 = best (higher is better).
// Reaction: 0 = best (lower ms is better).
export async function getPlayerPercentiles(playerId: string): Promise<any | null> {
  const rows = await query(`
    WITH per_player AS (
      SELECT
        p.player_id,
        COUNT(gr.id) FILTER (WHERE gr.placement = 1)::NUMERIC             AS wins,
        ROUND(
          COUNT(gr.id) FILTER (WHERE gr.placement = 1)::NUMERIC
          / NULLIF(COUNT(gr.id), 0) * 100, 1
        )                                                                   AS win_rate,
        MIN(NULLIF(gr.best_reaction_ms, 0))                                AS fastest_reaction,
        COALESCE(SUM(gr.tiles_tapped), 0)::NUMERIC                        AS tiles_tapped,
        COALESCE(p.diamonds, 0)::NUMERIC                                   AS diamonds
      FROM players p
      LEFT JOIN game_results gr ON gr.player_id = p.player_id
      GROUP BY p.player_id, p.diamonds
    ),
    pcts AS (
      SELECT
        player_id,
        ROUND(((1 - PERCENT_RANK() OVER (ORDER BY wins             ASC NULLS LAST )) * 100)::NUMERIC)::INT AS wins_pct,
        ROUND(((1 - PERCENT_RANK() OVER (ORDER BY win_rate         ASC NULLS FIRST)) * 100)::NUMERIC)::INT AS win_rate_pct,
        ROUND((      PERCENT_RANK() OVER (ORDER BY fastest_reaction ASC NULLS LAST ) * 100 )::NUMERIC)::INT AS reaction_pct,
        ROUND(((1 - PERCENT_RANK() OVER (ORDER BY tiles_tapped     ASC NULLS LAST )) * 100)::NUMERIC)::INT AS tiles_pct,
        ROUND(((1 - PERCENT_RANK() OVER (ORDER BY diamonds         ASC NULLS LAST )) * 100)::NUMERIC)::INT AS diamonds_pct
      FROM per_player
    )
    SELECT wins_pct, win_rate_pct, reaction_pct, tiles_pct, diamonds_pct
    FROM pcts
    WHERE player_id = $1
  `, [playerId]);
  return rows && rows.length > 0 ? rows[0] : null;
}

// ─── Friends System ────────────────────────────────────────────────────────────

export async function findPlayerByTag(tag: number): Promise<any | null> {
  const rows = await query(
    `SELECT player_id, player_name, player_tag, avatar FROM players WHERE player_tag = $1`,
    [tag]
  );
  return rows && rows.length > 0 ? rows[0] : null;
}

// Returns: 'sent' | 'already_sent' | 'already_friends' | 'self' | 'not_found'
export async function sendFriendRequest(requesterId: string, targetId: string): Promise<string> {
  if (requesterId === targetId) return 'self';

  const existing = await query(`
    SELECT status FROM friends
    WHERE (requester_player_id = $1 AND target_player_id = $2)
       OR (requester_player_id = $2 AND target_player_id = $1)
  `, [requesterId, targetId]);

  if (existing && existing.length > 0) {
    return existing[0].status === 'accepted' ? 'already_friends' : 'already_sent';
  }

  try {
    await query(`
      INSERT INTO friends (requester_player_id, target_player_id, status)
      VALUES ($1, $2, 'pending')
      ON CONFLICT (requester_player_id, target_player_id) DO NOTHING
    `, [requesterId, targetId]);
    return 'sent';
  } catch (err: any) {
    console.error('[DB] sendFriendRequest error:', err);
    return 'sent'; // ON CONFLICT handles duplicates
  }
}

export async function respondFriendRequest(
  targetId: string,
  requesterId: string,
  action: 'accept' | 'decline'
): Promise<boolean> {
  const newStatus = action === 'accept' ? 'accepted' : 'declined';
  const rows = await query(`
    UPDATE friends SET status = $1
    WHERE requester_player_id = $2 AND target_player_id = $3 AND status = 'pending'
    RETURNING id
  `, [newStatus, requesterId, targetId]);
  return !!(rows && rows.length > 0);
}

export async function getFriends(playerId: string): Promise<any[]> {
  const rows = await query(`
    SELECT
      p.player_id, p.player_name, p.player_tag, p.avatar,
      (now() - p.last_seen_at < interval '15 minutes') AS is_online,
      COALESCE(
        (SELECT COUNT(*) FILTER (WHERE placement = 1) FROM game_results WHERE player_id = p.player_id),
        0
      )::INT AS wins
    FROM friends f
    JOIN players p ON p.player_id = (
      CASE WHEN f.requester_player_id = $1 THEN f.target_player_id
           ELSE f.requester_player_id END
    )
    WHERE (f.requester_player_id = $1 OR f.target_player_id = $1)
      AND f.status = 'accepted'
    ORDER BY is_online DESC, p.player_name
  `, [playerId]);
  return rows || [];
}

export async function getFriendRequests(playerId: string): Promise<any[]> {
  const rows = await query(`
    SELECT p.player_id, p.player_name, p.player_tag, p.avatar, f.created_at
    FROM friends f
    JOIN players p ON p.player_id = f.requester_player_id
    WHERE f.target_player_id = $1 AND f.status = 'pending'
    ORDER BY f.created_at DESC
  `, [playerId]);
  return rows || [];
}

export async function getFriendsLeaderboard(playerId: string, period: string): Promise<any[]> {
  const periodFilter = period === 'weekly'
    ? "AND gr.played_at >= date_trunc('week', now())"
    : "";

  const rows = await query(`
    WITH friend_ids AS (
      SELECT CASE WHEN requester_player_id = $1 THEN target_player_id ELSE requester_player_id END AS pid
      FROM friends
      WHERE (requester_player_id = $1 OR target_player_id = $1) AND status = 'accepted'
      UNION ALL SELECT $1::UUID
    ),
    stats AS (
      SELECT
        p.player_id, p.player_name, p.player_tag, p.avatar,
        COALESCE(COUNT(gr.id) FILTER (WHERE gr.placement = 1), 0)::INT AS wins,
        COALESCE(COUNT(gr.id), 0)::INT                                  AS games,
        ROUND(
          COALESCE(COUNT(gr.id) FILTER (WHERE gr.placement = 1), 0)::NUMERIC
          / NULLIF(COUNT(gr.id), 0) * 100, 1
        ) AS win_rate
      FROM friend_ids fi
      JOIN players p ON p.player_id = fi.pid
      LEFT JOIN game_results gr ON gr.player_id = p.player_id ${periodFilter}
      GROUP BY p.player_id, p.player_name, p.player_tag, p.avatar
    )
    SELECT ROW_NUMBER() OVER (ORDER BY wins DESC, games DESC) AS rank,
           player_id, player_name, player_tag, avatar, wins, games, win_rate
    FROM stats ORDER BY rank
  `, [playerId]);
  return rows || [];
}

// ─── Public Profile Helpers ────────────────────────────────────────────────────

// Returns: 'self' | 'friends' | 'request_sent' | 'request_received' | 'none'
export async function getFriendshipStatus(viewerId: string, targetId: string): Promise<string> {
  if (viewerId === targetId) return 'self';
  const rows = await query(`
    SELECT status, requester_player_id
    FROM friends
    WHERE (requester_player_id = $1 AND target_player_id = $2)
       OR (requester_player_id = $2 AND target_player_id = $1)
  `, [viewerId, targetId]);
  if (!rows || rows.length === 0) return 'none';
  const row = rows[0];
  if (row.status === 'accepted') return 'friends';
  if (row.status === 'pending') {
    return row.requester_player_id === viewerId ? 'request_sent' : 'request_received';
  }
  return 'none';
}

// Upsert trophy points + achievement summary + diamond balance (called on client events).
// achievement_ids is merged with existing server set (union — never removes).
export async function updatePlayerProgress(
  playerId: string,
  trophyPoints: number,
  achievementCount: number,
  achievementTotal: number,
  diamonds: number,
  achievementIds?: string[]
): Promise<void> {
  if (achievementIds && achievementIds.length > 0) {
    await query(`
      UPDATE players
      SET trophy_points          = $2,
          achievement_count      = $3,
          achievement_total      = $4,
          diamonds               = $5,
          unlocked_achievements  = (
            SELECT ARRAY(
              SELECT DISTINCT unnest(
                unlocked_achievements || $6::TEXT[]
              )
            )
          )
      WHERE player_id = $1
    `, [playerId, trophyPoints, achievementCount, achievementTotal, diamonds, achievementIds]);
  } else {
    await query(`
      UPDATE players
      SET trophy_points     = $2,
          achievement_count = $3,
          achievement_total = $4,
          diamonds          = $5
      WHERE player_id = $1
    `, [playerId, trophyPoints, achievementCount, achievementTotal, diamonds]);
  }
}

export async function getPlayerAchievements(playerId: string): Promise<string[]> {
  const rows = await query(
    `SELECT unlocked_achievements FROM players WHERE player_id = $1`,
    [playerId]
  );
  return rows?.[0]?.unlocked_achievements ?? [];
}

// ─── Reward Validation ────────────────────────────────────────────────────────

export async function recordDailyLoginClaim(
  playerId: string, claimDate: string, dayNum: number
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO daily_login_claims (player_id, claim_date, day_num) VALUES ($1, $2, $3)`,
      [playerId, claimDate, dayNum]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_claimed';
    console.error('[DB] daily_login_claims error:', err?.message);
    return 'error';
  }
}

export async function recordMissionClaim(
  playerId: string, missionId: string, periodKey: string
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO mission_claims (player_id, mission_id, period_key) VALUES ($1, $2, $3)`,
      [playerId, missionId, periodKey]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_claimed';
    console.error('[DB] mission_claims error:', err?.message);
    return 'error';
  }
}

// Tier thresholds shared by daily/weekly mode rewards — keyed by real percentile, not win count.
const MODE_REWARD_TIERS = [
  { tier: 'TOP 1%', maxPct: 1 },
  { tier: 'TOP 3%', maxPct: 3 },
  { tier: 'TOP 5%', maxPct: 5 },
];
const MODE_REWARD_TICKETS: Record<'daily' | 'weekly', Record<string, number>> = {
  daily:  { 'TOP 1%': 10, 'TOP 3%': 5,  'TOP 5%': 3  },
  weekly: { 'TOP 1%': 30, 'TOP 3%': 20, 'TOP 5%': 10 },
};

// Real percentile rank among players who won at least once in this mode/period.
// rank=1 (best) always maps to percentile 0, so a lone top player always qualifies
// for the best tier instead of being penalized by a tiny population (the old bug).
export async function getModeRewardPercentile(
  playerId: string, mode: string, periodStart: string, periodEnd: string
): Promise<{ wins: number; rank: number | null; totalWinners: number; percentile: number | null } | null> {
  if (!pool || !dbAvailable) return null;
  try {
    const rows = await pool.query(
      `WITH wins_cte AS (
         SELECT player_id, COUNT(*)::INT AS wins
         FROM game_results
         WHERE mode = $1 AND placement = 1
           AND played_at >= $2 AND played_at < $3
           AND (is_bot_match IS NULL OR is_bot_match = false)
         GROUP BY player_id
       ),
       ranked AS (
         SELECT *, RANK() OVER (ORDER BY wins DESC)::INT AS rank, COUNT(*) OVER ()::INT AS total
         FROM wins_cte
       )
       SELECT wins, rank, total FROM ranked WHERE player_id = $4`,
      [mode, periodStart, periodEnd, playerId]
    );
    const row = rows.rows[0];
    if (!row) return { wins: 0, rank: null, totalWinners: 0, percentile: null };
    const percentile = Math.ceil(((row.rank - 1) / row.total) * 100);
    return { wins: row.wins, rank: row.rank, totalWinners: row.total, percentile };
  } catch (err: any) {
    console.error('[DB] getModeRewardPercentile error:', err?.message);
    return null;
  }
}

function tierForPercentile(pct: number | null): { tier: string } | null {
  if (pct === null) return null;
  return MODE_REWARD_TIERS.find(t => pct <= t.maxPct) || null;
}

// Validates mode reward claim against actual game_results and records idempotently.
// Returns the earned tier, or null if already claimed.
export async function getAndValidateModeRewardClaim(
  playerId: string, mode: string, period: 'daily' | 'weekly', periodKey: string,
  periodStart: string, periodEnd: string
): Promise<{ tier: string; tickets: number } | 'already_claimed' | 'no_reward' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    const stats = await getModeRewardPercentile(playerId, mode, periodStart, periodEnd);
    if (!stats || !stats.wins) return 'no_reward';

    const earned = tierForPercentile(stats.percentile);
    if (!earned) return 'no_reward';
    const tickets = MODE_REWARD_TICKETS[period][earned.tier];

    // Record claim — idempotent
    await pool.query(
      `INSERT INTO mode_reward_claims (player_id, mode, period, period_key, tier, tickets)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [playerId, mode, period, periodKey, earned.tier, tickets]
    );
    return { tier: earned.tier, tickets };
  } catch (err: any) {
    if (err.code === '23505') return 'already_claimed';
    console.error('[DB] mode_reward_claims error:', err?.message);
    return 'error';
  }
}

// Hard-delete all data for a player across every table. Returns true on success.
export async function deletePlayerData(playerId: string): Promise<boolean> {
  if (!pool || !dbAvailable) return false;
  try {
    // Delete in FK-safe order (children before parents)
    await pool.query(`DELETE FROM push_tokens            WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM daily_login_claims     WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM mission_claims         WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM mode_reward_claims     WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM gauntlet_weekly_claims WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM gauntlet_results       WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM gauntlet_mmr           WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM koth_daily_claims      WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM koth_prize_claims      WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM solo_scores            WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM practice_scores        WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM purchase_receipts      WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM promo_redemptions      WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM ring_trades            WHERE seller_id = $1`, [playerId]);
    await pool.query(`DELETE FROM ring_grants            WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM player_notifications   WHERE player_id = $1::TEXT`, [playerId]);
    await pool.query(`DELETE FROM player_save_data       WHERE player_id = $1`, [playerId]);
    await pool.query(
      `DELETE FROM friends
       WHERE requester_player_id = $1 OR target_player_id = $1`, [playerId]
    );
    await pool.query(`DELETE FROM game_results           WHERE player_id = $1`, [playerId]);
    await pool.query(`DELETE FROM players                WHERE player_id = $1`, [playerId]);
    return true;
  } catch (err: any) {
    console.error('[DB] deletePlayerData error:', err?.message);
    return false;
  }
}

// Wipe ALL player data except identity (name, avatar, tag) and push tokens.
// Used for major version resets (e.g. v1.0.0 launch).
export async function resetAllPlayerData(): Promise<{ ok: boolean; error?: string }> {
  if (!pool || !dbAvailable) return { ok: false, error: 'db_unavailable' };
  try {
    // FK-safe order: children before parents; ring_trades → ring_grants → players
    await pool.query(`DELETE FROM ring_trades`);
    await pool.query(`DELETE FROM ring_grants`);
    await pool.query(`DELETE FROM friends`);
    await pool.query(`DELETE FROM game_results`);
    await pool.query(`DELETE FROM gauntlet_results`);
    await pool.query(`DELETE FROM gauntlet_mmr`);
    await pool.query(`DELETE FROM gauntlet_weekly_claims`);
    await pool.query(`DELETE FROM solo_scores`);
    await pool.query(`DELETE FROM solo_level_claims`);
    await pool.query(`DELETE FROM solo_milestone_claims`);
    await pool.query(`DELETE FROM practice_scores`);
    await pool.query(`DELETE FROM purchase_receipts`);
    await pool.query(`DELETE FROM promo_redemptions`);
    await pool.query(`DELETE FROM suspicious_reports`);
    await pool.query(`DELETE FROM player_notifications`);
    await pool.query(`DELETE FROM player_save_data`);
    await pool.query(`DELETE FROM daily_login_claims`);
    await pool.query(`DELETE FROM mission_claims`);
    await pool.query(`DELETE FROM mode_reward_claims`);
    await pool.query(`DELETE FROM koth_daily_claims`);
    await pool.query(`DELETE FROM koth_prize_claims`);
    await pool.query(`DELETE FROM koth_fastest_claims`);
    await pool.query(`DELETE FROM trophy_milestone_claims`);
    await pool.query(`DELETE FROM achievement_unlocks`);
    await pool.query(`DELETE FROM level_up_claims`);
    await pool.query(`DELETE FROM ad_reward_claims`);
    await pool.query(`DELETE FROM offline_reward_claims`);
    await pool.query(`DELETE FROM dc_claims`);
    await pool.query(`DELETE FROM dc_swap_records`);
    await pool.query(`DELETE FROM surprise_grants`);
    await pool.query(`DELETE FROM ticket_events`);
    await pool.query(`DELETE FROM diamond_spends`);
    // Reset stats on players but keep identity (name, avatar, player_tag, player_id)
    await pool.query(`
      UPDATE players SET
        mmr                  = 1000,
        peak_mmr             = 1000,
        trophy_points        = 0,
        achievement_count    = 0,
        achievement_total    = 108,
        unlocked_achievements = '{}',
        diamonds             = 0,
        trusted_diamonds     = NULL
    `);
    return { ok: true };
  } catch (err: any) {
    console.error('[DB] resetAllPlayerData error:', err?.message);
    return { ok: false, error: err?.message };
  }
}

// Returns the most-played mode string for a player, or null.
export async function getFavoriteMode(playerId: string): Promise<string | null> {
  const rows = await query(`
    SELECT mode, COUNT(*) AS cnt
    FROM game_results
    WHERE player_id = $1
    GROUP BY mode
    ORDER BY cnt DESC
    LIMIT 1
  `, [playerId]);
  return rows && rows.length > 0 ? rows[0].mode : null;
}

// ─── News & Announcements ──────────────────────────────────────────────────────

const NEWS_COLS = 'id, title, body, type, image_url, created_at, expires_at, pinned';
const NEWS_ACTIVE = `(expires_at IS NULL OR expires_at > now())`;

export async function getNews(): Promise<any[]> {
  const rows = await query(`
    SELECT ${NEWS_COLS} FROM news_posts
    WHERE ${NEWS_ACTIVE}
    ORDER BY pinned DESC, created_at DESC
    LIMIT 20
  `);
  return rows || [];
}

export async function getLatestNews(): Promise<any | null> {
  const rows = await query(`
    SELECT ${NEWS_COLS} FROM news_posts
    WHERE ${NEWS_ACTIVE}
    ORDER BY created_at DESC
    LIMIT 1
  `);
  return rows && rows.length > 0 ? rows[0] : null;
}

export async function createNewsPost(
  title: string,
  body: string,
  type: string,
  imageUrl: string | null,
  expiresAt: string | null,
  pinned: boolean
): Promise<any | null> {
  const validTypes = ['news', 'event', 'update', 'maintenance'];
  const safeType = validTypes.includes(type) ? type : 'news';
  const rows = await query(`
    INSERT INTO news_posts (title, body, type, image_url, expires_at, pinned)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING ${NEWS_COLS}
  `, [title, body, safeType, imageUrl || null, expiresAt || null, !!pinned]);
  return rows && rows.length > 0 ? rows[0] : null;
}

export async function deleteNewsPost(id: number): Promise<boolean> {
  const rows = await query(`DELETE FROM news_posts WHERE id = $1 RETURNING id`, [id]);
  return !!(rows && rows.length > 0);
}

// ─── Player Notifications (Inbox) ─────────────────────────────────────────────

export async function getPlayerNotifications(playerId: string): Promise<any[]> {
  const rows = await query(`
    SELECT id, player_id, title, body, type, reward_type, reward_amount,
           read_at, claimed_at, created_at
    FROM player_notifications
    WHERE player_id = $1
    ORDER BY created_at DESC
    LIMIT 50
  `, [playerId]);
  return rows || [];
}

export async function markNotificationRead(notificationId: number, playerId: string): Promise<boolean> {
  const rows = await query(`
    UPDATE player_notifications
    SET read_at = now()
    WHERE id = $1 AND player_id = $2 AND read_at IS NULL
    RETURNING id
  `, [notificationId, playerId]);
  return (rows?.length ?? 0) > 0;
}

export async function claimNotificationReward(notificationId: number, playerId: string): Promise<any | null> {
  const rows = await query(`
    UPDATE player_notifications
    SET claimed_at = now(), read_at = COALESCE(read_at, now())
    WHERE id = $1 AND player_id = $2 AND claimed_at IS NULL AND reward_type IS NOT NULL
    RETURNING id, reward_type, reward_amount
  `, [notificationId, playerId]);
  return rows && rows.length > 0 ? rows[0] : null;
}

export async function createPlayerNotification(
  playerId: string,
  title: string,
  body: string,
  type: string = 'message',
  rewardType: string | null = null,
  rewardAmount: number | null = null
): Promise<any | null> {
  const validTypes = ['message', 'friend', 'reward', 'season', 'admin'];
  const safeType = validTypes.includes(type) ? type : 'message';
  const rows = await query(`
    INSERT INTO player_notifications (player_id, title, body, type, reward_type, reward_amount)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING *
  `, [playerId, title, body, safeType, rewardType ?? null, rewardAmount ?? null]);
  return rows && rows.length > 0 ? rows[0] : null;
}

// ─── Cloud Save ────────────────────────────────────────────────────────────────

// Returns { ok: true, newVersion } | { ok: false, conflict: true, serverVersion }
export async function savePlayerData(
  playerId: string,
  saveJson: string,
  clientVersion?: number
): Promise<{ ok: boolean; newVersion?: number; conflict?: boolean; serverVersion?: number }> {
  if (!pool || !dbAvailable) return { ok: false };
  try {
    if (clientVersion !== undefined) {
      // Optimistic-lock: only update if DB version matches client version
      const result = await pool.query(
        `INSERT INTO player_save_data (player_id, save_json, save_version, updated_at)
         VALUES ($1, $2, 1, now())
         ON CONFLICT (player_id) DO UPDATE
           SET save_json    = EXCLUDED.save_json,
               save_version = player_save_data.save_version + 1,
               updated_at   = now()
         WHERE player_save_data.save_version = $3
         RETURNING save_version`,
        [playerId, saveJson, clientVersion]
      );
      if (result.rows.length === 0) {
        // Conflict — another device saved a newer version
        const cur = await pool.query(
          `SELECT save_version FROM player_save_data WHERE player_id = $1`, [playerId]
        );
        return { ok: false, conflict: true, serverVersion: cur.rows[0]?.save_version ?? 0 };
      }
      return { ok: true, newVersion: result.rows[0].save_version };
    } else {
      // No version supplied (legacy / first save) — unconditional upsert
      const result = await pool.query(
        `INSERT INTO player_save_data (player_id, save_json, save_version, updated_at)
         VALUES ($1, $2, 1, now())
         ON CONFLICT (player_id) DO UPDATE
           SET save_json    = EXCLUDED.save_json,
               save_version = player_save_data.save_version + 1,
               updated_at   = now()
         RETURNING save_version`,
        [playerId, saveJson]
      );
      return { ok: true, newVersion: result.rows[0]?.save_version };
    }
  } catch (err) {
    console.error('[DB] savePlayerData error:', err);
    return { ok: false };
  }
}

export async function loadPlayerData(playerId: string): Promise<{ saveJson: string; updatedAt: string; saveVersion: number } | null> {
  const rows = await query(
    `SELECT save_json, updated_at, save_version FROM player_save_data WHERE player_id = $1`,
    [playerId]
  );
  if (!rows?.length) return null;
  return { saveJson: rows[0].save_json, updatedAt: rows[0].updated_at, saveVersion: rows[0].save_version ?? 1 };
}

// ─── Patient Angler Save ──────────────────────────────────────────────────────

export async function savePASave(uid: string, saveJson: string): Promise<boolean> {
  if (!pool || !dbAvailable) return false;
  try {
    // Archive current save to history before overwriting (keep last 3 per player)
    await query(
      `INSERT INTO pa_save_history (uid, save_json, saved_at)
       SELECT uid, save_json, now() FROM pa_save_data WHERE uid = $1`,
      [uid]
    );
    await query(
      `DELETE FROM pa_save_history WHERE id IN (
         SELECT id FROM pa_save_history WHERE uid = $1
         ORDER BY saved_at DESC OFFSET 3
       )`,
      [uid]
    );
    // query() swallows DB errors internally and returns null rather than throwing (by design, so
    // one failed query doesn't take down unrelated code) — but that means THIS function must
    // check the result itself, or a connection hiccup during the one write that actually matters
    // silently returns `true` to the client anyway, reporting a successful cloud save that never
    // actually happened (found 2026-10-10 while investigating the DB pool crash outage — a
    // separate, pre-existing bug, not something that outage itself caused). The two steps above
    // (history archive/trim) are best-effort and intentionally NOT checked the same way — losing
    // one history row to a hiccup is fine; a player being told their actual save succeeded when
    // it didn't is not. An UPDATE/INSERT with no RETURNING clause resolves an empty array (not
    // null) on real success, so null here unambiguously means the query itself failed.
    // Unconditional write (admin tools, corrections apply-back, reset flow) — always allowed to
    // bypass the revision check below, but still bumps revision so a stale, already-connected
    // device's next conditional save (savePASaveConditional) correctly gets rejected instead of
    // silently clobbering this write.
    const result = await query(
      `INSERT INTO pa_save_data (uid, save_json, revision, updated_at)
       VALUES ($1, $2, 1, now())
       ON CONFLICT (uid) DO UPDATE SET
         save_json  = EXCLUDED.save_json,
         revision   = pa_save_data.revision + 1,
         updated_at = now()`,
      [uid, saveJson]
    );
    if (result !== null) _rememberPASaveText(uid, saveJson);
    return result !== null;
  } catch (err) {
    console.error('[DB] savePASave error:', err);
    return false;
  }
}

// Multi-device conflict protection (owner request, 2026-10-30). Performs the write only if
// expectedRevision matches the row's current revision (or the row doesn't exist yet — a brand
// new account's first save is always accepted regardless of what the client sent). Pass null for
// expectedRevision when the caller has no cached revision at all (treated the same as "new save").
// Single atomic statement — no explicit transaction/row lock needed, Postgres's own ON CONFLICT
// evaluation is atomic per row.
// Flat (non-discriminated-union) result shape deliberately — this project's tsconfig runs with
// strict/strictNullChecks off, under which TS does not narrow a discriminated union by its `ok`
// literal, so callers would need unsafe casts to read conflict/currentRevision/updatedAt/revision.
// Optional fields read as `T | undefined` instead, which works fine without strict mode.
//
// Only ever called from the new POST /pa/save-v2 (index.ts) — the legacy POST /pa/save endpoint
// is intentionally untouched and keeps calling the plain, unconditional savePASave() above, exactly
// as it always has, so no currently-installed Android/iOS build's cloud save behavior changes.
// Because only the new v2 endpoint reaches this function, it is unconditionally strict: an
// EXISTING row only accepts a save whose expectedRevision is a real number matching the row's
// current revision — null/missing never matches. (An earlier version of this function tried to
// keep one shared endpoint and added a strictSync flag to choose between a strict and a legacy
// WHERE clause; that legacy branch — `$3::int IS NULL OR revision = $3` — is exactly the hole a
// later review caught: null made it true even against an existing row. Splitting into two
// endpoints removes the need for that flag entirely instead of trying to parameterize around it.)
// A brand-new uid's first save is always accepted regardless of expectedRevision, via the
// ON CONFLICT's INSERT branch, which this WHERE never gates.
export async function savePASaveConditional(
  uid: string,
  saveJson: string,
  expectedRevision: number | null
): Promise<{
  ok: boolean;
  conflict: boolean;
  revision?: number;
  currentRevision?: number;
  updatedAt?: string | null;
}> {
  if (!pool || !dbAvailable) return { ok: false, conflict: false };
  try {
    // Best-effort rolling history backup, same as savePASave() above. Harmless if this attempt
    // turns out to be a conflict below — the archived row is just a copy of data that's still
    // the current row's own content, and gets trimmed back down to 3 on the next successful save.
    await query(
      `INSERT INTO pa_save_history (uid, save_json, saved_at)
       SELECT uid, save_json, now() FROM pa_save_data WHERE uid = $1`,
      [uid]
    );
    await query(
      `DELETE FROM pa_save_history WHERE id IN (
         SELECT id FROM pa_save_history WHERE uid = $1
         ORDER BY saved_at DESC OFFSET 3
       )`,
      [uid]
    );
    const result = await query(
      `INSERT INTO pa_save_data (uid, save_json, revision, updated_at)
       VALUES ($1, $2, 1, now())
       ON CONFLICT (uid) DO UPDATE SET
         save_json  = EXCLUDED.save_json,
         revision   = pa_save_data.revision + 1,
         updated_at = now()
       WHERE $3::int IS NOT NULL AND pa_save_data.revision = $3
       RETURNING revision`,
      [uid, saveJson, expectedRevision]
    );
    if (result === null) return { ok: false, conflict: false };
    if (result.length === 1) {
      _rememberPASaveText(uid, saveJson);
      return { ok: true, conflict: false, revision: Number(result[0].revision) };
    }
    // 0 rows returned: the row exists but its revision didn't match expectedRevision (a real
    // conflict — ON CONFLICT's UPDATE...WHERE excluded it, and since a conflict existed the
    // INSERT branch was never taken either). Fetch the current state to report it to the caller.
    const current = await query(`SELECT revision, updated_at FROM pa_save_data WHERE uid = $1`, [uid]);
    if (current?.length) {
      return { ok: false, conflict: true, currentRevision: Number(current[0].revision) || 1, updatedAt: current[0].updated_at };
    }
    // Row vanished between statements (e.g. account deletion mid-request) — not a real conflict.
    return { ok: false, conflict: false };
  } catch (err) {
    console.error('[DB] savePASaveConditional error:', err);
    return { ok: false, conflict: false };
  }
}

export async function loadPASaveHistory(uid: string): Promise<Array<{ saveJson: string; savedAt: string }>> {
  const rows = await query(
    `SELECT save_json, saved_at FROM pa_save_history WHERE uid = $1 ORDER BY saved_at DESC LIMIT 3`,
    [uid]
  );
  return (rows || []).map((r: any) => ({ saveJson: r.save_json, savedAt: r.saved_at }));
}

// Same read, but tells "this player has no save" (save: null) apart from "the database could not be
// read" (ok: false). The save endpoints must never answer "no save" for a failed read: the client
// would treat the account as brand new, and a save would be accepted without its regression check.
export async function readPASave(uid: string, queryRows = query):
  Promise<{ ok: boolean; save: { saveJson: string; updatedAt: string; revision: number } | null }> {
  let failed = false;
  const save = await loadPASave(uid, async (sql, params) => {
    const rows = await queryRows(sql, params);
    if (rows === null) failed = true;
    return rows;
  });
  return { ok: !failed, save };
}

// The last known text of recently used saves. A save is 0.4 MB on average and up to 1.2 MB, and the
// database sits in another region, so transferring it for every save and status request filled all
// connections whenever that link was slow (2026-12-12). The database stays the only authority: every
// read still goes to it and compares md5(save_json) of the current row, so this copy is used only
// when it is byte for byte identical. The revision is not enough, some writes do not raise it.
const PA_SAVE_TEXT_MAX_CHARS = 60_000_000;
const _paSaveText = new Map<string, { text: string; md5: string }>();
let _paSaveTextChars = 0;

function _forgetPASaveText(uid: string): void {
  const old = _paSaveText.get(uid);
  if (!old) return;
  _paSaveTextChars -= old.text.length;
  _paSaveText.delete(uid);
}

function _rememberPASaveText(uid: string, text: string): void {
  _forgetPASaveText(uid);
  _paSaveText.set(uid, { text, md5: createHash('md5').update(text, 'utf8').digest('hex') });
  _paSaveTextChars += text.length;
  while (_paSaveTextChars > PA_SAVE_TEXT_MAX_CHARS && _paSaveText.size > 1)
    _forgetPASaveText(_paSaveText.keys().next().value as string);
}

export async function loadPASave(uid: string, queryRows = query): Promise<{ saveJson: string; updatedAt: string; revision: number } | null> {
  const known = _paSaveText.get(uid);
  const rows = known
    ? await queryRows(
        `SELECT CASE WHEN md5(save_json) = $2 THEN NULL ELSE save_json END AS save_json, updated_at, revision
         FROM pa_save_data WHERE uid = $1`,
        [uid, known.md5]
      )
    : await queryRows(
        `SELECT save_json, updated_at, revision FROM pa_save_data WHERE uid = $1`,
        [uid]
      );
  if (!rows?.length) return null;
  // save_json is NOT NULL in the table, so null here only means "identical to the known text".
  const saveJson: string = rows[0].save_json === null && known ? known.text : rows[0].save_json;
  if (!known || saveJson !== known.text) _rememberPASaveText(uid, saveJson);
  return { saveJson, updatedAt: rows[0].updated_at, revision: Number(rows[0].revision) || 1 };
}

// Permanently removes every Patient Angler record that is keyed to a Firebase UID.
// This intentionally excludes global configuration/event rows, which are not user data.
// The caller deletes the Firebase Auth user only after this transaction commits so a
// transient database failure never leaves personal data behind without an identity that
// can authenticate a retry.
export async function deletePAAccountData(uid: string): Promise<boolean> {
  if (!pool || !dbAvailable) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Rows which reference other per-user rows are deleted first.
    await client.query(
      `DELETE FROM pa_bottle_codes
       WHERE created_by = $1
          OR bottle_id IN (SELECT bottle_id FROM aci_bottles WHERE uid = $1)`,
      [uid]
    );
    await client.query('DELETE FROM pa_referral_uses WHERE uid = $1 OR referrer_uid = $1', [uid]);

    const deletes = [
      'DELETE FROM aci_cast_tokens WHERE uid = $1',
      'DELETE FROM aci_results WHERE uid = $1',
      'DELETE FROM aci_reward_claims WHERE uid = $1',
      'DELETE FROM aci_trophies WHERE uid = $1',
      'DELETE FROM aci_winner_cooldowns WHERE uid = $1',
      'DELETE FROM aci_cast_counts WHERE uid = $1',
      'DELETE FROM aci_bottles WHERE uid = $1',
      'DELETE FROM ei_lb_claims WHERE uid = $1',
      'DELETE FROM pa_ei_saves WHERE uid = $1',
      'DELETE FROM ei_leaderboard WHERE uid = $1',
      'DELETE FROM pa_community_lb_claims WHERE player_id = $1',
      'DELETE FROM pa_community_claims WHERE player_id = $1',
      'DELETE FROM pa_community_contributions WHERE player_id = $1',
      'DELETE FROM pa_player_daily_progress WHERE player_id = $1',
      'DELETE FROM pa_player_active_hours WHERE player_id = $1',
      'DELETE FROM pa_player_milestones WHERE player_id = $1',
      'DELETE FROM pa_player_progress WHERE player_id = $1',
      'DELETE FROM pa_voided_purchases WHERE player_id = $1',
      'DELETE FROM pa_purchase_receipts WHERE player_id = $1',
      'DELETE FROM pa_codes_used WHERE uid = $1',
      'DELETE FROM pa_referral_codes WHERE uid = $1',
      'DELETE FROM pa_corrections WHERE uid = $1',
      'DELETE FROM pa_mythic_items WHERE uid = $1',
      'DELETE FROM pa_mythic_state WHERE uid = $1',
      'DELETE FROM pa_save_history WHERE uid = $1',
      'DELETE FROM pa_save_data WHERE uid = $1',
    ];
    for (const sql of deletes) await client.query(sql, [uid]);

    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[DB] deletePAAccountData error:', err);
    return false;
  } finally {
    client.release();
  }
}

// Returns pending corrections for a uid WITHOUT deleting them (for admin preview).
export async function peekPACorrections(uid: string): Promise<{ corrections: Record<string, any>; createdAt: string } | null> {
  const rows = await query(
    `SELECT corrections_json, created_at FROM pa_corrections WHERE uid = $1`,
    [uid]
  );
  if (!rows?.length) return null;
  try { return { corrections: JSON.parse(rows[0].corrections_json), createdAt: rows[0].created_at }; } catch { return null; }
}

// Returns pending corrections for a uid and deletes them (one-shot delivery).
export async function popPACorrections(uid: string): Promise<Record<string, any> | null> {
  const rows = await query(
    `DELETE FROM pa_corrections WHERE uid = $1 RETURNING corrections_json`,
    [uid]
  );
  if (!rows?.length) return null;
  try { return JSON.parse(rows[0].corrections_json); } catch { return null; }
}

// Upserts an admin correction for a uid (overwrites any existing pending correction).
export async function setPACorrections(uid: string, corrections: Record<string, any>): Promise<boolean> {
  if (!pool || !dbAvailable) return false;
  try {
    await query(
      `INSERT INTO pa_corrections (uid, corrections_json, created_at)
       VALUES ($1, $2, now())
       ON CONFLICT (uid) DO UPDATE SET corrections_json = EXCLUDED.corrections_json, created_at = now()`,
      [uid, JSON.stringify(corrections)]
    );
    return true;
  } catch (err) {
    console.error('[DB] setPACorrections error:', err);
    return false;
  }
}

export async function exportAllPASaves(): Promise<Array<{ uid: string; save: any; updatedAt: string }> | null> {
  const rows = await query(`SELECT uid, save_json, updated_at FROM pa_save_data ORDER BY updated_at DESC`);
  if (!rows) return null;
  return rows.map((r: any) => ({
    uid:       r.uid,
    save:      JSON.parse(r.save_json),
    updatedAt: r.updated_at,
  }));
}

// ─── Patient Angler Redeem Codes ──────────────────────────────────────────────

export async function checkAndRecordPARedeem(
  uid: string,
  code: string
): Promise<'ok' | 'already_redeemed' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO pa_codes_used (code, uid) VALUES ($1, $2)`,
      [code, uid]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_redeemed'; // unique violation = already used
    console.error('[DB] pa redeem error:', err);
    return 'error';
  }
}

// Same as checkAndRecordPARedeem, but for codes with a total-use cap (e.g. "first 5 players").
// The count check and the insert run under one per-code transaction lock, so players redeeming at
// the same moment cannot both pass the check and push the code past its cap.
export async function checkAndRecordPARedeemCapped(
  uid: string,
  code: string,
  maxUses: number
): Promise<'ok' | 'already_redeemed' | 'max_uses_reached' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, ['pa_code_cap:' + code]);
    const dup = await client.query(`SELECT 1 FROM pa_codes_used WHERE code = $1 AND uid = $2`, [code, uid]);
    if (dup.rowCount) { await client.query('ROLLBACK'); return 'already_redeemed'; }
    const cnt = await client.query(`SELECT COUNT(*)::INT AS n FROM pa_codes_used WHERE code = $1`, [code]);
    if ((cnt.rows[0]?.n ?? 0) >= maxUses) { await client.query('ROLLBACK'); return 'max_uses_reached'; }
    await client.query(`INSERT INTO pa_codes_used (code, uid) VALUES ($1, $2)`, [code, uid]);
    await client.query('COMMIT');
    return 'ok';
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') return 'already_redeemed';
    console.error('[DB] pa capped redeem error:', err);
    return 'error';
  } finally {
    client.release();
  }
}

// ─── Push Tokens ───────────────────────────────────────────────────────────────

export async function upsertPushToken(playerId: string, token: string, platform: string): Promise<boolean> {
  const rows = await query(`
    INSERT INTO push_tokens (player_id, token, platform, updated_at)
    VALUES ($1, $2, $3, now())
    ON CONFLICT (token) DO UPDATE
      SET player_id  = EXCLUDED.player_id,
          platform   = EXCLUDED.platform,
          updated_at = now()
    RETURNING id
  `, [playerId, token, platform]);
  return (rows?.length ?? 0) > 0;
}

export async function getPushTokenCount(): Promise<number> {
  const rows = await query(`SELECT COUNT(*)::INT AS total FROM push_tokens`);
  return rows?.[0]?.total ?? 0;
}

export async function getPlayerPushToken(playerId: string): Promise<string | null> {
  const rows = await query(
    `SELECT token FROM push_tokens WHERE player_id = $1 ORDER BY updated_at DESC LIMIT 1`,
    [playerId]
  );
  return rows?.[0]?.token ?? null;
}

// ─── Promo Codes ───────────────────────────────────────────────────────────────

// Returns 'ok' | 'already_redeemed' | 'max_uses_reached' | 'error'
export async function checkAndRecordPromoRedemption(
  playerId: string,
  code: string,
  maxUses: number = 999999
): Promise<'ok' | 'already_redeemed' | 'max_uses_reached' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    if (maxUses < 999999) {
      const countRow = await pool.query(
        `SELECT COUNT(*)::INT AS n FROM promo_redemptions WHERE code = $1`,
        [code]
      );
      if ((countRow.rows[0]?.n ?? 0) >= maxUses) return 'max_uses_reached';
    }
    await pool.query(
      `INSERT INTO promo_redemptions (code, player_id) VALUES ($1, $2)`,
      [code, playerId]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_redeemed';
    console.error('[DB] promo redemption error:', err);
    return 'error';
  }
}

export async function getPromoStats(): Promise<any[]> {
  const rows = await query(`
    SELECT code, COUNT(*)::INT AS redemptions, MAX(redeemed_at) AS last_redeemed_at
    FROM promo_redemptions
    GROUP BY code
    ORDER BY redemptions DESC
  `);
  return rows || [];
}

// ─── Economy Integrity ─────────────────────────────────────────────────────────

// Returns null when player has never been through the validation system yet
export async function getTrustedDiamonds(playerId: string): Promise<number | null> {
  const rows = await query(
    `SELECT trusted_diamonds FROM players WHERE player_id = $1`,
    [playerId]
  );
  if (!rows?.length) return null;
  return rows[0].trusted_diamonds ?? null;
}

export async function setTrustedDiamonds(playerId: string, diamonds: number): Promise<void> {
  await query(
    `UPDATE players SET trusted_diamonds = $1 WHERE player_id = $2`,
    [diamonds, playerId]
  );
}

// Atomic increment — used when server issues a reward (promo code, inbox claim)
// COALESCE handles the NULL bootstrap case: first server-issued reward sets the ceiling
export async function addTrustedDiamonds(playerId: string, amount: number): Promise<void> {
  await query(
    `UPDATE players SET trusted_diamonds = COALESCE(trusted_diamonds, 0) + $1 WHERE player_id = $2`,
    [amount, playerId]
  );
}

// ─── KOTH Leaderboards ────────────────────────────────────────────────────────

// Weekly KOTH leaderboard — top 20 players by 1st-place finishes in KOTH mode.
// period 'current' = this calendar week (Mon 00:00 UTC onward)
// period 'prev'    = the week that just ended (useful for prize distribution)
export async function getKothWeeklyLeaderboard(
  playerId: string,
  period: 'current' | 'prev' = 'current'
): Promise<{ weekly: any[]; playerRank: number | null; playerWins: number } | null> {
  const timeFilter = period === 'prev'
    ? `AND played_at >= date_trunc('week', now() - interval '7 days')
       AND played_at <  date_trunc('week', now())`
    : `AND played_at >= date_trunc('week', now())`;

  const rows = await query(`
    WITH wins_cte AS (
      SELECT
        p.player_id,
        p.player_name,
        p.avatar,
        COUNT(*)::INT AS wins
      FROM game_results gr
      JOIN players p ON p.player_id = gr.player_id
      WHERE gr.mode = 'koth'
        AND gr.placement = 1
        ${timeFilter}
      GROUP BY p.player_id, p.player_name, p.avatar
    ),
    ranked AS (
      SELECT *, RANK() OVER (ORDER BY wins DESC)::INT AS rank
      FROM wins_cte
    )
    SELECT * FROM ranked ORDER BY rank ASC LIMIT 20
  `);

  if (!rows) return null;

  const playerRow = rows.find((r: any) => r.player_id === playerId);
  let playerRank: number | null = playerRow ? playerRow.rank : null;
  let playerWins: number        = playerRow ? playerRow.wins : 0;

  // Player is outside top 20 — do a targeted rank lookup
  if (!playerRow) {
    const fallbackRows = await query(`
      WITH wins_cte AS (
        SELECT player_id, COUNT(*)::INT AS wins
        FROM game_results
        WHERE mode = 'koth' AND placement = 1
          ${timeFilter}
        GROUP BY player_id
      )
      SELECT wins, RANK() OVER (ORDER BY wins DESC)::INT AS rank
      FROM wins_cte
      WHERE player_id = $1
    `, [playerId]);
    if (fallbackRows?.length) {
      playerRank = fallbackRows[0].rank;
      playerWins = fallbackRows[0].wins;
    }
  }

  return {
    weekly: rows.map((r: any) => ({
      rank:        r.rank,
      player_id:   r.player_id,
      player_name: r.player_name,
      avatar:      r.avatar,
      wins:        r.wins,
    })),
    playerRank,
    playerWins,
  };
}

// Daily KOTH stats — player's percentile among all KOTH players today.
// Percentile is rank/totalPlayers * 100 (lower = better: rank 1 of 100 = 1%).
export async function getKothDailyStats(
  playerId: string
): Promise<{
  leaderboard:      any[];
  playerRank:       number | null;
  playerPercentile: number | null;
  playerWins:       number;
  totalPlayers:     number;
} | null> {
  // Total distinct players who entered a KOTH game today (denominator for percentile)
  const countRows = await query(`
    SELECT COUNT(DISTINCT player_id)::INT AS total
    FROM game_results
    WHERE mode = 'koth'
      AND played_at >= date_trunc('day', now())
  `);
  if (!countRows) return null;
  const totalPlayers: number = countRows[0]?.total ?? 0;

  // Top 50 KOTH winners today ranked by win count
  const rows = await query(`
    WITH wins_cte AS (
      SELECT
        p.player_id,
        p.player_name,
        p.avatar,
        COUNT(*)::INT AS wins
      FROM game_results gr
      JOIN players p ON p.player_id = gr.player_id
      WHERE gr.mode = 'koth'
        AND gr.placement = 1
        AND gr.played_at >= date_trunc('day', now())
      GROUP BY p.player_id, p.player_name, p.avatar
    ),
    ranked AS (
      SELECT *, RANK() OVER (ORDER BY wins DESC)::INT AS rank
      FROM wins_cte
    )
    SELECT * FROM ranked ORDER BY rank ASC LIMIT 50
  `);
  if (!rows) return null;

  const playerRow = rows.find((r: any) => r.player_id === playerId);
  let playerRank:       number | null = null;
  let playerPercentile: number | null = null;
  let playerWins = 0;

  if (playerRow && totalPlayers > 0) {
    playerRank       = playerRow.rank;
    playerWins       = playerRow.wins;
    playerPercentile = Math.ceil((playerRank / totalPlayers) * 100);
  }

  return {
    leaderboard: rows.slice(0, 20).map((r: any) => ({
      rank:        r.rank,
      player_id:   r.player_id,
      player_name: r.player_name,
      avatar:      r.avatar,
      wins:        r.wins,
    })),
    playerRank,
    playerPercentile,
    playerWins,
    totalPlayers,
  };
}

// ─── KOTH Claim Functions ─────────────────────────────────────────────────────

// Server-side KOTH daily reward claim. Uses server's current UTC date.
// Returns null on DB error, otherwise an ok/reason object.
export async function claimKothDailyReward(
  playerId: string
): Promise<{ ok: boolean; reason?: string; tier?: string; diamonds?: number } | null> {
  if (!pool || !dbAvailable) return null;

  const dailyStats = await getKothDailyStats(playerId);
  if (!dailyStats) return null;

  const { playerPercentile } = dailyStats;
  if (playerPercentile === null) return { ok: false, reason: 'not_ranked' };

  const TIERS = [
    { tier: 'TOP 1%', maxPct: 1,  diamonds: 125 },
    { tier: 'TOP 3%', maxPct: 3,  diamonds: 75  },
    { tier: 'TOP 5%', maxPct: 5,  diamonds: 25  },
  ];
  const eligible = TIERS.find(t => playerPercentile <= t.maxPct);
  if (!eligible) return { ok: false, reason: 'not_eligible' };

  const todayUtc = new Date().toISOString().slice(0, 10); // "YYYY-MM-DD" UTC

  try {
    await pool.query(
      `INSERT INTO koth_daily_claims (player_id, claim_date, tier, diamonds)
       VALUES ($1, $2::date, $3, $4)`,
      [playerId, todayUtc, eligible.tier, eligible.diamonds]
    );
  } catch (err: any) {
    if (err.code === '23505') return { ok: false, reason: 'already_claimed' };
    console.error('[DB] koth_daily_claims insert error:', err);
    return null;
  }

  await addTrustedDiamonds(playerId, eligible.diamonds);
  return { ok: true, tier: eligible.tier, diamonds: eligible.diamonds };
}

// Server-side KOTH weekly prize claim. weekStart: ISO Monday date "YYYY-MM-DD".
// Uses ROW_NUMBER (not RANK) for deterministic tiebreaking so prizes are never over-distributed.
// Returns null on DB error, otherwise an ok/reason object.
export async function claimKothWeeklyPrize(
  playerId: string,
  weekStart: string
): Promise<{ ok: boolean; reason?: string; rank?: number; prize?: number } | null> {
  if (!pool || !dbAvailable) return null;

  // Deterministic tiebreaker: player_id ASC so ties always resolve the same way
  const rankRows = await query(`
    WITH wins_cte AS (
      SELECT player_id, COUNT(*)::INT AS wins
      FROM game_results
      WHERE mode = 'koth'
        AND placement = 1
        AND played_at >= $1::date
        AND played_at <  $1::date + INTERVAL '7 days'
      GROUP BY player_id
    )
    SELECT
      player_id,
      wins,
      ROW_NUMBER() OVER (ORDER BY wins DESC, player_id ASC)::INT AS prize_rank
    FROM wins_cte
    WHERE player_id = $2
  `, [weekStart, playerId]);

  if (!rankRows || rankRows.length === 0) return { ok: false, reason: 'not_ranked' };
  const prizeRank: number = rankRows[0].prize_rank;
  if (prizeRank > 3) return { ok: false, reason: 'not_top3' };

  // Server-authoritative pool: every game_results row for KOTH = one paid entry fee
  const poolRows = await query(`
    SELECT COUNT(*)::INT AS game_count
    FROM game_results
    WHERE mode = 'koth'
      AND played_at >= $1::date
      AND played_at <  $1::date + INTERVAL '7 days'
  `, [weekStart]);
  const gameCount: number = poolRows?.[0]?.game_count ?? 0;
  const PRIZES = [0.60, 0.25, 0.15];
  const prize = Math.floor(gameCount * 50 * 0.5 * PRIZES[prizeRank - 1]);

  try {
    await pool.query(
      `INSERT INTO koth_prize_claims (player_id, week_start, rank, prize)
       VALUES ($1, $2::date, $3, $4)`,
      [playerId, weekStart, prizeRank, prize]
    );
  } catch (err: any) {
    if (err.code === '23505') {
      // Already claimed — return the stored result so the client can apply it
      const existing = await query(
        `SELECT rank, prize FROM koth_prize_claims WHERE player_id = $1 AND week_start = $2::date`,
        [playerId, weekStart]
      );
      if (existing?.length) {
        return { ok: false, reason: 'already_claimed', rank: existing[0].rank, prize: existing[0].prize };
      }
      return { ok: false, reason: 'already_claimed' };
    }
    console.error('[DB] koth_prize_claims insert error:', err);
    return null;
  }

  if (prize > 0) await addTrustedDiamonds(playerId, prize);

  const placeLabels = ['1st', '2nd', '3rd'];
  await createPlayerNotification(
    playerId,
    `👑 KOTH ${placeLabels[prizeRank - 1]} Place Prize!`,
    `You finished #${prizeRank} in King of the Hill this week and earned 💎 ${prize.toLocaleString()} diamonds!`,
    'reward',
    'diamonds',
    prize
  );

  return { ok: true, rank: prizeRank, prize };
}

// ─── IAP Purchase Receipts ────────────────────────────────────────────────────

// Returns 'ok' | 'already_processed' | 'error'
export async function recordPurchaseReceipt(
  playerId: string,
  productId: string,
  purchaseToken: string,
  orderId: string,
  grantedJson: string
): Promise<'ok' | 'already_processed' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO purchase_receipts (player_id, product_id, purchase_token, order_id, granted_json)
       VALUES ($1, $2, $3, $4, $5)`,
      [playerId, productId, purchaseToken, orderId || '', grantedJson]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_processed';
    console.error('[DB] recordPurchaseReceipt error:', err);
    return 'error';
  }
}

// Returns the granted_json for an already-processed token, or null if not found.
export async function getPurchaseReceipt(purchaseToken: string): Promise<string | null> {
  const rows = await query(
    `SELECT granted_json FROM purchase_receipts WHERE purchase_token = $1`,
    [purchaseToken]
  );
  return rows && rows.length > 0 ? rows[0].granted_json : null;
}

// Patient Angler IAP receipt functions — use pa_purchase_receipts (TEXT player_id).
// Cannot use the shared purchase_receipts table because that table requires UUID player IDs
// and PA uses Firebase UIDs which are not valid UUIDs.

export async function recordPAPurchaseReceipt(
  playerId: string,
  productId: string,
  purchaseToken: string,
  orderId: string,
  grantedJson: string
): Promise<'ok' | 'already_processed' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO pa_purchase_receipts (player_id, product_id, purchase_token, order_id, granted_json)
       VALUES ($1, $2, $3, $4, $5)`,
      [playerId, productId, purchaseToken, orderId || '', grantedJson]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_processed';
    console.error('[DB] recordPAPurchaseReceipt error:', err);
    return 'error';
  }
}

export async function getPAPurchaseReceipt(purchaseToken: string): Promise<string | null> {
  const rows = await query(
    `SELECT granted_json FROM pa_purchase_receipts WHERE purchase_token = $1`,
    [purchaseToken]
  );
  return rows && rows.length > 0 ? rows[0].granted_json : null;
}

// Returns the set of product IDs that have been verified and granted for a given PA uid.
// Used by validatePASave to detect non-consumable flags set without a real purchase.
export async function getPAVerifiedProductIds(uid: string): Promise<Set<string>> {
  const rows = await query(
    `SELECT product_id FROM pa_purchase_receipts WHERE player_id = $1`,
    [uid]
  );
  return new Set((rows || []).map((r: any) => r.product_id as string));
}

// Returns the full receipt row for a purchase token (player_id, product_id, granted_json).
export async function getPAPurchaseReceiptFull(
  purchaseToken: string
): Promise<{ playerId: string; productId: string; grantedJson: string } | null> {
  const rows = await query(
    `SELECT player_id, product_id, granted_json FROM pa_purchase_receipts WHERE purchase_token = $1`,
    [purchaseToken]
  );
  if (!rows?.length) return null;
  return { playerId: rows[0].player_id, productId: rows[0].product_id, grantedJson: rows[0].granted_json };
}

// Returns true if this voided purchase token has already been processed (reversed).
export async function isPAVoidedPurchaseProcessed(purchaseToken: string): Promise<boolean> {
  const rows = await query(
    `SELECT 1 FROM pa_voided_purchases WHERE purchase_token = $1`,
    [purchaseToken]
  );
  return !!(rows && rows.length > 0);
}

// Records a voided purchase as processed (idempotent via ON CONFLICT DO NOTHING).
export async function recordPAVoidedPurchase(
  purchaseToken: string,
  playerId: string,
  productId: string,
  voidedAt: Date
): Promise<void> {
  if (!pool || !dbAvailable) return;
  try {
    await pool.query(
      `INSERT INTO pa_voided_purchases (purchase_token, player_id, product_id, voided_at)
       VALUES ($1, $2, $3, $4) ON CONFLICT (purchase_token) DO NOTHING`,
      [purchaseToken, playerId, productId, voidedAt]
    );
  } catch (err) {
    console.error('[DB] recordPAVoidedPurchase error:', err);
  }
}

// Returns all processed purchase tokens for a player (used by restore to skip already-granted items).
export async function getProcessedTokens(playerId: string): Promise<Set<string>> {
  const rows = await query(
    `SELECT purchase_token FROM purchase_receipts WHERE player_id = $1`,
    [playerId]
  );
  return new Set((rows || []).map((r: any) => r.purchase_token));
}

// Returns aggregated spend stats derived from purchase_receipts — used to re-hydrate
// whale achievement progress (totalSpentCents etc.) after a localStorage wipe.
export async function getPurchaseSpendStats(playerId: string): Promise<{
  totalSpentCents: number;
  singlePurchaseMax: number;
  bundlesBought: number;
  purchaseCount: number;
} | null> {
  const rows = await query(
    `SELECT
       COUNT(*)::int                                                                    AS purchase_count,
       COALESCE(SUM(ROUND((granted_json::jsonb->>'priceVal')::numeric * 100)), 0)::int AS total_spent_cents,
       COALESCE(MAX(ROUND((granted_json::jsonb->>'priceVal')::numeric * 100)), 0)::int AS single_purchase_max,
       COUNT(CASE WHEN granted_json::jsonb ? 'bundleId' THEN 1 END)::int              AS bundles_bought
     FROM purchase_receipts
     WHERE player_id = $1`,
    [playerId]
  );
  if (!rows || rows.length === 0) return null;
  return {
    totalSpentCents:   Number(rows[0].total_spent_cents),
    singlePurchaseMax: Number(rows[0].single_purchase_max),
    bundlesBought:     Number(rows[0].bundles_bought),
    purchaseCount:     Number(rows[0].purchase_count),
  };
}

// ─── Ring Grants & Trades ─────────────────────────────────────────────────────

function _uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// Issue a new ring grant — called by the server's spin endpoint.
export async function createRingGrant(
  playerId: string, ringId: string, rarityId: string, spinType: string
): Promise<string | null> {
  const grantId = _uuid();
  const rows = await query(
    `INSERT INTO ring_grants (grant_id, player_id, ring_id, rarity_id, spin_type)
     VALUES ($1, $2, $3, $4, $5) RETURNING grant_id`,
    [grantId, playerId, ringId, rarityId, spinType]
  );
  return rows && rows.length > 0 ? rows[0].grant_id : null;
}

// Validate a grant belongs to the correct player and ring, and is not already in trade.
// Returns: 'ok' | 'not_found' | 'wrong_player' | 'wrong_ring' | 'already_in_trade' | 'traded'
export async function validateRingGrant(
  grantId: string, playerId: string, ringId: string
): Promise<string> {
  const rows = await query(
    `SELECT player_id, ring_id, status FROM ring_grants WHERE grant_id = $1`,
    [grantId]
  );
  if (!rows || rows.length === 0) return 'not_found';
  const g = rows[0];
  if (g.player_id !== playerId)  return 'wrong_player';
  if (g.ring_id   !== ringId)    return 'wrong_ring';
  if (g.status === 'in_trade')   return 'already_in_trade';
  if (g.status === 'traded')     return 'traded';
  return 'ok';
}

// Create a trade code — marks the grant as 'in_trade' and inserts into ring_trades.
export async function createRingTrade(
  playerId: string, grantId: string, ringId: string
): Promise<string | null> {
  if (!pool || !dbAvailable) return null;
  // Generate a human-readable 8-char code
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'R-';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];

  try {
    await pool.query('BEGIN');
    await pool.query(
      `UPDATE ring_grants SET status = 'in_trade' WHERE grant_id = $1 AND status = 'held'`,
      [grantId]
    );
    await pool.query(
      `INSERT INTO ring_trades (trade_code, grant_id, seller_id, ring_id)
       VALUES ($1, $2, $3, $4)`,
      [code, grantId, playerId, ringId]
    );
    await pool.query('COMMIT');
    return code;
  } catch (err: any) {
    await pool.query('ROLLBACK').catch(() => {});
    console.error('[DB] createRingTrade error:', err);
    return null;
  }
}

// Accept a trade — transfers the ring to the claimer.
// Returns { ringId, rarityId, newGrantId } on success, or null on failure.
export async function acceptRingTrade(
  claimerPlayerId: string, tradeCode: string
): Promise<{ ringId: string; rarityId: string; newGrantId: string } | null | 'not_found' | 'expired' | 'self'> {
  if (!pool || !dbAvailable) return null;

  const rows = await query(
    `SELECT t.grant_id, t.seller_id, t.ring_id, t.status, t.expires_at,
            g.rarity_id, g.spin_type
     FROM ring_trades t
     JOIN ring_grants g ON g.grant_id = t.grant_id
     WHERE t.trade_code = $1`,
    [tradeCode]
  );
  if (!rows || rows.length === 0) return 'not_found';
  const trade = rows[0];
  if (trade.status !== 'active') return 'not_found';
  if (new Date(trade.expires_at) < new Date()) return 'expired';
  if (trade.seller_id === claimerPlayerId) return 'self';

  const newGrantId = _uuid();
  try {
    await pool.query('BEGIN');
    // Mark old grant as traded
    await pool.query(
      `UPDATE ring_grants SET status = 'traded' WHERE grant_id = $1`,
      [trade.grant_id]
    );
    // Mark trade as completed
    await pool.query(
      `UPDATE ring_trades SET status = 'completed' WHERE trade_code = $1`,
      [tradeCode]
    );
    // Issue new grant to claimer
    await pool.query(
      `INSERT INTO ring_grants (grant_id, player_id, ring_id, rarity_id, spin_type)
       VALUES ($1, $2, $3, $4, $5)`,
      [newGrantId, claimerPlayerId, trade.ring_id, trade.rarity_id, 'trade']
    );
    await pool.query('COMMIT');
    return { ringId: trade.ring_id, rarityId: trade.rarity_id, newGrantId };
  } catch (err: any) {
    await pool.query('ROLLBACK').catch(() => {});
    console.error('[DB] acceptRingTrade error:', err);
    return null;
  }
}

// Cancel a trade — returns the grant to 'held' status.
export async function cancelRingTrade(
  playerId: string, tradeCode: string
): Promise<boolean> {
  if (!pool || !dbAvailable) return false;
  const rows = await query(
    `SELECT grant_id, seller_id FROM ring_trades WHERE trade_code = $1 AND status = 'active'`,
    [tradeCode]
  );
  if (!rows || rows.length === 0) return false;
  if (rows[0].seller_id !== playerId) return false;

  try {
    await pool.query('BEGIN');
    await pool.query(
      `UPDATE ring_grants SET status = 'held' WHERE grant_id = $1`,
      [rows[0].grant_id]
    );
    await pool.query(
      `UPDATE ring_trades SET status = 'cancelled' WHERE trade_code = $1`,
      [tradeCode]
    );
    await pool.query('COMMIT');
    return true;
  } catch (err: any) {
    await pool.query('ROLLBACK').catch(() => {});
    return false;
  }
}

// ─── Practice Scores ──────────────────────────────────────────────────────────

// UPSERT a player's practice score — only advances the columns that improved.
export async function upsertPracticeScore(
  playerId: string,
  playerName: string,
  avatar: string,
  taps30s: number,
  reactionMs: number
): Promise<void> {
  await query(`
    INSERT INTO practice_scores (player_id, player_name, avatar, best_taps_30s, best_reaction_ms, updated_at)
    VALUES ($1, $2, $3, $4, $5, now())
    ON CONFLICT (player_id) DO UPDATE
      SET player_name      = EXCLUDED.player_name,
          avatar           = EXCLUDED.avatar,
          best_taps_30s    = GREATEST(practice_scores.best_taps_30s,    EXCLUDED.best_taps_30s),
          best_reaction_ms = CASE
            WHEN EXCLUDED.best_reaction_ms > 0
             AND (practice_scores.best_reaction_ms = 0
                  OR EXCLUDED.best_reaction_ms < practice_scores.best_reaction_ms)
            THEN EXCLUDED.best_reaction_ms
            ELSE practice_scores.best_reaction_ms
          END,
          updated_at       = now()
  `, [playerId, playerName, avatar, taps30s, reactionMs]);
}

// Top 10 by taps (descending) and top 10 by reaction (ascending, 0s excluded).
export async function getPracticeLeaderboard(): Promise<{
  taps: any[];
  reaction: any[];
} | null> {
  const [taps, reaction] = await Promise.all([
    query(`
      SELECT player_id, player_name, avatar, best_taps_30s AS value
      FROM practice_scores
      WHERE best_taps_30s > 0
      ORDER BY best_taps_30s DESC
      LIMIT 10
    `),
    query(`
      SELECT player_id, player_name, avatar, best_reaction_ms AS value
      FROM practice_scores
      WHERE best_reaction_ms > 0
      ORDER BY best_reaction_ms ASC
      LIMIT 10
    `),
  ]);
  if (taps === null && reaction === null) return null;
  return { taps: taps || [], reaction: reaction || [] };
}

// ─── Gauntlet MMR ─────────────────────────────────────────────────────────────

export async function upsertGauntletMMR(
  playerId: string, newMmr: number, isWin: boolean
): Promise<void> {
  if (!pool) return;
  try {
    // Fetch current name/avatar from players table for the leaderboard
    const pRows = await pool.query(
      `SELECT player_name, avatar FROM players WHERE player_id = $1`, [playerId]
    );
    const name   = pRows.rows[0]?.player_name || '';
    const avatar = pRows.rows[0]?.avatar || '🔥';

    await pool.query(`
      INSERT INTO gauntlet_mmr (player_id, player_name, avatar, mmr, peak_mmr, total_games, total_wins, updated_at)
      VALUES ($1, $2, $3, $4, $4, 1, $5, now())
      ON CONFLICT (player_id) DO UPDATE SET
        player_name = EXCLUDED.player_name,
        avatar      = EXCLUDED.avatar,
        mmr         = EXCLUDED.mmr,
        peak_mmr    = GREATEST(gauntlet_mmr.peak_mmr, EXCLUDED.mmr),
        total_games = gauntlet_mmr.total_games + 1,
        total_wins  = gauntlet_mmr.total_wins + $5,
        updated_at  = now()
    `, [playerId, name, avatar, newMmr, isWin ? 1 : 0]);
  } catch (e: any) {
    console.error('[DB] upsertGauntletMMR error:', e?.message);
  }
}

export async function recordGauntletResult(
  sessionId: string, playerId: string,
  placement: number, score: number, taps: number,
  mmrBefore: number, mmrDelta: number
): Promise<void> {
  await query(`
    INSERT INTO gauntlet_results (session_id, player_id, placement, score, taps, mmr_before, mmr_delta)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
  `, [sessionId, playerId, placement, score, taps, mmrBefore, mmrDelta]);
}

export async function getGauntletMMR(playerId: string): Promise<{
  mmr: number; peak_mmr: number; total_games: number; total_wins: number;
} | null> {
  const rows = await query(
    `SELECT mmr, peak_mmr, total_games, total_wins FROM gauntlet_mmr WHERE player_id = $1`,
    [playerId]
  );
  if (!rows || rows.length === 0) return null;
  return rows[0];
}

export async function getGauntletLeaderboard(playerId?: string): Promise<any[] | null> {
  if (!pool) return null;
  try {
    const rows = await pool.query(`
      SELECT
        player_name, avatar, mmr, peak_mmr, total_games, total_wins,
        RANK() OVER (ORDER BY mmr DESC) AS rank,
        player_id = $1 AS is_me
      FROM gauntlet_mmr
      ORDER BY mmr DESC
      LIMIT 50
    `, [playerId || '']);
    return rows.rows;
  } catch (e: any) {
    console.error('[DB] getGauntletLeaderboard error:', e?.message);
    return null;
  }
}

// Returns 'ok' | 'already_claimed' | 'not_eligible' | 'error'
export async function claimGauntletWeeklyReward(
  playerId: string,
  weekStart: string,
  rank: number,
  total: number,
  spins: number,
  diamonds: number
): Promise<'ok' | 'already_claimed' | 'not_eligible' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO gauntlet_weekly_claims (player_id, week_start, rank, total, spins, diamonds)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [playerId, weekStart, rank, total, spins, diamonds]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_claimed';
    console.error('[DB] gauntlet weekly claim error:', err?.message);
    return 'error';
  }
}

// ─── Trophy Road Milestone Claims ─────────────────────────────────────────────

export async function recordTrophyMilestoneClaim(
  playerId: string, milestonePts: number
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO trophy_milestone_claims (player_id, milestone_pts) VALUES ($1, $2)`,
      [playerId, milestonePts]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_claimed';
    console.error('[DB] trophy milestone claim error:', err?.message);
    return 'error';
  }
}

// ─── Achievement Unlocks ───────────────────────────────────────────────────────

export async function recordAchievementUnlock(
  playerId: string, achievementId: string
): Promise<'ok' | 'already_unlocked' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO achievement_unlocks (player_id, achievement_id) VALUES ($1, $2)`,
      [playerId, achievementId]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_unlocked';
    console.error('[DB] achievement unlock error:', err?.message);
    return 'error';
  }
}

// Returns true if the player has already unlocked this achievement
export async function hasAchievementUnlock(playerId: string, achievementId: string): Promise<boolean> {
  const rows = await query(
    `SELECT 1 FROM achievement_unlocks WHERE player_id = $1 AND achievement_id = $2`,
    [playerId, achievementId]
  );
  return (rows?.length ?? 0) > 0;
}

// ─── Ad Reward Claims ──────────────────────────────────────────────────────────

const AD_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour

// Returns true if the player may claim an ad reward right now (server-side check)
export async function checkAdRewardCooldown(playerId: string): Promise<boolean> {
  const rows = await query(
    `SELECT claimed_at FROM ad_reward_claims
     WHERE player_id = $1
     ORDER BY claimed_at DESC LIMIT 1`,
    [playerId]
  );
  if (!rows || rows.length === 0) return true;
  const last = new Date(rows[0].claimed_at).getTime();
  return (Date.now() - last) >= AD_COOLDOWN_MS;
}

export async function recordAdRewardClaim(
  playerId: string, rewardType: string
): Promise<void> {
  await query(
    `INSERT INTO ad_reward_claims (player_id, reward_type) VALUES ($1, $2)`,
    [playerId, rewardType]
  );
}

// ─── Offline Reward Claims ─────────────────────────────────────────────────────

export async function recordOfflineRewardClaim(
  playerId: string, claimDate: string, amount: number
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO offline_reward_claims (player_id, claim_date, amount) VALUES ($1, $2::date, $3)`,
      [playerId, claimDate, amount]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_claimed';
    console.error('[DB] offline reward claim error:', err?.message);
    return 'error';
  }
}

// Returns the server's last_seen_at for a player (used to compute offline time server-side)
export async function getPlayerLastSeen(playerId: string): Promise<Date | null> {
  const rows = await query(
    `SELECT last_seen_at FROM players WHERE player_id = $1`,
    [playerId]
  );
  return rows && rows.length > 0 ? new Date(rows[0].last_seen_at) : null;
}

// ─── Daily Challenge Claims ────────────────────────────────────────────────────

export async function recordDcClaim(
  playerId: string, challengeDate: string, challengeId: string
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO dc_claims (player_id, challenge_date, challenge_id) VALUES ($1, $2::date, $3)`,
      [playerId, challengeDate, challengeId]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_claimed';
    console.error('[DB] dc claim error:', err?.message);
    return 'error';
  }
}

// ─── Surprise Grants ──────────────────────────────────────────────────────────

export async function recordSurpriseGrant(
  playerId: string, grantDate: string
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool || !dbAvailable) return 'error';
  try {
    await pool.query(
      `INSERT INTO surprise_grants (player_id, grant_date) VALUES ($1, $2::date)`,
      [playerId, grantDate]
    );
    return 'ok';
  } catch (err: any) {
    if (err.code === '23505') return 'already_claimed';
    console.error('[DB] surprise grant error:', err?.message);
    return 'error';
  }
}

// ─── Diamond Spend Validation ──────────────────────────────────────────────────

// Records a diamond spend in the audit log. Returns 'ok' | 'error'.
export async function recordDiamondSpend(
  playerId: string, itemId: string, amount: number
): Promise<'ok' | 'error'> {
  try {
    await query(
      `INSERT INTO diamond_spends (player_id, item_id, amount) VALUES ($1, $2, $3)`,
      [playerId, itemId, amount]
    );
    return 'ok';
  } catch (err: any) {
    console.error('[DB] diamond spend error:', err?.message);
    return 'error';
  }
}

// ─── Mission Progress Validation ──────────────────────────────────────────────
// Re-counts game_results for the period to validate game-based missions server-side.

export async function getMissionServerCount(
  playerId: string,
  missionType: string,
  periodStart: string,
  periodEnd: string
): Promise<number> {
  let sql: string;
  switch (missionType) {
    case 'matches':
      sql = `SELECT COUNT(*)::int AS cnt FROM game_results
             WHERE player_id = $1 AND played_at BETWEEN $2::timestamptz AND $3::timestamptz`;
      break;
    case 'wins':
      sql = `SELECT COUNT(*)::int AS cnt FROM game_results
             WHERE player_id = $1 AND placement = 1 AND played_at BETWEEN $2::timestamptz AND $3::timestamptz`;
      break;
    case 'top3':
      sql = `SELECT COUNT(*)::int AS cnt FROM game_results
             WHERE player_id = $1 AND placement <= 3 AND played_at BETWEEN $2::timestamptz AND $3::timestamptz`;
      break;
    case 'taps':
      sql = `SELECT COALESCE(SUM(tiles_tapped),0)::int AS cnt FROM game_results
             WHERE player_id = $1 AND played_at BETWEEN $2::timestamptz AND $3::timestamptz`;
      break;
    case 'mode_wild':
      sql = `SELECT COUNT(*)::int AS cnt FROM game_results
             WHERE player_id = $1 AND mode = 'wild' AND played_at BETWEEN $2::timestamptz AND $3::timestamptz`;
      break;
    case 'mode_buckshot':
      sql = `SELECT COUNT(*)::int AS cnt FROM game_results
             WHERE player_id = $1 AND mode = 'buckshot' AND played_at BETWEEN $2::timestamptz AND $3::timestamptz`;
      break;
    case 'all_modes':
      sql = `SELECT COUNT(DISTINCT mode)::int AS cnt FROM game_results
             WHERE player_id = $1 AND mode IN ('rush','buckshot','wild')
             AND played_at BETWEEN $2::timestamptz AND $3::timestamptz`;
      break;
    default:
      return -1; // type not server-validatable (xp, tickets)
  }
  const rows = await query(sql, [playerId, periodStart, periodEnd]);
  return rows && rows.length > 0 ? (rows[0].cnt ?? 0) : 0;
}

// ─── KOTH Fastest Claims ──────────────────────────────────────────────────────

export async function recordKothFastestClaim(
  playerId: string, claimDate: string, claimType: string, reactionMs: number, diamonds: number
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool) return 'error';
  try {
    await pool.query(
      `INSERT INTO koth_fastest_claims (player_id, claim_date, claim_type, reaction_ms, diamonds)
       VALUES ($1, $2, $3, $4, $5)`,
      [playerId, claimDate, claimType, reactionMs, diamonds]
    );
    return 'ok';
  } catch (err: any) {
    if (err?.code === '23505') return 'already_claimed';
    console.error('[DB] recordKothFastestClaim error:', err);
    return 'error';
  }
}

// ─── Solo Milestone Claims ────────────────────────────────────────────────────

export async function recordSoloMilestoneClaim(
  playerId: string, milestonePts: number, gems: number
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool) return 'error';
  try {
    await pool.query(
      `INSERT INTO solo_milestone_claims (player_id, milestone_pts, gems) VALUES ($1, $2, $3)`,
      [playerId, milestonePts, gems]
    );
    return 'ok';
  } catch (err: any) {
    if (err?.code === '23505') return 'already_claimed';
    console.error('[DB] recordSoloMilestoneClaim error:', err);
    return 'error';
  }
}

// ─── Ticket Events ────────────────────────────────────────────────────────────

export async function recordTicketEvent(
  playerId: string, delta: number, source: string, balance?: number
): Promise<boolean> {
  if (!pool) return false;
  try {
    await pool.query(
      `INSERT INTO ticket_events (player_id, delta, source, balance) VALUES ($1, $2, $3, $4)`,
      [playerId, delta, source, balance ?? null]
    );
    return true;
  } catch (err) {
    console.error('[DB] recordTicketEvent error:', err);
    return false;
  }
}

// ─── DC Swap Records ─────────────────────────────────────────────────────────

export async function recordDcSwap(
  playerId: string, swapDate: string
): Promise<'ok' | 'already_swapped' | 'error'> {
  if (!pool) return 'error';
  try {
    await pool.query(
      `INSERT INTO dc_swap_records (player_id, swap_date) VALUES ($1, $2)`,
      [playerId, swapDate]
    );
    return 'ok';
  } catch (err: any) {
    if (err?.code === '23505') return 'already_swapped';
    console.error('[DB] recordDcSwap error:', err);
    return 'error';
  }
}

// ─── Level-up Claims ──────────────────────────────────────────────────────────

export async function recordLevelUpClaim(
  playerId: string, level: number
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool) return 'error';
  try {
    await pool.query(
      `INSERT INTO level_up_claims (player_id, level) VALUES ($1, $2)`,
      [playerId, level]
    );
    return 'ok';
  } catch (err: any) {
    if (err?.code === '23505') return 'already_claimed';
    console.error('[DB] recordLevelUpClaim error:', err);
    return 'error';
  }
}

// ─── Solo Level Claims ────────────────────────────────────────────────────────

export async function recordSoloLevelClaim(
  playerId: string, levelNum: number, gemReward: number
): Promise<'ok' | 'already_claimed' | 'error'> {
  if (!pool) return 'error';
  try {
    await pool.query(
      `INSERT INTO solo_level_claims (player_id, level_num, gem_reward) VALUES ($1, $2, $3)`,
      [playerId, levelNum, gemReward]
    );
    return 'ok';
  } catch (err: any) {
    if (err?.code === '23505') return 'already_claimed';
    console.error('[DB] recordSoloLevelClaim error:', err);
    return 'error';
  }
}

// ─── Player Game Stats (for achievement precondition validation) ──────────────

export async function getPlayerGameStats(playerId: string): Promise<{
  games: number; wins: number; top3: number; top5: number;
  buckshotWins: number; buckshotGames: number;
  rushWins: number; wildWins: number; wildGames: number;
} | null> {
  if (!pool) return null;
  try {
    const rows = await pool.query(`
      SELECT
        COUNT(*)::int                                                    AS games,
        COUNT(*) FILTER (WHERE placement = 1)::int                      AS wins,
        COUNT(*) FILTER (WHERE placement <= 3)::int                     AS top3,
        COUNT(*) FILTER (WHERE placement <= 5)::int                     AS top5,
        COUNT(*) FILTER (WHERE mode = 'buckshot' AND placement = 1)::int AS buckshot_wins,
        COUNT(*) FILTER (WHERE mode = 'buckshot')::int                  AS buckshot_games,
        COUNT(*) FILTER (WHERE mode = 'rush'     AND placement = 1)::int AS rush_wins,
        COUNT(*) FILTER (WHERE mode = 'wild'     AND placement = 1)::int AS wild_wins,
        COUNT(*) FILTER (WHERE mode = 'wild')::int                      AS wild_games
      FROM game_results
      WHERE player_id = $1
    `, [playerId]);
    const r = rows.rows[0];
    return {
      games: r.games, wins: r.wins, top3: r.top3, top5: r.top5,
      buckshotWins: r.buckshot_wins, buckshotGames: r.buckshot_games,
      rushWins: r.rush_wins, wildWins: r.wild_wins, wildGames: r.wild_games,
    };
  } catch (err) {
    console.error('[DB] getPlayerGameStats error:', err);
    return null;
  }
}

// ─── Patient Angler Remote Config ─────────────────────────────────────────────

export async function getPARemoteConfig(): Promise<Record<string, unknown>> {
  if (!pool) return {};
  try {
    const res = await pool.query("SELECT value FROM pa_remote_config WHERE key = 'config'");
    return (res.rows[0]?.value as Record<string, unknown>) || {};
  } catch {
    return {};
  }
}

export async function setPARemoteConfig(config: Record<string, unknown>): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO pa_remote_config (key, value, updated_at)
     VALUES ('config', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
    [JSON.stringify(config)]
  );
}

// ─── Community Event ─────────────────────────────────────────────────────────

export async function getCEActivePlayerCount(days = 7): Promise<number> {
  if (!pool) return 0;
  const r = await pool.query(
    `SELECT COUNT(*) AS cnt FROM pa_player_progress WHERE last_seen > now() - ($1 || ' days')::interval`,
    [days]
  );
  return Number(r.rows[0]?.cnt || 0);
}

export async function getCEContribution(playerId: string, eventId: string): Promise<number> {
  if (!pool) return 0;
  const r = await pool.query(
    `SELECT contribution FROM pa_community_contributions WHERE player_id=$1 AND event_id=$2`,
    [playerId, eventId]
  );
  return Number(r.rows[0]?.contribution || 0);
}

export async function upsertCEContribution(playerId: string, eventId: string, amount: number, displayName?: string): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO pa_community_contributions (player_id, event_id, contribution, display_name, last_updated)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (player_id, event_id)
     DO UPDATE SET contribution = pa_community_contributions.contribution + $3,
                   display_name = COALESCE($4, pa_community_contributions.display_name),
                   last_updated = now()`,
    [playerId, eventId, amount, displayName || null]
  );
}

// perPlayerCap > 0: each player's contribution counts toward the community total only up to that
// amount (owner 2026-11-18: one player can fill at most 10% of the target). Personal totals and the
// leaderboard always use the full, uncapped contribution.
export async function getCECommunityTotal(eventId: string, perPlayerCap = 0): Promise<number> {
  if (!pool) return 0;
  const cap = Number(perPlayerCap);
  const r = cap > 0
    ? await pool.query(
        `SELECT COALESCE(SUM(LEAST(contribution, $2)), 0) AS total FROM pa_community_contributions WHERE event_id=$1`,
        [eventId, cap]
      )
    : await pool.query(
        `SELECT COALESCE(SUM(contribution), 0) AS total FROM pa_community_contributions WHERE event_id=$1`,
        [eventId]
      );
  return Number(r.rows[0]?.total || 0);
}

export async function getCELeaderboard(eventId: string, limit = 100): Promise<{ player_id: string; display_name: string | null; contribution: number }[]> {
  if (!pool) return [];
  const r = await pool.query(
    `SELECT player_id, display_name, contribution
     FROM pa_community_contributions
     WHERE event_id=$1
     ORDER BY contribution DESC
     LIMIT $2`,
    [eventId, limit]
  );
  return r.rows.map(row => ({ player_id: row.player_id, display_name: row.display_name, contribution: Number(row.contribution) }));
}

export async function getCEClaimedMilestones(playerId: string, eventId: string): Promise<number[]> {
  if (!pool) return [];
  const r = await pool.query(
    `SELECT milestone_pct FROM pa_community_claims WHERE player_id=$1 AND event_id=$2`,
    [playerId, eventId]
  );
  return r.rows.map(row => Number(row.milestone_pct));
}

export async function hasCEMilestoneClaim(playerId: string, eventId: string, milestonePct: number): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(
    `SELECT 1 FROM pa_community_claims WHERE player_id=$1 AND event_id=$2 AND milestone_pct=$3`,
    [playerId, eventId, milestonePct]
  );
  return (r.rows.length > 0);
}

export async function recordCEMilestoneClaim(playerId: string, eventId: string, milestonePct: number): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO pa_community_claims (player_id, event_id, milestone_pct) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [playerId, eventId, milestonePct]
  );
}

// ─── CE Leaderboard rewards (two-phase grant) ────────────────────────────────

export interface CELbGrant {
  grant_id:    string;
  player_id:   string;
  event_id:    string;
  tier_key:    string;
  reward_json: Record<string,unknown>;
  rank_num:    number;
  total_num:   number;
  claimed_at:  Date;
  ack_at:      Date | null;
}

/** Return the existing grant row for a player+event, or null. */
export async function getCELbGrant(playerId: string, eventId: string): Promise<CELbGrant | null> {
  if (!pool) return null;
  const r = await pool.query(
    `SELECT * FROM pa_community_lb_claims WHERE player_id=$1 AND event_id=$2`,
    [playerId, eventId]
  );
  return (r.rows[0] ?? null) as CELbGrant | null;
}

/**
 * Create a grant row for the first time, or return the existing one.
 * Idempotent: ON CONFLICT DO NOTHING + re-read ensures exactly one grant per (player, event).
 */
export async function createOrGetCELbGrant(
  playerId: string, eventId: string, tierKey: string,
  rewardJson: Record<string,unknown>, rankNum: number, totalNum: number
): Promise<CELbGrant> {
  if (!pool) throw new Error('DB unavailable');
  const grantId = require('crypto').randomUUID() as string;
  await pool.query(
    `INSERT INTO pa_community_lb_claims
       (player_id, event_id, tier_key, grant_id, reward_json, rank_num, total_num)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)
     ON CONFLICT (player_id, event_id) DO NOTHING`,
    [playerId, eventId, tierKey, grantId, JSON.stringify(rewardJson), rankNum, totalNum]
  );
  const r = await pool.query(
    `SELECT * FROM pa_community_lb_claims WHERE player_id=$1 AND event_id=$2`,
    [playerId, eventId]
  );
  return r.rows[0] as CELbGrant;
}

/** Mark a grant acknowledged (client has saved the reward). */
export async function ackCELbGrant(playerId: string, grantId: string): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(
    `UPDATE pa_community_lb_claims SET ack_at=now()
     WHERE player_id=$1 AND grant_id=$2 AND ack_at IS NULL
     RETURNING grant_id`,
    [playerId, grantId]
  );
  return r.rows.length > 0;
}

/** All unacknowledged grants for a player within the CE claim grace window. */
export async function getCEUnackedGrants(playerId: string, graceMs: number): Promise<CELbGrant[]> {
  if (!pool) return [];
  const cutoff = new Date(Date.now() - graceMs).toISOString();
  const r = await pool.query(
    `SELECT c.* FROM pa_community_lb_claims c
     WHERE c.player_id=$1
       AND c.grant_id IS NOT NULL
       AND c.ack_at IS NULL
       AND c.claimed_at > $2
     ORDER BY c.claimed_at ASC`,
    [playerId, cutoff]
  );
  return r.rows as CELbGrant[];
}

/** Backwards-compat: does a claim row exist (any state). */
export async function hasCELbClaim(playerId: string, eventId: string): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(
    `SELECT 1 FROM pa_community_lb_claims WHERE player_id=$1 AND event_id=$2`,
    [playerId, eventId]
  );
  return r.rows.length > 0;
}

/** Backwards-compat alias (legacy path without grant). */
export async function recordCELbClaim(playerId: string, eventId: string, tierKey: string): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO pa_community_lb_claims (player_id, event_id, tier_key) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
    [playerId, eventId, tierKey]
  );
}

export async function getCEPlayerPercentile(playerId: string, eventId: string): Promise<{ rank: number; total: number; percentile: number } | null> {
  if (!pool) return null;
  const r = await pool.query(
    `SELECT
       (SELECT COUNT(*)::int FROM pa_community_contributions WHERE event_id=$2 AND contribution > 0) AS total,
       (SELECT COUNT(*)::int FROM pa_community_contributions WHERE event_id=$2 AND contribution > 0
          AND contribution > COALESCE((SELECT contribution FROM pa_community_contributions WHERE player_id=$1 AND event_id=$2), 0)) AS above
     FROM pa_community_contributions WHERE player_id=$1 AND event_id=$2`,
    [playerId, eventId]
  );
  if (!r.rows.length) return null;
  const { total, above } = r.rows[0];
  if (!total || total === 0) return null;
  const rank = Number(above) + 1;
  const percentile = (rank / Number(total)) * 100;
  return { rank, total: Number(total), percentile };
}

// ─── CE Event Archive ─────────────────────────────────────────────────────────

/** Store immutable event config once at scheduling time. Idempotent via ON CONFLICT DO NOTHING. */
export async function archiveCEEvent(eventId: string, config: Record<string,unknown>): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO pa_ce_event_archive (event_id, config_json) VALUES ($1, $2::jsonb) ON CONFLICT DO NOTHING`,
    [eventId, JSON.stringify(config)]
  );
}

/** Return an archived event config by eventId, or null if not found. */
export async function getCEArchivedEvent(eventId: string): Promise<Record<string,unknown> | null> {
  if (!pool) return null;
  const r = await pool.query(
    `SELECT config_json FROM pa_ce_event_archive WHERE event_id=$1`,
    [eventId]
  );
  if (!r.rows.length) return null;
  try { return r.rows[0].config_json as Record<string,unknown>; }
  catch { return null; }
}

/** All archived events whose endsAt is within the past graceMs milliseconds. */
export async function getCEArchivedEventsInWindow(graceMs: number): Promise<Record<string,unknown>[]> {
  if (!pool) return [];
  const cutoffMs = Date.now() - graceMs;
  const r = await pool.query(
    `SELECT config_json FROM pa_ce_event_archive
     WHERE (config_json->>'endsAt')::bigint > $1
       AND (config_json->>'endsAt')::bigint <= $2
     ORDER BY (config_json->>'endsAt')::bigint DESC`,
    [cutoffMs, Date.now()]
  );
  return r.rows.map(row => row.config_json as Record<string,unknown>);
}

/** Overwrite an archived event config (admin-only repair path). */
export async function upsertCEArchivedEvent(eventId: string, config: Record<string,unknown>): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO pa_ce_event_archive (event_id, config_json)
     VALUES ($1, $2::jsonb)
     ON CONFLICT (event_id) DO UPDATE SET config_json = EXCLUDED.config_json`,
    [eventId, JSON.stringify(config)]
  );
}

// ─── EI Catch-Rate Leaderboard ────────────────────────────────────────────────

export async function upsertEiLbScore(uid: string, eventId: string, displayName: string, catchRate: number): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO ei_leaderboard (uid, event_id, display_name, catch_rate, updated_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (uid, event_id) DO UPDATE
       SET display_name = EXCLUDED.display_name,
           catch_rate   = GREATEST(ei_leaderboard.catch_rate, EXCLUDED.catch_rate),
           updated_at   = now()`,
    [uid, eventId, displayName, catchRate]
  );
}

export async function getEiLeaderboard(eventId: string): Promise<{ uid: string; display_name: string; catch_rate: number }[]> {
  if (!pool) return [];
  const r = await pool.query(
    `SELECT uid, display_name, catch_rate FROM ei_leaderboard WHERE event_id=$1 ORDER BY catch_rate DESC`,
    [eventId]
  );
  return r.rows;
}

export async function getEiLbScore(uid: string, eventId: string): Promise<number | null> {
  if (!pool) return null;
  const r = await pool.query(
    `SELECT catch_rate FROM ei_leaderboard WHERE uid=$1 AND event_id=$2`,
    [uid, eventId]
  );
  return r.rows[0]?.catch_rate ?? null;
}

export async function deleteEiLbEntries(uids: string[]): Promise<number> {
  if (!pool || !uids.length) return 0;
  const r = await pool.query(`DELETE FROM ei_leaderboard WHERE uid = ANY($1::text[])`, [uids]);
  return r.rowCount ?? 0;
}

export async function deleteEiLbEntriesByName(displayNames: string[]): Promise<number> {
  if (!pool || !displayNames.length) return 0;
  const r = await pool.query(`DELETE FROM ei_leaderboard WHERE display_name = ANY($1::text[])`, [displayNames]);
  return r.rowCount ?? 0;
}

export async function hasEiLbClaim(uid: string, eventId: string): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(`SELECT 1 FROM ei_lb_claims WHERE uid=$1 AND event_id=$2`, [uid, eventId]);
  return r.rows.length > 0;
}

export async function recordEiLbClaim(uid: string, eventId: string, tokens: number): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO ei_lb_claims (uid, event_id, tokens) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [uid, eventId, tokens]
  );
}

// ─── Pool Export (for ACI transactions) ──────────────────────────────────────
// ─── Event Island cloud save ─────────────────────────────────────────────────

export async function loadEiSave(uid: string, eventId: string): Promise<{ saveJson: string; revision: number; updatedAt: string } | null> {
  if (!pool) return null;
  const r = await pool.query(
    `SELECT save_json, revision, updated_at FROM pa_ei_saves WHERE uid=$1 AND event_id=$2`, [uid, eventId]);
  const row = r.rows[0];
  return row ? { saveJson: row.save_json, revision: row.revision, updatedAt: row.updated_at } : null;
}

/** Writes only when baseRevision matches the stored revision (or there is no row yet and
 *  baseRevision is 0). force skips the check: the player chose this device's island save. */
export async function saveEiSave(uid: string, eventId: string, saveJson: string, baseRevision: number, force: boolean):
  Promise<{ ok: true; revision: number } | { ok: false; conflict: boolean; currentRevision?: number }> {
  if (!pool) return { ok: false, conflict: false };
  if (force) {
    const r = await pool.query(
      `INSERT INTO pa_ei_saves (uid, event_id, save_json, revision, updated_at) VALUES ($1,$2,$3,1,now())
       ON CONFLICT (uid, event_id) DO UPDATE SET save_json=EXCLUDED.save_json,
         revision=pa_ei_saves.revision+1, updated_at=now()
       RETURNING revision`, [uid, eventId, saveJson]);
    return { ok: true, revision: r.rows[0].revision };
  }
  if (baseRevision === 0) {
    const r = await pool.query(
      `INSERT INTO pa_ei_saves (uid, event_id, save_json, revision, updated_at) VALUES ($1,$2,$3,1,now())
       ON CONFLICT (uid, event_id) DO NOTHING RETURNING revision`, [uid, eventId, saveJson]);
    if (r.rows[0]) return { ok: true, revision: r.rows[0].revision };
  } else {
    const r = await pool.query(
      `UPDATE pa_ei_saves SET save_json=$3, revision=revision+1, updated_at=now()
       WHERE uid=$1 AND event_id=$2 AND revision=$4 RETURNING revision`, [uid, eventId, saveJson, baseRevision]);
    if (r.rows[0]) return { ok: true, revision: r.rows[0].revision };
  }
  const cur = await pool.query(`SELECT revision FROM pa_ei_saves WHERE uid=$1 AND event_id=$2`, [uid, eventId]);
  return { ok: false, conflict: true, currentRevision: cur.rows[0]?.revision ?? 0 };
}

export function getPool(): Pool | null { return pool; }

// ─── ACI ──────────────────────────────────────────────────────────────────────

export async function getAciGoalComplete(): Promise<string | null> {
  if (!pool) return null;
  const r = await pool.query(`SELECT event_id FROM aci_goal LIMIT 1`);
  return r.rows[0]?.event_id ?? null;
}

export async function setAciGoalComplete(eventId: string): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO aci_goal (event_id) VALUES ($1) ON CONFLICT DO NOTHING`,
    [eventId]
  );
}

export async function getActiveAciCompetition(): Promise<any | null> {
  if (!pool) return null;
  const r = await pool.query(
    `SELECT * FROM aci_competitions WHERE ends_at > now() ORDER BY starts_at DESC LIMIT 1`
  );
  return r.rows[0] ?? null;
}

export async function createAciCompetition(
  compId: string, nameIndex: number, prevCompId: string | null, rules = 'v0_1_14' // 'rules2' = the new island (aciIsland.ts)
): Promise<any> {
  if (!pool) throw new Error('DB unavailable');
  const r = await pool.query(
    `INSERT INTO aci_competitions (comp_id, name_index, starts_at, ends_at, prev_comp_id, name_pool_version)
     VALUES ($1, $2, now(), now() + INTERVAL '24 hours', $3, $4)
     RETURNING *`,
    [compId, nameIndex, prevCompId, rules]
  );
  return r.rows[0];
}

export async function getAciResult(compId: string, uid: string): Promise<any | null> {
  if (!pool) return null;
  const r = await pool.query(
    `SELECT * FROM aci_results WHERE comp_id=$1 AND uid=$2`,
    [compId, uid]
  );
  return r.rows[0] ?? null;
}

// The fish behind a result, for the new island. Old and broken entries simply have none.
function _aciCatch(r: any): { fish_id: string; weight_mg: number; length_mm: number; t: number } {
  let j: any = {};
  try { j = (typeof r.result_json === 'string' ? JSON.parse(r.result_json) : r.result_json) || {}; } catch {}
  return {
    fish_id: r.fish_id || '', weight_mg: Number(j.weightMg) || 0,
    length_mm: Math.round((Number(j.sizeQ) || 0) / 3000 * (Number(j.maxDisplaySize) || 0)),
    t: r.recorded_at ? new Date(r.recorded_at).getTime() : 0,
  };
}

export async function getAciLeaderboard(
  compId: string, uid: string
): Promise<{ rows: any[]; selfRow: any | null }> {
  if (!pool) return { rows: [], selfRow: null };
  await syncAciWinnerCooldowns(compId);

  const top = await pool.query(
    `SELECT COALESCE(
              NULLIF(LEFT(BTRIM(s.save_json::jsonb->>'playerName'), 24), ''),
              NULLIF(BTRIM(r.display_name), ''),
              'Anonymous Angler'
            ) AS display_name,
            score_rank::text AS score_rank,
            RANK() OVER (ORDER BY score_rank::bigint DESC) AS rank,
            (r.uid = $2) AS is_self,
            r.fish_id, r.result_json, r.recorded_at
     FROM aci_results r
     LEFT JOIN pa_save_data s ON s.uid = r.uid
     WHERE comp_id = $1 AND score_rank > 0
       AND NOT EXISTS (SELECT 1 FROM aci_winner_cooldowns wc WHERE wc.comp_id = $1 AND wc.uid = r.uid)
     ORDER BY score_rank::bigint DESC LIMIT 100`,
    [compId, uid || '']
  );

  const rows = top.rows.map(r => ({
    rank:         Number(r.rank),
    display_name: r.display_name,
    score_rank:   r.score_rank,
    is_self:      r.is_self,
    ..._aciCatch(r),
  }));

  const selfInTop = rows.some(r => r.is_self);
  let selfRow: any | null = null;

  if (!selfInTop && uid) {
    const self = await pool.query(
      `SELECT COALESCE(
                NULLIF(LEFT(BTRIM(s.save_json::jsonb->>'playerName'), 24), ''),
                NULLIF(BTRIM(r.display_name), ''),
                'Anonymous Angler'
              ) AS display_name,
              score_rank::text AS score_rank,
              (SELECT COUNT(*) + 1 FROM aci_results r2
               WHERE r2.comp_id = $1 AND r2.score_rank::bigint > r.score_rank::bigint
                 AND NOT EXISTS (SELECT 1 FROM aci_winner_cooldowns wc2 WHERE wc2.comp_id = $1 AND wc2.uid = r2.uid)) AS rank,
              r.fish_id, r.result_json, r.recorded_at
       FROM aci_results r
       LEFT JOIN pa_save_data s ON s.uid = r.uid
       WHERE comp_id = $1 AND r.uid = $2 AND score_rank > 0
         AND NOT EXISTS (SELECT 1 FROM aci_winner_cooldowns wc WHERE wc.comp_id = $1 AND wc.uid = r.uid)`,
      [compId, uid]
    );
    if (self.rows[0]) {
      selfRow = {
        rank:         Number(self.rows[0].rank),
        display_name: self.rows[0].display_name,
        score_rank:   self.rows[0].score_rank,
        is_self:      true,
        ..._aciCatch(self.rows[0]),
      };
    }
  }

  return { rows, selfRow };
}

export async function getAciParticipantCount(compId: string): Promise<number> {
  if (!pool) return 0;
  await syncAciWinnerCooldowns(compId);
  const r = await pool.query(
    `SELECT COUNT(*) AS cnt FROM aci_results r WHERE comp_id=$1 AND score_rank > 0
       AND NOT EXISTS (SELECT 1 FROM aci_winner_cooldowns wc WHERE wc.comp_id = $1 AND wc.uid = r.uid)`,
    [compId]
  );
  return Number(r.rows[0]?.cnt ?? 0);
}

/**
 * Materializes the winner's cooldown for currentCompId from the final leaderboards of the three
 * immediately preceding competitions. This does not depend on trophy/reward claim timing.
 */
export async function syncAciWinnerCooldowns(currentCompId: string): Promise<void> {
  if (!pool) return;
  await pool.query(
    `WITH current_comp AS (
       SELECT starts_at FROM aci_competitions WHERE comp_id = $1
     ), previous_comps AS (
       SELECT c.comp_id
       FROM aci_competitions c, current_comp cur
       WHERE c.starts_at < cur.starts_at
       ORDER BY c.starts_at DESC
       LIMIT 3
     ), placements AS (
       SELECT own.uid, p.comp_id,
              RANK() OVER (PARTITION BY p.comp_id ORDER BY own.score_rank DESC)::BIGINT AS rank,
              COUNT(*) OVER (PARTITION BY p.comp_id)::BIGINT AS total
       FROM previous_comps p
       JOIN aci_results own ON own.comp_id = p.comp_id
       WHERE own.score_rank > 0
         AND NOT EXISTS (SELECT 1 FROM aci_winner_cooldowns owc
           WHERE owc.comp_id = p.comp_id AND owc.uid = own.uid)
     )
     INSERT INTO aci_winner_cooldowns (uid, comp_id)
     SELECT uid, $1 FROM placements
     GROUP BY uid
     HAVING COUNT(*) = 3
        AND BOOL_AND(total > 0 AND rank <= GREATEST(1::BIGINT, total / 100))
     ON CONFLICT (uid, comp_id) DO NOTHING`,
    [currentCompId]
  );
}

export async function isAciWinnerCooldown(uid: string, compId: string): Promise<boolean> {
  if (!pool) return false;
  await syncAciWinnerCooldowns(compId);
  const r = await pool.query(
    `SELECT 1 FROM aci_winner_cooldowns WHERE uid = $1 AND comp_id = $2`,
    [uid, compId]
  );
  return r.rows.length > 0;
}

export async function hasAciRewardClaim(compId: string, uid: string): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(
    `SELECT 1 FROM aci_reward_claims WHERE comp_id=$1 AND uid=$2`,
    [compId, uid]
  );
  return r.rows.length > 0;
}

/** Returns true only if THIS call inserted the claim (so the caller pays exactly once). */
export async function recordAciRewardClaim(
  compId: string, uid: string, bracket: string, diamonds: number, tokens: number,
  delivery: 'corrections' | 'direct' = 'corrections'
): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(
    `INSERT INTO aci_reward_claims (comp_id, uid, bracket, diamonds, tokens, delivery)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
    [compId, uid, bracket, diamonds, tokens, delivery]
  );
  return (r.rowCount ?? 0) > 0;
}

export async function getAciRewardClaim(compId: string, uid: string): Promise<any | null> {
  if (!pool) return null;
  const r = await pool.query(
    `SELECT comp_id, bracket, diamonds, tokens, delivery, acked_at FROM aci_reward_claims WHERE comp_id = $1 AND uid = $2`,
    [compId, uid]
  );
  return r.rows[0] ?? null;
}

export async function ackAciRewardClaim(compId: string, uid: string): Promise<void> {
  if (!pool) return;
  await pool.query(
    `UPDATE aci_reward_claims SET acked_at = now() WHERE comp_id = $1 AND uid = $2 AND delivery = 'direct' AND acked_at IS NULL`,
    [compId, uid]
  );
}

export async function getAciPlayerRank(compId: string, uid: string): Promise<number | null> {
  if (!pool) return null;
  await syncAciWinnerCooldowns(compId);
  const r = await pool.query(
    `SELECT (SELECT COUNT(*) + 1 FROM aci_results r2
             WHERE r2.comp_id = $1 AND r2.score_rank > r.score_rank
               AND NOT EXISTS (SELECT 1 FROM aci_winner_cooldowns wc2 WHERE wc2.comp_id = $1 AND wc2.uid = r2.uid)) AS rank
     FROM aci_results r WHERE comp_id = $1 AND uid = $2 AND score_rank > 0
       AND NOT EXISTS (SELECT 1 FROM aci_winner_cooldowns wc WHERE wc.comp_id = $1 AND wc.uid = r.uid)`,
    [compId, uid]
  );
  if (!r.rows[0]) return null;
  return Number(r.rows[0].rank);
}

export async function getAciCompetitionNameIndex(compId: string): Promise<number> {
  if (!pool) return 0;
  const r = await pool.query(`SELECT name_index FROM aci_competitions WHERE comp_id = $1`, [compId]);
  return Number(r.rows[0]?.name_index ?? 0);
}

export type AciTrophyRow = {
  compId: string;
  nameIndex: number;
  bracket: string;
  rank: number;
  totalParticipants: number;
  fishId: string;
  fishSizeQ: number;
  fishMaxDisplaySize: number;
  fishWeightMg: number;
  score: string;
  awardedAt: string;
};

// Idempotent: ON CONFLICT DO NOTHING means a retried/duplicate claim never creates a second trophy
// for the same competition (the (uid, comp_id) unique constraint enforces that at the DB level too).
export async function recordAciTrophy(
  uid: string, compId: string, nameIndex: number, bracket: string,
  rank: number, totalParticipants: number, fishId: string,
  fishSizeQ: number, fishMaxDisplaySize: number, fishWeightMg: number, score: string
): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO aci_trophies
       (uid, comp_id, name_index, bracket, rank, total_participants, fish_id, fish_size_q, fish_max_display_size, fish_weight_mg, score)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (uid, comp_id) DO NOTHING`,
    [uid, compId, nameIndex, bracket, rank, totalParticipants, fishId, fishSizeQ, fishMaxDisplaySize, fishWeightMg, score]
  );
}

export async function getAciTrophies(uid: string): Promise<AciTrophyRow[]> {
  if (!pool) return [];
  const r = await pool.query(
    `SELECT comp_id, name_index, bracket, rank, total_participants, fish_id,
            fish_size_q, fish_max_display_size, fish_weight_mg, score, awarded_at
     FROM aci_trophies WHERE uid = $1 ORDER BY awarded_at DESC`,
    [uid]
  );
  return r.rows.map(row => ({
    compId: row.comp_id,
    nameIndex: row.name_index,
    bracket: row.bracket,
    rank: row.rank,
    totalParticipants: row.total_participants,
    fishId: row.fish_id,
    fishSizeQ: row.fish_size_q,
    fishMaxDisplaySize: row.fish_max_display_size,
    fishWeightMg: Number(row.fish_weight_mg),
    score: row.score,
    awardedAt: new Date(row.awarded_at).toISOString(),
  }));
}

// ─── ACI: Message in a Bottle ─────────────────────────────────────────────────

export type AciBottleReward = { diamonds: number; autoIncomePackages: number; treasureMapFragments: number };

export type AciBottleOpenResult =
  | { status: 'ok'; code: string; reward: AciBottleReward }
  | { status: 'cap_reached' | 'already_redeemed' | 'not_owner' | 'error' };

/**
 * Opens a bottle: creates a single-use gift code for it.
 *  - Idempotent: the same player re-sending the same bottleId gets the SAME code (and the SAME
 *    already-rolled reward) back as long as it has not been redeemed yet (protects against a lost
 *    response). A code that was already redeemed is gone.
 *  - A bottleId that was opened by a different player is rejected.
 *  - At most `dailyCap` bottles can be opened per player per rolling 24 h (the client rolls the drop
 *    locally, so this is the server-side limit against forged opens).
 * The per-player advisory lock serialises parallel requests so the cap cannot be raced.
 */
export async function openAciBottle(
  uid: string, bottleId: string, newCode: string, dailyCap: number, reward: AciBottleReward
): Promise<AciBottleOpenResult> {
  if (!pool || !dbAvailable) return { status: 'error' };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['aci_bottle:' + uid]);

    const existing = (await client.query(
      `SELECT uid, code FROM aci_bottles WHERE bottle_id = $1`, [bottleId]
    )).rows[0];
    if (existing) {
      if (existing.uid !== uid) { await client.query('ROLLBACK'); return { status: 'not_owner' }; }
      const stillThere = (await client.query(
        `SELECT reward_json FROM pa_bottle_codes WHERE code = $1`, [existing.code]
      )).rows[0];
      await client.query('ROLLBACK');
      if (!stillThere) return { status: 'already_redeemed' };
      return { status: 'ok', code: existing.code, reward: (stillThere.reward_json as AciBottleReward) || reward };
    }

    const cnt = (await client.query(
      `SELECT COUNT(*)::INT AS n FROM aci_bottles
       WHERE uid = $1 AND opened_at > now() - INTERVAL '24 hours'`, [uid]
    )).rows[0]?.n ?? 0;
    if (cnt >= dailyCap) { await client.query('ROLLBACK'); return { status: 'cap_reached' }; }

    await client.query(
      `INSERT INTO aci_bottles (bottle_id, uid, code) VALUES ($1, $2, $3)`, [bottleId, uid, newCode]
    );
    await client.query(
      `INSERT INTO pa_bottle_codes (code, bottle_id, created_by, reward_json) VALUES ($1, $2, $3, $4)`,
      [newCode, bottleId, uid, JSON.stringify(reward)]
    );
    await client.query('COMMIT');
    return { status: 'ok', code: newCode, reward };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    console.error('[DB] openAciBottle error:', err);
    return { status: 'error' };
  } finally {
    client.release();
  }
}

/**
 * Redeems a bottle gift code. The row is deleted in the same statement that claims it,
 * so a code can only ever be used once and no longer exists on the server afterwards. Returns
 * the exact reward that was rolled when the bottle was opened (not re-rolled here).
 * Also records redeemerUid on the bottle's permanent aci_bottles row (redeemed_by_uid) — compare
 * against pa_bottle_finds.uid later to see whether the code was given to another player.
 */
export async function redeemAciBottleCode(code: string, redeemerUid: string): Promise<
  { status: 'ok'; reward: AciBottleReward } | { status: 'invalid' } | { status: 'error' }
> {
  if (!pool || !dbAvailable) return { status: 'error' };
  try {
    const r = await pool.query(
      `DELETE FROM pa_bottle_codes WHERE code = $1 RETURNING bottle_id, reward_json`, [code]
    );
    if ((r.rowCount ?? 0) === 0) return { status: 'invalid' };
    const { bottle_id, reward_json } = r.rows[0];
    if (bottle_id) {
      await pool.query(
        `UPDATE aci_bottles SET redeemed_by_uid = $1 WHERE bottle_id = $2`, [redeemerUid, bottle_id]
      ).catch(err => console.error('[DB] redeemAciBottleCode redeemed_by_uid update failed:', err));
    }
    return { status: 'ok', reward: reward_json as AciBottleReward };
  } catch (err) {
    console.error('[DB] redeemAciBottleCode error:', err);
    return { status: 'error' };
  }
}

/**
 * How many of this player's opened bottle codes were redeemed by a different player ("Sharing is
 * Caring" hidden bobber, owner 2026-11-07). Counted straight from aci_bottles, so codes shared
 * before this feature existed count too. Returns null when the DB is unavailable.
 */
export async function getSharedBottleCodeCount(uid: string): Promise<number | null> {
  if (!pool || !dbAvailable) return null;
  try {
    const r = await pool.query(
      `SELECT COUNT(*)::INT AS n FROM aci_bottles
       WHERE uid = $1 AND redeemed_by_uid IS NOT NULL AND redeemed_by_uid <> $1`, [uid]
    );
    return r.rows[0]?.n ?? 0;
  } catch (err) {
    console.error('[DB] getSharedBottleCodeCount error:', err);
    return null;
  }
}

/**
 * Records who originally found a bottle (called the moment it drops, both ACI and ordinary manual
 * fishing) — idempotent, since the client may retry. compId mirrors bottle.compId on the client
 * (null for ordinary finds, a real competition id or 'admin_grant' for ACI-sourced ones).
 */
export async function recordBottleFind(bottleId: string, uid: string, compId: string | null): Promise<boolean> {
  if (!pool || !dbAvailable) return false;
  try {
    await pool.query(
      `INSERT INTO pa_bottle_finds (bottle_id, uid, comp_id) VALUES ($1, $2, $3)
       ON CONFLICT (bottle_id) DO NOTHING`,
      [bottleId, uid, compId]
    );
    return true;
  } catch (err) {
    console.error('[DB] recordBottleFind error:', err);
    return false;
  }
}

// Temporary diagnostic for the Depthlight Core investigation (2026-10-23) — see table comment.
export async function logDepthlightDrop(uid: string, ctx: {
  catchZone?: string | null; currentZone?: string | null; fiActive?: boolean; fiVariant?: string | null;
  aciActive?: boolean; eiActive?: boolean; petSource?: boolean;
}): Promise<void> {
  if (!pool || !dbAvailable) return;
  try {
    await pool.query(
      `INSERT INTO pa_depthlight_drop_log (uid, catch_zone, current_zone, fi_active, fi_variant, aci_active, ei_active, pet_source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [uid, ctx.catchZone ?? null, ctx.currentZone ?? null, !!ctx.fiActive, ctx.fiVariant ?? null, !!ctx.aciActive, !!ctx.eiActive, !!ctx.petSource]
    );
  } catch (err) {
    console.error('[DB] logDepthlightDrop error:', err);
  }
}

// ─── Per-player anti-cheat drop cooldown overrides ────────────────────────────

export type PlayerDropOverrides = {
  geodeCooldownHours?: number;
  trophyCooldownHours?: number;
  bottleCooldownHours?: number;
  autoclickerThreshold?: number;
};

// Returns {} (never null) when no row exists or the DB is unavailable — callers can always
// treat an empty object as "no override, normal behavior" without a separate null check.
export async function getPlayerDropOverrides(uid: string): Promise<PlayerDropOverrides> {
  if (!pool || !dbAvailable) return {};
  try {
    const { rows } = await pool.query(
      `SELECT geode_cooldown_hours, trophy_cooldown_hours, bottle_cooldown_hours, autoclicker_threshold
       FROM pa_player_drop_overrides WHERE uid = $1`,
      [uid]
    );
    if (!rows.length) return {};
    const r = rows[0];
    const out: PlayerDropOverrides = {};
    if (r.geode_cooldown_hours  != null && Number(r.geode_cooldown_hours)  > 0) out.geodeCooldownHours  = Number(r.geode_cooldown_hours);
    if (r.trophy_cooldown_hours != null && Number(r.trophy_cooldown_hours) > 0) out.trophyCooldownHours = Number(r.trophy_cooldown_hours);
    if (r.bottle_cooldown_hours != null && Number(r.bottle_cooldown_hours) > 0) out.bottleCooldownHours = Number(r.bottle_cooldown_hours);
    if (r.autoclicker_threshold != null && Number(r.autoclicker_threshold) > 0) out.autoclickerThreshold = Number(r.autoclicker_threshold);
    return out;
  } catch (err) {
    console.error('[DB] getPlayerDropOverrides error:', err);
    return {};
  }
}

// Upserts a player's override row. Passing 0/null/undefined for a field clears that one
// field's override (stored as NULL) without touching the others.
export async function setPlayerDropOverrides(uid: string, overrides: PlayerDropOverrides): Promise<boolean> {
  if (!pool || !dbAvailable) return false;
  const g = (overrides.geodeCooldownHours  && overrides.geodeCooldownHours  > 0) ? overrides.geodeCooldownHours  : null;
  const t = (overrides.trophyCooldownHours && overrides.trophyCooldownHours > 0) ? overrides.trophyCooldownHours : null;
  const b = (overrides.bottleCooldownHours && overrides.bottleCooldownHours > 0) ? overrides.bottleCooldownHours : null;
  const a = (overrides.autoclickerThreshold && overrides.autoclickerThreshold > 0) ? overrides.autoclickerThreshold : null;
  try {
    await pool.query(
      `INSERT INTO pa_player_drop_overrides (uid, geode_cooldown_hours, trophy_cooldown_hours, bottle_cooldown_hours, autoclicker_threshold, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (uid) DO UPDATE SET
         geode_cooldown_hours  = $2,
         trophy_cooldown_hours = $3,
         bottle_cooldown_hours = $4,
         autoclicker_threshold = $5,
         updated_at            = now()`,
      [uid, g, t, b, a]
    );
    return true;
  } catch (err) {
    console.error('[DB] setPlayerDropOverrides error:', err);
    return false;
  }
}

// ─── ACI: cast counts (participation reward) ──────────────────────────────────

/**
 * Stores the client-reported cast total for a competition. The value only ever grows (GREATEST), so a late
 * or duplicated report can never lower it. Returns the stored total.
 */
export async function reportAciCasts(compId: string, uid: string, casts: number): Promise<number | null> {
  if (!pool || !dbAvailable) return null;
  try {
    const r = await pool.query(
      `INSERT INTO aci_cast_counts (comp_id, uid, casts) VALUES ($1, $2, $3)
       ON CONFLICT (comp_id, uid)
       DO UPDATE SET casts = GREATEST(aci_cast_counts.casts, EXCLUDED.casts), updated_at = now()
       RETURNING casts`,
      [compId, uid, casts]
    );
    return Number(r.rows[0]?.casts ?? 0);
  } catch (err) {
    console.error('[DB] reportAciCasts error:', err);
    return null;
  }
}

/** Casts a player made in a competition: the larger of the reported total and the legacy cast-token count. */
export async function getAciCastCount(compId: string, uid: string): Promise<number> {
  if (!pool) return 0;
  const r = await pool.query(
    `SELECT GREATEST(
        COALESCE((SELECT casts FROM aci_cast_counts WHERE comp_id = $1 AND uid = $2), 0),
        (SELECT COUNT(*)::INT FROM aci_cast_tokens
          WHERE comp_id = $1 AND uid = $2 AND used = true AND result_json IS NOT NULL)
     )::INT AS n`,
    [compId, uid]
  );
  return Number(r.rows[0]?.n ?? 0);
}

// ─── ACI monthly grand prize ─────────────────────────────────────────────────────────────────────
// Every finished daily ACI competition gives placement points: 1st 10, 2nd 7, 3rd 5, 4th 3, 5th 2,
// any other ranked participation 1. Places are the same ones the daily leaderboard shows (RANK by
// score, winner-cooldown players excluded). A competition belongs to the UTC month in which it ENDS.
// Only a player's best ACI_MONTHLY_BEST_DAYS results count. Ties: points, then best single place,
// then uid (deterministic). Top 5 win ACI_MONTHLY_DIAMONDS.
export const ACI_MONTHLY_BEST_DAYS = 20;
export const ACI_MONTHLY_DIAMONDS = [500, 400, 300, 200, 100];

export interface AciMonthlyRow {
  uid: string;
  rank: number;
  display_name: string;
  points: number;
  days_counted: number;
  best_place: number;
}

/** Materializes winner cooldowns for every finished competition ending in [startIso, endIso), so the
 *  monthly places match the daily leaderboards even for competitions nobody re-opened later. */
export async function syncAciCooldownsForRange(startIso: string, endIso: string): Promise<void> {
  if (!pool) return;
  const comps = await pool.query(
    `SELECT comp_id FROM aci_competitions WHERE ends_at >= $1 AND ends_at < $2 AND ends_at <= now()`,
    [startIso, endIso]
  );
  for (const c of comps.rows) await syncAciWinnerCooldowns(c.comp_id);
}

/** Full monthly standings (all players with at least one ranked result), best first. */
export async function getAciMonthlyStandings(startIso: string, endIso: string): Promise<AciMonthlyRow[]> {
  if (!pool) return [];
  const r = await pool.query(
    `WITH comps AS (
       SELECT comp_id FROM aci_competitions
       WHERE ends_at >= $1 AND ends_at < $2 AND ends_at <= now()
     ), placed AS (
       SELECT r.uid, RANK() OVER (PARTITION BY r.comp_id ORDER BY r.score_rank DESC)::INT AS place
       FROM aci_results r
       JOIN comps c ON c.comp_id = r.comp_id
       WHERE r.score_rank > 0
         AND NOT EXISTS (SELECT 1 FROM aci_winner_cooldowns wc WHERE wc.comp_id = r.comp_id AND wc.uid = r.uid)
     ), scored AS (
       SELECT uid, place,
              CASE place WHEN 1 THEN 10 WHEN 2 THEN 7 WHEN 3 THEN 5 WHEN 4 THEN 3 WHEN 5 THEN 2 ELSE 1 END AS pts
       FROM placed
     ), ordered AS (
       SELECT uid, place, pts, ROW_NUMBER() OVER (PARTITION BY uid ORDER BY pts DESC, place ASC) AS rn
       FROM scored
     ), agg AS (
       SELECT uid,
              SUM(pts) FILTER (WHERE rn <= $3)::INT AS points,
              COUNT(*) FILTER (WHERE rn <= $3)::INT AS days_counted,
              MIN(place)::INT AS best_place
       FROM ordered GROUP BY uid
     )
     SELECT a.uid, a.points, a.days_counted, a.best_place,
            COALESCE(
              NULLIF(LEFT(BTRIM(s.save_json::jsonb->>'playerName'), 24), ''),
              (SELECT NULLIF(BTRIM(r2.display_name), '') FROM aci_results r2 WHERE r2.uid = a.uid ORDER BY r2.recorded_at DESC LIMIT 1),
              'Anonymous Angler'
            ) AS display_name,
            ROW_NUMBER() OVER (ORDER BY a.points DESC, a.best_place ASC, a.uid ASC)::INT AS rank
     FROM agg a
     LEFT JOIN pa_save_data s ON s.uid = a.uid
     ORDER BY rank`,
    [startIso, endIso, ACI_MONTHLY_BEST_DAYS]
  );
  return r.rows.map(x => ({
    uid: x.uid, rank: Number(x.rank), display_name: x.display_name,
    points: Number(x.points), days_counted: Number(x.days_counted), best_place: Number(x.best_place),
  }));
}

export async function isAciMonthFinalized(monthKey: string): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(`SELECT 1 FROM aci_monthly_finalized WHERE month_key = $1`, [monthKey]);
  return r.rows.length > 0;
}

/**
 * Freezes a finished month's top 5 and creates their diamond grants, exactly once (advisory lock +
 * finalized marker in one transaction). `isExcluded` drops players from the prize ranking (the
 * auto-clicker check); the next eligible players move up so 5 prizes are still paid when possible.
 */
export async function finalizeAciMonth(
  monthKey: string, startIso: string, endIso: string,
  isExcluded: (uid: string) => Promise<boolean>
): Promise<boolean> {
  if (!pool || !dbAvailable) return false;
  if (await isAciMonthFinalized(monthKey)) return false;
  await syncAciCooldownsForRange(startIso, endIso);
  const standings = await getAciMonthlyStandings(startIso, endIso);
  const winners: AciMonthlyRow[] = [];
  for (const row of standings) {
    if (winners.length >= ACI_MONTHLY_DIAMONDS.length) break;
    if (await isExcluded(row.uid)) continue;
    winners.push(row);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, ['aci_monthly:' + monthKey]);
    const done = await client.query(`SELECT 1 FROM aci_monthly_finalized WHERE month_key = $1`, [monthKey]);
    if (done.rowCount) { await client.query('ROLLBACK'); return false; }
    for (let i = 0; i < winners.length; i++) {
      const w = winners[i];
      await client.query(
        `INSERT INTO aci_monthly_winners (grant_id, month_key, uid, rank, display_name, points, days_counted, diamonds)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [randomUUID(), monthKey, w.uid, i + 1, w.display_name, w.points, w.days_counted, ACI_MONTHLY_DIAMONDS[i]]
      );
    }
    await client.query(`INSERT INTO aci_monthly_finalized (month_key) VALUES ($1)`, [monthKey]);
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[DB] finalizeAciMonth error:', err);
    return false;
  } finally {
    client.release();
  }
}

export async function getAciMonthlyWinners(monthKey: string): Promise<any[]> {
  if (!pool) return [];
  const r = await pool.query(
    `SELECT rank, display_name, points, days_counted, diamonds, uid FROM aci_monthly_winners
     WHERE month_key = $1 ORDER BY rank`,
    [monthKey]
  );
  return r.rows;
}

export async function getAciMonthlyUnackedGrants(uid: string): Promise<any[]> {
  if (!pool) return [];
  const r = await pool.query(
    `SELECT grant_id, month_key, rank, points, days_counted, diamonds FROM aci_monthly_winners
     WHERE uid = $1 AND ack_at IS NULL ORDER BY month_key`,
    [uid]
  );
  return r.rows;
}

export async function ackAciMonthlyGrant(uid: string, grantId: string): Promise<void> {
  if (!pool) return;
  await pool.query(
    `UPDATE aci_monthly_winners SET ack_at = now() WHERE grant_id = $1 AND uid = $2 AND ack_at IS NULL`,
    [grantId, uid]
  );
}
