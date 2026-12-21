// Corrupted Mythic server rules (audit 2026-12-06). Run: npx ts-node src/cc-mythic.test.ts
import assert from 'assert';
import { paMythicMeanDays } from './paMythic';
import { paCcFindMeanHours, paCcMythicMeanHours, paCcMythicMeanMs, paCcMythicMeanDays, paCcMythicEligible, paCcMythicEligibleCfg, paCcMythicRouteCfg, paCcMythicClaim, paCcMythicRoutePeriods, paCcMythicEligibleRoutes, paCcLureWindows, paCcMythicSettledAt } from './paMythic';

const H = 3600000;
const t0 = Date.UTC(2026, 11, 6, 0);
function save(o: any = {}) {
  return {
    ownedAutomation: o.owned || [],
    activeAutomationZones: o.auto || [],
    activeFishermanZones: o.fisher || [],
    activeAbyssZones: o.sub || [],
    corruption: { deciphered: o.deciphered !== false, lv: o.lv || {}, patches: { log: o.log || [], follow: o.follow || {} } },
  };
}

// Open Seas Patch: needs a net/boat/fleet (or a fisherman) catching in that zone.
{
  const log = [{ r: 'open', z: 'river', s: t0, e: t0 + 8 * H }];
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'fishing_net' }], auto: ['river'] }), t0, t0 + 10 * H).ms, 8 * H);
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'fishing_net' }], auto: ['pond'] }), t0, t0 + 10 * H).ms, 0);
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'bathyal_drone' }], auto: ['river'] }), t0, t0 + 10 * H).ms, 0, 'submarine never fishes the Open Seas');
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'unknown_unit' }], auto: ['river'] }), t0, t0 + 10 * H).ms, 0, 'unknown ids count for nothing');
  assert.strictEqual(paCcMythicEligible(save({ log, deciphered: false, owned: [{ id: 'fishing_net' }], auto: ['river'] }), t0, t0 + 10 * H).ms, 0);
}

