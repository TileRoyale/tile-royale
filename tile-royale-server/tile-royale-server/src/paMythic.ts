export const PA_MYTHIC_ZONES: Record<string, string[]> = {
  pond: ['my_pond_pondkeeper', 'my_pond_grenade'], river: ['my_river_sturgeon', 'my_river_driftwood'],
  lake: ['my_lake_beast', 'my_lake_bell'], bay: ['my_bay_seahorse', 'my_bay_figurehead'],
  sea: ['my_sea_kraken', 'my_sea_buoy'], ocean: ['my_ocean_remora', 'my_ocean_message'],
  trench: ['my_trench_matriarch', 'my_trench_smoker'],
};
export const PA_MYTHIC_MIN_MEAN_DAYS = 7;
export const PA_MYTHIC_MAX_MEAN_DAYS = 90;
export const PA_MYTHIC_MAX_FORTUNE = 180;
export const PA_MYTHIC_COOLDOWN_MS = 17 * 60 * 60 * 1000;
const PA_MYTHIC_UNLOCKS: Record<string, { rod?: string; transport?: string }> = {
  pond: {}, river: { rod:'river_rod', transport:'waders' }, lake: { rod:'lake_rod', transport:'rowing_boat' },
  bay: { rod:'bay_rod', transport:'speedboat' }, sea: { rod:'sea_rod', transport:'fishing_vessel' },
  ocean: { rod:'ocean_rod', transport:'research_vessel' }, trench: { rod:'abyss_rod', transport:'deep_submersible' },
};
export function paMythicActiveZones(save: any): string[] {
  const rods = new Set(Array.isArray(save?.ownedRods) ? save.ownedRods : []);
  const transport = new Set(Array.isArray(save?.ownedTransport) ? save.ownedTransport : []);
  const requested = Array.isArray(save?.activeAutomationZones) ? save.activeAutomationZones : [];
  return [...new Set(requested)].filter((zone): zone is string => {
    if (typeof zone !== 'string' || !PA_MYTHIC_ZONES[zone]) return false;
    const unlock = PA_MYTHIC_UNLOCKS[zone];
    return (!unlock.rod || rods.has(unlock.rod)) && (!unlock.transport || transport.has(unlock.transport));
  }).slice(0, 2);
}
export function paMythicAncientSignalsMult(save: any): number {
  const level = Math.max(0, Math.min(100, Math.floor(Number(save?.city?.research?.signals) || 0)));
  return 1 + Math.floor(level / 25) * 0.05; // client acCityMythicDiscoveryMult (2026-11-14): +5% per 25 Signals levels
}
export function paMythicAdvance(progress: number, elapsedMs: number, fortune: number, activeZones: string[], discoveryMult = 1): number {
  if (!activeZones.length) return Math.max(0, progress);
  const mult = Math.max(1, Math.min(1.20, Number(discoveryMult) || 1));
  return Math.max(0, progress) + Math.max(0, elapsedMs) * mult / (paMythicMeanDays(fortune) * 86400000);
}
export function paMythicEligibleElapsed(lastEvalMs: number, nowMs: number, cooldownUntilMs: number | null): number {
  const eligibleFrom = Math.max(lastEvalMs, Number(cooldownUntilMs) || 0);
  return Math.max(0, nowMs - eligibleFrom);
}
export function paMythicPendingZone(activeZones: string[], random = Math.random): string | null {
  if (!activeZones.length) return null;
  return activeZones[Math.min(activeZones.length - 1, Math.floor(Math.max(0, random()) * activeZones.length))];
}
export function paLegacyMythicFortune(save: any): number {
  const stats = save?.stats || {};
  const logScore = (value: unknown, cap: number) => Math.min(1, Math.log10(1 + Math.max(0, Number(value) || 0)) / Math.log10(1 + cap));
  const expeditions = (Number(stats.ghostShipExpeditions)||0) + (Number(stats.dvCompleted)||0)
    + (Number(save?.abyssExpeditionsCompleted)||0) + (Number(save?.maelstrom?.stats?.missionsCompleted)||0);
  const fishdexRatio = Math.min(1, (Array.isArray(save?.fishdex) ? new Set(save.fishdex).size : 0) / 517);
  const masteryRatio = Math.min(1, Math.max(0, Number(stats.mythicMasteryRatio) || 0));
  const score =
    20 * logScore(stats.mythicCatchRate, 1e13) +
    15 * logScore(stats.autoCatchTotal, 1e16) +
     7 * logScore(stats.lifeCoinsEarned, 1e24) +
     7 * logScore(stats.lifePearlsEarned, 1e10) +
     6 * logScore(save?.prestigeCount, 40) +
    10 * logScore(stats.totalLegendary, 1e6) +
     8 * logScore(expeditions, 1e4) +
     7 * logScore(stats.islesDiscovered, 300) +
     5 * logScore(stats.totalSeagull, 1e4) +
     5 * logScore(stats.totalCrystalBugs, 1e3) +
     4 * logScore(stats.trophyCatches, 1e4) +
     3 * fishdexRatio +
     3 * masteryRatio;
  return Math.max(0, Math.min(100, Math.round(score)));
}
function fortuneLog(value: unknown, scale: number): number {
  return Math.log10(1 + Math.max(0, Number(value) || 0) / scale);
}
function fortuneExpeditions(save: any): number {
  const stats = save?.stats || {};
  return (Number(stats.ghostShipExpeditions)||0) + (Number(stats.dvCompleted)||0)
    + (Number(save?.abyssExpeditionsCompleted)||0) + (Number(save?.maelstrom?.stats?.missionsCompleted)||0);
}
function fortuneCavernRep(save: any): number {
  return Object.values(save?.tribeReputation || {}).reduce<number>((sum, state: any) => sum + Math.max(0, Number(state?.level)||0), 0);
}
function fortuneAbyssZones(save: any): number {
  return Object.values(save?.abyssDescentEverUnlocked || {}).filter(Boolean).length;
}
export function paFortuneRaw(save: any): number {
  const stats = save?.stats || {};
  const lifetimeCatches = Math.max(Number(stats.totalFish)||0, (Number(stats.autoCatchTotal)||0) + (Number(stats.manualFishTotal)||0), Number(stats.offlineFishTotal)||0);
  const uniqueFishdex = new Set(Array.isArray(save?.fishdex) ? save.fishdex : []).size;
  const score =
    5 * fortuneLog(lifetimeCatches, 1e6) +
    3 * fortuneLog(stats.lifeCoinsEarned, 1e12) +
    4 * fortuneLog(stats.lifePearlsEarned, 1e4) +
    5 * fortuneLog(stats.totalLegendary, 10) +
    4 * fortuneLog(fortuneExpeditions(save), 5) +
    3 * fortuneLog(stats.islesDiscovered, 2) +
        fortuneLog((Number(stats.totalSeagull)||0) + (Number(stats.totalCrystalBugs)||0), 10) +
        fortuneLog(stats.trophyCatches, 5) +
        Math.sqrt(Math.max(0, Number(save?.prestigeCount)||0)) +
        fortuneCavernRep(save) +
    5 * fortuneAbyssZones(save) +
    0.02 * uniqueFishdex +
    0.5 * fortuneLog(stats.dailyQuestsCompleted, 10);
  return Math.max(0, Math.round(score));
}
export function paFortune(save: any): number {
  return Math.max(Math.max(0, Math.round(Number(save?.highestFortune)||0)), paFortuneRaw(save));
}
export function paMythicMeanDays(fortune: number): number {
  const normalized = Math.max(0, Math.min(PA_MYTHIC_MAX_FORTUNE, Number(fortune) || 0)) / PA_MYTHIC_MAX_FORTUNE;
  return PA_MYTHIC_MAX_MEAN_DAYS * Math.pow(PA_MYTHIC_MIN_MEAN_DAYS / PA_MYTHIC_MAX_MEAN_DAYS, normalized);
}
export function paMythicTarget(random = Math.random): number {
  const u = Math.min(1 - Number.EPSILON, Math.max(Number.MIN_VALUE, random()));
  return -Math.log(u);
}
export function paMythicPick(zone: string, discoveries: Record<string, number>, random = Math.random): string | null {
  const pool = PA_MYTHIC_ZONES[zone]; if (!pool?.length) return null;
  const weighted = pool.map(id => ({ id, weight: Number(discoveries[id] || 0) > 0 ? 1 : 4 }));
  const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = random() * total;
  for (const entry of weighted) { roll -= entry.weight; if (roll < 0) return entry.id; }
  return weighted[weighted.length - 1].id;
}

