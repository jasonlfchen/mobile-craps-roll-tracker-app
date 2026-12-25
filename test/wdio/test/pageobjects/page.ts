import { $$, driver } from '@wdio/globals';
import type { ChainablePromiseElement } from 'webdriverio';

import { launchClean } from '../utils/app.js';
import { isIos } from '../utils/platform.js';

export type TabName = 'Sessions' | 'Roll' | 'Stats' | 'Betting' | 'Dice Coach';

/**
 * Base class for every screen: the tab bar, text lookups and app reset.
 *
 * Page objects press elements with click(), not WebdriverIO's mobile tap(). On iOS, element tap()
 * sends `mobile: tap` at x 0, y 0 of the element, its top-left corner; on the Sessions quick actions
 * that corner is the edge of the button beside it, and tapping Roll opened New. click() taps the
 * centre on both platforms. It doesn't scroll, so scroll first where the element can be off screen.
 */
export default class Page {
  /** Clears the app's data and starts it again. It opens on Sessions with no sessions. */
  public launchClean() {
    return launchClean();
  }

  /**
   * Static text by its exact wording. React Native puts a Text's words in `text` on Android and in
   * `label` on iOS, without an accessibility id, so `~` can't find it. Takes the first match: iOS
   * lists each static text twice, and some wording repeats further down a screen (a session's name
   * in the hero card and in the list), where the one wanted is the first. On iOS only visible static
   * text counts: a field can carry the same label as its caption ("Session name"), and the screens
   * of the other tabs stay in the tree, hidden.
   */
  protected text(value: string) {
    const quoted = JSON.stringify(value);
    return isIos
      ? $$(`-ios predicate string:type == "XCUIElementTypeStaticText" AND label == ${quoted} AND visible == 1`)[0]
      : $$(`android=new UiSelector().text(${quoted})`)[0];
  }

  /**
   * The highest or lowest element on screen with this accessibility id, for ids that two elements
   * share, such as the Sessions quick actions and the tabs ("Roll", "Stats"). By position, not by
   * order of the matches: Android returns them in tree order, but XCUITest returned the Roll tab
   * before the Roll quick action although the tree lists the quick action first.
   */
  protected async byPosition(id: string, which: 'top' | 'bottom') {
    // WebdriverIO's element array has its own async map, so read the positions in a plain loop.
    const placed: { el: WebdriverIO.Element; y: number }[] = [];
    for (const el of await $$(`~${id}`).getElements()) {
      // iOS keeps the other tabs' screens in the tree, hidden; skip those.
      if (!(await el.isDisplayed())) continue;
      placed.push({ el, y: (await el.getLocation()).y });
    }
    if (placed.length === 0) throw new Error(`No element with accessibility id "${id}"`);
    placed.sort((a, b) => a.y - b.y);
    return (which === 'top' ? placed[0] : placed[placed.length - 1]).el;
  }

  /** Bottom tab bar item: the lowest element with the tab's name (see byPosition). */
  protected tab(name: TabName) {
    return this.byPosition(name, 'bottom');
  }

  /**
   * Waits until an element stops moving. A list keeps coasting after a scroll, and a tap while it
   * still moves can miss (as in ../mobilewright's BaseScreen.waitUntilStill).
   */
  protected async waitUntilStill(element: ChainablePromiseElement) {
    let last = (await element.getLocation()).y;
    await driver.waitUntil(
      async () => {
        const y = (await element.getLocation()).y;
        const still = y === last;
        last = y;
        return still;
      },
      { interval: 300, timeoutMsg: 'The element kept moving' },
    );
  }

  public async goToTab(name: TabName) {
    await (await this.tab(name)).click();
  }
}