// Corrupted Lure / Lens: its region's Patch time counts twice, 1 h per purchase, no wait between purchases.
{
  const log = [{ r: 'open', z: 'river', s: t0, e: t0 + 80 * H }];
  const run = (lureLog: any[], auto = ['river']) => {
    const s: any = save({ log, owned: [{ id: 'fishing_net' }], auto });
    s.corruption.finds = { lureLog };
    return paCcMythicEligible(s, t0, t0 + 80 * H).ms / H;
  };
  const L = (r: string, b: number, s: number, e: number) => ({ r, b: t0 + b * H, s: t0 + s * H, e: t0 + e * H });
  assert.strictEqual(run([]), 80);
  assert.strictEqual(run([L('open', 1, 2, 3)]), 81);
  assert.strictEqual(run([L('open', 1, 2, 2.5), L('open', 1, 5, 5.5)]), 81, 'one hour in two parts');
  assert.strictEqual(run([L('open', 1, 2, 60)]), 81, 'never more than 1 h per purchase');
  assert.strictEqual(run([L('open', 1, 2, 3), L('open', 3, 3, 4)]), 82, 'next purchase straight away');
  assert.strictEqual(run([L('open', 1, 2, 3), L('cavern', 1, 2, 3), L('open', 3, 2.5, 3.5)]), 81, 'Lens beside it and a forged overlap add nothing');
  assert.strictEqual(run([L('cavern', 1, 2, 3)]), 80, 'Lens does nothing for an Open Seas Patch');
  assert.strictEqual(run([L('open', 1, 2, 3)], ['pond']), 0, 'no Patch fished, nothing to double');
  assert.strictEqual(run([{ r: 'x', b: 1, s: 2, e: 3 }, null, { r: 'open' }, L('open', 5, 2, 3)] as any[]), 80, 'bad rows ignored');
  // Fishing by hand: same time as automation, never counted twice, only inside a Patch.
  const hand = (manualLog: any[], auto: string[], lureLog: any[] = []) => {
    const s: any = save({ log: [{ r: 'open', z: 'river', s: t0, e: t0 + 10 * H }], owned: [{ id: 'fishing_net' }], auto });
    s.corruption.finds = { manualLog, lureLog };
    return paCcMythicEligible(s, t0 - 5 * H, t0 + 20 * H);
  };
  const M = (z: string, s: number, e: number) => ({ z, s: t0 + s * H, e: t0 + e * H });
  assert.strictEqual(hand([M('river', 2, 4)], ['pond']).ms, 2 * H);
  assert.strictEqual(hand([M('river', 2, 4)], ['pond']).zone, 'river');
  assert.strictEqual(hand([M('river', 2, 4), M('river', 3, 4)], ['pond']).ms, 2 * H, 'overlap counts once');
  assert.strictEqual(hand([M('river', -5, 20)], ['river']).ms, 10 * H, 'automation and hand together count once');
  assert.strictEqual(hand([M('river', -5, 20)], ['pond']).ms, 10 * H, 'only inside the Patch');
  assert.strictEqual(hand([M('pond', 0, 10)], ['lake']).ms, 0, 'zone without a Patch');
  assert.strictEqual(hand([M('river', 2, 4)], ['pond'], [L('open', 1, 2, 3)]).ms, 3 * H, 'Lure doubles it the same way');
  assert.strictEqual(hand([null, { z: 'x', s: 1, e: 2 }, { z: 'river' }], ['pond']).ms, 0);
  assert.strictEqual(paCcMythicSettledAt({ corruption: { finds: { at: t0, manualLog: [M('river', -1, 0)] } } }, t0 + H), t0);
  // Beacon: Abyss Patch.
  const ab: any = save({ log: [{ r: 'abyss', z: 'abyss_gateway', s: t0, e: t0 + 5 * H }], owned: [{ id: 'bathyal_drone' }], sub: ['abyss_gateway'] });
  ab.corruption.finds = { lureLog: [L('abyss', 1, 2, 3)] };
  assert.strictEqual(paCcMythicEligible(ab, t0, t0 + 80 * H).ms / H, 6);
  assert.strictEqual(paCcLureWindows({}).length, 0);
  // A save with a Lure in use is evaluated only up to the settled moment.
  const f = (lure: any, at: number) => ({ corruption: { finds: { lure, at } } });
  assert.strictEqual(paCcMythicSettledAt(f({ open: 5 }, t0), t0 + H), t0);
  assert.strictEqual(paCcMythicSettledAt(f({ open: 0 }, t0), t0 + H), t0 + H);
  assert.strictEqual(paCcMythicSettledAt({}, t0 + H), t0 + H);
}

// Maelstrom Patch: needs a fisherman-type unit (cavern miners included); a net is not enough.
{
  const log = [{ r: 'cavern', z: 'amber_cavern', s: t0, e: t0 + 8 * H }];
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'fishing_net' }], auto: ['amber_cavern'] }), t0, t0 + 8 * H).ms, 0);
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'local_fisher' }], fisher: ['amber_cavern'] }), t0, t0 + 8 * H).ms, 8 * H);
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'emerald_fisherman' }], fisher: ['amber_cavern'] }), t0, t0 + 8 * H).ms, 8 * H);
  // Fishermen with no own zones follow the automation zones (client fallback).
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'local_fisher' }], auto: ['amber_cavern'] }), t0, t0 + 8 * H).ms, 8 * H);
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'local_fisher', pendingSeaUnlock: true }], fisher: ['amber_cavern'] }), t0, t0 + 8 * H).ms, 0);
}

