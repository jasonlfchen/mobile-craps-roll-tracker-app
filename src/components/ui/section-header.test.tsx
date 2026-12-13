import { act } from 'react';
import { Text } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

import { SectionHeader } from './section-header';

async function render(props: Partial<React.ComponentProps<typeof SectionHeader>> = {}): Promise<Root> {
  const renderer = createRoot();
  await act(async () => {
    renderer.render(<SectionHeader title="Running SRR" {...props} />);
  });
  return renderer;
}

function toggleButton(renderer: Root) {
  const [node] = renderer.container.queryAll((n) => n.props.accessibilityRole === 'button');
  if (!node) throw new Error('toggle button not rendered');
  return node;
}

describe('SectionHeader', () => {
  test('without onToggle it is a plain header with no button', async () => {
    const renderer = await render();
    expect(renderer.container.queryAll((n) => n.props.accessibilityRole === 'button')).toHaveLength(0);
    expect(renderer.container.queryAll((n) => n.props.accessibilityRole === 'header')).toHaveLength(1);
  });

  test('with onToggle it is a button that reports whether it is expanded', async () => {
    const renderer = await render({ onToggle: () => {}, collapsed: false });
    expect(toggleButton(renderer).props.accessibilityLabel).toBe('Running SRR');
    expect(toggleButton(renderer).props.accessibilityState).toEqual({ expanded: true });
  });

  test('collapsed reports expanded: false', async () => {
    const renderer = await render({ onToggle: () => {}, collapsed: true });
    expect(toggleButton(renderer).props.accessibilityState).toEqual({ expanded: false });
  });

  test('pressing the button calls onToggle', async () => {
    const onToggle = jest.fn();
    const renderer = await render({ onToggle });
    await act(async () => {
      toggleButton(renderer).props.onClick?.();
    });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  test('the trailing element is still rendered next to the toggle', async () => {
    const renderer = await render({
      onToggle: () => {},
      trailing: <Text>info</Text>,
    });
    const [trailing] = renderer.container.queryAll((n) => n.props.children === 'info');
    expect(trailing).toBeDefined();
  });
});
