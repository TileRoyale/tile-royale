// ACITEST (test island of Patient Angler, 2026-12-26): the best catch of each real player and day.
// Own table, no rewards, nothing shared with the live competition (aci_*). Rows are deleted after two weeks.
// `q` is the real db.query in index.ts and an in-memory fake in tests/pa-aci-test.test.ts.
export type ActQuery = (sql: string, params?: any[]) => Promise<any[] | null>;

const DAY = 86_400_000;
export const ACT_GRACE_MS = 10 * 60_000;  // a result of yesterday may arrive a few minutes late
export const ACT_KEEP_DAYS = 14;
export const ACT_ROWS = 200;

const TABLE = `CREATE TABLE IF NOT EXISTS pa_acitest_results (
  day INT NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL, fish_id TEXT NOT NULL,
  w DOUBLE PRECISION NOT NULL, l DOUBLE PRECISION NOT NULL, s DOUBLE PRECISION NOT NULL, level INT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (day, uid))`;
let table = false;                        // made at the first use, not at the start of the server
async function ready(q: ActQuery): Promise<boolean> {
  return table ||= (await q(TABLE)) !== null;
}

const today = (now: number) => Math.floor(now / DAY);
const between = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n > min && n <= max;

export async function actBoard(q: ActQuery, uid: string, dayInput: unknown, now = Date.now()) {
  const day = Number(dayInput);
  if (!Number.isInteger(day) || day > today(now) + 1 || day < today(now) - ACT_KEEP_DAYS) return { ok: false as const, status: 400, error: 'invalid_day' };
  const list = await ready(q) ? await q(
    `SELECT day, uid, name, fish_id, w, l, s, level, updated_at FROM pa_acitest_results WHERE day = $1 ORDER BY s DESC, updated_at LIMIT ${ACT_ROWS}`, [day]) : null;
  const before = list && await q(`SELECT name, fish_id, w FROM pa_acitest_results WHERE day = $1 ORDER BY s DESC, updated_at LIMIT 1`, [day - 1]);
  if (!list || !before) return { ok: false as const, status: 503, error: 'db_unavailable' };
  return {
    ok: true as const, day,
    rows: list.map(r => ({ name: r.name, id: r.fish_id, w: r.w, l: r.l, s: r.s, level: r.level, t: new Date(r.updated_at).getTime(), ...(r.uid === uid ? { me: true } : null) })),
    last: before[0] ? { name: before[0].name, id: before[0].fish_id, w: before[0].w } : null,
  };
}

// best: the present best catch or null. drop: the player risked the best catch as bait, so it may get worse.
export async function actSubmit(q: ActQuery, uid: string, body: any, now = Date.now()) {
  const { day, best, drop } = body || {};
  if (day !== today(now) && day !== today(now - ACT_GRACE_MS)) return { ok: false as const, status: 400, error: 'invalid_day' };
  if (best ? !(typeof best.id === 'string' && /^[a-z0-9_]{1,40}$/.test(best.id) && between(best.w, 0, 1e9) && between(best.l, 0, 1e6)
    && between(best.s, 0, 1) && Number.isInteger(best.level) && between(best.level, -1, 20)) : drop !== true)
    return { ok: false as const, status: 400, error: 'invalid_result' };
  if (!await ready(q)) return { ok: false as const, status: 503, error: 'db_unavailable' };
  const name = (typeof body.name === 'string' ? body.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24) : '') || 'Angler';
  const done = best ? await q(
    `INSERT INTO pa_acitest_results AS r (day, uid, name, fish_id, w, l, s, level) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (day, uid) DO UPDATE SET name = EXCLUDED.name, fish_id = EXCLUDED.fish_id, w = EXCLUDED.w, l = EXCLUDED.l,
       s = EXCLUDED.s, level = EXCLUDED.level, updated_at = now() WHERE $9::boolean OR EXCLUDED.s > r.s`,
    [day, uid, name, best.id, best.w, best.l, best.s, best.level, drop === true])
    : await q(`DELETE FROM pa_acitest_results WHERE day = $1 AND uid = $2`, [day, uid]);
  if (!done) return { ok: false as const, status: 503, error: 'db_unavailable' };
  await q(`DELETE FROM pa_acitest_results WHERE day < $1`, [today(now) - ACT_KEEP_DAYS]);
  return actBoard(q, uid, day, now);
}