// ── Cthulhu Corruption: Corrupted Mythics (client cthulhu_finds.js, owner 2026-12-05) ─────────────
// One Corrupted Mythic per Open Seas fishing zone, per Maelstrom cavern and per Abyss Descent zone. The clock advances only
// while a Corruption Patch covers a zone where the player's automation works (own choice or Follow
// Corruption Patches) and keeps its progress between Patches. Mean eligible days by Fortune:
// 30 x (10/30)^clamp((Fortune - 180) / 140, 0, 1).
export const PA_CC_MYTHIC_OPEN = ['pond', 'river', 'lake', 'bay', 'sea', 'ocean', 'trench'];
export const PA_CC_MYTHIC_CAVERNS = ['emerald_cavern', 'amber_cavern', 'amethyst_cavern', 'ruby_cavern', 'aquamarine_cavern',
  'opal_cavern', 'obsidian_cavern', 'topaz_cavern', 'sapphire_cavern', 'blue_diamond_cavern'];
export const PA_CC_MYTHIC_ABYSS = ['twilight_shelf', 'midnight_reach', 'sunless_grave', 'hadal_frontier', 'abyss_entrance',
  'sunken_outskirts', 'aqueduct_quarter', 'archive_of_tides', 'temple_of_the_deep', 'abyss_gateway'];
