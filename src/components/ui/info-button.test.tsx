import { act } from 'react';
import { Alert } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

import { InfoButton } from './info-button';

async function render(): Promise<Root> {
  const renderer = createRoot();
  await act(async () => {
    renderer.render(<InfoButton label="SRR" info="SRR is rolls ÷ sevens." />);
  });
  return renderer;
}

function button(renderer: Root) {
  const [node] = renderer.container.queryAll((n) => n.props.accessibilityLabel === 'About SRR');
  if (!node) throw new Error('InfoButton not rendered');
  return node;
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
