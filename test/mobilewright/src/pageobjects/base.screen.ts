import type { Screen } from 'mobilewright';

export abstract class BaseScreen {
  protected readonly screen: Screen;

  constructor(screen: Screen) {
    this.screen = screen;
  }
}