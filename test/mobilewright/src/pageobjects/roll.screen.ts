import type { Locator, Screen } from 'mobilewright';

import { BaseScreen } from './base.screen';
import { SessionsScreen } from './sessions.screen';

export class RollScreen extends BaseScreen {
  readonly rollHeading: Locator;
  readonly dieHint: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.rollHeading = screen.getByText('Roll 1', { exact: true });
    this.dieHint = screen.getByText('Tap the left die, then the right die.', { exact: true });
  }

  /** Session name shown in the Roll header. */
  sessionName(name: string): Locator {
    return this.screen.getByText(name, { exact: true }).first();
  }

  async goToSessionsTab(): Promise<SessionsScreen> {
    await this.tab('Sessions').tap();
    return new SessionsScreen(this.screen);
  }
}
