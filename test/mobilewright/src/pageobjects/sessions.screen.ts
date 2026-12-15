import type { Locator, Screen } from 'mobilewright';

import { BaseScreen } from './base.screen';
import { NewSessionScreen } from './new-session.screen';
import { RollScreen } from './roll.screen';
import { StatsScreen } from './stats.screen';

export class SessionsScreen extends BaseScreen {
  readonly newButton: Locator;
  readonly rollButton: Locator;
  readonly statsButton: Locator;
  readonly noActiveSessionText: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.newButton = screen.getByRole('button', { name: 'New' });
    this.rollButton = screen.getByRole('button', { name: 'Roll' });
    this.statsButton = screen.getByRole('button', { name: 'Stats' });
    this.noActiveSessionText = screen.getByText('No active session', { exact: true });
  }

  /** Name of the active session in the hero card. The session row below repeats the name, so take the first match. */
  activeSessionName(name: string): Locator {
    return this.screen.getByText(name, { exact: true }).first();
  }

  async goToNewSession(): Promise<NewSessionScreen> {
    await this.newButton.tap();
    return new NewSessionScreen(this.screen);
  }

  /** Creates a session with the given name and dice preset, and lands on the Roll tab. */
  async startPresetSession(name: string, preset: string): Promise<RollScreen> {
    const newSession = await this.goToNewSession();
    await newSession.fillSessionName(name);
    await newSession.choosePreset(preset);
    return newSession.startSession();
  }

  async goToRoll(): Promise<RollScreen> {
    await this.rollButton.tap();
    return new RollScreen(this.screen);
  }

  async goToStats(): Promise<StatsScreen> {
    await this.statsButton.tap();
    return new StatsScreen(this.screen);
  }
}
