import Page from './page.js';
import { SessionsPage } from './sessions.page.js';

/** The Roll tab: the dice keypad and recent rolls. */
export class RollPage extends Page {
  public get rollHeading() {
    return this.text('Roll 1');
  }

  public get dieHint() {
    return this.text('Tap the left die, then the right die.');
  }

  /** The session name in the header. */
  public sessionName(name: string) {
    return this.text(name);
  }

  public async goToSessionsTab() {
    await this.goToTab('Sessions');
    return new SessionsPage();
  }
}
