import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DieFace } from '@/components/dice/die-face';
import { DieKeypad } from '@/components/dice/die-keypad';
import { outcomeColor, tableStateLabel } from '@/components/dice/outcome-color';
import { RollRow, type AnalyzedRoll } from '@/components/dice/roll-row';
import { EmptyState } from '@/components/ui/empty-state';
import { RoundAction } from '@/components/ui/round-action';
import { SectionHeader } from '@/components/ui/section-header';
import { SurfaceCard } from '@/components/ui/surface-card';
import type { Face } from '@/domain/dice';
import type { Roll } from '@/domain/roll';
import { useSession, useSessionRolls } from '@/hooks/use-session';
import { useSessionAnalysis } from '@/hooks/use-session-analysis';
import { useActiveSession } from '@/providers/active-session-provider';
import { colors, radius, spacing } from '@/theme/tokens';

export default function RollScreen() {
  const router = useRouter();
  const { activeSessionId, reloadSessions } = useActiveSession();
  const session = useSession(activeSessionId);
  const rollState = useSessionRolls(activeSessionId);
  const analysis = useSessionAnalysis(session.data?.diceSet ?? null, rollState.rolls);

  // Left die waiting for its partner, and the roll being edited (if any).
  const [pendingLeft, setPendingLeft] = useState<Face | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const editing = analysis.rolls.find((roll) => roll.id === editingId) ?? null;
  const nextRoll = analysis.stats.rollCount + 1;

  const commit = async (left: Face, right: Face) => {
    const roll: Roll = { leftDie: left, rightDie: right };
    setBusy(true);
    try {
      if (editingId != null) await rollState.updateRoll(editingId, roll);
      else await rollState.addRoll(roll);
      if (process.env.EXPO_OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setPendingLeft(null);
      setEditingId(null);
      reloadSessions();
    } catch (err) {
      Alert.alert('Could not save roll', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  };

  const onDieSelect = (face: Face) => {
    if (pendingLeft == null) {
      setPendingLeft(face);
      return;
    }
    void commit(pendingLeft, face);
  };

  const undo = async () => {
    if (pendingLeft != null) {
      setPendingLeft(null);
      return;
    }
    if (editingId != null) {
      setEditingId(null);
      return;
    }
    try {
      const removed = await rollState.undoLastRoll();
      if (removed) reloadSessions();
    } catch (err) {
      Alert.alert('Could not undo', err instanceof Error ? err.message : 'Unknown error');
    }
  };

  const confirmDelete = (roll: AnalyzedRoll) => {
    Alert.alert('Delete roll?', `Roll ${roll.seq} (${roll.leftDie}-${roll.rightDie}) will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          rollState
            .deleteRoll(roll.id)
            .then(() => {
              setEditingId(null);
              reloadSessions();
            })
            .catch((err: unknown) =>
              Alert.alert('Could not delete', err instanceof Error ? err.message : 'Unknown error'),
            );
        },
      },
    ]);
  };

  const toggleEdit = (roll: AnalyzedRoll) => {
    setPendingLeft(null);
    setEditingId((current) => (current === roll.id ? null : roll.id));
  };

  if (activeSessionId == null && !session.loading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <EmptyState
          title="No session selected"
          message="Create a session, then start rolling."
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

  const diceSet = session.data?.diceSet;
  const loadError = session.error ?? rollState.error;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList<AnalyzedRoll>
        data={[...analysis.rolls].reverse()}
        keyExtractor={(item) => String(item.id)}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <View>
              <Text style={styles.title} numberOfLines={1}>
                {session.data?.name ?? 'Roll'}
              </Text>
              <Text style={styles.subtitle}>
                {diceSet
                  ? `Left ${diceSet.leftDie.top}/${diceSet.leftDie.front} · Right ${diceSet.rightDie.top}/${diceSet.rightDie.front}`
                  : 'Loading set…'}
              </Text>
            </View>

            {loadError ? (
              <Text style={styles.error}>{loadError.message}</Text>
            ) : null}

            <SurfaceCard style={styles.stage}>
              <View style={styles.stageDice}>
                <DieSlot label="Left" face={pendingLeft ?? editing?.leftDie ?? null} tone="lavender" />
                <View style={styles.total}>
                  <Text style={styles.totalLabel}>{editing ? `Editing ${editing.seq}` : `Roll ${nextRoll}`}</Text>
                  <Text style={[styles.totalValue, editing && { color: outcomeColor(editing.outcome) }]}>
                    {pendingLeft != null
                      ? '…'
                      : editing
                        ? String(editing.total)
                        : '—'}
                  </Text>
                  <Text style={styles.stateLabel}>
                    {tableStateLabel(editing ? editing.stateBefore : analysis.tableState)}
                  </Text>
                </View>
                <DieSlot label="Right" face={editing?.rightDie ?? null} tone="peach" />
              </View>
              <Text style={styles.stageHint}>
                {pendingLeft != null
                  ? 'Now tap the right die.'
                  : editing
                    ? 'Tap both dice to replace this roll.'
                    : 'Tap the left die, then the right die.'}
              </Text>
            </SurfaceCard>

            {editing ? (
              <View style={styles.editBar}>
                <Text style={styles.editText}>Editing roll {editing.seq}</Text>
                <Pressable
                  onPress={() => confirmDelete(editing)}
                  accessibilityRole="button"
                  accessibilityLabel="Delete roll"
                  style={styles.editAction}>
                  <Text style={[styles.editActionText, { color: colors.danger }]}>Delete</Text>
                </Pressable>
                <Pressable
                  onPress={() => setEditingId(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Done editing"
                  style={styles.editAction}>
                  <Text style={styles.editActionText}>Done</Text>
                </Pressable>
              </View>
            ) : null}

            <DieKeypad
              onSelect={onDieSelect}
              highlighted={pendingLeft}
              disabled={busy || !diceSet}
            />

            <View style={styles.controls}>
              <RoundAction
                label={pendingLeft != null || editingId != null ? 'Cancel' : 'Undo'}
                tone="neutral"
                icon={<SymbolView name="arrow.uturn.backward" tintColor={colors.text} size={22} />}
                onPress={undo}
                disabled={busy || (pendingLeft == null && editingId == null && analysis.rolls.length === 0)}
              />
            </View>

            <SectionHeader
              title="Recent rolls"
              trailing={<Text style={styles.count}>{analysis.rolls.length}</Text>}
            />
          </View>
        }
        ListEmptyComponent={
          rollState.loading ? undefined : (
            <EmptyState title="No rolls yet" message="Each roll you enter appears here, newest first." />
          )
        }
        renderItem={({ item }) => (
          <View style={styles.rowWrapper}>
            <RollRow roll={item} selected={item.id === editingId} onPress={() => toggleEdit(item)} />
          </View>
        )}
      />
    </SafeAreaView>
  );
}

function DieSlot({ label, face, tone }: { label: string; face: Face | null; tone: 'lavender' | 'peach' }) {
  return (
    <View style={styles.slot}>
      <DieFace face={face} size={76} tone={face ? tone : 'dark'} accessibilityLabel={`${label} die ${face ?? 'not set'}`} />
      <Text style={styles.slotLabel}>{label}</Text>
    </View>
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
  header: {
    gap: spacing.lg,
    paddingTop: spacing.md,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 14,
    marginTop: 2,
  },
  error: {
    color: colors.danger,
    fontSize: 14,
  },
  stage: {
    gap: spacing.md,
    alignItems: 'center',
  },
  stageDice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    width: '100%',
  },
  slot: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  slotLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '500',
  },
  total: {
    alignItems: 'center',
    gap: 2,
  },
  totalLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '500',
  },
  totalValue: {
    color: colors.text,
    fontSize: 40,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  stateLabel: {
    color: colors.lavender,
    fontSize: 13,
    fontWeight: '600',
  },
  stageHint: {
    color: colors.textMuted,
    fontSize: 14,
  },
  editBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.surfaceRaised,
  },
  editText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  editAction: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  editActionText: {
    color: colors.lavender,
    fontSize: 15,
    fontWeight: '600',
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  count: {
    color: colors.textMuted,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  rowWrapper: {
    paddingBottom: spacing.sm,
  },
});
