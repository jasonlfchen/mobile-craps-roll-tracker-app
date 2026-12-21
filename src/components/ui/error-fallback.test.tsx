import { act } from 'react';
import type { Root } from 'test-renderer';

import { byLabel, renderElement } from '@/testUtils';

import { ErrorFallback } from './error-fallback';

function render(retry: () => Promise<void>, error = new Error('SECRET_SQL_DETAIL')): Promise<Root> {
  return renderElement(<ErrorFallback error={error} retry={retry} />);
}

function allText(renderer: Root): string {
  return renderer.container
    .queryAll((n) => n.type === 'Text')
    .flatMap((n) => n.children)
    .join(' ');
}

describe('ErrorFallback', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('shows a fixed message and a "Try again" button', async () => {
    const renderer = await render(jest.fn().mockResolvedValue(undefined));
    expect(allText(renderer)).toContain('Something went wrong');
    expect(byLabel(renderer, 'Try again').props.accessibilityRole).toBe('button');
  });

  test('never shows the error message', async () => {
    const renderer = await render(jest.fn().mockResolvedValue(undefined));
    expect(allText(renderer)).not.toContain('SECRET_SQL_DETAIL');
  });

  test('logs the error', async () => {
    const error = new Error('boom');
    await render(jest.fn().mockResolvedValue(undefined), error);
    expect(console.error).toHaveBeenCalledWith('Unhandled render error', error);
  });

  test('pressing "Try again" calls retry', async () => {
    const retry = jest.fn().mockResolvedValue(undefined);
    const renderer = await render(retry);
    await act(async () => {
      byLabel(renderer, 'Try again').props.onClick?.();
    });
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
