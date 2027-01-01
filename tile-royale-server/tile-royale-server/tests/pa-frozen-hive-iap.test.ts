import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { paHiveSeasonBought, paHiveSeasonFrom, PA_FROZEN_HIVE_LIMIT } from '../src/paFrozenHive';

const source = fs.readFileSync('src/index.ts', 'utf8').replace(/\r\n/g, '\n');

for (const [productId, key] of [
  ['frozen_hive_epic', 'frozenHiveEpic'],
  ['frozen_hive_legendary', 'frozenHiveLegendary'],
  ['frozen_hive_mythic', 'frozenHiveMythic'],
] as const) {
  assert.match(source, new RegExp(`${productId}:\\s*\\{ type: 'consumable',\\s*grant: \\{ ${key}: 1 \\} \\}`), `${productId} grants one hive`);
}
assert.match(source, /frozenHiveSale:\s*null,/, 'the season is closed by default');
assert.match(source, /frozenHiveSeason:\s*null,/, 'versions without the limit never see the offer');

// Three of each hive per player and season (owner 2026-12-30).
{
  const day = 86400000, startsAt = Date.parse('2027-01-04T08:00:00Z');
  assert.equal(PA_FROZEN_HIVE_LIMIT, 3);
  assert.equal(paHiveSeasonFrom({ startsAt, endsAt: startsAt + 7 * day }), startsAt - 14 * day);
  for (const none of [null, undefined, {}, { startsAt }, { startsAt, endsAt: startsAt }]) assert.equal(paHiveSeasonFrom(none), null);
  assert.deepEqual(paHiveSeasonBought([]), { frozen_hive_epic: 0, frozen_hive_legendary: 0, frozen_hive_mythic: 0 });
  assert.deepEqual(paHiveSeasonBought([
    { product_id: 'frozen_hive_epic', granted_json: '{"frozenHiveEpic":1}' }, { product_id: 'frozen_hive_epic', granted_json: '{"frozenHiveEpic":2}' },
    { product_id: 'frozen_hive_mythic', granted_json: 'broken' }, { product_id: 'vault', granted_json: '{"diamonds":1}' },
  ]), { frozen_hive_epic: 3, frozen_hive_legendary: 0, frozen_hive_mythic: 1 });
  const route = source.slice(source.indexOf('app.get("/pa/iap/frozen-hives"'), source.indexOf('// POST /pa/iap/verify '));
  assert.match(route, /verifyPAToken/); assert.match(route, /if \(!rows\) return res\.status\(503\)/, 'no answer from the database: nothing is sold');
  const verify = source.slice(source.indexOf('app.post("/pa/iap/verify"'), source.indexOf('function _reverseGrant('));
  assert(!/LIMIT|Season|Sale/.test(verify), 'a purchase that is already paid is never refused');
}

const start = source.indexOf('function _reverseGrant(');
const end = source.indexOf('\n}\n', start) + 2;
assert(start >= 0 && end > start, '_reverseGrant missing');
const js = ts.transpileModule(source.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
const reverse = vm.runInNewContext(`${js}; _reverseGrant`) as (save: any, grant: any) => { modified: boolean; desc: string };

const save = { diamonds: 50, harborCrate: { inventory: { frozen_hive_epic: 1, frozen_hive_mythic: 3, patience_hourglass: 9 } } };
assert.equal(reverse(save, { frozenHiveMythic: 1 }).modified, true);
assert.equal(save.harborCrate.inventory.frozen_hive_mythic, 2, 'a refunded hive that is not opened yet is taken back');
assert.equal(reverse(save, { frozenHiveEpic: 5 }).modified, true);
assert.equal(save.harborCrate.inventory.frozen_hive_epic, 0, 'never below zero');
assert.equal(reverse(save, { frozenHiveLegendary: 1 }).modified, false, 'an opened hive leaves the save as it is');
assert.equal(reverse({}, { frozenHiveEpic: 1 }).modified, false, 'a save without a Harbor Crate is safe');
assert.deepEqual([save.diamonds, save.harborCrate.inventory.patience_hourglass], [50, 9], 'nothing else changes');

// The admin page: "Show" and "Hide now" send only their own setting, and wrong dates send nothing.
const page = fs.readFileSync('src/paAnalytics.ts', 'utf8').replace(/\r\n/g, '\n');
const script = page.slice(page.indexOf('function _seasonLocal('), page.indexOf('async function saveConfig()'));
const fields: Record<string, any> = {};
const sent: any[] = [];
const admin = vm.createContext({
  document: { getElementById: (id: string) => (fields[id] ??= { value: '', textContent: '', style: {} }) },
  fetch: async (_url: string, options: any) => { const body = JSON.parse(options.body); sent.push(body); return { ok: true, json: async () => ({ config: body }) }; },
});
vm.runInContext(script, admin);
(async () => {
  await (admin as any).saveSeasonOffer(true);
  assert.deepEqual(Object.keys(sent[0]), ['frozenHiveSale'], 'no other setting is sent');
  assert.equal(sent[0].frozenHiveSale.endsAt - sent[0].frozenHiveSale.startsAt, 7 * 86400000, 'seven days without dates');
  assert(Math.abs(sent[0].frozenHiveSale.startsAt - Date.now()) < 5000, 'starts right away without a date');
  assert.match(fields['season-state'].textContent, /^VISIBLE/);
  await (admin as any).saveSeasonOffer(false);
  assert.equal(sent[1].frozenHiveSale, null);
  assert.equal(fields['season-state'].textContent, 'Hidden');
  for (const [from, until] of [['2099-02-15T10:00', '2099-02-08T10:00'], ['2020-01-01T10:00', '2020-01-08T10:00']]) {
    fields['season-start'].value = from; fields['season-end'].value = until;
    await (admin as any).saveSeasonOffer(true);
  }
  assert.equal(sent.length, 2, 'wrong dates are not saved');
  console.log('pa-frozen-hive-iap.test.ts passed');
})().catch(error => { console.error(error); process.exit(1); });
