import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/ui/empty-state';
import { useDoubleTap } from '@/hooks/use-double-tap';
import { RoundAction } from '@/components/ui/round-action';
import { SectionHeader } from '@/components/ui/section-header';
import { SurfaceCard } from '@/components/ui/surface-card';
import { notifyDbChanged } from '@/db/change-events';
import { deleteSession, type SessionSummary } from '@/db/sessions-repo';
import { useSession, useSessionRolls } from '@/hooks/use-session';
import { useSessionAnalysis } from '@/hooks/use-session-analysis';
import { deleteSessionMessage } from '@/domain/session-delete';
import {
  compareToProbable,
  PROBABLE_BSR,
  PROBABLE_SRR,
  type ProbableStatus,
} from '@/domain/stats';
import { useActiveSession } from '@/providers/active-session-provider';
import { colors, radius, spacing } from '@/theme/tokens';

export default function SessionsScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { sessions, sessionsLoading, sessionsError, reloadSessions, activeSessionId, selectSession } =
    useActiveSession();

  // Refresh the list whenever this tab regains focus (e.g. after creating a session or rolling).
  useFocusEffect(
    useCallback(() => {
      reloadSessions();
    }, [reloadSessions]),
  );

  /** A single tap selects the session, and the hero card above updates to show it. */
  const previewSession = (id: number) => {
    selectSession(id);
  };

  /** Selecting and then opening the Roll screen. Used by a double tap and by the VoiceOver/TalkBack action. */
  const openSession = (id: number) => {
    selectSession(id);
    router.navigate('/roll');
  };

  const handleTap = useDoubleTap(previewSession, openSession);

  const confirmDelete = (session: SessionSummary) => {
    Alert.alert('Delete session?', deleteSessionMessage(session.name, session.rollCount), [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteSession(db, session.id)
            .then(() => {
              notifyDbChanged();
              reloadSessions();
            })
            .catch((err: unknown) =>
              Alert.alert('Could not delete', err instanceof Error ? err.message : 'Unknown error'),
            );
        },
      },
    ]);
  };

  const header = (
    <View>
      <Text style={styles.screenTitle}>Sessions</Text>
      <ActiveSessionHero sessionId={activeSessionId} />
      <View style={styles.actions}>
        <RoundAction
          label="New"
          tone="lavender"
          icon={<SymbolView name="plus" tintColor={colors.textOnAccent} size={24} />}
          onPress={() => router.push('/new-session')}
        />
        <RoundAction
          label="Roll"
          tone="peach"
          icon={<SymbolView name="die.face.5.fill" tintColor={colors.textOnAccent} size={26} />}
          disabled={activeSessionId == null}
          onPress={() => router.navigate('/roll')}
        />
        <RoundAction
          label="Stats"
          tone="sky"
          icon={<SymbolView name="chart.bar.fill" tintColor={colors.textOnAccent} size={24} />}
          disabled={activeSessionId == null}
          onPress={() => router.navigate('/stats')}
        />
      </View>
      <SectionHeader title="All sessions" />
      <Text style={styles.hint}>Tap to preview · double-tap to roll</Text>
    </View>
  );

  if (sessionsError) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <EmptyState title="Couldn't load sessions" message={sessionsError.message} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList<SessionSummary>
        data={sessions ?? []}
        keyExtractor={(item) => String(item.id)}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        ListEmptyComponent={
          sessionsLoading ? undefined : (
            <EmptyState
              title="No sessions yet"
              message="Start a session to set your dice set and log rolls."
            />
          )
        }
        renderItem={({ item }) => (
          <SwipeableSessionRow
            session={item}
            active={item.id === activeSessionId}
            onPress={() => handleTap(item.id)}
            onOpen={() => openSession(item.id)}
            onDelete={() => confirmDelete(item)}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
    </SafeAreaView>
  );
}

function ActiveSessionHero({ sessionId }: { sessionId: number | null }) {
  const session = useSession(sessionId);
  const rolls = useSessionRolls(sessionId);
  const analysis = useSessionAnalysis(session.data?.diceSet ?? null, rolls.rolls);

  if (sessionId == null) {
    return (
      <SurfaceCard style={styles.hero}>
        <Text style={styles.heroCaptionEmpty}>No active session</Text>
        <Text style={styles.heroTitle}>Create one to begin rolling</Text>
      </SurfaceCard>
    );
  }

  const { stats } = analysis;
  return (
    <SurfaceCard style={[styles.hero, styles.heroLavender]}>
      <Text style={styles.heroCaption} numberOfLines={1}>
        {session.data?.name ?? 'Active session'}
      </Text>
      <Text style={styles.heroNumber}>{stats.rollCount}</Text>
      <Text style={styles.heroCaption}>rolls</Text>
      <View style={styles.heroRow}>
        <HeroMetric
          label="SRR"
          value={format(stats.srr)}
          color={heroStatusColor(compareToProbable(stats.srr, PROBABLE_SRR, stats.rollCount))}
        />
        <HeroMetric
          label="BSR"
          value={format(stats.bsr)}
          color={heroStatusColor(compareToProbable(stats.bsr, PROBABLE_BSR, stats.rollCount))}
        />
        <HeroMetric label="Sevens" value={String(stats.sevenCount)} />
      </View>
    </SurfaceCard>
  );
}

