import { cachedSystem } from './cache';

describe('cachedSystem', () => {
  test('wraps the prompt in one text block with a 5-minute cache breakpoint', () => {
    expect(cachedSystem('fixed prompt')).toEqual([
      { type: 'text', text: 'fixed prompt', cache_control: { type: 'ephemeral' } },
    ]);
  });
});
