// The switch between the old and the new Anglers Competition Island. The real routes are taken from src/index.ts and
// run against an in-memory table. Run: npx ts-node tests/pa-aci-island.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as island from '../src/aciIsland';

const { ACI_NEW_FIRST_ANDROID: A, ACI_NEW_FIRST_IOS: I, ACI_SCALE, aciMinVersion, aciNewReady, aciPlan, aciPlanActive, aciScoreError, versionAtLeast } = island;
assert(versionAtLeast('v1.0.8.37', 'v1.0.8.36.99') && versionAtLeast('v1.0.10', 'v1.0.9') && !versionAtLeast('v1.0.8.36.17', 'v1.0.8.37') && !versionAtLeast(null, 'v1'));
assert.equal(aciPlan(null), null); assert.equal(aciPlan({ startsAt: 'x' }), null); assert.equal(aciPlan({ startsAt: 0 }), null);
assert(!aciNewReady('v1.0.8.36', I) && !aciNewReady(A, 'v1.0.31') && aciNewReady(A, I));
assert(aciPlanActive({ startsAt: 100 }, true, 100) && !aciPlanActive({ startsAt: 100 }, true, 99) && !aciPlanActive({ startsAt: 100 }, false, 200));
assert(!aciPlanActive({ startsAt: 100, endsAt: 150 }, true, 150) && !aciPlanActive(null, true, 1));
// Never above the version in the store, never lower than before, and only while the new competition runs.
assert.equal(aciMinVersion('v0.1.5', A, false, false), 'v0.1.5');
assert.equal(aciMinVersion('v0.1.5', A, false, true), A);
assert.equal(aciMinVersion('v0.1.5', 'v1.0.8.36', false, true), 'v0.1.5');
assert.equal(aciMinVersion('v1.0', I, true, true), I);
assert.equal(aciMinVersion('v1.0', null, false, true), 'v1.0');
assert.equal(aciMinVersion('v9.0', A, false, true), 'v9.0');
assert.equal(aciScoreError(2, undefined, 1n), 'update_required'); assert.equal(aciScoreError(1, 2, 1n), 'wrong_rules');
assert.equal(aciScoreError(1, undefined, 10n ** 20n), null); assert.equal(aciScoreError(1, 1, 5n), null);
assert.equal(aciScoreError(2, 2, ACI_SCALE), null); assert.equal(aciScoreError(2, 2, ACI_SCALE + 1n), 'invalid_score');

const src = fs.readFileSync('src/index.ts', 'utf8').replace(/\r\n/g, '\n');
const part = (from: string, to: string) => { const i = src.indexOf(from), j = src.indexOf(to, i); assert(i >= 0 && j > i, from); return src.slice(i, j); };
const code = [
  part('const _aciValidFishIds', 'function _aciWtRand'),
  part('async function _aciAutoRenew', '// Checked every 2 minutes'),
  part("app.get('/pa/aci/comp'", '// The switch between the old'),
  part('async function _aciNewState', '// DELETE /admin/pa/aci/comp'),
  part("app.post('/pa/aci/comp/create'", '// POST /pa/aci/cast/start'),
  part("app.post('/pa/aci/score/submit'", '// ACI end-of-competition rewards'),
  'this.live = () => _aciRules2Live; this.renew = _aciAutoRenew;',
].join('\n');

const comps: any[] = [], results: any[] = [], routes: Record<string, any> = {}, added: any[] = [];
let config: any = {}, clock = Date.now(), broken = false;
const active = async () => comps.filter(c => c.ends_at > clock).slice(-1)[0] ?? null;
const sql = async (text: string, p: any[] = []) => {
  if (/SELECT comp_id, name_index FROM aci_comp|SELECT name_index FROM aci_comp/.test(text)) return comps.slice(-1);
  if (/WHERE starts_at < \$1 AND ends_at <= now/.test(text)) return comps.filter(c => c.starts_at < p[0] && c.ends_at <= clock).slice(-1);
  if (/SELECT comp_id, ends_at, name_pool_version/.test(text)) return comps.filter(c => c.comp_id === p[0]).map(c => ({ ...c, ends_at: new Date(c.ends_at) }));
  if (/^\s*SELECT score_rank::text/.test(text)) return results.filter(r => r.comp_id === p[0] && r.uid === p[1]);
  if (/INSERT INTO aci_results/.test(text)) { added.push(p); results.push({ comp_id: p[0], uid: p[1], display_name: p[2], score_rank: p[3], fish_id: p[4], result_json: p[5] }); return []; }
  if (/UPDATE aci_results/.test(text)) { Object.assign(results.find(r => r.comp_id === p[3] && r.uid === p[4]), { score_rank: p[0], fish_id: p[1], result_json: p[2] }); return []; }
  throw Error('unexpected SQL: ' + text);
};
class Clock extends Date { constructor(v?: any) { super(v === undefined ? clock : v); } static now() { return clock; } }
const add = (m: string) => (path: string, ...h: any[]) => { routes[m + ' ' + path] = h[h.length - 1]; };
const box: any = {
  ...island, aciPlanActive: (p: any, ready: boolean) => island.aciPlanActive(p, ready, clock), console, BigInt, Date: Clock, Math, JSON, Number, Set, express: { json: () => null }, app: { get: add('GET'), post: add('POST'), delete: add('DELETE') },
  verifyPAToken: null, paAdminMiddleware: null, requireAdmin: null, ACI_FISH_DATA: [{ fishId: 'pike' }], ACI_COMPETITION_NAMES: ['One', 'Two'],
  PA_LATEST_VERSION: A, PA_IOS_LATEST_VERSION: I, getPARemoteConfig: async () => { if (broken) throw Error('db'); return config; }, setPARemoteConfig: async (c: any) => { config = c; },
  getPool: () => ({ query: async (t: string, p: any[]) => ({ rows: await sql(t, p) }) }), query: sql, getAciGoalComplete: async () => 'goal', getActiveAciCompetition: active,
  createAciCompetition: async (id: string, n: number, _prev: any, rules = 'v0_1_14') => { const c = { comp_id: id, name_index: n, starts_at: clock, ends_at: clock + 864e5, name_pool_version: rules }; comps.push(c); return c; },
  _aciUUID: () => 'c' + (comps.length + 1), isAciWinnerCooldown: async () => false, getAciResult: async (c: string, u: string) => results.find(r => r.comp_id === c && r.uid === u) ?? null,
  getAciLeaderboard: async (c: string) => ({ rows: results.filter(r => r.comp_id === c).sort((a, b) => Number(b.score_rank) - Number(a.score_rank)).map(r => ({ display_name: r.display_name, fish_id: r.fish_id, weight_mg: JSON.parse(r.result_json).weightMg })) }),
  loadPASave: async () => ({ saveJson: '{"playerName":"Angler"}' }),
};
vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None } }).outputText, box);
const call = async (name: string, { query = {}, body = {}, uid = 'u1' }: any = {}) => {
  let out: any = null, status = 200;
  const res: any = { locals: { paUid: uid }, status: (n: number) => { status = n; return res; }, json: (o: any) => { out = JSON.parse(JSON.stringify(o)); return res; } };
  await routes[name]({ query, body }, res);
  return { ...out, status };
};
const comp = (rules?: string) => call('GET /pa/aci/comp', { query: rules ? { rules } : {} });
const submit = (compId: string, scoreRank: string, more: any = {}) => call('POST /pa/aci/score/submit', { body: { compId, scoreRank, fishId: 'blue_whale', sizeQ: 2900, maxDisplaySize: 30000, weightMg: 149_000_000_000, ...more } });
const nextDay = async () => { clock += 864e5 + 1000; await box.renew(); return (await active()).comp_id; };

