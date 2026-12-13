import { act } from 'react';
import { createRoot } from 'test-renderer';

import { useDoubleTap } from './use-double-tap';

type Tap = (key: number) => void;

/** Renders the hook into a probe component and returns the tap handler it produced. */
async function setup(onSingle: jest.Mock, onDouble: jest.Mock): Promise<Tap> {
  let tap: Tap | undefined;
  function Probe() {
    tap = useDoubleTap<number>(onSingle, onDouble, 300);
    return null;
  }
  const renderer = createRoot();
  await act(async () => {
    renderer.render(<Probe />);
  });
  return (key: number) => {
    if (!tap) throw new Error('hook not rendered');
    tap(key);
  };
}

describe('useDoubleTap', () => {
  let now: number;

  beforeEach(() => {
    now = 1_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('a single tap calls onSingle with the key', async () => {
    const onSingle = jest.fn();
    const onDouble = jest.fn();
    const tap = await setup(onSingle, onDouble);
    tap(1);
    expect(onSingle).toHaveBeenCalledWith(1);
    expect(onDouble).not.toHaveBeenCalled();
  });

  test('two taps on the same key within the window call onSingle then onDouble', async () => {
    const onSingle = jest.fn();
    const onDouble = jest.fn();
    const tap = await setup(onSingle, onDouble);
    tap(1);
    now += 200;
    tap(1);
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onDouble).toHaveBeenCalledWith(1);
  });

  test('taps on different keys are two single taps', async () => {
    const onSingle = jest.fn();
    const onDouble = jest.fn();
    const tap = await setup(onSingle, onDouble);
    tap(1);
    now += 100;
    tap(2);
    expect(onSingle).toHaveBeenCalledTimes(2);
    expect(onDouble).not.toHaveBeenCalled();
  });

  test('taps further apart than the window are two single taps', async () => {
    const onSingle = jest.fn();
    const onDouble = jest.fn();
    const tap = await setup(onSingle, onDouble);
    tap(1);
    now += 500;
    tap(1);
    expect(onSingle).toHaveBeenCalledTimes(2);
    expect(onDouble).not.toHaveBeenCalled();
  });

  test('a third tap after a double starts over as a single', async () => {
    const onSingle = jest.fn();
    const onDouble = jest.fn();
    const tap = await setup(onSingle, onDouble);
    tap(1);
    now += 100;
    tap(1);
    now += 100;
    tap(1);
    expect(onDouble).toHaveBeenCalledTimes(1);
    expect(onSingle).toHaveBeenCalledTimes(2);
  });
});