// Submarine (abyss_unit) automation ids: the Abyss Patch region uses the Submarine pool (activeAbyssZones).
const PA_CC_SUBMARINES = new Set(['bathyal_drone', 'lure_probe', 'spectral_trawler', 'hadal_harvester', 'ancient_collector',
  'outskirts_scavenger', 'canal_dredger', 'tome_seeker', 'reliquary_hauler', 'rift_harvester']);
export const PA_CC_MYTHIC_ZONES = [...PA_CC_MYTHIC_OPEN, ...PA_CC_MYTHIC_CAVERNS, ...PA_CC_MYTHIC_ABYSS];
export const PA_CC_MYTHIC_ITEMS = PA_CC_MYTHIC_ZONES.map(z => 'ccm_' + z);
export function paCcMythicMeanDays(fortune: number): number {
  const x = Math.max(0, Math.min(1, ((Number(fortune) || 0) - 180) / 140));
  return 30 * Math.pow(10 / 30, x);
}
// Eligible Patch time inside [fromMs, toMs) and the zone of the latest eligible stretch.
export function paCcMythicEligible(save: any, fromMs: number, toMs: number): { ms: number; zone: string | null } {
  const c = save?.corruption;
  if (!c || !c.deciphered || !(toMs > fromMs)) return { ms: 0, zone: null };
  const log: any[] = Array.isArray(c?.patches?.log) ? c.patches.log : [];
  const follow = c?.patches?.follow || {};
  const owned: any[] = Array.isArray(save?.ownedAutomation) ? save.ownedAutomation : [];
  const hasSub = owned.some(o => o && PA_CC_SUBMARINES.has(o.id));
  const hasOther = owned.some(o => o && !PA_CC_SUBMARINES.has(o.id));
  if (!hasSub && !hasOther) return { ms: 0, zone: null };
  const abyssOwn: string[] = Array.isArray(save?.activeAbyssZones) ? save.activeAbyssZones : [];
  const auto: string[] = Array.isArray(save?.activeAutomationZones) ? save.activeAutomationZones : [];
  const fisherOwn: string[] = Array.isArray(save?.activeFishermanZones) ? save.activeFishermanZones : [];
  const fisher = fisherOwn.length ? fisherOwn : auto;
  let ms = 0, zone: string | null = null, zoneAt = -Infinity;
  for (const region of ['open', 'cavern', 'abyss']) {
    if (region === 'abyss' ? !hasSub : !hasOther) continue;
    const own = region === 'cavern' ? fisher : region === 'abyss' ? abyssOwn : auto;
    const list = log.filter(p => p && p.r === region && typeof p.z === 'string' && Number.isFinite(p.s) && Number.isFinite(p.e) && p.e > p.s);
    const cuts = new Set<number>([fromMs, toMs]);
    for (const p of list) { if (p.s > fromMs && p.s < toMs) cuts.add(p.s); if (p.e > fromMs && p.e < toMs) cuts.add(p.e); }
    const pts = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i < pts.length - 1; i++) {
      const mid = (pts[i] + pts[i + 1]) / 2;
      let best: any = null;
      for (const p of list) if (p.s <= mid && mid < p.e && (!best || p.s >= best.s)) best = p;
      if (!best || !PA_CC_MYTHIC_ZONES.includes(best.z)) continue;
      if (!follow[region] && !own.includes(best.z)) continue;
      ms += pts[i + 1] - pts[i];
      if (pts[i + 1] > zoneAt) { zoneAt = pts[i + 1]; zone = best.z; }
    }
  }
  return { ms, zone };
}
