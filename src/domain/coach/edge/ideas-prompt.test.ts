import { STRATEGY_FORMAT } from '../chat/tools';
import { BANNED_PHRASES } from '../prompt';
import { buildIdeasSystemPrompt, claimProblems, numbersIn, rationaleProblems } from './ideas-prompt';

const PAYLOAD =
  '{"rolls":400,"seven":{"pctOfRolls":12.4,"fairPctOfRolls":16.7},"patterns":[{"label":"6 (easy or hard)","pctOfStretchesWithAny":71.3}]}';

describe('buildIdeasSystemPrompt', () => {
  const prompt = buildIdeasSystemPrompt();
  test('asks for ideas that made the most on the bankroll replay', () => {
    expect(prompt).toContain('replayBankroll');
    expect(prompt).toContain('Favour bets and combinations that made the most profit on the replay');
    // Pressing is part of every idea: the styles are explained and each Place or hardway bet is decided.
    expect(prompt).toContain('presses lists bets replayed pressed on the first half');
    expect(prompt).toContain('Pressing changes how much is bet, not the house edge');
    expect(prompt).toContain('decide whether to press it, half press it, regress it or leave it flat');
    expect(prompt).toContain('copy its bets into the idea');
  });

  test('spells out what each stat measures, so shares of stretches are not read as shares of rolls', () => {
    expect(prompt).toContain('it is the only figure that is a share of rolls');
    expect(prompt).toContain('pctOfStretchesWithAny is the percent of stretches');
    expect(prompt).toContain('Each Place number has its own line, such as "4 (easy or hard)"');
    expect(prompt).toContain('it backs a hardway or hop bet, not a Place bet');
    expect(prompt).toContain('quote it only for bets on the whole group');
    expect(prompt).not.toMatch(/\d or \d/);
    expect(prompt).toContain('fairHouseEdgePct is the house');
    expect(prompt).toContain('only when no other entry in the stats beats it');
    expect(prompt).toContain('Place 6 and 8 amounts and their regressTo are multiples of $6');
  });

  test('carries the strategy format and every banned phrase', () => {
    expect(prompt).toContain(STRATEGY_FORMAT);
    for (const phrase of BANNED_PHRASES) expect(prompt).toContain(`"${phrase}"`);
  });
});

describe('numbersIn', () => {
  test('normalizes number tokens', () => {
    expect(numbersIn('12.40% of 400 rolls, z 2.0, 6-8')).toEqual(['12.4', '400', '2', '6', '8']);
    expect(numbersIn('ended at $2,340 from $2,000, up $340')).toEqual(['2340', '2000', '340']);
  });
});

describe('claim checks', () => {
  test('accepts numbers from the stats and small whole numbers', () => {
    expect(rationaleProblems('Your rolls showed 12.4% sevens over 400 rolls, so Place 6 and 8 paid.', PAYLOAD)).toEqual(
      [],
    );
  });

  test('flags invented numbers', () => {
    expect(rationaleProblems('This wins 58% of the time.', PAYLOAD)).toEqual([
      'the rationale quotes numbers not in the stats: 58',
    ]);
  });

  test('flags banned phrases as whole words only', () => {
    expect(claimProblems('The 6 is due.', PAYLOAD)).toEqual(['uses the phrase "due"']);
    expect(claimProblems('Residue of the 6 or 8 pattern.', PAYLOAD)).toEqual([]);
  });

  test('flags empty and long rationales', () => {
    expect(rationaleProblems('  ', PAYLOAD)).toEqual(['the rationale is empty']);
    expect(rationaleProblems('a'.repeat(201), PAYLOAD)).toEqual(['the rationale is longer than 200 characters']);
  });
});
