import assert from 'node:assert/strict';
import { PA_MYTHIC_COOLDOWN_MS, PA_MYTHIC_MAX_FORTUNE, paFortune, paFortuneRaw, paLegacyMythicFortune, paMythicActiveZones, paMythicAdvance, paMythicAncientSignalsMult, paMythicEligibleElapsed, paMythicMeanDays, paMythicPendingZone, paMythicPick, paMythicTarget } from '../src/paMythic';

assert.equal(paFortune({}), 0);
assert.equal(paLegacyMythicFortune({ fishdex:Array.from({length:517},(_,i)=>String(i)), prestigeCount:40, abyssExpeditionsCompleted:10000, stats:{mythicCatchRate:1e13,autoCatchTotal:1e16,lifeCoinsEarned:1e24,lifePearlsEarned:1e10,totalLegendary:1e6,islesDiscovered:300,totalSeagull:1e4,totalCrystalBugs:1e3,trophyCatches:1e4,mythicMasteryRatio:1} }), 100);
const fortuneSave = { fishdex:['a','b','b'], prestigeCount:9, abyssDescentEverUnlocked:{twilight_shelf:true,midnight_reach:true}, tribeReputation:{a:{level:10},b:{level:7}}, abyssExpeditionsCompleted:25, maelstrom:{stats:{missionsCompleted:5}}, stats:{totalFish:2e6,autoCatchTotal:1e6,manualFishTotal:2e6,offlineFishTotal:4e6,lifeCoinsEarned:1e15,lifePearlsEarned:1e6,totalLegendary:100,ghostShipExpeditions:10,dvCompleted:10,islesDiscovered:8,totalSeagull:20,totalCrystalBugs:10,trophyCatches:25,dailyQuestsCompleted:50} };
assert.ok(paFortuneRaw(fortuneSave) > 0);
assert.equal(paFortune({...fortuneSave,highestFortune:999}), 999);
assert.equal(paMythicMeanDays(0), 90);
assert.ok(Math.abs(paMythicMeanDays(180) - 7) < 1e-12);
assert.ok(Math.abs(paMythicMeanDays(90) - Math.sqrt(630)) < 1e-12);
assert.ok(Math.abs(paMythicMeanDays(195) - 90 * Math.pow(7 / 90, 195 / 180)) < 1e-12);
assert.ok(Math.abs(paMythicMeanDays(204) - 5) < 0.01); // 204 is just past the old 5-day floor (~203.7)
// Owner 2026-12-15: past ~204 the mean keeps falling to 1 day at Fortune 600, then stays at 1 day.
assert.ok(Math.abs(paMythicMeanDays(PA_MYTHIC_MAX_FORTUNE) - 5) < 1e-9);
assert.ok(paMythicMeanDays(345) < paMythicMeanDays(273) && paMythicMeanDays(273) < 5);
assert.ok(paMythicMeanDays(500) > 1);
assert.ok(Math.abs(paMythicMeanDays(600) - 1) < 1e-9);
assert.ok(Math.abs(paMythicMeanDays(999) - 1) < 1e-9);
assert.ok(Math.abs(paMythicTarget(() => Math.exp(-2)) - 2) < 1e-12);
assert.equal(paMythicPick('pond', {}, () => 0), 'my_pond_pondkeeper');
assert.equal(paMythicPick('pond', { my_pond_pondkeeper:1 }, () => 0.99), 'my_pond_grenade');
assert.equal(paMythicPick('not_a_zone', {}, () => 0), null);
assert.deepEqual(paMythicActiveZones({ activeAutomationZones:['pond','emerald_cavern'] }), ['pond']);
assert.deepEqual(paMythicActiveZones({ activeAutomationZones:['river'], ownedRods:['river_rod'], ownedTransport:[] }), []);
assert.deepEqual(paMythicActiveZones({ activeAutomationZones:['river','lake'], ownedRods:['river_rod','lake_rod'], ownedTransport:['waders','rowing_boat'] }), ['river','lake']);
assert.equal(paMythicAdvance(0.25, 86400000, 7, []), 0.25);
assert.ok(Math.abs(paMythicAdvance(0.25, 86400000, 180, ['pond']) - (0.25 + 1/7)) < 1e-12);
assert.equal(paMythicAncientSignalsMult({}), 1);
assert.equal(paMythicAncientSignalsMult({ city:{ research:{ signals:24 } } }), 1);
assert.equal(paMythicAncientSignalsMult({ city:{ research:{ signals:25 } } }), 1.05);
assert.equal(paMythicAncientSignalsMult({ city:{ research:{ signals:100 } } }), 1.20);
assert.ok(Math.abs(paMythicAdvance(0.25, 86400000, 180, ['pond'], 1.10) - (0.25 + 1.10/7)) < 1e-12);
// Owner 2026-12-15: no cooldown after a Mythic. A cooldown already stored in the database still works.
assert.equal(PA_MYTHIC_COOLDOWN_MS, 0);
assert.equal(paMythicEligibleElapsed(0, 16 * 60 * 60 * 1000, 17 * 60 * 60 * 1000), 0);
assert.equal(paMythicEligibleElapsed(0, 18 * 60 * 60 * 1000, 17 * 60 * 60 * 1000), 60 * 60 * 1000);
assert.equal(paMythicEligibleElapsed(20 * 60 * 60 * 1000, 21 * 60 * 60 * 1000, PA_MYTHIC_COOLDOWN_MS), 60 * 60 * 1000);
assert.equal(paMythicPendingZone(['river','lake'], () => 0), 'river');
assert.equal(paMythicPendingZone(['river','lake'], () => 0.99), 'lake');
console.log('pa-mythic-system: ok');
