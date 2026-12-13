import Storage from 'expo-sqlite/kv-store';
import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { COLLAPSED_SECTIONS_KEY, useCollapsedSections } from './use-collapsed-sections';

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: jest.fn(),
    setItemSync: jest.fn(),
  },
}));

const getItemSync = Storage.getItemSync as jest.Mock;
const setItemSync = Storage.setItemSync as jest.Mock;

type Hook = ReturnType<typeof useCollapsedSections>;

/** Renders the hook into a probe component and hands back the latest value. */
async function renderHook(): Promise<{ current: () => Hook; renderer: Root }> {
  let latest: Hook | undefined;
  function Probe() {
    latest = useCollapsedSections();
    return null;
  }
  const renderer = createRoot();
  await act(async () => {
    renderer.render(<Probe />);
  });
  return {
    current: () => {
      if (!latest) throw new Error('hook not rendered');
      return latest;
    },
    renderer,
  };
}

describe('useCollapsedSections', () => {
  beforeEach(() => {
    getItemSync.mockReset();
    setItemSync.mockReset();
  });

  test('starts from the saved collapsed sections', async () => {
    getItemSync.mockReturnValue('["running-srr"]');
    const { current } = await renderHook();
    expect(getItemSync).toHaveBeenCalledWith(COLLAPSED_SECTIONS_KEY);
    expect(current().isCollapsed('running-srr')).toBe(true);
    expect(current().isCollapsed('summary')).toBe(false);
  });

  test('toggling collapses a section and saves it', async () => {
    getItemSync.mockReturnValue(null);
    const { current } = await renderHook();

    await act(async () => {
      current().toggle('summary');
    });

    expect(current().isCollapsed('summary')).toBe(true);
    expect(setItemSync).toHaveBeenLastCalledWith(COLLAPSED_SECTIONS_KEY, '["summary"]');
  });

  test('toggling again expands the section and saves that too', async () => {
    getItemSync.mockReturnValue('["summary"]');
    const { current } = await renderHook();

    await act(async () => {
      current().toggle('summary');
    });

    expect(current().isCollapsed('summary')).toBe(false);
    expect(setItemSync).toHaveBeenLastCalledWith(COLLAPSED_SECTIONS_KEY, '[]');
  });

  test('a storage read that throws falls back to everything expanded', async () => {
    getItemSync.mockImplementation(() => {
      throw new Error('disk gone');
    });
    const { current } = await renderHook();
    expect(current().isCollapsed('summary')).toBe(false);
  });

  test('a storage write that throws still updates the in-memory state', async () => {
    getItemSync.mockReturnValue(null);
    setItemSync.mockImplementation(() => {
      throw new Error('disk full');
    });
    const { current } = await renderHook();

    await act(async () => {
      current().toggle('number-distribution');
    });

    expect(current().isCollapsed('number-distribution')).toBe(true);
  });
});
