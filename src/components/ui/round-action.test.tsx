import { StyleSheet, Text } from 'react-native';

import { byLabel, renderElement } from '@/testUtils';

import { RoundAction } from './round-action';

const icon = <Text>+</Text>;

describe('RoundAction', () => {
  // flex: 1 on its own made the button 0 tall inside an empty state's column, hiding its caption and
  // taking it out of the accessibility tree.
  test('takes its own size unless the parent asks it to grow', async () => {
    const renderer = await renderElement(<RoundAction label="New session" icon={icon} onPress={() => {}} />);
    expect(StyleSheet.flatten(byLabel(renderer, 'New session').props.style).flex).toBeUndefined();
  });

  test('grows when the parent passes flex: 1, as the Sessions quick actions do', async () => {
    const renderer = await renderElement(
      <RoundAction label="New" icon={icon} onPress={() => {}} style={{ flex: 1 }} />,
    );
    expect(StyleSheet.flatten(byLabel(renderer, 'New').props.style).flex).toBe(1);
  });

  test('is a button with its label as the caption', async () => {
    const renderer = await renderElement(<RoundAction label="New session" icon={icon} onPress={() => {}} />);
    expect(byLabel(renderer, 'New session').props.accessibilityRole).toBe('button');
    expect(renderer.container.queryAll((n) => n.props.children === 'New session')).not.toHaveLength(0);
  });
});
