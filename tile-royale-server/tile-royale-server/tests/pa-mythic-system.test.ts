import assert from 'node:assert/strict';
import { PA_MYTHIC_COOLDOWN_MS, PA_MYTHIC_MAX_FORTUNE, PA_MYTHIC_ZONES, paMythicCanClaim, paMythicResolvePendingZone, paFortune, paFortuneRaw, paLegacyMythicFortune, paMythicActiveZones, paMythicAdvance, paMythicAncientSignalsMult, paMythicEligibleElapsed, paMythicMeanDays, paMythicPendingZone, paMythicPick, paMythicTarget } from '../src/paMythic';

assert.equal(paFortune({}), 0);
assert.equal(paLegacyMythicFortune({ fishdex:Array.from({length:517},(_,i)=>String(i)), prestigeCount:40, abyssExpeditionsCompleted:10000, stats:{mythicCatchRate:1e13,autoCatchTotal:1e16,lifeCoinsEarned:1e24,lifePearlsEarned:1e10,totalLegendary:1e6,islesDiscovered:300,totalSeagull:1e4,totalCrystalBugs:1e3,trophyCatches:1e4,mythicMasteryRatio:1} }), 100);
const fortuneSave = { fishdex:['a','b','b'], prestigeCount:9, abyssDescentEverUnlocked:{twilight_shelf:true,midnight_reach:true}, tribeReputation:{a:{level:10},b:{level:7}}, abyssExpeditionsCompleted:25, maelstrom:{stats:{missionsCompleted:5}}, stats:{totalFish:2e6,autoCatchTotal:1e6,manualFishTotal:2e6,offlineFishTotal:4e6,lifeCoinsEarned:1e15,lifePearlsEarned:1e6,totalLegendary:100,ghostShipExpeditions:10,dvCompleted:10,islesDiscovered:8,totalSeagull:20,totalCrystalBugs:10,trophyCatches:25,dailyQuestsCompleted:50} };
assert.ok(paFortuneRaw(fortuneSave) > 0);
assert.equal(paFortune({...fortuneSave,highestFortune:999}), 999);
// Owner 2026-12-21: the whole curve is scaled so Fortune 284 gives one Mythic per 3 days; same shape.
const k = paMythicMeanDays(0) / 90;
assert.ok(Math.abs(paMythicMeanDays(284) - 3) < 1e-9);
assert.ok(k > 0.7 && k < 0.8);
assert.ok(Math.abs(paMythicMeanDays(180) - 7 * k) < 1e-12);
assert.ok(Math.abs(paMythicMeanDays(90) - Math.sqrt(630) * k) < 1e-12);
assert.ok(Math.abs(paMythicMeanDays(195) - 90 * k * Math.pow(7 / 90, 195 / 180)) < 1e-12);
assert.ok(Math.abs(paMythicMeanDays(204) - 5 * k) < 0.01); // 204 is just past the old 5-day floor (~203.7)
// Owner 2026-12-15: past ~204 the mean keeps falling to 1 day at Fortune 800, then stays at 1 day.
assert.ok(Math.abs(paMythicMeanDays(PA_MYTHIC_MAX_FORTUNE) - 5 * k) < 1e-9);
assert.ok(paMythicMeanDays(345) < paMythicMeanDays(273) && paMythicMeanDays(273) < 5 * k);
assert.ok(paMythicMeanDays(600) > k);
assert.ok(Math.abs(paMythicMeanDays(800) - k) < 1e-9);
assert.ok(Math.abs(paMythicMeanDays(999) - k) < 1e-9);
assert.ok(Math.abs(paMythicTarget(() => Math.exp(-2)) - 2) < 1e-12);
assert.equal(paMythicPick('pond', {}, () => 0), 'my_pond_pondkeeper');
assert.equal(paMythicPick('pond', { my_pond_pondkeeper:1 }, () => 0.99), 'my_pond_grenade');
assert.equal(paMythicPick('not_a_zone', {}, () => 0), null);
assert.deepEqual(paMythicActiveZones({ activeAutomationZones:['pond','emerald_cavern'] }), ['pond']);
assert.deepEqual(paMythicActiveZones({ activeAutomationZones:['river'], ownedRods:['river_rod'], ownedTransport:[] }), []);
assert.deepEqual(paMythicActiveZones({ activeAutomationZones:['river','lake'], ownedRods:['river_rod','lake_rod'], ownedTransport:['waders','rowing_boat'] }), ['river','lake']);
assert.equal(paMythicAdvance(0.25, 86400000, 7, []), 0.25);
assert.ok(Math.abs(paMythicAdvance(0.25, 86400000, 180, ['pond']) - (0.25 + 1/(7 * k))) < 1e-12);
assert.equal(paMythicAncientSignalsMult({}), 1);
assert.equal(paMythicAncientSignalsMult({ city:{ research:{ signals:24 } } }), 1);
assert.equal(paMythicAncientSignalsMult({ city:{ research:{ signals:25 } } }), 1.05);
assert.equal(paMythicAncientSignalsMult({ city:{ research:{ signals:100 } } }), 1.20);
assert.ok(Math.abs(paMythicAdvance(0.25, 86400000, 180, ['pond'], 1.10) - (0.25 + 1.10/(7 * k))) < 1e-12);
// Owner 2026-12-15: no cooldown after a Mythic. A cooldown already stored in the database still works.
assert.equal(PA_MYTHIC_COOLDOWN_MS, 0);
assert.equal(paMythicEligibleElapsed(0, 16 * 60 * 60 * 1000, 17 * 60 * 60 * 1000), 0);
assert.equal(paMythicEligibleElapsed(0, 18 * 60 * 60 * 1000, 17 * 60 * 60 * 1000), 60 * 60 * 1000);
assert.equal(paMythicEligibleElapsed(20 * 60 * 60 * 1000, 21 * 60 * 60 * 1000, PA_MYTHIC_COOLDOWN_MS), 60 * 60 * 1000);
assert.equal(paMythicPendingZone(['river','lake'], () => 0), 'river');
assert.equal(paMythicPendingZone(['river','lake'], () => 0.99), 'lake');
// Owner 2026-12-26: the 20 Mythics of the 10 Abyss zones can be found too.
assert.equal(Object.keys(PA_MYTHIC_ZONES).length, 17);
const allIds = Object.values(PA_MYTHIC_ZONES).flat();
assert.equal(allIds.length, 34);
assert.equal(new Set(allIds).size, 34);
const abyssSave = { activeAutomationZones:['pond'], activeAbyssZones:['twilight_shelf','abyss_gateway'],
  abyssDescent:{ records:{ twilight_shelf:200, midnight_reach:400 } }, ownedAutomation:[{ id:'bathyal_drone' }] };
