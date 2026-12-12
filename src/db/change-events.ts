type Listener = () => void;

const listeners = new Set<Listener>();
let revision = 0;

/**
 * Call after every write. Each mounted query re-reads, so screens that
 * share data (Sessions hero, Roll, Stats) all stay in step.
 */
export function notifyDbChanged(): void {
  revision += 1;
  listeners.forEach((listener) => listener());
}

export function subscribeDbChanges(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDbRevision(): number {
  return revision;
}
