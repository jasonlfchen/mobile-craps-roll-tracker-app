import { StyleSheet, Text, View } from 'react-native';

import { StatTile } from '@/components/ui/stat-tile';
import type { BankrollRun } from '@/domain/bets/bankroll';
import { colors, radius, spacing } from '@/theme/tokens';

import { formatDollars, formatSignedDollars } from './money';

/** The bust message. When the last roll cost more than the bankroll had left, it says by how much. */
export function bustMessage(run: BankrollRun): string | null {
  if (!run.busted || run.bustRoll == null) return null;
  const overshoot = -(run.net + run.startingBankroll);
  const extra = overshoot > 0 ? ` That roll cost ${formatDollars(overshoot)} more than was left.` : '';
  return `Busted on roll ${run.bustRoll}. Play stopped there.${extra}`;
}

/** Where the bankroll ended, and the figures behind it. */
export function ResultSummary({ run }: { run: BankrollRun }) {
  const endAccent =
    run.endingBankroll > run.startingBankroll
      ? colors.success
      : run.endingBankroll < run.startingBankroll
        ? colors.danger
        : colors.text;
  const netAccent = run.net > 0 ? colors.success : run.net < 0 ? colors.danger : colors.text;
  const bust = bustMessage(run);

  return (
    <View style={styles.wrap}>
      {bust ? (
        <View style={styles.bust} accessibilityRole="alert">
          <Text style={styles.bustText}>{bust}</Text>
        </View>
      ) : null}
      <View style={styles.grid}>
        <StatTile label="Ending bankroll" value={formatDollars(run.endingBankroll)} accent={endAccent} />
        <StatTile label="Net" value={formatSignedDollars(run.net)} accent={netAccent} />
        <StatTile label="Lowest point" value={formatDollars(run.lowPoint)} />
        <StatTile label="Rolls bet" value={`${run.rollsPlayed} of ${run.rollCount}`} />
        <StatTile label="Total wagered" value={formatDollars(run.wagered)} />
      </View>
      <Text style={styles.assumptions}>
        Starts at a come-out roll. Payouts round down to whole dollars. A bet still open after the last roll is not
        counted. This replays the rolls you recorded; it does not predict future rolls.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  bust: { backgroundColor: colors.surfaceRaised, borderRadius: radius.sm, padding: spacing.md },
  bustText: { color: colors.danger, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  assumptions: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
});
