import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BankrollChart } from '@/components/betting/bankroll-chart';
import { bankrollLabel } from '@/components/betting/bankroll-label';
import { ResultSummary } from '@/components/betting/result-summary';
import { SetupForm } from '@/components/betting/setup-form';
import { EmptyState } from '@/components/ui/empty-state';
import { RoundAction } from '@/components/ui/round-action';
import { SectionHeader } from '@/components/ui/section-header';
import { runBankroll } from '@/domain/bets/bankroll';
import { findStrategy } from '@/domain/bets/catalog';
import { useBettingSetup } from '@/hooks/use-betting-setup';
import { useSession, useSessionRolls } from '@/hooks/use-session';
import { useSessionAnalysis } from '@/hooks/use-session-analysis';
import { useActiveSession } from '@/providers/active-session-provider';
import { colors, spacing } from '@/theme/tokens';

export default function BettingScreen() {
  const router = useRouter();
  const { activeSessionId } = useActiveSession();
  const session = useSession(activeSessionId);
  const rollState = useSessionRolls(activeSessionId);
  const { rolls } = useSessionAnalysis(session.data?.diceSet ?? null, rollState.rolls);
  const betting = useBettingSetup(activeSessionId);

  const totals = useMemo(() => rolls.map((roll) => roll.total), [rolls]);
  const setup = betting.setup;
  const strategy = setup ? findStrategy(setup.strategyId) : undefined;
  const run = useMemo(
    () =>
      setup && strategy
        ? runBankroll(strategy, totals, { bankroll: setup.bankroll, tableMinimum: setup.tableMinimum })
        : null,
    [setup, strategy, totals],
  );

  if (activeSessionId == null && !session.loading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <EmptyState
          title="No session selected"
          message="Betting runs on a session's rolls. Start a session first."
          action={
            <RoundAction
              label="New session"
              tone="lavender"
              icon={<SymbolView name="plus" tintColor={colors.textOnAccent} size={24} />}
              onPress={() => router.push('/new-session')}
            />
          }
        />
      </SafeAreaView>
    );
  }

  const error = session.error ?? rollState.error ?? betting.error;
  if (error) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <EmptyState title="Couldn't load betting" message={error.message} />
      </SafeAreaView>
    );
  }

  if (!setup || !run || !strategy) {
    return <SafeAreaView style={styles.screen} edges={['top']} />;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <Text style={styles.title}>Betting</Text>
        <Text style={styles.subtitle}>{session.data?.name ?? ''}</Text>

        <SectionHeader title="Setup" />
        <SetupForm
          key={`${activeSessionId}:${setup.tableMinimum}:${setup.bankroll}:${setup.strategyId}`}
          setup={setup}
          onSave={betting.save}
        />

        <SectionHeader title="Where the bankroll ends" />
        {totals.length === 0 ? (
          <Text style={styles.note}>No rolls yet. Roll some dice on the Roll tab to see where the bankroll ends.</Text>
        ) : (
          <View style={styles.result}>
            {run.warning ? <Text style={styles.warning}>{run.warning}</Text> : null}
            <ResultSummary run={run} />
            <BankrollChart series={run.series} label={bankrollLabel(run, strategy.name)} />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  title: { color: colors.text, fontSize: 34, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 15 },
  note: { color: colors.textMuted, fontSize: 15 },
  warning: { color: colors.peach, fontSize: 14 },
  result: { gap: spacing.md },
});
