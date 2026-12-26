// The new Anglers Competition Island (2026-12-26): a competition is played either in the old way (rules 1) or in the
// new way (rules 2). The rules are written into the competition when it is created (aci_competitions.name_pool_version),
// so they never change in the middle of one. Tables, places, rewards, trophies and the month are the same for both.
// The owner switches it on the admin page (Config tab): remote config key aciNew { startsAt, endsAt } in ms, null = old.

// The first public versions that contain the new island. Set these to the real numbers of that release.
// While one of the stores still offers an older version, the switch does nothing, so nobody is ever locked out.
export const ACI_NEW_FIRST_ANDROID = 'v1.0.8.37';
export const ACI_NEW_FIRST_IOS     = 'v1.0.32';

export const ACI_RULES_2   = 'rules2';
export const ACI_SCALE     = 720_000_000_000_000n;   // score_rank of a catch worth 100 % (the highest score of the old rules)
export const ACI_MAX_WEIGHT_MG = 150_000_000_000;    // the heaviest fish of the new island, a blue whale of 150 t

// Fish that only the new island has. The old ones are in ACI_FISH_DATA.
export const ACI_ISLAND_FISH: string[] = (
  'sprat smelt baltic_herring mackerel flounder garfish seabass seahorse sea_trout monk_fish ' +
  'copperbelly_mullet golden_flounder silver_needlefish redfish haddock cod salmon wolffish coelacanth ' +
  'halibut mola_mola arctic_wolffish crimson_rockfish stormscale_cod atlantic_mackerel mahi_mahi tuna ' +
  'swordfish oarfish marlin giant_squid blue_whale obsidian_moonfish sapphire_spearfish suncrest_mahi'
).split(' ');

export interface AciPlan { startsAt: number; endsAt: number | null }

// Anything else than a real start time means: the old rules.
export function aciPlan(value: any): AciPlan | null {
  const startsAt = Number(value?.startsAt), endsAt = Number(value?.endsAt);
  if (!Number.isFinite(startsAt) || startsAt <= 0) return null;
  return { startsAt, endsAt: Number.isFinite(endsAt) && endsAt > 0 ? endsAt : null };
}

export function versionAtLeast(version: unknown, wanted: string): boolean {
  const parts = (v: unknown) => String(v || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const a = parts(version), b = parts(wanted);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
}

// Both stores offer the new island.
export function aciNewReady(latestAndroid: string, latestIos: string): boolean {
  return versionAtLeast(latestAndroid, ACI_NEW_FIRST_ANDROID) && versionAtLeast(latestIos, ACI_NEW_FIRST_IOS);
}

export function aciPlanActive(value: any, ready: boolean, now = Date.now()): boolean {
  const plan = aciPlan(value);
  return !!plan && ready && now >= plan.startsAt && !(plan.endsAt && now >= plan.endsAt);
}

export const aciRulesOf = (comp: any): 1 | 2 => comp?.name_pool_version === ACI_RULES_2 ? 2 : 1;

// Lowest version that may start the game: raised only while a competition with the new rules is running,
// and never above the version that the store offers.
export function aciMinVersion(min: string, latest: string | null, ios: boolean, live: boolean): string {
  const first = ios ? ACI_NEW_FIRST_IOS : ACI_NEW_FIRST_ANDROID;
  return live && latest && versionAtLeast(latest, first) && !versionAtLeast(min, first) ? first : min;
}

// null = the score may be stored. Both ways to fish have the same scale but not the same difficulty.
export function aciScoreError(rules: 1 | 2, sentRules: unknown, scoreRank: bigint): string | null {
  if (rules === 2 && sentRules !== 2) return 'update_required';
  if (rules === 1 && sentRules === 2) return 'wrong_rules';
  return rules === 2 && scoreRank > ACI_SCALE ? 'invalid_score' : null;
}
