import { DICE_PRESETS, findPreset, presetLabel } from './dice-presets';
import { deriveDieFaces, validateOrientation } from './dice-set';

describe('DICE_PRESETS', () => {
  test('has the ten predefined setups', () => {
    expect(DICE_PRESETS).toHaveLength(10);
  });

  test('ids are unique', () => {
    expect(new Set(DICE_PRESETS.map((p) => p.id)).size).toBe(DICE_PRESETS.length);
  });

  test.each([
    ['Hardways 4/5 4/5', 'hardways-45'],
    ['Hardways 5/4 5/4', 'hardways-54'],
    ['3V 3/2 3/6', '3v-32-36'],
    ['3V 3/5 3/1', '3v-35-31'],
    ['2V 2/3 2/1', '2v-23-21'],
    ['2V 2/1 2/4', '2v-21-24'],
    ['Crossed 6s 6/5 6/4', 'crossed-6s'],
    ['Straight 6s 6/2 6/2', 'straight-6s'],
    ['Parallel 6s 6/3 6/3', 'parallel-6s'],
    ['All 7 1/2 6/5', 'all-7'],
  ])('%s is listed with the expected id', (label, id) => {
    const found = DICE_PRESETS.find((p) => p.id === id);
    expect(found).toBeDefined();
    expect(presetLabel(found!)).toBe(label);
  });

  test.each(DICE_PRESETS.map((p) => [p.id, p] as const))('%s is a real die orientation for both dice', (_id, p) => {
    for (const die of [p.diceSet.leftDie, p.diceSet.rightDie]) {
      expect(validateOrientation(die.top, die.front)).toBeNull();
      expect(() => deriveDieFaces(die)).not.toThrow();
    }
  });
});

describe('presetLabel', () => {
  test('formats the name followed by both dice', () => {
    expect(presetLabel(findPreset('all-7')!)).toBe('All 7 1/2 6/5');
  });
});

describe('findPreset', () => {
  test('returns the preset for a known id', () => {
    expect(findPreset('crossed-6s')?.name).toBe('Crossed 6s');
  });

  test('returns undefined for an unknown or empty id', () => {
    expect(findPreset('nope')).toBeUndefined();
    expect(findPreset('')).toBeUndefined();
  });
});
