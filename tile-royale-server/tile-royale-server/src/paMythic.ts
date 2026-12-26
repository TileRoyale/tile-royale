export const PA_MYTHIC_ZONES: Record<string, string[]> = {
  pond: ['my_pond_pondkeeper', 'my_pond_grenade'], river: ['my_river_sturgeon', 'my_river_driftwood'],
  lake: ['my_lake_beast', 'my_lake_bell'], bay: ['my_bay_seahorse', 'my_bay_figurehead'],
  sea: ['my_sea_kraken', 'my_sea_buoy'], ocean: ['my_ocean_remora', 'my_ocean_message'],
  trench: ['my_trench_matriarch', 'my_trench_smoker'],
  // Abyss Descent zones (client mythic.js MYTHIC_ITEMS; owner 2026-12-26: they were missing here, so
  // these 20 Mythics could never be found).
  twilight_shelf: ['my_ts_shelfwalker', 'my_ts_bell'], midnight_reach: ['my_mr_siphonophore', 'my_mr_lastlight'],
  sunless_grave: ['my_sg_lantern', 'my_sg_compass'], hadal_frontier: ['my_hf_firstborn', 'my_hf_eye'],
  abyss_entrance: ['my_ae_mouth', 'my_ae_idol'], sunken_outskirts: ['my_so_watchman', 'my_so_accord'],
  aqueduct_quarter: ['my_aq_floodwarden', 'my_aq_covenant'], archive_of_tides: ['my_at_keeper', 'my_at_revelation'],
  temple_of_the_deep: ['my_td_hymn', 'my_td_crown'], abyss_gateway: ['my_ag_waits', 'my_ag_key'],
};
// Curve: 90 x (7/90)^(Fortune/180) (7 days at Fortune 180). Owner 2026-12-08: the curve continues past
// 180 down to a 5-day floor, reached at Fortune ~204 (PA_MYTHIC_MAX_FORTUNE).
export const PA_MYTHIC_MIN_MEAN_DAYS = 7;
export const PA_MYTHIC_MAX_MEAN_DAYS = 90;
export const PA_MYTHIC_CURVE_FORTUNE = 180;
export const PA_MYTHIC_FLOOR_MEAN_DAYS = 5;
export const PA_MYTHIC_MAX_FORTUNE = PA_MYTHIC_CURVE_FORTUNE * Math.log(PA_MYTHIC_FLOOR_MEAN_DAYS / PA_MYTHIC_MAX_MEAN_DAYS)
  / Math.log(PA_MYTHIC_MIN_MEAN_DAYS / PA_MYTHIC_MAX_MEAN_DAYS);
