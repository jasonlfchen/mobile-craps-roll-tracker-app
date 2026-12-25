/** The sample session whose name starts with `prefix`, such as "BoneTracker July". Throws if none does. */
export function findSample<T extends { name: string }>(sessions: readonly T[], prefix: string): T {
  const found = sessions.find((s) => s.name.startsWith(prefix));
  if (!found) throw new Error(`no sample session starting "${prefix}"`);
  return found;
}