// Abyss Patch: needs a submarine; Follow only with Corruption Cartography level 1+.
{
  const log = [{ r: 'abyss', z: 'abyss_gateway', s: t0, e: t0 + 8 * H }];
  const sub = [{ id: 'bathyal_drone' }];
  assert.strictEqual(paCcMythicEligible(save({ log, owned: [{ id: 'local_fisher' }], sub: ['abyss_gateway'] }), t0, t0 + 8 * H).ms, 0);
  assert.strictEqual(paCcMythicEligible(save({ log, owned: sub, sub: ['abyss_gateway'] }), t0, t0 + 8 * H).ms, 8 * H);
  assert.strictEqual(paCcMythicEligible(save({ log, owned: sub, sub: ['twilight_shelf'], follow: { abyss: true } }), t0, t0 + 8 * H).ms, 0, 'Follow without Cartography');
  assert.strictEqual(paCcMythicEligible(save({ log, owned: sub, sub: ['twilight_shelf'], follow: { abyss: true }, lv: { cartography: 1 } }), t0, t0 + 8 * H).ms, 8 * H);
  const r = paCcMythicEligible(save({ log, owned: sub, sub: ['abyss_gateway'] }), t0, t0 + 8 * H);
  assert.strictEqual(r.zone, 'abyss_gateway');
}

// A later zone choice is never applied backwards: with the previous configuration a stretch counts
// only when both configurations catch in the Patch zone.
{
  const log = [{ r: 'open', z: 'river', s: t0, e: t0 + 8 * H }];
  const before = paCcMythicRouteCfg(save({ owned: [{ id: 'fishing_net' }], auto: ['pond'] }));
  const now = save({ log, owned: [{ id: 'fishing_net' }], auto: ['river'] });
  assert.strictEqual(paCcMythicEligibleCfg(now, [before, paCcMythicRouteCfg(now)], t0, t0 + 8 * H).ms, 0);
  const same = paCcMythicRouteCfg(now);
  assert.strictEqual(paCcMythicEligibleCfg(now, [same, paCcMythicRouteCfg(now)], t0, t0 + 8 * H).ms, 8 * H);
  assert.strictEqual(paCcMythicEligibleCfg(now, [], t0, t0 + 8 * H).ms, 0, 'no confirmed configuration: nothing counts');
}

// Newest Patch wins within a region; regions are counted once per moment.
{
  const log = [
    { r: 'open', z: 'river', s: t0, e: t0 + 8 * H },
    { r: 'cavern', z: 'amber_cavern', s: t0, e: t0 + 8 * H },
  ];
  const s = save({ log, owned: [{ id: 'fishing_net' }, { id: 'local_fisher' }], auto: ['river'], fisher: ['amber_cavern'] });
  assert.strictEqual(paCcMythicEligible(s, t0, t0 + 8 * H).ms, 8 * H, 'two eligible Patches at once do not double the clock');
}

// Several Patches in one region (owner 2026-12-12): any fished one counts, the clock still runs once.
{
  const log = [
    { r: 'open', z: 'river', s: t0, e: t0 + 24 * H },      // a Patch made longer by later finds
    { r: 'open', z: 'ocean', s: t0 + H, e: t0 + 9 * H },   // newer, not fished
    { r: 'open', z: 'pond', s: t0 + 2 * H, e: t0 + 10 * H },
  ];
  const own = save({ log, owned: [{ id: 'fishing_net' }], auto: ['river', 'bay'] });
  const r = paCcMythicEligible(own, t0, t0 + 24 * H);
  assert.strictEqual(r.ms, 24 * H); assert.strictEqual(r.zone, 'river');
  // Follow: river stays, bay moves to the newest Patch (pond); both can give the find.
  const fol = save({ log, owned: [{ id: 'fishing_net' }], auto: ['river', 'bay'], follow: { open: true }, lv: { cartography: 1 } });
  const zones = new Set<string | null>();
  for (let i = 0; i < 200; i++) zones.add(paCcMythicEligible(fol, t0 + 3 * H, t0 + 4 * H).zone);
  assert.deepStrictEqual([...zones].sort(), ['pond', 'river']);
  assert.strictEqual(paCcMythicEligible(fol, t0, t0 + 24 * H).ms, 24 * H, 'not doubled');
}

