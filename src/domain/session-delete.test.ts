import { deleteSessionMessage } from './session-delete';

describe('deleteSessionMessage', () => {
  test('omits the roll count when the session has no rolls', () => {
    expect(deleteSessionMessage('Friday night', 0)).toBe('"Friday night" will be removed.');
  });

  test('uses the singular for one roll', () => {
    expect(deleteSessionMessage('Friday night', 1)).toBe('"Friday night" and its 1 roll will be removed.');
  });

  test('uses the plural for many rolls', () => {
    expect(deleteSessionMessage('Friday night', 42)).toBe('"Friday night" and its 42 rolls will be removed.');
  });

  test('keeps quotes in the session name as-is', () => {
    expect(deleteSessionMessage('The "hot" table', 3)).toBe('"The "hot" table" and its 3 rolls will be removed.');
  });
});
