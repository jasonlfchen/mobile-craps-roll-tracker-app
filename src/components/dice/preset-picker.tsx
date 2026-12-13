import { Host, Picker } from '@expo/ui';

import { DICE_PRESETS, presetLabel } from '@/domain/dice-presets';

/** Value for "no preset": the dice are set by hand. */
export const CUSTOM_PRESET = '';

type PresetPickerProps = {
  /** A preset id from DICE_PRESETS, or CUSTOM_PRESET. */
  value: string;
  onChange: (id: string) => void;
};

/** Native dropdown of the predefined dice setups, plus a "Custom" entry for setting dice by hand. */
export function PresetPicker({ value, onChange }: PresetPickerProps) {
  return (
    <Host matchContents>
      <Picker
        selectedValue={value}
        onValueChange={onChange}
        appearance="menu"
        accessibilityLabel="Dice preset">
        <Picker.Item label="Custom (set dice below)" value={CUSTOM_PRESET} />
        {DICE_PRESETS.map((p) => (
          <Picker.Item key={p.id} label={presetLabel(p)} value={p.id} />
        ))}
      </Picker>
    </Host>
  );
}
