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
}
