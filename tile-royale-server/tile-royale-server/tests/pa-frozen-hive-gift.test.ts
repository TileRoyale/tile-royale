import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as hive from '../src/paFrozenHive';

// Redeem codes: a code with hives asks for Build 794 by itself, other codes stay as they are.
assert.equal(hive.paRedeemMinBuild({}), null);
assert.equal(hive.paRedeemMinBuild({ minBuild: 630, harborItems: { patience_hourglass: 5 } }), 630);
assert.equal(hive.paRedeemMinBuild({ harborItems: { patience_hourglass: 5 } }), null);
assert.equal(hive.paRedeemMinBuild({ harborItems: { frozen_hive_epic: 1 } }), 794);
assert.equal(hive.paRedeemMinBuild({ minBuild: 630, harborItems: { frozen_hive_mythic: 1 } }), 794);
assert.equal(hive.paRedeemMinBuild({ minBuild: 900, harborItems: { frozen_hive_legendary: 1 } }), 900);
const source = fs.readFileSync('src/index.ts', 'utf8').replace(/\r\n/g, '\n');
assert.match(source, /if \(minBuild != null && !\(Number\(req\.body\.build\) >= minBuild\)\)\n\s*return res\.json\(\{ ok: false, error: 'update_required' \}\);/);

// Corrections: the real /pa/load handler with a small database in memory.
const start = source.indexOf('app.get("/pa/load/:uid"'), end = source.indexOf('\n});\n', start) + 4;
const js = ts.transpileModule(source.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
async function load(build: string | null, corrections: any, arriving: any = null, storeWorks = true) {
  const db = { pending: corrections, errors: 0 }; let handler: any; const out: any = {};
  vm.runInNewContext(js, { ...hive, console: { error: () => { db.errors++; } }, verifyPAToken: null, app: { get: (_p: string, _v: any, h: any) => { handler = h; } },
    readPASave: async () => ({ ok: true, save: { saveJson: '{}', revision: 1, updatedAt: 'x' } }),
    popPACorrections: async () => { const c = db.pending; db.pending = arriving; return c; },
    peekPACorrections: async () => db.pending && { corrections: db.pending, createdAt: 'x' },
    setPACorrections: async (_u: string, c: any) => { if (storeWorks) db.pending = c; return storeWorks; },
    query: async (sql: string) => { assert.match(sql, /pa_player_progress WHERE player_id = \$1/); return build === null ? [] : [{ build_number: build }]; } });
  await handler({}, { locals: { paUid: 'u' }, status() { return this; }, json: (b: any) => Object.assign(out, b) });
  return JSON.parse(JSON.stringify({ got: out.corrections ?? null, waits: db.pending, errors: db.errors }));
}
(async () => {
  const gift = { _addDiamonds: 5, _addHarborItems: { frozen_hive_mythic: 2, patience_hourglass: 3 } };
  assert.deepEqual(await load('796', gift), { got: gift, waits: null, errors: 0 }, 'a new game gets everything');
  assert.deepEqual(await load(null, gift), { got: gift, waits: null, errors: 0 }, 'unknown game version: delivered as always');
  assert.deepEqual(await load('783', gift), { got: { _addDiamonds: 5, _addHarborItems: { patience_hourglass: 3 } }, waits: { _addHarborItems: { frozen_hive_mythic: 2 } }, errors: 0 }, 'an old game gets the rest, the hives wait');
  assert.deepEqual(await load('783', { _addHarborItems: { frozen_hive_epic: 1 } }), { got: null, waits: { _addHarborItems: { frozen_hive_epic: 1 } }, errors: 0 });
  assert.deepEqual((await load('783', { _addHarborItems: { frozen_hive_epic: 1 } }, { _addRelics: 7, _addHarborItems: { frozen_hive_epic: 2 } })).waits, { _addRelics: 7, _addHarborItems: { frozen_hive_epic: 3 } }, 'a correction sent in the same moment is kept');
  assert.equal((await load('783', gift, null, false)).errors, 1, 'a failed write is logged');
  assert.deepEqual(await load('783', { _addDiamonds: 5 }), { got: { _addDiamonds: 5 }, waits: null, errors: 0 }, 'other corrections are untouched');
  assert.deepEqual(await load('783', null), { got: null, waits: null, errors: 0 });
  console.log('pa-frozen-hive-gift.test.ts passed');
})().catch(error => { console.error(error); process.exit(1); });
