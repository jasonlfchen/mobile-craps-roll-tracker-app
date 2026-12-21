import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BetGroupsTable, HardWayNumbersTable } from '@/components/stats/bet-tables';
import { DiceInfluenceSection } from '@/components/stats/dice-influence';
import { INFLUENCE_SIGNAL_P, POSSIBLE_INFLUENCE_P } from '@/domain/dice-influence';
import { NumberDistribution } from '@/components/stats/number-distribution';
import { probableStatusColor } from '@/components/stats/probable-colors';
import { RunningSrrChart } from '@/components/stats/running-srr-chart';
import { EmptyState } from '@/components/ui/empty-state';
import { InfoButton } from '@/components/ui/info-button';
import { RoundAction } from '@/components/ui/round-action';
import { SectionHeader } from '@/components/ui/section-header';
import { StatTile } from '@/components/ui/stat-tile';
import { SurfaceCard } from '@/components/ui/surface-card';
import {
  compareToProbable,
  PROBABLE_BSR,
  PROBABLE_SRR,
} from '@/domain/stats';
import { useSession, useSessionRolls } from '@/hooks/use-session';
import { useCollapsedSections } from '@/hooks/use-collapsed-sections';
import { useSessionAnalysis } from '@/hooks/use-session-analysis';
import { useActiveSession } from '@/providers/active-session-provider';
import { colors, spacing } from '@/theme/tokens';

export default function StatsScreen() {
  const router = useRouter();
  const { activeSessionId } = useActiveSession();
  const session = useSession(activeSessionId);
  const rollState = useSessionRolls(activeSessionId);
  const { stats, srrSeries, numberStats, groupStats, hardWayStats, diceInfluence } = useSessionAnalysis(
    session.data?.diceSet ?? null,
    rollState.rolls,
  );
  const { isCollapsed, toggle } = useCollapsedSections();

  if (activeSessionId == null && !session.loading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <EmptyState
          title="No session selected"
          message="Stats appear once you have a session with rolls."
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
        <EmptyState title="Couldn't load stats" message={error.message} />
      </SafeAreaView>
    );
  }

  const hasSevens = stats.sevenCount > 0;
  const srrColor = probableStatusColor(compareToProbable(stats.srr, PROBABLE_SRR, stats.rollCount));
  const bsrColor = probableStatusColor(compareToProbable(stats.bsr, PROBABLE_BSR, stats.rollCount));

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <Text style={styles.title}>Stats</Text>
        <Text style={styles.subtitle}>{session.data?.name ?? ''}</Text>

        <SectionHeader title="Summary" onToggle={() => toggle('summary')} collapsed={isCollapsed('summary')} />
        {!isCollapsed('summary') && (
          <View style={styles.tiles}>
            <StatTile label="Roll count" value={String(stats.rollCount)} />
            <StatTile
              label="SRR"
              value={stats.srr == null ? '—' : stats.srr.toFixed(2)}
              unit="rolls per 7"
              info="SRR is rolls ÷ sevens."
              accent={srrColor}
              footer={<Text style={styles.probable}>Probable {PROBABLE_SRR.toFixed(2)}</Text>}
            />
            <StatTile
              label="BSR"
              value={stats.bsr == null ? '—' : stats.bsr.toFixed(2)}
              unit="box per 7"
              accent={bsrColor}
              footer={<Text style={styles.probable}>Probable {PROBABLE_BSR.toFixed(2)}</Text>}
              info="BSR is box-number rolls (4, 5, 6, 8, 9, 10) ÷ sevens."
            />
          </View>
        )}

        <SectionHeader
          title="Running SRR"
          onToggle={() => toggle('running-srr')}
          collapsed={isCollapsed('running-srr')}
        />
        {!isCollapsed('running-srr') && (
          <SurfaceCard>
            {hasSevens ? (
              <>
                <Text style={styles.caption}>Rolls per seven, by roll number</Text>
                <RunningSrrChart values={srrSeries} />
              </>
            ) : (
              <Text style={styles.empty}>SRR appears after the first seven.</Text>
            )}
          </SurfaceCard>
        )}

        <SectionHeader
          title="Number distribution"
          onToggle={() => toggle('number-distribution')}
          collapsed={isCollapsed('number-distribution')}
          trailing={
            <InfoButton
              label="Number distribution"
              info="Probable = rolls × ways ÷ 36. Range = probable ± 2 standard deviations. ▲ above, ▼ below the range."
            />
          }
        />
        {!isCollapsed('number-distribution') && (
          <NumberDistribution stats={numberStats} rollCount={stats.rollCount} />
        )}

        <SectionHeader
          title="Bet Groups"
          onToggle={() => toggle('box-numbers')}
          collapsed={isCollapsed('box-numbers')}
          trailing={
            <InfoButton
              label="Bet Groups"
              info="Each group is a set of totals: Across 4, 5, 6, 8, 9, 10; Inside 5, 6, 8, 9; Outside 4, 5, 9, 10; Field 2, 3, 4, 9, 10, 11, 12; Horn 2, 3, 11, 12; World 2, 3, 7, 11, 12. % Rolls is the share of rolls in the group. Expected is the share of the 36 dice combinations. % Diff is % Rolls minus Expected. GSR is the group count ÷ sevens."
            />
          }
        />
        {!isCollapsed('box-numbers') && <BetGroupsTable stats={groupStats} />}

        <SectionHeader
          title="Hard Way Numbers"
          onToggle={() => toggle('hard-way-numbers')}
          collapsed={isCollapsed('hard-way-numbers')}
          trailing={
            <InfoButton
              label="Hard Way Numbers"
              info="A hard way is a double: both dice show the same number. Each one is 1 of the 36 dice combinations, so the expected share is 2.78%."
            />
          }
        />
        {!isCollapsed('hard-way-numbers') && <HardWayNumbersTable stats={hardWayStats} />}

        <SectionHeader
          title="Dice Influence"
          onToggle={() => toggle('dice-influence')}
          collapsed={isCollapsed('dice-influence')}
          trailing={
            <InfoButton
              label="Dice Influence"
              info={`Chi-squared test on the 21 face pairs, dice 1 and dice 2 treated alike. Influence signal below p ${INFLUENCE_SIGNAL_P}, possible influence below p ${POSSIBLE_INFLUENCE_P}. It shows whether the faces are spread evenly, not what caused it.`}
            />
          }
        />
        {!isCollapsed('dice-influence') && <DiceInfluenceSection result={diceInfluence} />}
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
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  probable: {
    color: colors.textMuted,
    fontSize: 13,
  },
  caption: {
    color: colors.textMuted,
    fontSize: 13,
    marginBottom: spacing.sm,
  },
  empty: {
    color: colors.textMuted,
    fontSize: 15,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
});
