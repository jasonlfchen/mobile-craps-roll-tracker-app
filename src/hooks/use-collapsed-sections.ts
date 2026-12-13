import Storage from 'expo-sqlite/kv-store';
import { useCallback, useState } from 'react';

import { parseCollapsed, toggleCollapsed, type StatsSectionId } from '@/domain/stats-sections';

export const COLLAPSED_SECTIONS_KEY = 'stats.collapsedSections';

/**
 * Which Stats sections the user has collapsed. Saved on the device so the choice survives
 * relaunches. Storage failures fall back to in-memory state instead of breaking the screen.
 */
export function useCollapsedSections() {
  // Read synchronously so the first frame already shows the saved layout.
  const [collapsed, setCollapsed] = useState<StatsSectionId[]>(() => {
    try {
      return parseCollapsed(Storage.getItemSync(COLLAPSED_SECTIONS_KEY));
    } catch {
      return [];
    }
  });

  const toggle = useCallback((id: StatsSectionId) => {
    setCollapsed((current) => {
      const next = toggleCollapsed(current, id);
      try {
        Storage.setItemSync(COLLAPSED_SECTIONS_KEY, JSON.stringify(next));
      } catch {
        // Keep the in-memory choice for this launch even if it can't be saved.
      }
      return next;
    });
  }, []);

  const isCollapsed = useCallback((id: StatsSectionId) => collapsed.includes(id), [collapsed]);

  return { isCollapsed, toggle };
}
