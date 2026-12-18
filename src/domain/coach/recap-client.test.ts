import { parseRecapResponse, recapErrorMessage, RECAP_PATH } from './recap-client';

describe('recap client', () => {
  test('uses the route path from the API module', () => {
    expect(RECAP_PATH).toBe('/api/dice-coach');
  });

  test('a 200 with narration is a success, trimmed', () => {
    expect(parseRecapResponse(200, { narration: '  Seven ran hot.  ' })).toEqual({
      ok: true,
      narration: 'Seven ran hot.',
    });
  });

  test('a 200 with empty narration is an error', () => {
    expect(parseRecapResponse(200, { narration: '   ' })).toEqual({
      ok: false,
      message: 'The recap came back empty. Try again.',
    });
  });

  test('each route error code maps to its message', () => {
    expect(parseRecapResponse(429, { error: 'rate-limited' })).toEqual({
      ok: false,
      message: 'Too many recap requests. Try again in a minute.',
    });
    expect(parseRecapResponse(422, { error: 'declined' })).toEqual({
      ok: false,
      message: 'A recap could not be written for this session.',
    });
    expect(parseRecapResponse(413, { error: 'too-large' })).toEqual({
      ok: false,
      message: 'This session is too large for a recap.',
    });
  });

  test('unknown codes, non-JSON bodies and inherited property names get the generic message', () => {
    const generic = 'Recaps are not available right now.';
    expect(parseRecapResponse(500, { error: 'something-new' })).toEqual({ ok: false, message: generic });
    expect(parseRecapResponse(502, 'not json')).toEqual({ ok: false, message: generic });
    expect(recapErrorMessage('constructor')).toBe(generic);
    expect(recapErrorMessage('toString')).toBe(generic);
    expect(recapErrorMessage(undefined)).toBe(generic);
  });
});
