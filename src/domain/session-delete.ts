/** Body text for the "Delete session?" confirmation. Warns about the rolls that will be removed with it. */
export function deleteSessionMessage(name: string, rollCount: number): string {
  if (rollCount === 0) return `"${name}" will be removed.`;
  const rolls = rollCount === 1 ? '1 roll' : `${rollCount} rolls`;
  return `"${name}" and its ${rolls} will be removed.`;
}
