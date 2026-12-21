import { act } from 'react';
import type { Root } from 'test-renderer';

import { byLabel, renderElement } from '@/testUtils';

import { RecapCard } from './recap-card';

const base = {
  summary: 'Worth a look in 36 rolls:',
  lines: ['7 ran above: 36 rolls, 6.0 expected'],
  canRequest: true,
  onRequest: () => {},
};

function render(overrides: Partial<React.ComponentProps<typeof RecapCard>> = {}): Promise<Root> {
  return renderElement(<RecapCard {...base} state={{ status: 'idle' }} {...overrides} />);
}

function texts(renderer: Root): string[] {
  return renderer.container.queryAll((n) => typeof n.props.children === 'string').map((n) => n.props.children);
}

describe('RecapCard', () => {
  test('shows the summary and each finding line before any recap', async () => {
    const renderer = await render();
    expect(texts(renderer)).toContain('Worth a look in 36 rolls:');
    expect(texts(renderer)).toContain('7 ran above: 36 rolls, 6.0 expected');
  });

  test('the request button is labelled, has a hint, and says it sends findings, not rolls', async () => {
    const renderer = await render();
    const button = byLabel(renderer, 'Get recap');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityHint).toContain('not your rolls');
  });

  test('pressing the button calls onRequest', async () => {
    const onRequest = jest.fn();
    const renderer = await render({ onRequest });
    await act(async () => {
      byLabel(renderer, 'Get recap').props.onClick?.();
    });
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  test('the button is disabled when a recap cannot be requested', async () => {
    const renderer = await render({ canRequest: false });
    expect(byLabel(renderer, 'Get recap').props.accessibilityState?.disabled).toBe(true);
  });

  test('the button is disabled while a request is in flight', async () => {
    const renderer = await render({ state: { status: 'loading' } });
    expect(byLabel(renderer, 'Get recap').props.accessibilityState?.disabled).toBe(true);
  });

  test('a ready recap shows the narration and offers a refresh', async () => {
    const renderer = await render({ state: { status: 'ready', narration: 'Seven ran hot this session.' } });
    expect(texts(renderer)).toContain('Seven ran hot this session.');
    expect(renderer.container.queryAll((n) => n.props.children === 'Refresh recap').length).toBeGreaterThan(0);
  });

  test('an error shows its message', async () => {
    const renderer = await render({ state: { status: 'error', message: 'Too many recap requests.' } });
    expect(texts(renderer)).toContain('Too many recap requests.');
  });
});
