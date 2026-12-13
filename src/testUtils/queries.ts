import type { Root } from 'test-renderer';

/** The first node with this accessibility label. Throws when there is none, so tests fail clearly. */
export function byLabel(renderer: Root, label: string) {
  const [node] = renderer.container.queryAll((n) => n.props.accessibilityLabel === label);
  if (!node) throw new Error(`no node labelled "${label}"`);
  return node;
}
