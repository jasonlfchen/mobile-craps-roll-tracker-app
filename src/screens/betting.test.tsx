import { byLabel, renderElement } from '@/testUtils';

import BettingScreen from './betting';

const mockState = {
  activeSessionId: null as number | null,
  session: { data: null as unknown, loading: false, error: null as Error | null },
  rolls: { rolls: [] as unknown[], loading: false, error: null as Error | null },
  analysisRolls: [] as { total: number }[],
  betting: { setup: null as unknown, loading: false, error: null as Error | null, save: jest.fn() },
};

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/providers/active-session-provider', () => ({
  useActiveSession: () => ({ activeSessionId: mockState.activeSessionId }),
}));
jest.mock('@/hooks/use-session', () => ({
  useSession: () => mockState.session,
  useSessionRolls: () => mockState.rolls,
}));
jest.mock('@/hooks/use-session-analysis', () => ({
  useSessionAnalysis: () => ({ rolls: mockState.analysisRolls }),
}));
jest.mock('@/hooks/use-betting-setup', () => ({
  useBettingSetup: () => mockState.betting,
}));

/** Every string the screen renders, joined, so a test can look for a sentence. */
function allText(renderer: {
  container: {
    queryAll: (f: (n: { props: { children?: unknown } }) => boolean) => { props: { children?: unknown } }[];
  };
}): string {
  return renderer.container
    .queryAll((n) => typeof n.props.children === 'string')
    .map((n) => n.props.children as string)
    .join('\n');
}

const DICE = { leftDie: { top: 1, front: 2 }, rightDie: { top: 3, front: 4 } };

describe('BettingScreen', () => {
  beforeEach(() => {
    mockState.activeSessionId = null;
    mockState.session = { data: null, loading: false, error: null };
    mockState.analysisRolls = [];
    mockState.betting = {
      setup: { tableMinimum: 15, bankroll: 500, strategyId: 'field-only' },
      loading: false,
      error: null,
      save: jest.fn(),
    };
  });

  test('with no active session, asks the player to start one', async () => {
    const renderer = await renderElement(<BettingScreen />);
    expect(allText(renderer)).toContain('No session selected');
  });

  test('with a session and no rolls, says so and still shows the setup', async () => {
    mockState.activeSessionId = 1;
    mockState.session = { data: { name: 'Friday', diceSet: DICE }, loading: false, error: null };
    const renderer = await renderElement(<BettingScreen />);
    expect(allText(renderer)).toContain('No rolls yet');
    expect(byLabel(renderer, 'Starting bankroll in dollars').props.value).toBe('500');
  });

  test('with rolls, shows where the bankroll ends for the saved strategy', async () => {
    mockState.activeSessionId = 1;
    mockState.session = { data: { name: 'Friday', diceSet: DICE }, loading: false, error: null };
    // Field only at $15: a 2 wins $30, then a 5 loses $15. Ends at $515.
    mockState.analysisRolls = [{ total: 2 }, { total: 5 }];
    const renderer = await renderElement(<BettingScreen />);
    expect(byLabel(renderer, 'Ending bankroll $515')).toBeTruthy();
    expect(
      byLabel(renderer, 'Bankroll chart, Field only. Starts at $500. Ends at $515 after 2 rolls. Lowest point $500.'),
    ).toBeTruthy();
  });

  test('warns when the starting bankroll is below the table minimum', async () => {
    mockState.activeSessionId = 1;
    mockState.session = { data: { name: 'Friday', diceSet: DICE }, loading: false, error: null };
    mockState.analysisRolls = [{ total: 7 }];
    mockState.betting.setup = { tableMinimum: 25, bankroll: 10, strategyId: 'field-only' };
    const renderer = await renderElement(<BettingScreen />);
    expect(allText(renderer)).toContain('below the $25 table minimum');
  });
});