(async () => {
  // Off: everything as before, for every version of the game.
  await box.renew();
  let r = await comp();
  assert.deepEqual([r.comp.compId, r.comp.rules, box.live()], ['c1', undefined, false]);
  assert.equal((await comp('2')).comp.rules, 1);
  assert.equal((await submit('c1', '5000', { fishId: 'pike', weightMg: 5000 })).ok, true);
  assert.equal((await submit('c1', '6000', { rules: 2 })).error, 'wrong_rules');
  assert.equal(results[0].score_rank, '5000');

  // Switched on: the running competition stays, the next one is new.
  r = await call('POST /admin/pa/aci/new', { body: { startsAt: clock } });
  assert.deepEqual([r.now, r.ready, r.plan.startsAt], [1, true, clock]);
  assert.equal((await comp('2')).comp.rules, 1);
  assert.equal(await nextDay(), 'c2');
  assert.equal(box.live(), true);
  assert.equal((await comp()).comp, null, 'an old game sees no competition');
  r = await comp('2');
  assert.deepEqual([r.comp.rules, r.comp.last], [2, { name: 'Angler', fishId: 'pike', weightMg: 5000 }]);
  assert.equal((await submit('c2', '700')).error, 'update_required');
  assert.equal((await submit('c2', String(ACI_SCALE + 1n), { rules: 2 })).error, 'invalid_score');
  assert.equal((await submit('c2', String(ACI_SCALE), { rules: 2 })).ok, true);
  const row = results.find(x => x.comp_id === 'c2');
  assert.deepEqual([row.fish_id, JSON.parse(row.result_json).weightMg, row.score_rank], ['blue_whale', 149_000_000_000, String(ACI_SCALE)]);
  assert.equal((await submit('c2', '5', { rules: 2 })).bestScore, String(ACI_SCALE), 'a worse catch changes nothing');

  // Back: again from the next competition on.
  assert.equal((await call('POST /admin/pa/aci/new', { body: { startsAt: null } })).plan, null);
  assert.equal((await comp('2')).comp.rules, 2);
  await nextDay();
  assert.deepEqual([(await comp()).comp.compId, (await comp('2')).comp.rules, box.live()], ['c3', 1, false]);

  // A date in the future, an end, a wrong time, an unreadable setting, a store without the new version.
  await call('POST /admin/pa/aci/new', { body: { startsAt: clock + 1.5 * 864e5, endsAt: clock + 2.5 * 864e5 } });
  const seen: number[] = []; for (let i = 0; i < 3; i++) { await nextDay(); seen.push((await comp('2')).comp.rules); }
  assert.deepEqual(seen, [1, 2, 1]);
  assert.equal((await call('POST /admin/pa/aci/new', { body: { startsAt: 'soon' } })).status, 400);
  assert.equal((await call('POST /admin/pa/aci/new', { body: { startsAt: 5000, endsAt: 4000 } })).status, 400);
  await call('POST /admin/pa/aci/new', { body: { startsAt: 1 } });
  const err = console.error; console.error = () => {}; broken = true; await nextDay(); broken = false; console.error = err;
  assert.equal((await comp('2')).comp.rules, 1);
  box.PA_IOS_LATEST_VERSION = 'v1.0.31';
  await nextDay();
  assert.equal((await comp('2')).comp.rules, 1, 'not before both stores have it');

  // Every place that starts a competition uses the setting; the test island is gone.
  assert.equal(src.match(/createAciCompetition\([^)]*await _aciNextRules\(\)\)/g)!.length, 3);
  assert(!/acitest/i.test(src));
  assert.match(src, /aciNew:\s*null,/);
  assert.match(src, /if \(!aciPlanActive\(cfg\.aciNew, _aciNewIsReady\(\)\)\) cfg\.aciNew = null;/);
  console.log('pa-aci-island: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