assert.deepEqual(paMythicActiveZones(abyssSave), ['pond','twilight_shelf']); // the Gateway is not open in this run
assert.deepEqual(paMythicActiveZones({ ...abyssSave, ownedAutomation:[{ id:'fishing_net' }] }), ['pond']); // no Submarine
assert.deepEqual(paMythicActiveZones({ ...abyssSave, abyssDescent:{ records:{} } }), ['pond']); // after Prestige
assert.deepEqual(paMythicActiveZones({ ...abyssSave, activeAbyssZones:['pond'] }), ['pond']);
assert.deepEqual(paMythicActiveZones({ ...abyssSave, activeAutomationZones:['twilight_shelf'], activeAbyssZones:[] }), []);
assert.deepEqual(paMythicActiveZones({ ...abyssSave, activeAutomationZones:[], activeAbyssZones:['midnight_reach','twilight_shelf'] }), ['midnight_reach','twilight_shelf']);
// The number of zones never changes the speed.
assert.equal(paMythicAdvance(0, 86400000, 284, ['pond','lake','twilight_shelf','midnight_reach']), paMythicAdvance(0, 86400000, 284, ['pond']));
// Any catch in an active zone brings in the waiting find of another active zone; never of a closed one.
assert.equal(paMythicCanClaim('pond', 'twilight_shelf', ['pond','twilight_shelf']), true);
assert.equal(paMythicCanClaim('pond', 'pond', ['pond']), true);
assert.equal(paMythicCanClaim('river', 'pond', ['pond']), false);
assert.equal(paMythicCanClaim('pond', 'river', ['pond']), false);
assert.equal(paMythicCanClaim('pond', null, ['pond']), false);
// A waiting Abyss find moves on when the Abyss closes; an Open Seas find stays in its zone as before.
assert.equal(paMythicResolvePendingZone('twilight_shelf', ['twilight_shelf'], ['pond'], () => 0), 'pond');
assert.equal(paMythicResolvePendingZone('twilight_shelf', ['twilight_shelf'], [], () => 0), 'twilight_shelf');
assert.equal(paMythicResolvePendingZone('twilight_shelf', ['pond'], ['pond','twilight_shelf'], () => 0), 'twilight_shelf');
assert.equal(paMythicResolvePendingZone('trench', ['trench'], ['pond'], () => 0), 'trench');
assert.equal(paMythicResolvePendingZone(null, ['pond','twilight_shelf'], ['pond'], () => 0.99), 'twilight_shelf');
console.log('pa-mythic-system: ok');
