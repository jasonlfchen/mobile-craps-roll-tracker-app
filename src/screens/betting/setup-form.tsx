import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CATALOG } from '@/domain/bets/catalog';
import { type BettingSetup, type SetupErrors, type SetupResult } from '@/domain/bets/setup';
import type { Strategy } from '@/domain/bets/strategy';
import { colors, radius, spacing } from '@/theme/tokens';

/** Common table minimums to tap. Anything else is typed into the field. */
export const PRESET_TABLE_MINIMUMS = [5, 10, 15, 25, 50, 100] as const;

type Draft = { tableMinimum: string; bankroll: string; strategyId: string };

/** The validator takes numbers. Text that is blank or not a number becomes NaN, and fails validation. */
export function draftToInput(draft: Draft): unknown {
  return { tableMinimum: Number(draft.tableMinimum), bankroll: Number(draft.bankroll), strategyId: draft.strategyId };
}

type SetupFormProps = {
  setup: BettingSetup;
  /** Validates and saves. Resolves to the errors, so the form can show them beside each field. */
  onSave: (input: unknown) => Promise<SetupResult>;
  strategies?: readonly Strategy[];
};

/**
 * The Betting tab's setup: table minimum, starting bankroll and strategy. Taps on a preset or a
 * strategy save at once. Typed amounts save when the player leaves the field or presses return.
 * The parent gives this form a key that changes with the saved setup, so it starts from the saved values.
 */
export function SetupForm({ setup, onSave, strategies = CATALOG }: SetupFormProps) {
  const [draft, setDraft] = useState<Draft>({
    tableMinimum: String(setup.tableMinimum),
    bankroll: String(setup.bankroll),
    strategyId: setup.strategyId,
  });
  const [errors, setErrors] = useState<SetupErrors>({});

  const save = async (next: Draft) => {
    const unchanged =
      next.tableMinimum === String(setup.tableMinimum) &&
      next.bankroll === String(setup.bankroll) &&
      next.strategyId === setup.strategyId;
    if (unchanged) {
      setErrors({});
      return;
    }
    const result = await onSave(draftToInput(next));
    setErrors(result.ok ? {} : result.errors);
  };

  const selectedMinimum = Number(draft.tableMinimum);

  return (
    <View style={styles.form}>
      <Text style={styles.label}>Table minimum</Text>
      <View style={styles.chips}>
        {PRESET_TABLE_MINIMUMS.map((value) => {
          const selected = value === selectedMinimum;
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={`Table minimum $${value}`}
              accessibilityState={{ selected }}
              onPress={() => {
                const next = { ...draft, tableMinimum: String(value) };
                setDraft(next);
                void save(next);
              }}
              style={[styles.chip, selected && styles.chipSelected]}>
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>${value}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={draft.tableMinimum}
        onChangeText={(text) => setDraft({ ...draft, tableMinimum: text })}
        onSubmitEditing={() => void save(draft)}
        onBlur={() => void save(draft)}
        keyboardType="number-pad"
        returnKeyType="done"
        placeholder="Other amount"
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        accessibilityLabel="Table minimum in dollars"
      />
      {errors.tableMinimum ? <Text style={styles.error}>{errors.tableMinimum}</Text> : null}

      <Text style={styles.label}>Starting bankroll</Text>
      <TextInput
        value={draft.bankroll}
        onChangeText={(text) => setDraft({ ...draft, bankroll: text })}
        onSubmitEditing={() => void save(draft)}
        onBlur={() => void save(draft)}
        keyboardType="number-pad"
        returnKeyType="done"
        style={styles.input}
        accessibilityLabel="Starting bankroll in dollars"
      />
      {errors.bankroll ? <Text style={styles.error}>{errors.bankroll}</Text> : null}

      <Text style={styles.label}>Strategy</Text>
      {strategies.map((strategy) => {
        const selected = strategy.id === draft.strategyId;
        return (
          <Pressable
            key={strategy.id}
            // A button with a selected state, like the table minimum chips. A "radio" role reaches iOS as a
            // generic element, which UI test tools cannot find.
            accessibilityRole="button"
            accessibilityLabel={strategy.name}
            accessibilityState={{ selected }}
            onPress={() => {
              const next = { ...draft, strategyId: strategy.id };
              setDraft(next);
              void save(next);
            }}
            style={[styles.strategy, selected && styles.strategySelected]}>
            <Text style={styles.strategyName}>{strategy.name}</Text>
            <Text style={styles.strategyDescription}>{strategy.description}</Text>
          </Pressable>
        );
      })}
      {errors.strategyId ? <Text style={styles.error}>{errors.strategyId}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  label: { color: colors.textMuted, fontSize: 13, marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  chipSelected: { backgroundColor: colors.lavender },
  chipText: { color: colors.text, fontWeight: '600' },
  chipTextSelected: { color: colors.textOnAccent },
  input: {
    color: colors.text,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 17,
  },
  error: { color: colors.danger, fontSize: 13 },
  strategy: {
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.surfaceRaised,
  },
  strategySelected: { borderColor: colors.lavender },
  strategyName: { color: colors.text, fontWeight: '600' },
  strategyDescription: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
});
