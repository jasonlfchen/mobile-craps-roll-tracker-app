import Storage from 'expo-sqlite/kv-store';
import { act } from 'react';

import { renderHook } from '@/testUtils';

import { COLLAPSED_SECTIONS_KEY, useCollapsedSections } from './use-collapsed-sections';

// expo-sqlite/kv-store is replaced by src/__mocks__/expo-sqlite/kv-store.ts.
const getItemSync = Storage.getItemSync as jest.Mock;
const setItemSync = Storage.setItemSync as jest.Mock;

describe('useCollapsedSections', () => {
  beforeEach(() => {
    getItemSync.mockReset();
    setItemSync.mockReset();
  });

  test('starts from the saved collapsed sections', async () => {
    getItemSync.mockReturnValue('["running-srr"]');
    const { current } = await renderHook(() => useCollapsedSections());
    expect(getItemSync).toHaveBeenCalledWith(COLLAPSED_SECTIONS_KEY);
    expect(current().isCollapsed('running-srr')).toBe(true);
    expect(current().isCollapsed('summary')).toBe(false);
  });

  test('toggling collapses a section and saves it', async () => {
    getItemSync.mockReturnValue(null);
    const { current } = await renderHook(() => useCollapsedSections());

    await act(async () => {
      current().toggle('summary');
    });

    expect(current().isCollapsed('summary')).toBe(true);
    expect(setItemSync).toHaveBeenLastCalledWith(COLLAPSED_SECTIONS_KEY, '["summary"]');
  });

  test('toggling again expands the section and saves that too', async () => {
    getItemSync.mockReturnValue('["summary"]');
    const { current } = await renderHook(() => useCollapsedSections());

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
    const { current } = await renderHook(() => useCollapsedSections());
    expect(current().isCollapsed('summary')).toBe(false);
  });

  test('a storage write that throws still updates the in-memory state', async () => {
    getItemSync.mockReturnValue(null);
    setItemSync.mockImplementation(() => {
      throw new Error('disk full');
    });
    const { current } = await renderHook(() => useCollapsedSections());

    await act(async () => {
      current().toggle('number-distribution');
    });

    expect(current().isCollapsed('number-distribution')).toBe(true);
  });
});