// Route log: a zone or Follow change ends the old route at the moment of the change.
{
  const M = 60000;
  const log = [{ r: 'open', z: 'river', s: t0 - 2 * H, e: t0 + 8 * H }];
  const net = [{ id: 'fishing_net' }];
  const cfgA = paCcMythicRouteCfg(save({ owned: net, auto: ['river'] }));
  const cfgB = paCcMythicRouteCfg(save({ owned: net, auto: ['pond'] }));
  const withLog = (auto: string[], routeLog: any[], extra: any = {}) => { const s: any = save({ log, owned: net, auto, ...extra }); s.corruption.routeLog = routeLog; return s; };
  const run = (s: any, prev: any, from: number, to: number) => paCcMythicEligibleRoutes(s, paCcMythicRoutePeriods(s, prev, from, to));

  // Regression: 59 minutes in the active Patch, leaves it one minute before the next cloud save.
  // Previous save (last evaluation) at t0 with route A; next save at t0 + 60 min with route B.
  const left = withLog(['pond'], [{ t: t0 - 3 * H, cfg: cfgA }, { t: t0 + 59 * M, cfg: cfgB }]);
  const r = run(left, cfgA, t0, t0 + 60 * M);
  assert.strictEqual(r.ms, 59 * M, 'first 59 minutes kept, last minute not counted: ' + r.ms / M);
  assert.strictEqual(r.zone, 'river');
  // Log without the row in force at the last evaluation:
  //  - only older rows were dropped (cut before t0): no change in between, the stored route is exact;
  const oldCut = withLog(['pond'], [{ t: t0 + 59 * M, cfg: cfgB }]); oldCut.corruption.routeLogCutAt = t0 - H;
  assert.strictEqual(run(oldCut, cfgA, t0, t0 + 60 * M).ms, 59 * M);
  //  - nothing ever dropped (log started later, app update): stored route and oldest row must agree.
  assert.strictEqual(run(withLog(['pond'], [{ t: t0 + 59 * M, cfg: cfgB }]), cfgA, t0, t0 + 60 * M).ms, 0);
  assert.strictEqual(run(withLog(['pond'], [{ t: t0 + 10 * M, cfg: cfgA }, { t: t0 + 59 * M, cfg: cfgB }]), cfgA, t0, t0 + 60 * M).ms, 59 * M);

  // Change logged exactly at the save time: the old route keeps the whole stretch up to that moment,
  // the new route counts from the next evaluation on.
  const exact = withLog(['pond'], [{ t: t0 - 3 * H, cfg: cfgA }, { t: t0 + 60 * M, cfg: cfgB }]);
  assert.strictEqual(run(exact, cfgA, t0, t0 + 60 * M).ms, 60 * M, 'old route earns everything up to t');
  const exactPeriods = paCcMythicRoutePeriods(exact, cfgA, t0, t0 + 60 * M);
  assert.strictEqual(exactPeriods.length, 1);
  assert.strictEqual(exactPeriods[0].to, t0 + 60 * M);
  assert.deepStrictEqual(exactPeriods[0].cfgs, [cfgA], 'new route not mixed into the old stretch');
  // Next evaluation [t, t + 60 min): the new route (pond, outside the Patch) is in force -> nothing.
  assert.strictEqual(run(exact, cfgB, t0 + 60 * M, t0 + 120 * M).ms, 0, 'new route from the next stretch on');
  // Mirror: moves INTO the Patch zone exactly at the save time -> 0 now, the full next hour later.
  const into = withLog(['river'], [{ t: t0 - 3 * H, cfg: cfgB }, { t: t0 + 60 * M, cfg: cfgA }]);
  assert.strictEqual(run(into, cfgB, t0, t0 + 60 * M).ms, 0);
  assert.strictEqual(run(into, cfgA, t0 + 60 * M, t0 + 120 * M).ms, 60 * M);

  // 200-row limit: the client dropped rows newer than the last evaluation (routeLogCutAt > t0). The time
  // before the oldest kept row is unknown and is not counted on the stored or any guessed route.
  const rows: any[] = [];
  for (let i = 0; i < 200; i++) rows.push({ t: t0 + 30 * M + i * 1000, cfg: i % 2 ? cfgB : cfgA });
  rows.push({ t: t0 + 30 * M + 200 * 1000, cfg: cfgA });
  const cut = withLog(['river'], rows.slice(-200)); cut.corruption.routeLogCutAt = t0 + 20 * M;
  const cutR = run(cut, cfgA, t0, t0 + 60 * M);
  const keptFrom = rows.slice(-200)[0].t;
  // Counted: every second the kept rows say route A, then A from the last row to the save. Not counted:
  // [t0, keptFrom), although both the stored route and the oldest kept row are A.
  let expect = 0;
  const kept = rows.slice(-200);
  for (let i = 0; i < kept.length; i++) {
    const end = i + 1 < kept.length ? kept[i + 1].t : t0 + 60 * M;
    if (kept[i].cfg === cfgA) expect += end - kept[i].t;
  }
  assert.strictEqual(cutR.ms, expect, 'only the time covered by kept rows counts');
  assert.ok(cutR.ms < t0 + 60 * M - keptFrom + 1);
  assert.ok(paCcMythicRoutePeriods(cut, cfgA, t0, t0 + 60 * M).every(p => p.from >= keptFrom), 'no period before the oldest kept row');
  // Same log with the cut before the evaluation: the stored route is exact for [t0, keptFrom).
  cut.corruption.routeLogCutAt = t0 - M;
  assert.strictEqual(run(cut, cfgA, t0, t0 + 60 * M).ms, expect + (keptFrom - t0));
  // The opposite: joins the Patch zone one minute before the save -> only that minute counts.
  const joined = withLog(['river'], [{ t: t0 - 3 * H, cfg: cfgB }, { t: t0 + 59 * M, cfg: cfgA }]);
  assert.strictEqual(run(joined, cfgB, t0, t0 + 60 * M).ms, 1 * M, 'new route only from the change on');
  // Follow switched off after 30 minutes (Cartography 1): the Patch zone was only reached through Follow.
  const cfgF = paCcMythicRouteCfg(save({ owned: net, auto: ['pond'], follow: { open: true }, lv: { cartography: 1 } }));
  const cfgNoF = paCcMythicRouteCfg(save({ owned: net, auto: ['pond'], lv: { cartography: 1 } }));
  const fOff = withLog(['pond'], [{ t: t0 - 3 * H, cfg: cfgF }, { t: t0 + 30 * M, cfg: { ...cfgNoF } }], { lv: { cartography: 1 } });
  assert.strictEqual(run(fOff, cfgF, t0, t0 + 60 * M).ms, 30 * M, 'Follow off ends the Patch route at the toggle');
  // Several changes between two saves: A 0-20, B 20-40, A 40-60 -> 40 minutes.
  const multi = withLog(['river'], [{ t: t0 - 3 * H, cfg: cfgA }, { t: t0 + 20 * M, cfg: cfgB }, { t: t0 + 40 * M, cfg: cfgA }]);
  assert.strictEqual(run(multi, cfgA, t0, t0 + 60 * M).ms, 40 * M);
  // Log entries after the save time and garbage entries are ignored; no known route at all -> nothing.
  const future = withLog(['river'], [{ t: t0 + 90 * M, cfg: cfgB }, { t: 'x', cfg: cfgB }, null]);
  assert.strictEqual(run(future, cfgA, t0, t0 + 60 * M).ms, 60 * M);
  assert.strictEqual(run(withLog(['river'], []), null, t0, t0 + 60 * M).ms, 0);
  // Without a log (old client) a change between saves still gives nothing for the stretch (no guessing).
  assert.strictEqual(run(save({ log, owned: net, auto: ['pond'] }), cfgA, t0, t0 + 60 * M).ms, 0);
  assert.strictEqual(run(save({ log, owned: net, auto: ['river'] }), cfgA, t0, t0 + 60 * M).ms, 60 * M);
}

