import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { betweenSevensLines } from './edge-format';
import { EdgeFinderCard } from './edge-finder-card';
import { RecapCard } from './recap-card';
import { EmptyState } from '@/components/ui/empty-state';
import { RoundAction } from '@/components/ui/round-action';
import type { SimRoll } from '@/domain/bets/simulate';
import { describeReport } from '@/domain/coach/describe';
import { EDGE_TABLE_MINIMUM } from '@/domain/coach/edge/config';
import { buildEdgeTable } from '@/domain/coach/edge/edge-table';
import { buildIdeasPayload } from '@/domain/coach/edge/ideas-payload';
import { betweenSevens } from '@/domain/coach/edge/patterns';
import { buildPressVariants } from '@/domain/coach/edge/press-variants';
import { findNotableRolls } from '@/domain/coach/findings';
import { formatPayload, toPayload } from '@/domain/coach/prompt';
import { useCoachRecap } from '@/hooks/use-coach-recap';
import { useSession, useSessionRolls } from '@/hooks/use-session';
import { useStrategyIdeas } from '@/hooks/use-strategy-ideas';
import { useSessionAnalysis } from '@/hooks/use-session-analysis';
import { useActiveSession } from '@/providers/active-session-provider';
import { colors, spacing } from '@/theme/tokens';

export default function DiceCoachScreen() {
  const router = useRouter();
  const { activeSessionId } = useActiveSession();
  const session = useSession(activeSessionId);
  const rollState = useSessionRolls(activeSessionId);
  const { rolls } = useSessionAnalysis(session.data?.diceSet ?? null, rollState.rolls);
  const { state, request, reset } = useCoachRecap();

  const ideas = useStrategyIdeas();

  const report = useMemo(() => findNotableRolls(rolls), [rolls]);

  // Dice faces are kept, so exact-pair hops can be tested. Nothing here leaves the device.
  const simRolls = useMemo(
    () =>
      rolls.map((r): SimRoll => ({
        total: r.leftDie + r.rightDie,
        faces: [r.leftDie, r.rightDie],
        double: r.leftDie === r.rightDie,
      })),
    [rolls],
  );
  const edgeTable = useMemo(() => buildEdgeTable(simRolls, { tableMinimum: EDGE_TABLE_MINIMUM }), [simRolls]);
  const pressReport = useMemo(() => buildPressVariants(simRolls, EDGE_TABLE_MINIMUM), [simRolls]);
  const patternLines = useMemo(
    () => betweenSevensLines(betweenSevens(simRolls.map((r) => ({ total: r.total, double: r.double === true })))),
    [simRolls],
  );

  // A recap describes one set of findings. Changing the session or the findings clears it.
  const payloadText = useMemo(() => formatPayload(toPayload(report)), [report]);
  useEffect(() => {
    reset();
  }, [activeSessionId, payloadText, reset]);

  // Ideas were tested on one log. A new roll or another session clears them.
  const resetIdeas = ideas.reset;
  useEffect(() => {
    resetIdeas();
  }, [activeSessionId, simRolls, resetIdeas]);

  if (activeSessionId == null && !session.loading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <EmptyState
          title="No session selected"
          message="The recap appears once you have a session with rolls."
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

  const error = session.error ?? rollState.error;
  if (error) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <EmptyState title="Couldn't load the recap" message={error.message} />
      </SafeAreaView>
    );
  }

  const { summary, lines } = describeReport(report);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {/* Keyed by session so a new session starts at the top. Kept scrolled down from a long session, a
          short one sat above the visible area and looked blank. */}
      <ScrollView
        key={activeSessionId}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}>
        <Text style={styles.title}>Dice Coach</Text>
        <Text style={styles.subtitle}>{session.data?.name ?? ''}</Text>

        <RecapCard
          summary={summary}
          lines={lines}
          state={state}
          canRequest={report.status === 'ok'}
          onRequest={() => request(toPayload(report))}
        />

        <EdgeFinderCard
          table={edgeTable}
          patternLines={patternLines}
          press={pressReport}
          tableMinimum={EDGE_TABLE_MINIMUM}
          state={ideas.state}
          onRequest={() => {
            if (edgeTable.status !== 'ok') return;
            const firstHalf = simRolls.slice(0, edgeTable.splitAt);
            ideas.request({
              payload: buildIdeasPayload(firstHalf, edgeTable, EDGE_TABLE_MINIMUM, pressReport),
              rolls: simRolls,
              table: edgeTable,
              tableMinimum: EDGE_TABLE_MINIMUM,
            });
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: 34,
    fontWeight: '700',
    marginTop: spacing.md,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
    marginTop: 2,
  },
});
