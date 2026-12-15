import { parseCollapsed, toggleCollapsed } from './stats-sections';

describe('parseCollapsed', () => {
  test('null or empty storage means nothing is collapsed', () => {
    expect(parseCollapsed(null)).toEqual([]);
    expect(parseCollapsed('')).toEqual([]);
  });

  test('invalid JSON gives an empty list instead of throwing', () => {
    expect(parseCollapsed('{not json')).toEqual([]);
  });

  test('a non-array JSON value gives an empty list', () => {
    expect(parseCollapsed('"summary"')).toEqual([]);
    expect(parseCollapsed('{"summary":true}')).toEqual([]);
  });

  test('keeps known ids and drops unknown ones and non-strings', () => {
    expect(parseCollapsed('["running-srr", "bogus", 3, null]')).toEqual(['running-srr']);
  });

  test('removes duplicates and returns ids in display order', () => {
    expect(parseCollapsed('["number-distribution","summary","summary"]')).toEqual(['summary', 'number-distribution']);
  });

  test('knows the Box Numbers and Hard Way Numbers sections, after the number distribution', () => {
    expect(parseCollapsed('["hard-way-numbers","box-numbers","number-distribution"]')).toEqual([
      'number-distribution',
      'box-numbers',
      'hard-way-numbers',
    ]);
  });
});

describe('toggleCollapsed', () => {
  test('adds an id that is not collapsed', () => {
    expect(toggleCollapsed([], 'summary')).toEqual(['summary']);
  });

  test('removes an id that is already collapsed', () => {
    expect(toggleCollapsed(['summary', 'running-srr'], 'summary')).toEqual(['running-srr']);
  });

  test('does not change the input array', () => {
    const before = ['summary'] as const;
    toggleCollapsed(before, 'running-srr');
    expect(before).toEqual(['summary']);
  });
});
