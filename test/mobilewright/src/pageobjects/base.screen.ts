import type { Locator, Screen } from 'mobilewright';

export type TabName = 'Sessions' | 'Roll' | 'Stats' | 'Betting' | 'Dice Coach';

export abstract class BaseScreen {
  protected readonly screen: Screen;

  constructor(screen: Screen) {
    this.screen = screen;
  }

  /**
   * Bottom tab bar item. The Sessions quick actions share the tab names ("Roll", "Stats"), so
   * the tab is the last element with that label: the tab bar sits below the screen content.
   */
  protected tab(name: TabName): Locator {
    return this.screen.getByLabel(name, { exact: true }).last();
  }

  /** Taps a tab in the bottom bar, from any screen. */
  async goToTab(name: TabName): Promise<void> {
    await this.tab(name).tap();
  }

  /** Whether a tab is the selected one. */
  async isTabSelected(name: TabName): Promise<boolean> {
    return this.tab(name).isSelected();
  }

  /** Text on a screen's "No session selected" empty state, such as its message. */
  emptyStateText(text: string): Locator {
    return this.screen.getByText(text, { exact: true });
  }

  /** The round "New session" button on a tab's empty state. */
  get emptyStateNewSession(): Locator {
    return this.screen.getByRole('button', { name: 'New session' });
  }

  /**
   * Scrolls until `locator` is on screen above the tab bar. First Mobilewright's own search, which
   * swipes down the page, then steering: short, slow swipes sized to how far off screen the row is.
   *
   * Why the steering: a half-screen swipe flings past a short row. On Android an off-screen row
   * isn't in the accessibility tree, so there is nothing to steer by. On iOS rows below the screen
   * are in the tree, but the fling carries a row from below the screen to above it and back. Rows
   * scrolled off the top drop out of the tree on both platforms, so a missing row was passed: scroll up.
   */
  protected async scrollTo(locator: Locator): Promise<void> {
    try {
      await locator.scrollIntoViewIfNeeded();
    } catch {
      // The steered search below takes over.
    }
    // Always steer as well: Mobilewright counts the whole screen as visible, but on iOS the list runs
    // under the translucent tab bar, so a row it accepts can sit behind the bar and a tap hits a tab.
    // The tab bar's top edge is the bottom of the visible content. At the top, keep clear of the status
    // bar: on iOS a tap there scrolls the page to the top instead of reaching the element (seen on an
    // iPhone 17, whose Dynamic Island covers more). A tenth of the visible height clears it on the test
    // devices (iPhone 16 and 17, Pixel 9).
    const bottom = (await this.tab('Sessions').boundingBox()).y;
    const top = bottom / 10;
    const startY = bottom / 2;
    const maxStep = bottom / 3;
    for (let i = 0; i < 25; i++) {
      const box = await locator.boundingBox({ timeout: 500 }).catch(() => null);
      if (box && box.y >= top && box.y + box.height <= bottom) {
        await this.waitUntilStill(locator);
        return;
      }
      // 'down' moves the content down, revealing what is above.
      const below = box != null && box.y + box.height > bottom;
      const offBy = box == null ? maxStep : below ? box.y + box.height - bottom : top - box.y;
      const distance = Math.max(80, Math.min(maxStep, offBy + 40));
      // Slow, so the page stops where the finger lifts instead of coasting on.
      await this.screen.swipe(below ? 'up' : 'down', { startY, distance, duration: 900 });
    }
    throw new Error('scrollTo: element not brought on screen after steering');
  }

  /**
   * Waits until `locator` stops moving. An iOS list keeps coasting after a swipe for longer than
   * Mobilewright's short settle time, so a tap right away can land on the row that slid into place.
   */
  protected async waitUntilStill(locator: Locator): Promise<void> {
    let last = (await locator.boundingBox()).y;
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const y = (await locator.boundingBox()).y;
      if (y === last) return;
      last = y;
    }
  }
}
