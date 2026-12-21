import { mulberry32, rollDice } from '../../bets/random';
import { betweenSevens, patternSubjects, type PatternRoll } from './patterns';

const roll = (total: number, double = false): PatternRoll => ({ total, double });
const fair = (seed: number, count: number): PatternRoll[] =>
  rollDice(mulberry32(seed), count).map(([a, b]) => ({ total: a + b, double: a === b }));

/** Dice that throw fewer 7s: a 7 is thrown again with this chance. */
function fewerSevens(seed: number, count: number, rethrow: number): PatternRoll[] {
  const rng = mulberry32(seed);
  const rolls: PatternRoll[] = [];
  while (rolls.length < count) {
    let [[a, b]] = rollDice(rng, 1);
    if (a + b === 7 && rng() < rethrow) [[a, b]] = rollDice(rng, 1);
    rolls.push({ total: a + b, double: a === b });
  }
  return rolls;
}

const byId = (report: ReturnType<typeof betweenSevens>, id: string) => {
  const stat = report.subjects.find((s) => s.id === id);
  if (!stat) throw new Error(`no subject ${id}`);
  return stat;
};

describe('patternSubjects', () => {
  const ids = patternSubjects().map((s) => s.id);

  test('covers every total but 7, the easy and hard ways, the point pairs and the groups without 7', () => {
    expect(ids).not.toContain('total-7');
    expect(ids).toEqual(
      expect.arrayContaining(['total-2', 'total-6', 'total-12', 'pair-6-8', 'pair-5-9', 'pair-4-10']),
    );
    expect(ids).toEqual(expect.arrayContaining(['easy-4', 'hard-4', 'easy-6', 'hard-6', 'easy-8', 'hard-10']));
    expect(ids).toEqual(expect.arrayContaining(['group-inside', 'group-across', 'group-horn']));
    expect(ids).not.toContain('group-world');
  });

  test('has no easy or hard way for totals that cannot be made both ways', () => {
    expect(ids).not.toContain('easy-2');
    expect(ids).not.toContain('hard-5');
  });
});

describe('betweenSevens, hand-checked', () => {
  // Stretches: [6, 8] and [6]. The 5 after the last 7 is unfinished and left out.
  const report = betweenSevens([roll(6), roll(8), roll(7), roll(6), roll(7), roll(5)]);

  test('counts complete stretches only', () => {
    expect(report.stretches).toBe(2);
    expect(report.rolls).toBe(6);
  });

  test('6 or 8: 1.5 per stretch, in every stretch', () => {
    const pair = byId(report, 'pair-6-8');
    expect(pair.meanPerStretch).toBe(1.5);
    expect(pair.shareWithAny).toBe(1);
  });

  test('gives no z for so few stretches', () => {
    expect(byId(report, 'pair-6-8').shareZ).toBeNull();
    expect(byId(report, 'pair-6-8').meanZ).toBeNull();
  });

  test('a point-on rate leaves out come-out rolls', () => {
    // Come-out 6 sets the point; 8 and 7 (seven-out) are point-on. Come-out 6 sets it again; 7 is
    // point-on (seven-out). The last 5 is a come-out roll. So three point-on rolls.
    expect(byId(report, 'total-6').pointOnRolls).toBe(3);
  });
});

describe('betweenSevens, fair expectations', () => {
  test('6 or 8 shows up in 10 of 16 stretches, 10/6 times per stretch on average', () => {
    const pair = byId(betweenSevens([]), 'pair-6-8');
    expect(pair.fairShareWithAny).toBeCloseTo(10 / 16, 10);
    expect(pair.fairMeanPerStretch).toBeCloseTo(10 / 6, 10);
  });

  test('easy 6 is 4 in 36; hard 6 is 1 in 36', () => {
    const report = betweenSevens([]);
    expect(byId(report, 'easy-6').fairRate).toBeCloseTo(4 / 36, 10);
    expect(byId(report, 'hard-6').fairRate).toBeCloseTo(1 / 36, 10);
  });

  test('long fair sessions land near the fair values', () => {
    const report = betweenSevens(fair(20261221, 120_000));
    for (const id of ['pair-6-8', 'easy-6', 'hard-8', 'total-4', 'group-inside']) {
      const stat = byId(report, id);
      expect(Math.abs(stat.meanPerStretch - stat.fairMeanPerStretch)).toBeLessThan(0.05);
      expect(Math.abs(stat.shareWithAny - stat.fairShareWithAny)).toBeLessThan(0.02);
      expect(Math.abs(stat.shareZ ?? Infinity)).toBeLessThan(4);
    }
    expect(Math.abs(report.seven.z ?? Infinity)).toBeLessThan(4);
  });
});

describe('betweenSevens, dice that throw fewer 7s', () => {
  const report = betweenSevens(fewerSevens(7, 20_000, 0.3));

  test('flags the low 7 rate', () => {
    expect(report.seven.z).not.toBeNull();
    expect(report.seven.z!).toBeLessThan(-4);
  });

  test('6 or 8 shows up more often between 7s', () => {
    const pair = byId(report, 'pair-6-8');
    expect(pair.shareWithAny).toBeGreaterThan(pair.fairShareWithAny);
    expect(pair.shareZ!).toBeGreaterThan(3);
  });
});
