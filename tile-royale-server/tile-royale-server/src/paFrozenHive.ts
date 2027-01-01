// Frozen Pearl Hives given by the owner (redeem codes and corrections, 2026-12-26). The game knows the items
// from Build 794 on; an older game would throw the gift away, so it has to wait until the player updates.
export const PA_FROZEN_HIVE_MIN_BUILD = 794;
const isHive = (id: string) => /^frozen_hive_(epic|legendary|mythic)$/.test(id);

// Lowest build that may redeem a code: its own minBuild, and never less than the hives need. null = every build.
export function paRedeemMinBuild(entry: { minBuild?: number; harborItems?: Record<string, number> }): number | null {
  const own = entry.minBuild != null ? entry.minBuild : null;
  if (!Object.keys(entry.harborItems || {}).some(isHive)) return own;
  return Math.max(own ?? 0, PA_FROZEN_HIVE_MIN_BUILD);
}

export function paCorrectionsHaveHives(corrections: any): boolean {
  const items = corrections?._addHarborItems;
  return !!items && typeof items === 'object' && Object.keys(items).some(isHive);
}

// Splits a correction for a game that is too old: everything else is delivered now, the hives stay on the server.
export function paSplitHiveCorrections(corrections: Record<string, any>): { now: Record<string, any> | null; held: Record<string, any> } {
  const { _addHarborItems, ...rest } = corrections;
  const nowItems: Record<string, any> = {}, heldItems: Record<string, any> = {};
  for (const [id, count] of Object.entries(_addHarborItems || {})) (isHive(id) ? heldItems : nowItems)[id] = count;
  if (Object.keys(nowItems).length) rest._addHarborItems = nowItems;
  return { now: Object.keys(rest).length ? rest : null, held: { _addHarborItems: heldItems } };
}

// Puts held hives back next to a correction that was sent in the meantime.
export function paMergeHiveCorrections(pending: Record<string, any> | null, held: Record<string, any>): Record<string, any> {
  const items: Record<string, any> = { ...(pending?._addHarborItems || {}) };
  for (const [id, count] of Object.entries(held._addHarborItems)) items[id] = (Number(items[id]) || 0) + (Number(count) || 0);
  return { ...(pending || {}), _addHarborItems: items };
}

// Limit of the seasonal sale (owner 2026-12-30): every player can buy each of the three hives this many times per season.
export const PA_FROZEN_HIVE_LIMIT = 3;
const GRANT_KEYS: Record<string, string> = {
  frozen_hive_epic: 'frozenHiveEpic', frozen_hive_legendary: 'frozenHiveLegendary', frozen_hive_mythic: 'frozenHiveMythic',
};

// Purchases from this moment on belong to the season. Two weeks before its start are counted too, so hiding the
// offer on the admin page and showing it again with a new start time does not give everybody three more.
export function paHiveSeasonFrom(season: { startsAt?: number; endsAt?: number } | null | undefined): number | null {
  const startsAt = Number(season?.startsAt) || 0, endsAt = Number(season?.endsAt) || 0;
  return startsAt > 0 && endsAt > startsAt ? startsAt - 14 * 86400000 : null;
}

export function paHiveSeasonBought(rows: { product_id: string; granted_json: string }[]): Record<string, number> {
  const bought: Record<string, number> = { frozen_hive_epic: 0, frozen_hive_legendary: 0, frozen_hive_mythic: 0 };
  for (const row of rows) {
    const key = GRANT_KEYS[row.product_id];
    if (!key) continue;
    let count = 1;
    try { count = Math.max(1, Math.floor(Number(JSON.parse(row.granted_json)[key]) || 1)); } catch { /* one purchase */ }
    bought[row.product_id] += count;
  }
  return bought;
}
