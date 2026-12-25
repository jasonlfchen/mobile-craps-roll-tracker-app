import Page from './page.js';

/** The Stats tab. */
export class StatsPage extends Page {
  /** The "Stats" title. The selected tab also shows "Stats", but the title comes first in the tree. */
  public get title() {
    return this.text('Stats');
  }

  /** The session name under the title. */
  public sessionName(name: string) {
    return this.text(name);
  }
}
