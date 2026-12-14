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

  /** Summary tile for the roll count, labelled like "Roll count 10". */
  rollCountTile(count: number): Locator {
    return this.screen.getByLabel(`Roll count ${count}`, { exact: true });
  }

  /** SRR tile, labelled like "SRR 5.00 rolls per 7". */
  srrTile(value: string): Locator {
    return this.screen.getByLabel(`SRR ${value} rolls per 7`, { exact: true });
  }

  /** BSR tile, labelled like "BSR 3.00 box per 7". */
  bsrTile(value: string): Locator {
    return this.screen.getByLabel(`BSR ${value} box per 7`, { exact: true });
  }

  /** Running SRR chart. The label states the latest SRR and whether it is above or below probable. */
  runningSrrChart(label: string): Locator {
    return this.screen.getByLabel(label, { exact: true });
  }

  /**
   * Total row of the number distribution, labelled like "Total, 10 rolls tossed, 10 probable".
   * Scrolled into view first, because the table is below the fold.
   */
  async distributionTotal(rolls: number): Promise<Locator> {
    const total = this.screen.getByLabel(`Total, ${rolls} rolls tossed, ${rolls} probable`, { exact: true });
    await total.scrollIntoViewIfNeeded();
    return total;
  }

  /**
   * Distribution row for one total. Scrolled into view first, because the table is below the fold.
   * Matched on its prefix, since the label continues with the probable and range values.
   */
  async numberRow(total: number, tossed: number): Promise<Locator> {
    const row = this.screen.getByLabel(`Number ${total}, tossed ${tossed},`, { exact: false });
    await row.scrollIntoViewIfNeeded();
    return row;
  }

  async goToSessionsTab(): Promise<SessionsScreen> {
    await this.tab('Sessions').tap();
    return new SessionsScreen(this.screen);
  }
}
