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