// Owner 2026-12-15: no cooldown after a Mythic (was 17 h). Kept as an export so the claim code is unchanged.
export const PA_MYTHIC_COOLDOWN_MS = 0;
// Owner 2026-12-15: past Fortune ~204 (5 days) the mean keeps falling, evenly on a log scale, down to
// 1 day at Fortune 800; above 800 it stays at 1 day. Everything up to ~204 is unchanged.
export const PA_MYTHIC_TOP_FORTUNE = 800;
export const PA_MYTHIC_TOP_MEAN_DAYS = 1;
const PA_MYTHIC_UNLOCKS: Record<string, { rod?: string; transport?: string }> = {
  pond: {}, river: { rod:'river_rod', transport:'waders' }, lake: { rod:'lake_rod', transport:'rowing_boat' },
  bay: { rod:'bay_rod', transport:'speedboat' }, sea: { rod:'sea_rod', transport:'fishing_vessel' },
  ocean: { rod:'ocean_rod', transport:'research_vessel' }, trench: { rod:'abyss_rod', transport:'deep_submersible' },
};
export function paMythicActiveZones(save: any): string[] {
  const rods = new Set(Array.isArray(save?.ownedRods) ? save.ownedRods : []);
  const transport = new Set(Array.isArray(save?.ownedTransport) ? save.ownedTransport : []);
  const requested = Array.isArray(save?.activeAutomationZones) ? save.activeAutomationZones : [];
  const openSeas = [...new Set(requested)].filter((zone): zone is string => {
    const unlock = typeof zone === 'string' ? PA_MYTHIC_UNLOCKS[zone] : undefined;
    if (!unlock) return false;
    return (!unlock.rod || rods.has(unlock.rod)) && (!unlock.transport || transport.has(unlock.transport));
  }).slice(0, 2);
  return [...openSeas, ...paMythicActiveAbyssZones(save)];
}
// Abyss zones where the player's Submarines work: the separate Submarine pool (max 2), zones unlocked
// in this run (abyssDescent.records is emptied by Prestige) and at least one Submarine owned.
function paMythicActiveAbyssZones(save: any): string[] {
  const owned: any[] = Array.isArray(save?.ownedAutomation) ? save.ownedAutomation : [];
  if (!owned.some(o => o && PA_CC_SUBMARINES.has(o.id))) return [];
  const requested = Array.isArray(save?.activeAbyssZones) ? save.activeAbyssZones : [];
  const records = save?.abyssDescent?.records || {};
  return [...new Set(requested)].filter((zone): zone is string =>
    typeof zone === 'string' && PA_CC_MYTHIC_ABYSS.includes(zone) && Object.prototype.hasOwnProperty.call(records, zone)).slice(0, 2);
}
// The zone of a waiting find. A find of an Abyss zone the Submarines have left (Prestige closes the
// whole Abyss for days) moves to a zone that is active now, so it never holds up the next Mythics.
export function paMythicResolvePendingZone(pendingZone: string | null, previousZones: string[], activeZones: string[], random = Math.random): string | null {
  if (!pendingZone) return paMythicPendingZone(previousZones, random);
  if (PA_CC_MYTHIC_ABYSS.includes(pendingZone) && !activeZones.includes(pendingZone) && activeZones.length) {
    return paMythicPendingZone(activeZones, random);
  }
  return pendingZone;
}
// Automation catches in every active zone at once, but the client asks in the name of the first one
// (15 s between requests), so a catch in any active zone brings in the find of another active zone.
export function paMythicCanClaim(zone: string, pendingZone: string | null, activeZones: string[]): boolean {
  return !!pendingZone && activeZones.includes(pendingZone) && activeZones.includes(zone);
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
// Owner 2026-12-21: the whole curve below is scaled so Fortune 284 (Radz) gives one Mythic per 3 days;
// its shape is unchanged (every Fortune gets the same factor, about x0.74).
export const PA_MYTHIC_REF_FORTUNE = 284;
export const PA_MYTHIC_REF_MEAN_DAYS = 3;
export function paMythicMeanDays(fortune: number): number {
  return paMythicCurveDays(fortune) * PA_MYTHIC_REF_MEAN_DAYS / paMythicCurveDays(PA_MYTHIC_REF_FORTUNE);
}
function paMythicCurveDays(fortune: number): number {
  const f = Math.max(0, Number(fortune) || 0);
  if (f > PA_MYTHIC_MAX_FORTUNE) {
    const t = Math.min(1, (f - PA_MYTHIC_MAX_FORTUNE) / (PA_MYTHIC_TOP_FORTUNE - PA_MYTHIC_MAX_FORTUNE));
    return PA_MYTHIC_FLOOR_MEAN_DAYS * Math.pow(PA_MYTHIC_TOP_MEAN_DAYS / PA_MYTHIC_FLOOR_MEAN_DAYS, t);
  }
  const normalized = f / PA_MYTHIC_CURVE_FORTUNE;
  return Math.max(PA_MYTHIC_FLOOR_MEAN_DAYS, PA_MYTHIC_MAX_MEAN_DAYS * Math.pow(PA_MYTHIC_MIN_MEAN_DAYS / PA_MYTHIC_MAX_MEAN_DAYS, normalized));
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
// 30 x (10/30)^max(0, (Fortune - 180) / 140): 10 days at 320, and no upper Fortune limit (owner 2026-12-08).
export const PA_CC_MYTHIC_OPEN = ['pond', 'river', 'lake', 'bay', 'sea', 'ocean', 'trench'];
export const PA_CC_MYTHIC_CAVERNS = ['emerald_cavern', 'amber_cavern', 'amethyst_cavern', 'ruby_cavern', 'aquamarine_cavern',
  'opal_cavern', 'obsidian_cavern', 'topaz_cavern', 'sapphire_cavern', 'blue_diamond_cavern'];
export const PA_CC_MYTHIC_ABYSS = ['twilight_shelf', 'midnight_reach', 'sunless_grave', 'hadal_frontier', 'abyss_entrance',
  'sunken_outskirts', 'aqueduct_quarter', 'archive_of_tides', 'temple_of_the_deep', 'abyss_gateway'];
// Automation ids by catch pool, same as the client AUTOMATION types (audit 2026-12-06): abyss_unit =
// Submarine pool (Abyss Patch), fisherman = Fishermen pool incl. the cavern miners (Maelstrom Patch),
// net / boat / fleet = Automation pool (Open Seas Patch). Unknown ids count for nothing.
const PA_CC_SUBMARINES = new Set(['bathyal_drone', 'lure_probe', 'spectral_trawler', 'hadal_harvester', 'ancient_collector',
  'outskirts_scavenger', 'canal_dredger', 'tome_seeker', 'reliquary_hauler', 'rift_harvester']);
const PA_CC_FISHERMEN = new Set(['local_fisher', 'skilled_fisher', 'veteran_fisher', 'ancient_fisherman', 'crystal_angler',
  'emerald_fisherman', 'amethyst_fisherman', 'aquamarine_fisherman', 'obsidian_fisherman']);
const PA_CC_OTHER_UNITS = new Set(['fishing_net', 'reinforced_net', 'river_net', 'row_boat', 'motor_boat', 'fishing_boat',
  'small_fleet', 'large_fleet', 'deep_sea_fleet', 'ancient_boat']);
export const PA_CC_MYTHIC_ZONES = [...PA_CC_MYTHIC_OPEN, ...PA_CC_MYTHIC_CAVERNS, ...PA_CC_MYTHIC_ABYSS];
export const PA_CC_MYTHIC_ITEMS = PA_CC_MYTHIC_ZONES.map(z => 'ccm_' + z);
export function paCcMythicMeanDays(fortune: number): number {
  const x = Math.max(0, ((Number(fortune) || 0) - 180) / 140);
  return 30 * Math.pow(10 / 30, x);
}
// Owner 2026-12-08 (client ccFindMeanHoursFor): one find takes on average 24 h of eligible Patch time at
// 100T catch/s and Fortune 324, scaled by sqrt(100T / catch/s) and x3 per 140 Fortune, never under 1 h.
// catch/s = the client's HUD figure kept in the save (corruption.rate). A save without it (older
// client) keeps the Fortune-only curve above.
export const PA_CC_FIND_REF_RATE = 100e12;
export function paCcFindMeanHours(rate: number, fortune: number): number {
  const r = Math.max(1, Number(rate) || 0);
  const f = Number(fortune) || 0;
  return Math.max(1, 24 * Math.sqrt(PA_CC_FIND_REF_RATE / r) * Math.pow(3, (324 - f) / 140));
}
// Owner 2026-12-21: Corrupted Mythics depend on Fortune only, no longer on catch/s. One find takes on
// average 72 h of eligible Patch time at Fortune 284 (Radz: one per 3 days with Patches all day),
// x3 shorter per +140 Fortune and x3 longer per -140, never under 1 h.
// The Corrupted Legendary (client ccFindMeanHoursFor, paCcFindMeanHours above) is unchanged.
export const PA_CC_MYTHIC_REF_HOURS = 72;
export const PA_CC_MYTHIC_REF_FORTUNE = 284;
export function paCcMythicMeanHours(fortune: number): number {
  const f = Number(fortune) || 0;
  return Math.max(1, PA_CC_MYTHIC_REF_HOURS * Math.pow(3, (PA_CC_MYTHIC_REF_FORTUNE - f) / 140));
}
export function paCcMythicMeanMs(_save: any, fortune: number): number {
  return paCcMythicMeanHours(fortune) * 3600000;
}
// The part of a save that decides where automation catches (client ccFindsAutoZones + ccRouteList).
export interface PaCcRouteCfg {
  other: boolean; fisher: boolean; sub: boolean;
  auto: string[]; fisherOwn: string[]; abyssOwn: string[];
  follow: { open: boolean; cavern: boolean; abyss: boolean };
}
export function paCcMythicRouteCfg(save: any): PaCcRouteCfg {
  const c = save?.corruption || {};
  const owned: any[] = Array.isArray(save?.ownedAutomation) ? save.ownedAutomation : [];
  let other = false, fisher = false, sub = false;
  for (const o of owned) {
    if (!o || o.pendingSeaUnlock) continue;
    if (PA_CC_SUBMARINES.has(o.id)) sub = true;
    else if (PA_CC_FISHERMEN.has(o.id)) fisher = true;
    else if (PA_CC_OTHER_UNITS.has(o.id)) other = true;
  }
  const abyssSet = new Set(PA_CC_MYTHIC_ABYSS);
  const strs = (v: any) => (Array.isArray(v) ? v : []).filter((z: any) => typeof z === 'string');
  const followUnlocked = (Number(c?.lv?.cartography) || 0) >= 1; // client ccFollowUnlocked()
  const f = c?.patches?.follow || {};
  return {
    other, fisher, sub,
    auto: strs(save?.activeAutomationZones).filter(z => !abyssSet.has(z)),
    fisherOwn: strs(save?.activeFishermanZones).filter(z => !abyssSet.has(z)),
    abyssOwn: strs(save?.activeAbyssZones).filter(z => abyssSet.has(z)),
    follow: { open: followUnlocked && !!f.open, cavern: followUnlocked && !!f.cavern, abyss: followUnlocked && !!f.abyss },
  };
}
const PA_CC_REGION_ZONES: Record<string, string[]> = { open: PA_CC_MYTHIC_OPEN, cavern: PA_CC_MYTHIC_CAVERNS, abyss: PA_CC_MYTHIC_ABYSS };
// Active Patches per region, newest first. Since 2026-12-12 a region can have several at once.
type PaCcActive = Record<string, any[]>;
function paCcRegionOf(z: string): string { return PA_CC_MYTHIC_CAVERNS.includes(z) ? 'cavern' : PA_CC_MYTHIC_ABYSS.includes(z) ? 'abyss' : 'open'; }
// Client ccRouteList: with Follow on, the newest Patch zone the list does not have yet joins it, or
// replaces the last zone of its region that has no Patch. A zone already in a Patch is never moved.
function paCcRoute(region: string, list: string[], at: PaCcActive, cfg: PaCcRouteCfg): string[] {
  if (!(cfg.follow as any)[region]) return list;
  const patch = (at[region] || []).find(p => PA_CC_REGION_ZONES[region].includes(p.z) && !list.includes(p.z));
  if (!patch) return list;
  if (list.length < 2) return list.concat([patch.z]);
  const out = list.slice();
  const free = (z: string) => !(at[paCcRegionOf(z)] || []).some(p => p.z === z);
  let idx = -1;
  for (let i = out.length - 1; i >= 0; i--) if (paCcRegionOf(out[i]) === region && free(out[i])) { idx = i; break; }
  if (idx < 0) {
    if (out.some(z => paCcRegionOf(z) === region)) return list;
    for (let i = out.length - 1; i >= 0; i--) if (free(out[i])) { idx = i; break; }
  }
  if (idx < 0) return list;
  out[idx] = patch.z;
  return out;
}
// Zones where automation really catches while these Patches are active (client ccFindsAutoZones).
function paCcProducingZones(cfg: PaCcRouteCfg, at: PaCcActive): Set<string> {
  const out = new Set<string>();
  const caverns = new Set(PA_CC_MYTHIC_CAVERNS);
  const auto = paCcRoute('open', cfg.auto, at, cfg);
  const fish = paCcRoute('cavern', cfg.fisherOwn.length ? cfg.fisherOwn : auto, at, cfg);
  if (cfg.other) auto.filter(z => !caverns.has(z)).forEach(z => out.add(z));
  if (cfg.fisher) fish.forEach(z => out.add(z));
  if (cfg.sub) paCcRoute('abyss', cfg.abyssOwn, at, cfg).forEach(z => out.add(z));
  return out;
}
// Corrupted Lure / Lens / Beacon (client finds.lureLog {r, b: bought at, s, e}; owner 2026-12-12): Patch time of
// that region counts twice while one is in use, at most 1 h per purchase whatever the save says. There is
// no waiting time between purchases.
const PA_CC_LURE_MS = 3600000;
export function paCcLureWindows(save: any): { r: string; s: number; e: number }[] {
  const raw: any[] = Array.isArray(save?.corruption?.finds?.lureLog) ? save.corruption.finds.lureLog : [];
  const log = raw.filter(x => x && PA_CC_REGION_ZONES[x.r] && Number.isFinite(x.b) && x.b > 0 && Number.isFinite(x.s) && Number.isFinite(x.e) && x.s >= x.b && x.e > x.s)
    .sort((a, b) => a.s - b.s);
  const out: { r: string; s: number; e: number }[] = [];
  const left = new Map<string, number>(), end: Record<string, number> = { open: 0, cavern: 0, abyss: 0 };
  for (const x of log) {
    const key = x.r + x.b, have = left.has(key) ? left.get(key)! : PA_CC_LURE_MS;
    const s = Math.max(x.s, end[x.r]), e = Math.min(x.e, s + have);
    if (!(e > s)) continue;
    out.push({ r: x.r, s, e });
    left.set(key, have - (e - s)); end[x.r] = e;
  }
  return out;
}
// Patch time the player fished by hand (client finds.manualLog {z, s, e}; owner 2026-12-12). It counts
// exactly like automation time, and a moment counts once even when both fish, so fishing by hand never
// gives a better chance than automation.
export function paCcManualWindows(save: any): { z: string; s: number; e: number }[] {
  const raw: any[] = Array.isArray(save?.corruption?.finds?.manualLog) ? save.corruption.finds.manualLog : [];
  return raw.filter(x => x && PA_CC_MYTHIC_ZONES.includes(x.z) && Number.isFinite(x.s) && Number.isFinite(x.e) && x.e > x.s).slice(-500);
}
// The moment up to which a save can be evaluated: while a Lure is in use or the player fishes by hand,
// only as far as the client has already settled it (finds.at), so that time is not skipped.
export function paCcMythicSettledAt(save: any, saveAtMs: number): number {
  const f = save?.corruption?.finds;
  const inUse = ['open', 'cavern', 'abyss'].some(r => Number(f?.lure?.[r]) > 0);
  const at = Number(f?.at);
  const byHand = paCcManualWindows(save).some(m => m.e >= at - 2000);
  return (inUse || byHand) && Number.isFinite(at) && at > 0 ? Math.min(saveAtMs, at) : saveAtMs;
}
// Eligible Patch time inside [fromMs, toMs) and the zone of the latest eligible stretch. With two route
// configurations (the one confirmed at fromMs and the one at toMs) a stretch counts only when both
// catch in the Patch zone, so a later zone choice is never applied backwards on its own. The clock runs
// once however many Patches are fished; the zone is a random one of those in the latest eligible stretch.
export function paCcMythicEligibleCfg(save: any, cfgs: PaCcRouteCfg[], fromMs: number, toMs: number): { ms: number; zone: string | null } {
  const c = save?.corruption;
  if (!c || !c.deciphered || !(toMs > fromMs) || !cfgs.length) return { ms: 0, zone: null };
  const log: any[] = (Array.isArray(c?.patches?.log) ? c.patches.log : [])
    .filter((p: any) => p && PA_CC_REGION_ZONES[p.r] && typeof p.z === 'string' && Number.isFinite(p.s) && Number.isFinite(p.e) && p.e > p.s);
  const cuts = new Set<number>([fromMs, toMs]);
  for (const p of log) { if (p.s > fromMs && p.s < toMs) cuts.add(p.s); if (p.e > fromMs && p.e < toMs) cuts.add(p.e); }
  const lures = paCcLureWindows(save);
  for (const l of lures) { if (l.s > fromMs && l.s < toMs) cuts.add(l.s); if (l.e > fromMs && l.e < toMs) cuts.add(l.e); }
  const manual = paCcManualWindows(save).filter(m => m.s < toMs && m.e > fromMs);
  for (const m of manual) { if (m.s > fromMs) cuts.add(m.s); if (m.e < toMs) cuts.add(m.e); }
  const pts = [...cuts].sort((a, b) => a - b);
  let ms = 0, zone: string | null = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const mid = (pts[i] + pts[i + 1]) / 2;
    const at: PaCcActive = { open: [], cavern: [], abyss: [] };
    for (const p of log) if (p.s <= mid && mid < p.e) at[p.r].push(p);
    for (const r of Object.keys(at)) at[r].sort((a, b) => b.s - a.s);
    const sets = cfgs.map(cfg => paCcProducingZones(cfg, at));
    const hand = new Set(manual.filter(m => m.s <= mid && mid < m.e).map(m => m.z));
    const hits: string[] = [];
    for (const region of ['open', 'cavern', 'abyss']) for (const p of at[region]) {
      if (PA_CC_MYTHIC_ZONES.includes(p.z) && (hand.has(p.z) || sets.every(set => set.has(p.z))) && !hits.includes(p.z)) hits.push(p.z);
    }
    if (!hits.length) continue;
    const boosted = new Set(lures.filter(l => l.s <= mid && mid < l.e && hits.some(z => paCcRegionOf(z) === l.r)).map(l => l.r));
    ms += (pts[i + 1] - pts[i]) * (1 + boosted.size);
    zone = hits[Math.floor(Math.random() * hits.length)];
  }
  return { ms, zone };
}
// Normalises a route configuration stored by the client route log (or in pa_cc_mythic_state.route_cfg).
// Follow only counts while Corruption Cartography is at least level 1 in the current save.
export function paCcMythicNormCfg(raw: any, save: any): PaCcRouteCfg | null {
  if (!raw || typeof raw !== 'object') return null;
  const abyssSet = new Set(PA_CC_MYTHIC_ABYSS);
  const strs = (v: any) => (Array.isArray(v) ? v : []).filter((z: any) => typeof z === 'string');
  const fu = (Number(save?.corruption?.lv?.cartography) || 0) >= 1;
  const f = raw.follow || {};
  return {
    other: !!raw.other, fisher: !!raw.fisher, sub: !!raw.sub,
    auto: strs(raw.auto).filter(z => !abyssSet.has(z)),
    fisherOwn: strs(raw.fisherOwn).filter(z => !abyssSet.has(z)),
    abyssOwn: strs(raw.abyssOwn).filter(z => abyssSet.has(z)),
    follow: { open: fu && !!f.open, cavern: fu && !!f.cavern, abyss: fu && !!f.abyss },
  };
}
export interface PaCcRoutePeriod { from: number; to: number; cfgs: PaCcRouteCfg[] }
// Splits [fromMs, toMs) at every logged route change (client corruption.routeLog, entries {t, cfg}).
// A change ends the old route at its own time and the new route counts from there on; a change logged
// exactly at the save time (t === toMs) leaves the whole stretch to the old route, and the new route
// counts from the next evaluation on.
// Start of the stretch: the logged row in force at fromMs. Without one: if the client dropped rows
// newer than fromMs (routeLogCutAt > fromMs, the 200-row limit) the time up to the oldest kept row is
// unknown and counts nothing; if it only dropped older rows, no change happened in between, so the route
// stored at the previous evaluation (prevCfg) is exact; with no drops at all (log started later, e.g. an
// app update) prevCfg and the oldest kept row must both catch in the Patch zone.
// After the last change the route of the save itself must also catch there, unless the newest logged
// row already is that route (covers an unlogged change in the last second and old clients without a log).
function paCcSameCfg(a: PaCcRouteCfg | null, b: PaCcRouteCfg | null): boolean {
  return !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
}
export function paCcMythicRoutePeriods(save: any, prevCfg: PaCcRouteCfg | null, fromMs: number, toMs: number): PaCcRoutePeriod[] {
  if (!(toMs > fromMs)) return [];
  const raw: any[] = Array.isArray(save?.corruption?.routeLog) ? save.corruption.routeLog : [];
  const known = raw
    .filter(e => e && Number.isFinite(Number(e.t)))
    .map(e => ({ t: Number(e.t), cfg: paCcMythicNormCfg(e.cfg, save) }))
    .filter(e => e.cfg && e.t <= toMs)
    .sort((a, b) => a.t - b.t) as { t: number; cfg: PaCcRouteCfg }[];
  const cutAt = Number(save?.corruption?.routeLogCutAt) || 0;
  const cfgNow = paCcMythicNormCfg(paCcMythicRouteCfg(save), save);
  const out: PaCcRoutePeriod[] = [];
  let cur: PaCcRouteCfg[] | null = null;
  for (const e of known) if (e.t <= fromMs) cur = [e.cfg];
  if (!cur && prevCfg) {
    if (!known.length) cur = [prevCfg];
    else if (cutAt > fromMs) cur = null;           // rows dropped inside the stretch: unknown
    else if (cutAt > 0) cur = [prevCfg];            // only older rows dropped: no change since fromMs
    else cur = [prevCfg, known[0].cfg];             // log started after fromMs
  }
  let at = fromMs;
  for (const e of known) {
    if (e.t <= fromMs || e.t >= toMs) continue;
    if (cur) out.push({ from: at, to: e.t, cfgs: cur });
    cur = [e.cfg]; at = e.t;
  }
  if (cur && toMs > at) {
    const newest = known.length ? known[known.length - 1].cfg : null;
    out.push({ from: at, to: toMs, cfgs: paCcSameCfg(newest, cfgNow) ? cur : cur.concat([cfgNow!]) });
  }
  return out;
}
// Eligible Patch time over route periods; the zone is the one of the latest eligible stretch.
export function paCcMythicEligibleRoutes(save: any, periods: PaCcRoutePeriod[]): { ms: number; zone: string | null } {
  let ms = 0, zone: string | null = null;
  for (const p of periods) {
    const r = paCcMythicEligibleCfg(save, p.cfgs, p.from, p.to);
    ms += r.ms;
    if (r.zone) zone = r.zone;
  }
  return { ms, zone };
}
// Single-save form (one route configuration for the whole stretch).
export function paCcMythicEligible(save: any, fromMs: number, toMs: number): { ms: number; zone: string | null } {
  return paCcMythicEligibleCfg(save, [paCcMythicRouteCfg(save)], fromMs, toMs);
}

// Consumes a pending Corrupted Mythic and adds the item in ONE transaction on the given client (which
// must hold the player's advisory lock). Returns the new caught count, 0 when nothing was pending for
// the zone. On a write error the transaction is rolled back, so the pending find stays, and it throws.
export async function paCcMythicClaim(client: { query: (q: string, v?: any[]) => Promise<any> }, uid: string, zone: string, nextTarget: number): Promise<number> {
  const itemId = 'ccm_' + zone;
  try {
    await client.query('BEGIN');
    const consumed = await client.query(
      `UPDATE pa_cc_mythic_state SET pending=false, pending_zone=NULL, hazard_progress=0, hazard_target=$2, updated_at=now()
        WHERE uid=$1 AND pending=true AND pending_zone=$3 RETURNING uid`,
      [uid, nextTarget, zone]
    );
    let caught = 0;
    if (consumed?.rowCount) {
      const itemRows = await client.query(
        `INSERT INTO pa_mythic_items (uid,item_id,caught,available,first_caught_at)
         VALUES ($1,$2,1,1,now())
         ON CONFLICT (uid,item_id) DO UPDATE SET caught=pa_mythic_items.caught+1, available=pa_mythic_items.available+1, updated_at=now()
         RETURNING caught, available`,
        [uid, itemId]
      );
      caught = Number(itemRows?.rows?.[0]?.caught) || 1;
    }
    await client.query('COMMIT');
    return caught;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  }
}
