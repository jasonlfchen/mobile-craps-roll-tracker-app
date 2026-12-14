import type { Locator, Screen } from 'mobilewright';

import { BaseScreen } from './base.screen';
import { SessionsScreen } from './sessions.screen';

export class StatsScreen extends BaseScreen {
  /** The "Stats" title. The tab bar also shows "Stats", but the title comes first in the tree. */
  readonly title: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.title = screen.getByText('Stats', { exact: true }).first();
  }

  /** Session name shown under the Stats title. */
  sessionName(name: string): Locator {
    return this.screen.getByText(name, { exact: true }).first();
  }

  async goToSessionsTab(): Promise<SessionsScreen> {
    await this.tab('Sessions').tap();
    return new SessionsScreen(this.screen);
  }
}
