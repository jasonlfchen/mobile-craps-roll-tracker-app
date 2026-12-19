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
  /** Dev builds only. Shown above the session list. */
  readonly loadSampleSessionsButton: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.newButton = screen.getByRole('button', { name: 'New' });
    this.rollButton = screen.getByRole('button', { name: 'Roll' });
    this.statsButton = screen.getByRole('button', { name: 'Stats' });
    this.noActiveSessionText = screen.getByText('No active session', { exact: true });
    this.loadSampleSessionsButton = screen.getByRole('button', { name: 'Load sample sessions (dev only)' });
  }

  /**
   * Taps "Load sample sessions (dev only)" and dismisses the result alert.
   * Returns the alert's message so the test can check it.
   */
  async loadSampleSessions(): Promise<string> {
    // Seeding about 4,200 rolls takes longer than the default 5 s dialog wait. The wait starts before the tap.
    const alert = this.screen.waitForEvent('dialog', { timeout: 60_000 });
    await this.loadSampleSessionsButton.tap();
    const dialog = await alert;
    const message = dialog.message();
    await dialog.accept();
    return message;
  }

  /**
   * Session row, labelled like "BoneTracker July 2025, 738 rolls". Scrolled into view first, because
   * the list can run below the fold.
   */
  async sessionRow(name: string, rollCount: number): Promise<Locator> {
    const row = this.screen.getByRole('button', { name: `${name}, ${rollCount} rolls` });
    await row.scrollIntoViewIfNeeded();
    return row;
  }

  /** Selects a session with one tap, as the app does. Double tapping would open the Roll screen. */
  async selectSession(name: string, rollCount: number): Promise<void> {
    const row = await this.sessionRow(name, rollCount);
    await row.tap();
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
