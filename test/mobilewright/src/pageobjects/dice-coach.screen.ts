import type { Locator, Screen } from 'mobilewright';

import { BaseScreen } from './base.screen';

/**
 * The Dice Coach tab (src/screens/dice-coach/dice-coach.tsx): the Session recap card and the Edge
 * finder card. The two model buttons are only checked, never pressed: each press calls a paid API.
 */
export class DiceCoachScreen extends BaseScreen {
  /** The "Dice Coach" title. The tab bar also shows "Dice Coach", but the title comes first in the tree. */
  readonly title: Locator;
  readonly recapHeading: Locator;
  readonly edgeFinderHeading: Locator;
  readonly getRecapButton: Locator;
  readonly findIdeasButton: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.title = screen.getByText('Dice Coach', { exact: true }).first();
    this.recapHeading = screen.getByText('Session recap', { exact: true });
    this.edgeFinderHeading = screen.getByText('Edge finder', { exact: true });
    this.getRecapButton = screen.getByRole('button', { name: 'Get recap' });
    this.findIdeasButton = screen.getByRole('button', { name: 'Find strategy ideas' });
  }

  /** Session name under the title. */
  sessionName(name: string): Locator {
    return this.screen.getByText(name, { exact: true }).first();
  }

  /** Static text in either card: a finding, a note, a section header as shown ("BETWEEN 7S"). */
  text(value: string): Locator {
    return this.screen.getByText(value, { exact: true });
  }

  /** A per-bet or press row: one text element whose label holds all of the row's lines. */
  row(label: string): Locator {
    return this.screen.getByLabel(label, { exact: true });
  }

  /** Scrolls an element into view, clear of the tab bar, and returns it. */
  async show(locator: Locator): Promise<Locator> {
    await this.scrollTo(locator);
    return locator;
  }
}
