import type { ProbableStatus } from '@/domain/stats';
import { colors } from '@/theme/tokens';

/** Red below the probable, green above it, and the normal text color when on par. */
export function probableStatusColor(status: ProbableStatus): string {
  switch (status) {
    case 'below':
      return colors.danger;
    case 'above':
      return colors.success;
    case 'on-par':
      return colors.text;
  }
}