/** Dark red below the probable, dark green above it, and the normal navy text when on par. */
function heroStatusColor(status: ProbableStatus): string {
  switch (status) {
    case 'below':
      return colors.dangerDeep;
    case 'above':
      return colors.successDeep;
    case 'on-par':
      return colors.textOnAccent;
  }
}

function HeroMetric({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.heroMetric}>
      <Text style={[styles.heroMetricValue, color ? { color } : null]}>{value}</Text>
      <Text style={styles.heroCaption}>{label}</Text>
    </View>
  );
}

/** Swipe a session left to reveal Delete. The confirmation alert runs from `onDelete`. */
function SwipeableSessionRow({
  session,
  active,
  onPress,
  onOpen,
  onDelete,
}: {
  session: SessionSummary;
  active: boolean;
  onPress: () => void;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const swipeRef = useRef<SwipeableMethods>(null);
  return (
    <Swipeable
      ref={swipeRef}
      overshootRight={false}
      rightThreshold={40}
      renderRightActions={(progress) => (
        <DeleteAction
          progress={progress}
          sessionName={session.name}
          onPress={() => {
            swipeRef.current?.close();
            onDelete();
          }}
        />
      )}>
      <SessionRow session={session} active={active} onPress={onPress} onOpen={onOpen} />
    </Swipeable>
  );
}

/**
 * The Delete button sits behind the row. It is fully transparent while the row is closed, so
 * it only shows once the user starts swiping, even briefly during a tap.
 */
function DeleteAction({
  progress,
  sessionName,
  onPress,
}: {
  progress: SharedValue<number>;
  sessionName: string;
  onPress: () => void;
}) {
  const visibility = useAnimatedStyle(() => ({ opacity: progress.value === 0 ? 0 : 1 }));
  return (
    <Animated.View style={visibility}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${sessionName}`}
        style={({ pressed }) => [styles.deleteAction, pressed && styles.pressed]}
        onPress={onPress}>
        <SymbolView
          name={{ ios: 'trash', android: 'delete', web: 'delete' }}
          tintColor={colors.text}
          size={22}
        />
        <Text style={styles.deleteLabel}>Delete</Text>
      </Pressable>
    </Animated.View>
  );
}

function SessionRow({
  session,
  active,
  onPress,
  onOpen,
}: {
  session: SessionSummary;
  active: boolean;
  onPress: () => void;
  onOpen: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${session.name}, ${session.rollCount} rolls`}
      accessibilityHint="Selects the session. Double tap quickly to open the roll screen."
      accessibilityState={{ selected: active }}
      // A double tap is the screen-reader activation gesture, so this action gives those users the roll screen too.
      accessibilityActions={[{ name: 'open', label: 'Open roll screen' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'open') onOpen();
      }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, active && styles.rowActive, pressed && styles.rowPressed]}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {session.name}
        </Text>
        <Text style={styles.rowMeta}>
          {new Date(session.updatedAt).toLocaleDateString()} · {session.rollCount} rolls
        </Text>
      </View>
      <SymbolView name="chevron.right" tintColor={colors.textMuted} size={14} />
    </Pressable>
  );
}

function format(value: number | null): string {
  return value == null ? '—' : value.toFixed(2);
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
  screenTitle: {
    color: colors.text,
    fontSize: 34,
    fontWeight: '700',
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  hero: {
    padding: spacing.xl,
    gap: spacing.xs,
  },
  heroLavender: {
    backgroundColor: colors.lavender,
  },
  heroCaption: {
    color: colors.textOnAccent,
    opacity: 0.7,
    fontSize: 14,
    fontWeight: '500',
  },
  heroCaptionEmpty: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '500',
  },
  heroTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '700',
  },
  heroNumber: {
    color: colors.textOnAccent,
    fontSize: 48,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  heroRow: {
    flexDirection: 'row',
    marginTop: spacing.lg,
    gap: spacing.lg,
  },
  heroMetric: {
    flex: 1,
    gap: 2,
  },
  heroMetricValue: {
    color: colors.textOnAccent,
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: spacing.xl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
  },
  rowActive: {
    borderWidth: 1.5,
    borderColor: colors.lavender,
  },
  // Opaque highlight while pressed. Fading the row would let the Delete button behind it show through.
  rowPressed: {
    backgroundColor: colors.surfaceRaised,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
  },
  rowMeta: {
    color: colors.textMuted,
    fontSize: 13,
  },
  separator: {
    height: spacing.sm,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 13,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  deleteAction: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    marginLeft: spacing.sm,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.danger,
  },
  deleteLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.75,
  },
});
