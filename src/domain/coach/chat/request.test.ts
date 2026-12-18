import { MAX_CHAT_MESSAGES, MAX_MESSAGE_CHARS, MAX_SESSION_ROLLS } from './config';
import { parseChatRequest } from './request';

const user = (content: string) => ({ role: 'user', content });
const valid = { messages: [user('What does place 6 cost?')], rolls: [{ total: 7, hardWay: null }] };

describe('parseChatRequest', () => {
  test('accepts a valid request and defaults the table minimum to $15', () => {
    const parsed = parseChatRequest(valid);
    expect(parsed?.tableMinimum).toBe(15);
    expect(parsed?.messages).toEqual([{ role: 'user', content: 'What does place 6 cost?' }]);
  });

  test('takes the table minimum the app sends', () => {
    expect(parseChatRequest({ ...valid, tableMinimum: 25 })?.tableMinimum).toBe(25);
  });

  test('rejects a non-object body', () => {
    expect(parseChatRequest('hello')).toBeNull();
    expect(parseChatRequest([])).toBeNull();
  });

  test('requires the conversation to end with the player', () => {
    expect(parseChatRequest({ ...valid, messages: [user('hi'), { role: 'assistant', content: 'hello' }] })).toBeNull();
  });

  test('rejects an empty or oversized conversation', () => {
    expect(parseChatRequest({ ...valid, messages: [] })).toBeNull();
    const long = Array.from({ length: MAX_CHAT_MESSAGES + 1 }, (_, i) => user(`m${i}`));
    expect(parseChatRequest({ ...valid, messages: long })).toBeNull();
  });

  test('rejects a blank or overlong message', () => {
    expect(parseChatRequest({ ...valid, messages: [user('   ')] })).toBeNull();
    expect(parseChatRequest({ ...valid, messages: [user('x'.repeat(MAX_MESSAGE_CHARS + 1))] })).toBeNull();
  });

  test('rejects an unknown role', () => {
    expect(parseChatRequest({ ...valid, messages: [{ role: 'system', content: 'x' }] })).toBeNull();
  });

  test('rejects totals outside 2 to 12 and non-integer totals', () => {
    expect(parseChatRequest({ ...valid, rolls: [{ total: 1, hardWay: null }] })).toBeNull();
    expect(parseChatRequest({ ...valid, rolls: [{ total: 13, hardWay: null }] })).toBeNull();
    expect(parseChatRequest({ ...valid, rolls: [{ total: 6.5, hardWay: null }] })).toBeNull();
  });

  test('a hard way is null or the roll total, never another number', () => {
    expect(parseChatRequest({ ...valid, rolls: [{ total: 6, hardWay: 6 }] })).not.toBeNull();
    expect(parseChatRequest({ ...valid, rolls: [{ total: 6, hardWay: 8 }] })).toBeNull();
    expect(parseChatRequest({ ...valid, rolls: [{ total: 6, hardWay: true }] })).toBeNull();
  });

  test('rejects a session over the roll cap', () => {
    const rolls = Array.from({ length: MAX_SESSION_ROLLS + 1 }, () => ({ total: 7, hardWay: null }));
    expect(parseChatRequest({ ...valid, rolls })).toBeNull();
  });

  test('rejects a table minimum that is not a sensible whole dollar amount', () => {
    expect(parseChatRequest({ ...valid, tableMinimum: 0 })).toBeNull();
    expect(parseChatRequest({ ...valid, tableMinimum: 2.5 })).toBeNull();
    expect(parseChatRequest({ ...valid, tableMinimum: 1001 })).toBeNull();
  });
});
