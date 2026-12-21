import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { SurfaceCard } from '@/components/ui/surface-card';
import { describeBets } from '@/domain/bets/describe-bets';
import type { EdgeTable } from '@/domain/coach/edge/edge-table';
import { mostProfitableId } from '@/domain/coach/edge/ideas-client';
import { bestPerBase, type PressReport } from '@/domain/coach/edge/press-variants';
import type { IdeasState } from '@/hooks/use-strategy-ideas';
import { colors, radius, spacing, typography } from '@/theme/tokens';

import { replayLine, SHOWN_PRESSES, shownRows } from './edge-format';
import { IdeaRow } from './idea-row';
import { PressRow } from './press-row';

type EdgeFinderCardProps = {
  table: EdgeTable;
  /** Lines about numbers between 7s, from betweenSevensLines. */
  patternLines: string[];
  /** Press variants of the main bets, or null below the roll minimum. */
  press: PressReport | null;
  tableMinimum: number;
  state: IdeasState;
  onRequest: () => void;
};

/**
 * The Edge finder: every single bet tested on this player's rolls, numbers between 7s, and model
 * ideas on request. Every verdict comes from the held-out half of the log, never the half that
 * suggested it.
 */
export function EdgeFinderCard({ table, patternLines, press, tableMinimum, state, onRequest }: EdgeFinderCardProps) {
  if (table.status !== 'ok') {
    return (
      <SurfaceCard style={styles.card}>
        <Text style={styles.heading}>Edge finder</Text>
        <Text style={styles.body}>
          {`The Edge finder needs ${table.minRolls} rolls: half to find a pattern, half to check it. This session has ${table.rolls}.`}
        </Text>
        <Text style={styles.caption}>{FOOTER}</Text>
      </SurfaceCard>
    );
  }

  const loading = state.status === 'loading';
  const rows = shownRows(table.rows);
  const anyHeld = table.rows.some((r) => r.verdict === 'held-up');
  const bestId = state.status === 'ready' ? mostProfitableId(state.ideas) : null;
  const pressRows = press ? bestPerBase(press.rows, SHOWN_PRESSES) : [];

  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.heading}>Edge finder</Text>
      <Text style={styles.body}>
        {`Each bet was played at a $${tableMinimum} table on your first ${table.splitAt} rolls, then checked on the other ${table.rolls - table.splitAt}. ` +
          (anyHeld
            ? 'A bet that held up beat the house on rolls it was not picked from.'
            : 'No bet beat the house on the held-out rolls, which is what fair dice give.')}
      </Text>

      <Text style={styles.subheading}>Your rolls vs fair dice</Text>
      {rows.map((row) => (
        <IdeaRow
          key={row.id}
          title={row.label}
          fairHouseEdge={row.fairHouseEdge}
          firstHalf={row.firstHalf}
          heldOut={row.heldOut}
          verdict={row.verdict}
        />
      ))}

      {patternLines.length > 0 ? <Text style={styles.subheading}>Between 7s</Text> : null}
      {patternLines.map((line) => (
        <Text key={line} style={styles.line}>
          {line}
        </Text>
      ))}

      {pressRows.length > 0 ? <Text style={styles.subheading}>Pressing on your rolls</Text> : null}
      {pressRows.map((row) => (
        <PressRow key={row.id} row={row} tableMinimum={tableMinimum} />
      ))}
      {pressRows.length > 0 ? <Text style={styles.caption}>{PRESS_CAPTION}</Text> : null}

      <Text style={styles.subheading}>Strategy ideas</Text>
      {state.status === 'ready' && state.ideas.length === 0 ? (
        <Text style={styles.line}>No idea passed the checks. Try again.</Text>
      ) : null}
      {state.status === 'ready'
        ? state.ideas.map((idea) => (
            <IdeaRow
              key={idea.strategy.id}
              title={idea.strategy.name}
              bets={describeBets(idea.strategy, tableMinimum)}
              rationale={idea.rationale}
              replay={replayLine(idea.replay, tableMinimum)}
              mostProfit={idea.strategy.id === bestId}
              fairHouseEdge={idea.fairHouseEdge}
              firstHalf={idea.firstHalf}
              heldOut={idea.heldOut}
              verdict={idea.verdict}
            />
          ))
        : null}
      {state.status === 'ready' && state.ideas.length > 1 ? (
        <Text style={styles.caption}>Ideas are ordered by profit on the held-out rolls.</Text>
      ) : null}
      {state.status === 'ready' && state.rejectedCount > 0 ? (
        <Text style={styles.caption}>{`${state.rejectedCount} more failed the app's checks and are not shown.`}</Text>
      ) : null}
      {state.status === 'error' ? <Text style={styles.error}>{state.message}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Find strategy ideas"
        accessibilityHint="Sends stats from the first half of your rolls, not the rolls, to the ideas service"
        accessibilityState={{ disabled: loading, busy: loading }}
        disabled={loading}
        onPress={onRequest}
        style={({ pressed }) => [
          styles.button,
          loading && styles.buttonDisabled,
          pressed && !loading && styles.buttonPressed,
        ]}>
        {loading ? (
          <ActivityIndicator color={colors.textOnAccent} />
        ) : (
          <Text style={styles.buttonText}>{state.status === 'ready' ? 'Find new ideas' : 'Find strategy ideas'}</Text>
        )}
      </Pressable>

      <Text style={styles.caption}>{FOOTER}</Text>
    </SurfaceCard>
  );
}

export const PRESS_CAPTION =
  'Each bet shows its best press style on your first half, checked on the held-out half. ' +
  'Pressing changes how much you bet, not the house edge.';

export const FOOTER =
  'Results describe past rolls and cannot promise future ones. Ideas are written by a model and tested by the app. ' +
  'Gambling can cost more than you plan to spend: set a limit before you play.';

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  heading: {
    ...typography.heading,
    color: colors.text,
  },
  subheading: {
    ...typography.caption,
    color: colors.textMuted,
    textTransform: 'uppercase',
    marginTop: spacing.sm,
  },
  body: {
    ...typography.body,
    color: colors.text,
  },
  line: {
    ...typography.body,
    color: colors.textMuted,
  },
  error: {
    ...typography.body,
    color: colors.danger,
  },
  button: {
    marginTop: spacing.xs,
    backgroundColor: colors.lavender,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    paddingVertical: spacing.md,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    ...typography.heading,
    color: colors.textOnAccent,
  },
  caption: {
    ...typography.caption,
    color: colors.textMuted,
  },
});
