import type { Locator, Screen } from 'mobilewright';

export abstract class BaseScreen {
  protected readonly screen: Screen;

  constructor(screen: Screen) {
    this.screen = screen;
  }

  /**
   * Bottom tab bar item. The Sessions quick actions share the tab names ("Roll", "Stats"), so
   * the tab is the last element with that label: the tab bar sits below the screen content.
   */
  protected tab(name: 'Sessions' | 'Roll' | 'Stats'): Locator {
    return this.screen.getByLabel(name, { exact: true }).last();
  }

  /**
   * Scrolls until `locator` is on screen: first down the page, then back up. Off-screen rows are not
   * in Android's accessibility tree, so a swipe that flings past a row leaves nothing to steer by, and
   * the default search then keeps going down. Searching back up finds a row that was passed.
   */
  protected async scrollTo(locator: Locator): Promise<void> {
    try {
      await locator.scrollIntoViewIfNeeded();
    } catch {
      await locator.scrollIntoViewIfNeeded({ direction: 'down' });
    }
  }
}
