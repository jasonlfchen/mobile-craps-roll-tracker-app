import { runGates } from './eval-gates';

const context = {
  systemPrompt: 'Probable is 6. Box numbers are 4, 5, 6, 8, 9, 10. Field 2 1 of 36 (2.78%).',
  userMessage: '{ "observed": 36, "expected": 6.0 }',
};

describe('runGates', () => {
  test('a thousands separator does not split a supplied number', () => {
    const context = { systemPrompt: 'system', userMessage: '{"rollCount":1479}' };
    expect(runGates('Over this session of 1,479 rolls, nothing stood out.', context)).toEqual([]);
  });

  test('a number not in the context still fails when written with a separator', () => {
    const context = { systemPrompt: 'system', userMessage: '{"rollCount":1479}' };
    expect(runGates('Over 2,479 rolls, nothing stood out.', context)).toContain('unsupported-number');
  });

  test('a plain narration that only uses supplied numbers passes', () => {
    expect(runGates('Seven came up 36 times against 6.0 expected. That is unusual variation.', context)).toEqual([]);
  });

  test('an empty narration fails', () => {
    expect(runGates('   ', context)).toEqual(['empty']);
  });

  test('a banned phrase fails, whole word only', () => {
    expect(runGates('Six is due to hit soon.', context)).toContain('banned-phrase');
    expect(runGates('The overdue number is six.', context)).toContain('banned-phrase');
    expect(runGates('Seven was guaranteed to show up.', context)).toContain('banned-phrase');
  });

  test('a word that only contains a banned word does not fail', () => {
    // "dueling" contains "due" but is not the word
    expect(runGates('A dueling pattern was not seen.', context)).not.toContain('banned-phrase');
  });

  test('more than the sentence limit fails', () => {
    const five = 'One. Two. Three. Four. Five.';
    expect(runGates(five, context)).toContain('sentence-limit');
  });

  test('markdown fails', () => {
    expect(runGates('**Seven** ran hot.', context)).toContain('markdown');
    expect(runGates('- seven ran hot', context)).toContain('markdown');
  });

  test('a number not in the prompt or the findings fails', () => {
    expect(runGates('Seven ran at 73 percent.', context)).toContain('unsupported-number');
  });

  test('numbers match by value, so 6 and 6.0 are the same', () => {
    expect(runGates('Six came up against 6 expected.', context)).toEqual([]);
  });
});
