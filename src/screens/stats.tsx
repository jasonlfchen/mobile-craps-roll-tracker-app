import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NumberDistribution } from '@/components/stats/number-distribution';
import { RingChart } from '@/components/stats/ring-chart';
import { Sparkline } from '@/components/stats/sparkline';
import { EmptyState } from '@/components/ui/empty-state';
import { InfoButton } from '@/components/ui/info-button';
import { RoundAction } from '@/components/ui/round-action';
import { SectionHeader } from '@/components/ui/section-header';
import { StatTile } from '@/components/ui/stat-tile';
import { SurfaceCard } from '@/components/ui/surface-card';
import {
  BLOCK_SIZE,
  compareToProbable,
  PROBABLE_BSR,
  PROBABLE_SRR,
  type ProbableStatus,
} from '@/domain/stats';
import { useSession, useSessionRolls } from '@/hooks/use-session';
import { useSessionAnalysis } from '@/hooks/use-session-analysis';
import { useActiveSession } from '@/providers/active-session-provider';
import { colors, spacing } from '@/theme/tokens';

export default function StatsScreen() {
  const router = useRouter();
  const { activeSessionId } = useActiveSession();
  const session = useSession(activeSessionId);
  const rollState = useSessionRolls(activeSessionId);
  const { stats, srrSeries, numberStats } = useSessionAnalysis(session.data?.diceSet ?? null, rollState.rolls);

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

  const blockProgress = (stats.rollCount % BLOCK_SIZE) / BLOCK_SIZE;
  const blockEnd = stats.rollCount + stats.rollsToNextBlock;
  const hasSevens = stats.sevenCount > 0;
  const srrColor = statusColor(compareToProbable(stats.srr, PROBABLE_SRR, stats.rollCount));
  const bsrColor = statusColor(compareToProbable(stats.bsr, PROBABLE_BSR, stats.rollCount));

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <Text style={styles.title}>Stats</Text>
        <Text style={styles.subtitle}>{session.data?.name ?? ''}</Text>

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

        <SectionHeader title="36-roll block" />
        <SurfaceCard style={styles.blockCard}>
          <RingChart
            progress={blockProgress}
            size={112}
            strokeWidth={10}
            color={colors.peach}
            centerLabel={String(stats.rollsToNextBlock)}
            centerCaption="to go"
          />
          <View style={styles.blockText}>
            <Text style={styles.blockTitle}>{stats.rollCount % BLOCK_SIZE} of {BLOCK_SIZE} rolled</Text>
            <Text style={styles.blockBody}>The current block ends at roll {blockEnd}.</Text>
          </View>
        </SurfaceCard>

        <SectionHeader title="Running SRR" />
        <SurfaceCard>
          {hasSevens ? (
            <Sparkline values={srrSeries} height={96} />
          ) : (
            <Text style={styles.empty}>SRR appears after the first seven.</Text>
          )}
        </SurfaceCard>

        <SectionHeader
          title="Number distribution"
          trailing={
            <InfoButton
              label="Number distribution"
              info="Probable = rolls × ways ÷ 36. Range = probable ± 2 standard deviations. ▲ above, ▼ below the range."
            />
          }
        />
        <NumberDistribution stats={numberStats} rollCount={stats.rollCount} />
      </ScrollView>
    </SafeAreaView>
  );
}

/** Red below the probable, green above it, and the normal text color when on par. */
function statusColor(status: ProbableStatus): string {
  switch (status) {
    case 'below':
      return colors.danger;
    case 'above':
      return colors.success;
    case 'on-par':
      return colors.text;
  }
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
  blockCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  blockText: {
    flex: 1,
    gap: spacing.xs,
  },
  blockTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
  },
  blockBody: {
    color: colors.textMuted,
    fontSize: 14,
  },
  probable: {
    color: colors.textMuted,
    fontSize: 13,
  },
  empty: {
    color: colors.textMuted,
    fontSize: 15,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
});
