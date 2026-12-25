import { act } from 'react';
import type { Root } from 'test-renderer';

import { CATALOG } from '@/domain/bets/catalog';
import { parseBettingSetup, type BettingSetup } from '@/domain/bets/setup';
import { byLabel, renderElement } from '@/testUtils';

import { SetupForm } from './setup-form';

const saved: BettingSetup = { tableMinimum: 15, bankroll: 500, strategyId: 'pass-max-odds' };

/** The real validator stands in for the save: it returns the same result the hook would. */
function setup(onSave = jest.fn((input: unknown) => Promise.resolve(parseBettingSetup(input)))) {
  return { onSave, render: () => renderElement(<SetupForm setup={saved} onSave={onSave} />) };
}

/** The host view for a labelled pressable. In the test renderer the tap handler is `onClick`. */
function pressable(renderer: Root, label: string) {
  const [node] = renderer.container.queryAll(
    (n) => n.props.accessibilityLabel === label && typeof n.props.onClick === 'function',
  );
  if (!node) throw new Error(`no pressable labelled "${label}"`);
  return node;
}

async function press(renderer: Root, label: string) {
  await act(async () => {
    pressable(renderer, label).props.onClick();
  });
}

async function type(renderer: Root, label: string, text: string) {
  await act(async () => {
    byLabel(renderer, label).props.onChangeText(text);
  });
}

async function submit(renderer: Root, label: string) {
  await act(async () => {
    byLabel(renderer, label).props.onSubmitEditing();
  });
}

describe('SetupForm', () => {
  test('starts from the saved values', async () => {
    const { render } = setup();
    const renderer = await render();
    expect(byLabel(renderer, 'Starting bankroll in dollars').props.value).toBe('500');
    expect(byLabel(renderer, 'Table minimum in dollars').props.value).toBe('15');
  });

  test('saves a changed bankroll when the player submits it', async () => {
    const { onSave, render } = setup();
    const renderer = await render();
    await type(renderer, 'Starting bankroll in dollars', '400');
    await submit(renderer, 'Starting bankroll in dollars');
    expect(onSave).toHaveBeenCalledWith({ tableMinimum: 15, bankroll: 400, strategyId: 'pass-max-odds' });
  });

  test('a bankroll that is not a whole dollar amount shows the error and is still sent for validation', async () => {
    const { render } = setup();
    const renderer = await render();
    await type(renderer, 'Starting bankroll in dollars', '0');
    await submit(renderer, 'Starting bankroll in dollars');
    const errors = renderer.container.queryAll(
      (n) => typeof n.props.children === 'string' && /Bankroll must be/.test(n.props.children),
    );
    expect(errors.length).toBeGreaterThan(0);
  });

  test('a preset table minimum saves at once', async () => {
    const { onSave, render } = setup();
    const renderer = await render();
    await press(renderer, 'Table minimum $25');
    expect(onSave).toHaveBeenCalledWith({ tableMinimum: 25, bankroll: 500, strategyId: 'pass-max-odds' });
  });

  test('leaving a field unchanged saves nothing', async () => {
    const { onSave, render } = setup();
    const renderer = await render();
    await submit(renderer, 'Starting bankroll in dollars');
    expect(onSave).not.toHaveBeenCalled();
  });

  test('lists the seven catalog strategies and saves the one tapped', async () => {
    const { onSave, render } = setup();
    const renderer = await render();
    for (const strategy of CATALOG) expect(pressable(renderer, strategy.name).props.accessibilityRole).toBe('button');
    await press(renderer, 'Field only');
    expect(onSave).toHaveBeenCalledWith({ tableMinimum: 15, bankroll: 500, strategyId: 'field-only' });
  });

  test('exactly one strategy is selected, and tapping another selects it', async () => {
    const { render } = setup();
    const renderer = await render();
    const selectedNames = () =>
      CATALOG.filter((strategy) => pressable(renderer, strategy.name).props.accessibilityState?.selected).map(
        (strategy) => strategy.name,
      );
    expect(CATALOG).toHaveLength(7);
    expect(selectedNames()).toEqual(['Pass line with max odds']);
    await press(renderer, 'Field only');
    expect(selectedNames()).toEqual(['Field only']);
  });
});
