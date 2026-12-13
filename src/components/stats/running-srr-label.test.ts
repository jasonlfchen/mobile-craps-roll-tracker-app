import { runningSrrLabel } from './running-srr-label';

describe('runningSrrLabel', () => {
  test('below the probable', () => {
    expect(runningSrrLabel({ latest: 5.46, rollCount: 142, probable: 6 })).toBe(
      'Running SRR chart. Latest SRR 5.46 after 142 rolls, below the probable 6.00.',
    );
  });

  test('above the probable', () => {
    expect(runningSrrLabel({ latest: 7.1, rollCount: 50, probable: 6 })).toBe(
      'Running SRR chart. Latest SRR 7.10 after 50 rolls, above the probable 6.00.',
    );
  });

  test('within half a roll of the probable reads as close to it', () => {
    expect(runningSrrLabel({ latest: 6.2, rollCount: 60, probable: 6 })).toContain('close to the probable 6.00');
  });

  test('before the first seven', () => {
    expect(runningSrrLabel({ latest: null, rollCount: 4, probable: 6 })).toBe(
      'Running SRR chart. No seven yet after 4 rolls.',
    );
  });

  test('with no rolls at all', () => {
    expect(runningSrrLabel({ latest: null, rollCount: 0, probable: 6 })).toBe('Running SRR chart. No rolls yet.');
  });

  test('is singular for one roll', () => {
    expect(runningSrrLabel({ latest: null, rollCount: 1, probable: 6 })).toContain('after 1 roll.');
  });
});
