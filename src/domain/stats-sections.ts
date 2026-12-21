/** Collapsible sections on the Stats screen, in the order they appear. */
export const STATS_SECTIONS = [
  'summary',
  'running-srr',
  'number-distribution',
  // Shown as "Bet Groups". The id is stored in saved collapse state, so it is kept as-is.
  'box-numbers',
  'hard-way-numbers',
  'dice-influence',
] as const;

export type StatsSectionId = (typeof STATS_SECTIONS)[number];

const KNOWN: ReadonlySet<string> = new Set(STATS_SECTIONS);

/**
 * Reads the stored list of collapsed section ids. Anything unreadable (missing, invalid JSON,
 * not an array) gives an empty list, and unknown or duplicate ids are dropped.
 */
export function parseCollapsed(raw: string | null): StatsSectionId[] {
  if (raw == null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<StatsSectionId>();
  for (const value of parsed) {
    if (typeof value === 'string' && KNOWN.has(value)) seen.add(value as StatsSectionId);
  }
  return STATS_SECTIONS.filter((id) => seen.has(id));
}

/** Returns a new list with `id` removed if it was collapsed, or added if it was not. */
export function toggleCollapsed(collapsed: readonly StatsSectionId[], id: StatsSectionId): StatsSectionId[] {
  return collapsed.includes(id) ? collapsed.filter((s) => s !== id) : [...collapsed, id];
}
