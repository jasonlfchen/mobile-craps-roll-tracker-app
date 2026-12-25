import { $ } from '@wdio/globals';

import Page from './page.js';
import { NewSessionPage } from './new-session.page.js';
import { RollPage } from './roll.page.js';
import { StatsPage } from './stats.page.js';

/** The Sessions tab: hero card, quick actions and the session list. */
export class SessionsPage extends Page {
  public get newButton() {
    return $('~New');
  }

  /**
   * The Roll quick action. The Roll tab has the same accessibility id, and WebdriverIO's strict `$`
   * refuses two matches; the quick action is the higher one on screen (see Page.byPosition).
   */
  public rollButton() {
    return this.byPosition('Roll', 'top');
  }

  /** The Stats quick action, the higher of the two "Stats" matches (see rollButton). */
  public statsButton() {
    return this.byPosition('Stats', 'top');
  }

  public get noActiveSessionText() {
    return this.text('No active session');
  }

  /** Name of the active session in the hero card. The list below repeats it; the card comes first. */
  public activeSessionName(name: string) {
    return this.text(name);
  }

  /** Clears the app's data, starts it and waits for Sessions, where a clean app opens. */
  public async launchClean() {
    await super.launchClean();
    // After a cleared start the debug app first loads its JS bundle from Metro.
    await this.newButton.waitForDisplayed({ timeout: 60_000 });
  }

  public async goToNewSession() {
    await this.newButton.click();
    const form = new NewSessionPage();
    await form.sessionNameInput.waitForDisplayed();
    return form;
  }

  public async goToRoll() {
    await (await this.rollButton()).click();
    return new RollPage();
  }

  public async goToStats() {
    await (await this.statsButton()).click();
    return new StatsPage();
  }
}
