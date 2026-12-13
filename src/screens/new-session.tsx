import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { DiceSetPicker, type OrientationDraft } from '@/components/dice/dice-set-picker';
import { CUSTOM_PRESET, PresetPicker } from '@/components/dice/preset-picker';
import { notifyDbChanged } from '@/db/change-events';
import { createSession } from '@/db/sessions-repo';
import { findPreset } from '@/domain/dice-presets';
import { validateOrientation, type DiceSet } from '@/domain/dice-set';
import { useActiveSession } from '@/providers/active-session-provider';
import { colors, radius, spacing } from '@/theme/tokens';

const EMPTY_DRAFT: OrientationDraft = { top: null, front: null };

/** A draft is complete when both faces are chosen and form a valid die orientation. */
function toOrientation(draft: OrientationDraft) {
  if (draft.top == null || draft.front == null) return null;
  return validateOrientation(draft.top, draft.front) == null ? { top: draft.top, front: draft.front } : null;
}

export default function NewSessionScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { selectSession, reloadSessions } = useActiveSession();

  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [left, setLeft] = useState<OrientationDraft>(EMPTY_DRAFT);
  const [right, setRight] = useState<OrientationDraft>(EMPTY_DRAFT);
  const [presetId, setPresetId] = useState(CUSTOM_PRESET);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leftDie = toOrientation(left);
  const rightDie = toOrientation(right);
  const canSave = name.trim().length > 0 && leftDie != null && rightDie != null && !saving;

  /** Choosing a preset fills both dice. "Custom" leaves the dice as they are. */
  const choosePreset = (id: string) => {
    setPresetId(id);
    const preset = findPreset(id);
    if (!preset) return;
    setLeft({ top: preset.diceSet.leftDie.top, front: preset.diceSet.leftDie.front });
    setRight({ top: preset.diceSet.rightDie.top, front: preset.diceSet.rightDie.front });
  };

  /** Setting a die by hand means the dropdown no longer describes the dice, so it reverts to Custom. */
  const changeLeft = (next: OrientationDraft) => {
    setLeft(next);
    setPresetId(CUSTOM_PRESET);
  };
  const changeRight = (next: OrientationDraft) => {
    setRight(next);
    setPresetId(CUSTOM_PRESET);
  };

  const save = async () => {
    if (!leftDie || !rightDie) return;
    const diceSet: DiceSet = { leftDie, rightDie };
    setSaving(true);
    setError(null);
    try {
      const id = await createSession(db, { name, notes, diceSet });
      notifyDbChanged();
      selectSession(id);
      reloadSessions();
      router.dismiss();
      router.navigate('/roll');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the session.');
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}>
      <Field label="Session name">
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="e.g. Table 4, Friday"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          maxLength={60}
          returnKeyType="next"
          accessibilityLabel="Session name"
        />
      </Field>

      <Field label="Notes">
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Optional"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, styles.notes]}
          multiline
          maxLength={500}
          accessibilityLabel="Session notes"
        />
      </Field>

      <Field label="Presets">
        <PresetPicker value={presetId} onChange={choosePreset} />
      </Field>

      <DiceSetPicker label="Left die" value={left} onChange={changeLeft} tone="lavender" />
      <DiceSetPicker label="Right die" value={right} onChange={changeRight} tone="peach" />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave }}
        disabled={!canSave}
        onPress={save}
        style={({ pressed }) => [styles.primary, !canSave && styles.disabled, pressed && canSave && styles.pressed]}>
        <Text style={styles.primaryText}>{saving ? 'Saving…' : 'Start session'}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  field: {
    gap: spacing.sm,
  },
  label: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '500',
  },
  input: {
    color: colors.text,
    fontSize: 17,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  notes: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  error: {
    color: colors.danger,
    fontSize: 14,
  },
  primary: {
    backgroundColor: colors.lavender,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    paddingVertical: spacing.lg,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  primaryText: {
    color: colors.textOnAccent,
    fontSize: 17,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.35,
  },
  pressed: {
    opacity: 0.8,
  },
});
