import type { Locator, Screen } from 'mobilewright';

import { BaseScreen } from './base.screen';
import { SessionsScreen } from './sessions.screen';
import { StatsScreen } from './stats.screen';

export class RollScreen extends BaseScreen {
  readonly rollHeading: Locator;
  readonly dieHint: Locator;
  readonly leftDieNotSet: Locator;
  readonly rightDieNotSet: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.rollHeading = screen.getByText('Roll 1', { exact: true });
    this.dieHint = screen.getByText('Tap the left die, then the right die.', { exact: true });
    this.leftDieNotSet = screen.getByLabel('Left die not set', { exact: true });
    this.rightDieNotSet = screen.getByLabel('Right die not set', { exact: true });
  }

  /** Session name shown in the Roll header. */
  sessionName(name: string): Locator {
    return this.screen.getByText(name, { exact: true }).first();
  }

  /**
   * A row in "Recent rolls", labelled like "Roll 10, 3 and 6, total 9", and then, when the roll
   * decides something, the outcome ("Roll 1, 3 and 4, total 7, natural"). The outcome is left to
   * the app; the row is matched on the dice and total alone.
   */
  recentRoll(seq: number, left: number, right: number, total: number): Locator {
    return this.screen.getByRole('button', {
      name: new RegExp(`^Roll ${seq}, ${left} and ${right}, total ${total}(, .+)?$`),
    });
  }

  /** Enter one roll: the left die, its face, then the right die and its face. */
  async enterRoll(left: number, right: number): Promise<void> {
    await this.leftDieNotSet.tap();
    await this.dieFace(left).tap();
    await this.rightDieNotSet.tap();
    await this.dieFace(right).tap();
  }

  async goToSessionsTab(): Promise<SessionsScreen> {
    await this.tab('Sessions').tap();
    return new SessionsScreen(this.screen);
  }

  async goToStatsTab(): Promise<StatsScreen> {
    await this.tab('Stats').tap();
    return new StatsScreen(this.screen);
  }

  private dieFace(value: number): Locator {
    return this.screen.getByLabel(`Die face ${value}`, { exact: true });
  }
}
