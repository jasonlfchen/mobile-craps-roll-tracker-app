import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RingChart } from '@/components/stats/ring-chart';
import { Sparkline } from '@/components/stats/sparkline';
import { EmptyState } from '@/components/ui/empty-state';
import { RoundAction } from '@/components/ui/round-action';
import { SectionHeader } from '@/components/ui/section-header';
import { StatTile } from '@/components/ui/stat-tile';
import { SurfaceCard } from '@/components/ui/surface-card';
import { BLOCK_SIZE } from '@/domain/stats';
import { useSession, useSessionRolls } from '@/hooks/use-session';
import { useSessionAnalysis } from '@/hooks/use-session-analysis';
import { useActiveSession } from '@/providers/active-session-provider';
import { colors, spacing } from '@/theme/tokens';

export default function StatsScreen() {
  const router = useRouter();
  const { activeSessionId } = useActiveSession();
  const session = useSession(activeSessionId);
  const rollState = useSessionRolls(activeSessionId);
  const { stats, srrSeries } = useSessionAnalysis(session.data?.diceSet ?? null, rollState.rolls);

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

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <Text style={styles.title}>Stats</Text>
        <Text style={styles.subtitle}>{session.data?.name ?? ''}</Text>

        <View style={styles.tiles}>
          <StatTile label="Roll count" value={String(stats.rollCount)} />
          <StatTile label="SRR" value={stats.srr == null ? '—' : stats.srr.toFixed(2)} unit="rolls per 7" />
          <StatTile label="BSR" value={stats.bsr == null ? '—' : stats.bsr.toFixed(2)} unit="box per 7" />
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
            <Sparkline values={srrSeries} width={320} height={96} />
          ) : (
            <Text style={styles.empty}>SRR appears after the first seven.</Text>
          )}
        </SurfaceCard>

        <Text style={styles.footnote}>
          SRR is rolls ÷ sevens. BSR is box-number rolls (4, 5, 6, 8, 9, 10) ÷ sevens. Both match the BoneTracker sheet.
        </Text>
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
  empty: {
    color: colors.textMuted,
    fontSize: 15,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
  footnote: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: spacing.xl,
  },
});