// Claim: one transaction; a write error keeps the pending find; a repeat gives nothing.
(async () => {
  function fakeDb(failInsert: boolean) {
    const db: any = { pending: true, zone: 'pond', items: 0 };
    let snap: any = null;
    return {
      db,
      async query(q: string, v?: any[]) {
        if (q === 'BEGIN') { snap = { ...db }; return {}; }
        if (q === 'COMMIT') { snap = null; return {}; }
        if (q === 'ROLLBACK') { Object.assign(db, snap); snap = null; return {}; }
        if (q.includes('UPDATE pa_cc_mythic_state')) {
          if (db.pending && db.zone === v![2]) { db.pending = false; db.zone = null; return { rowCount: 1, rows: [{ uid: v![0] }] }; }
          return { rowCount: 0, rows: [] };
        }
        if (q.includes('INSERT INTO pa_mythic_items')) {
          if (failInsert) throw new Error('write failed');
          db.items += 1; return { rowCount: 1, rows: [{ caught: db.items, available: db.items }] };
        }
        throw new Error('unexpected ' + q);
      },
    };
  }
  const ok = fakeDb(false);
  assert.strictEqual(await paCcMythicClaim(ok, 'u', 'pond', 1), 1);
  assert.strictEqual(await paCcMythicClaim(ok, 'u', 'pond', 1), 0, 'repeat claim gives nothing');
  assert.strictEqual(ok.db.items, 1);
  const bad = fakeDb(true);
  await assert.rejects(() => paCcMythicClaim(bad, 'u', 'pond', 1));
  assert.strictEqual(bad.db.pending, true, 'pending find kept after a write error');
  assert.strictEqual(bad.db.zone, 'pond');
  assert.strictEqual(bad.db.items, 0);
  const wrongZone = fakeDb(false);
  assert.strictEqual(await paCcMythicClaim(wrongZone, 'u', 'river', 1), 0);
  assert.strictEqual(wrongZone.db.pending, true);
  // Find time (owner 2026-12-08, same as client ccFindMeanHoursFor): 24 h at 100T catch/s and Fortune 324.
{
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);
  near(paCcFindMeanHours(100e12, 324), 24);
  near(paCcFindMeanHours(25e12, 324), 48);
  near(paCcFindMeanHours(100e12, 184), 72);
  near(paCcFindMeanHours(1e30, 600), 1);
}
// Corrupted Mythic find time (owner 2026-12-21): Fortune only, 72 h at Fortune 284, x3 per 140 Fortune.
{
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);
  near(paCcMythicMeanHours(284), 72);
  near(paCcMythicMeanHours(144), 216);
  near(paCcMythicMeanHours(424), 24);
  near(paCcMythicMeanHours(2000), 1);
  near(paCcMythicMeanMs({ corruption: { rate: 1e18 } }, 284), 72 * H); // catch/s no longer matters
  near(paCcMythicMeanMs({}, 284), 72 * H);
  const perDay = (fortune: number, signals: number) => 24 * signals / paCcMythicMeanHours(fortune);
  assert.ok(Math.abs(perDay(284, 1) - 1 / 3) < 1e-9, 'Radz one per 3 days');
  assert.ok(Math.abs(perDay(354, 1.05) - 0.61) < 0.01, 'Jaku about 0.61 a day: ' + perDay(354, 1.05));
}
// Open Seas Mythic curve (owner 2026-12-21): Fortune 284 = 3 days, same shape as before (one factor).
{
  const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + ' != ' + b);
  near(paMythicMeanDays(284), 3);
  const k = paMythicMeanDays(284) / 4.02586310454;
  near(paMythicMeanDays(0), 90 * k, 1e-4);
  near(paMythicMeanDays(800), 1 * k, 1e-4);
  near(paMythicMeanDays(5000), 1 * k, 1e-4);
  near(paMythicMeanDays(354) / 1.05, 2.37, 0.01);
}
console.log('cc-mythic server rules: ok');
})().catch(e => { console.error(e); process.exit(1); });
