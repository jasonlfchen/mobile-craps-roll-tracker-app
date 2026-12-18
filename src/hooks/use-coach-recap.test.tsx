import { act } from 'react';

import type { CoachPayload } from '@/domain/coach/prompt';
import { renderHook } from '@/testUtils';

import { useCoachRecap } from './use-coach-recap';

const PAYLOAD: CoachPayload = { status: 'insufficient-rolls', rollCount: 3, minRolls: 36 };

function respond(status: number, body: unknown) {
  global.fetch = jest.fn().mockResolvedValue({
    status,
    json: () => Promise.resolve(body),
  }) as unknown as typeof fetch;
}

describe('useCoachRecap', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('starts idle', async () => {
    const hook = await renderHook(useCoachRecap);
    expect(hook.current().state).toEqual({ status: 'idle' });
  });

  test('posts the payload as JSON to the route and shows the narration', async () => {
    respond(200, { narration: 'Nothing unusual.' });
    const hook = await renderHook(useCoachRecap);
    await act(async () => {
      await hook.current().request(PAYLOAD);
    });

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/dice-coach',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(PAYLOAD) }),
    );
    expect(hook.current().state).toEqual({ status: 'ready', narration: 'Nothing unusual.' });
  });

  test('a route error becomes an error state with the user message', async () => {
    respond(429, { error: 'rate-limited' });
    const hook = await renderHook(useCoachRecap);
    await act(async () => {
      await hook.current().request(PAYLOAD);
    });
    expect(hook.current().state).toEqual({
      status: 'error',
      message: 'Too many recap requests. Try again in a minute.',
    });
  });

  test('a response that is not JSON is treated as a generic failure', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      status: 502,
      json: () => Promise.reject(new SyntaxError('bad json')),
    }) as unknown as typeof fetch;
    const hook = await renderHook(useCoachRecap);
    await act(async () => {
      await hook.current().request(PAYLOAD);
    });
    expect(hook.current().state).toEqual({ status: 'error', message: 'Recaps are not available right now.' });
  });

  test('a network failure shows the connection message', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;
    const hook = await renderHook(useCoachRecap);
    await act(async () => {
      await hook.current().request(PAYLOAD);
    });
    expect(hook.current().state).toEqual({
      status: 'error',
      message: "Couldn't reach the recap service. Check your connection.",
    });
  });

  test('reset clears the state back to idle', async () => {
    respond(200, { narration: 'Done.' });
    const hook = await renderHook(useCoachRecap);
    await act(async () => {
      await hook.current().request(PAYLOAD);
    });
    await act(async () => {
      hook.current().reset();
    });
    expect(hook.current().state).toEqual({ status: 'idle' });
  });
});
