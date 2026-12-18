import type { RollOutcome, TableState } from '@/domain/bets/table-state';
import { colors } from '@/theme/tokens';

/** Green when the roll wins for the line, red when it loses, the normal text color otherwise. */
export function outcomeColor(outcome: RollOutcome): string {
  switch (outcome) {
    case 'natural':
    case 'point-made':
      return colors.success;
    case 'craps':
    case 'seven-out':
      return colors.danger;
    case 'point-set':
    case 'neutral':
      return colors.text;
  }
}

/** The state a roll is thrown into, as shown on the stage card. */
export function tableStateLabel(state: TableState): string {
  return state.phase === 'come-out' ? 'Come-out' : `Point: ${state.point}`;
}

/** Plain words for the outcome, so screen readers and color-blind players do not rely on color. */
export function outcomeWords(outcome: RollOutcome): string {
  switch (outcome) {
    case 'natural':
      return 'natural';
    case 'craps':
      return 'craps';
    case 'point-set':
      return 'point set';
    case 'point-made':
      return 'point made';
    case 'seven-out':
      return 'seven out';
    case 'neutral':
      return '';
  }
}
