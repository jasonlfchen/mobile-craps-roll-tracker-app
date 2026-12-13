import type { ReactElement } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

/** Renders an element into a fresh test root and waits for it to settle. */
export async function renderElement(element: ReactElement): Promise<Root> {
  const renderer = createRoot();
  await act(async () => {
    renderer.render(element);
  });
  return renderer;
}

/**
 * Runs a hook inside a probe component. `current()` returns the hook's latest value, so it
 * reflects state updates made after the first render.
 */
export async function renderHook<T>(useHook: () => T): Promise<{ current: () => T; renderer: Root }> {
  let latest: { value: T } | undefined;
  function Probe() {
    latest = { value: useHook() };
    return null;
  }
  const renderer = await renderElement(<Probe />);
  return {
    current: () => {
      if (!latest) throw new Error('hook not rendered');
      return latest.value;
    },
    renderer,
  };
}
