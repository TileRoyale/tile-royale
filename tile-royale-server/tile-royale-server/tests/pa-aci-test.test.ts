// ACITEST results: src/paAciTest.ts against an in-memory table. Run: npx ts-node tests/pa-aci-test.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { actBoard, actSubmit, ACT_KEEP_DAYS } from '../src/paAciTest';

const DAY = 86_400_000, day = 20813, noon = day * DAY + DAY / 2;
let rows: any[] = [], down = false, clock = 0;
const q = async (sql: string, p: any[] = []): Promise<any[] | null> => {
  if (down) return null;
  assert(!/\baci_|pa_save_data/.test(sql), 'only its own table');
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.startsWith('CREATE TABLE IF NOT EXISTS pa_acitest_results')) return [];
  if (s.startsWith('INSERT INTO pa_acitest_results')) {
    const [day, uid, name, fish_id, w, l, sc, level, drop] = p, old = rows.find(r => r.day === day && r.uid === uid), row = { day, uid, name, fish_id, w, l, s: sc, level, updated_at: new Date(++clock) };
    if (!old) rows.push(row); else if (drop || sc > old.s) Object.assign(old, row);
    return [];
  }
  if (s.startsWith('DELETE FROM pa_acitest_results WHERE day = $1 AND uid')) { rows = rows.filter(r => r.day !== p[0] || r.uid !== p[1]); return []; }
  if (s.startsWith('DELETE FROM pa_acitest_results WHERE day < $1')) { rows = rows.filter(r => r.day >= p[0]); return []; }
  if (s.startsWith('SELECT')) return rows.filter(r => r.day === p[0]).sort((a, b) => b.s - a.s).slice(0, Number(s.match(/LIMIT (\d+)/)![1]));
  throw new Error('unexpected SQL: ' + s);
};
const fish = (s: number, id = 'roach') => ({ id, w: 900.5, l: 310.2, s, level: 10 });

(async () => {
  down = true;
  assert.equal((await actBoard(q, 'a', day, noon) as any).status, 503);
  down = false;
  assert.deepEqual(await actBoard(q, 'a', String(day), noon), { ok: true, day, rows: [], last: null }, 'nobody is made up');
  let r: any = await actSubmit(q, 'a', { day, name: ' Mari\n ', best: fish(.8) }, noon);
  assert.deepEqual([r.rows.length, r.rows[0].name, r.rows[0].me, r.rows[0].s], [1, 'Mari', true, .8]);
  r = await actSubmit(q, 'b', { day, best: fish(.9, 'pike') }, noon);
  assert.deepEqual(r.rows.map((x: any) => [x.name, x.id, !!x.me]), [['Angler', 'pike', true], ['Mari', 'roach', false]]);
  assert(!JSON.stringify(r).includes('uid'), 'account numbers stay on the server');
  // only better ones, except when the best was risked as bait
  r = await actSubmit(q, 'a', { day, name: 'Mari', best: fish(.5) }, noon); assert.equal(r.rows[1].s, .8);
  r = await actSubmit(q, 'a', { day, name: 'Mari', best: fish(.5), drop: true }, noon); assert.equal(r.rows[1].s, .5);
  r = await actSubmit(q, 'a', { day, best: null, drop: true }, noon); assert.equal(r.rows.length, 1);
  // clock of the server: today, and yesterday for ten minutes
  assert.equal((await actSubmit(q, 'a', { day: day + 1, best: fish(.5) }, noon) as any).error, 'invalid_day');
  assert.equal((await actSubmit(q, 'a', { day, best: fish(.4) }, (day + 1) * DAY + 5 * 60_000) as any).ok, true);
  assert.equal((await actSubmit(q, 'a', { day, best: fish(.4) }, (day + 1) * DAY + 11 * 60_000) as any).error, 'invalid_day');
  assert.deepEqual((await actBoard(q, 'a', day + 1, noon + DAY) as any).last, { name: 'Angler', id: 'pike', w: 900.5 });
  for (const bad of [fish(0), fish(1.01), fish(NaN), { ...fish(.5), id: '<b>' }, { ...fish(.5), level: 21 }, { ...fish(.5), level: 1.5 }, { ...fish(.5), w: -1 }, 'x', undefined, null])
    assert.equal((await actSubmit(q, 'a', { day, best: bad }, noon) as any).error, 'invalid_result', JSON.stringify(bad));
  assert.equal((await actSubmit(q, 'a', undefined, noon) as any).status, 400);
  for (const d of ['x', day + 5, day - 99, undefined]) assert.equal((await actBoard(q, 'a', d, noon) as any).error, 'invalid_day');
  const later = noon + (ACT_KEEP_DAYS + 1) * DAY;
  await actSubmit(q, 'c', { day: day + ACT_KEEP_DAYS + 1, best: fish(.3) }, later); assert.deepEqual(rows.map(x => x.uid), ['c'], 'old days are deleted');
  const index = fs.readFileSync(__dirname + '/../src/index.ts', 'utf8');
  assert(/app\.get\('\/pa\/acitest\/board', verifyPAToken/.test(index) && /app\.post\('\/pa\/acitest\/result', verifyPAToken/.test(index), 'both need a signed-in player');
  console.log('pa-aci-test: OK');
})().catch(e => { console.error(e); process.exit(1); });
