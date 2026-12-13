import { act } from 'react';
import { Alert } from 'react-native';
import type { Root } from 'test-renderer';

import { byLabel, renderElement } from '@/testUtils';

import { InfoButton } from './info-button';

function render(): Promise<Root> {
  return renderElement(<InfoButton label="SRR" info="SRR is rolls ÷ sevens." />);
}

function button(renderer: Root) {
  return byLabel(renderer, 'About SRR');
}

describe('InfoButton', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('is a button labelled "About <label>" with a hint', async () => {
    const renderer = await render();
    expect(button(renderer).props.accessibilityRole).toBe('button');
    expect(button(renderer).props.accessibilityHint).toBe('Shows what this means');
  });

  test('pressing it shows the label as the alert title and the info as the message', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const renderer = await render();

    await act(async () => {
      button(renderer).props.onClick?.();
    });

    expect(alert).toHaveBeenCalledWith('SRR', 'SRR is rolls ÷ sevens.');
  });
});
