import { AUGUST_2025, JULY_2025, OCTOBER_2025, SEPTEMBER_2025 } from '@/domain/__fixtures__/bonetracker-sessions';

import { findNotableRolls } from '@/domain/coach/findings';
import { rollInputsFromRolls } from './eval-real-sessions';

describe('rollInputsFromRolls', () => {
  test('gives each roll its total, and the total again only for a double', () => {
    expect(
      rollInputsFromRolls([
        [1, 1],
        [2, 3],
        [6, 6],
      ]),
    ).toEqual([
      { total: 2, hardWay: 2, leftDie: 1, rightDie: 1 },
      { total: 5, hardWay: null, leftDie: 2, rightDie: 3 },
      { total: 12, hardWay: 12, leftDie: 6, rightDie: 6 },
    ]);
  });

  test.each([
    ['July', JULY_2025, 738],
    ['August', AUGUST_2025, 1479],
    ['September', SEPTEMBER_2025, 1313],
    ['October', OCTOBER_2025, 675],
  ])('%s keeps its full roll count, and the recap finds enough rolls to narrate', (_name, session, count) => {
    const inputs = rollInputsFromRolls(session.rolls);
    expect(inputs).toHaveLength(count);
    const report = findNotableRolls(inputs);
    expect(report.status).toBe('ok');
    expect(report.rollCount).toBe(count);
  });
});
