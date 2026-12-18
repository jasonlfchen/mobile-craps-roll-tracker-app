import { BANNED_PHRASES } from '../prompt';
import { buildChatSystemPrompt } from './prompt';

describe('buildChatSystemPrompt', () => {
  test('states the table minimum the app sends', () => {
    expect(buildChatSystemPrompt(25)).toContain('$25 minimum');
  });

  test('states the independence and no-guarantee rules', () => {
    const prompt = buildChatSystemPrompt(15);
    expect(prompt).toContain('Each roll is independent');
    expect(prompt).toContain('No betting strategy beats the house edge');
    expect(prompt).toContain('hypothesis, not an edge');
  });

  test('bans the same phrases as the recap prompt', () => {
    const prompt = buildChatSystemPrompt(15);
    for (const phrase of BANNED_PHRASES) expect(prompt).toContain(phrase);
  });
});
