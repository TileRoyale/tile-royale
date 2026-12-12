import assert from 'assert';
import { initDb, readPASave } from './db';

(async () => {
  // Fails twice, then succeeds: initDb resolves only when the database is ready.
  let calls = 0, ok = false;
  await initDb(async () => { calls++; ok = calls >= 3; }, () => ok, () => 1);
  assert.strictEqual(calls, 3);

  // Keeps failing past the awaited attempts: start-up continues, retries go on in the background.
  calls = 0; ok = false;
  await initDb(async () => { calls++; ok = calls >= 8; }, () => ok, () => 1);
  assert.strictEqual(ok, false);
  await new Promise(r => setTimeout(r, 300));
  assert.strictEqual(ok, true);
  assert.strictEqual(calls, 8);

  // Success at once: no extra attempt.
  calls = 0;
  await initDb(async () => { calls++; }, () => true, () => 1);
  assert.strictEqual(calls, 1);

  // A failed read is never reported as "no save".
  assert.deepStrictEqual(await readPASave('u', async () => null), { ok: false, save: null });
  assert.deepStrictEqual(await readPASave('u', async () => []), { ok: true, save: null });
  const row = { save_json: '{"a":1}', updated_at: 't', revision: 7 };
  assert.deepStrictEqual(await readPASave('u', async () => [row]), { ok: true, save: { saveJson: '{"a":1}', updatedAt: 't', revision: 7 } });
  assert.deepStrictEqual(await readPASave('u'), { ok: false, save: null }); // database not connected
  console.log('db-init-retry: ok');
})().catch(e => { console.error(e); process.exit(1); });
