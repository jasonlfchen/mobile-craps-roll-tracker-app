import type { Locator, Screen } from 'mobilewright';

import { isIos } from '../platform';
import { BaseScreen } from './base.screen';
import { RollScreen } from './roll.screen';
import { SessionsScreen } from './sessions.screen';

/** The Betting tab (src/screens/betting/betting.tsx): setup form, result tiles and bankroll chart. */
export class BettingScreen extends BaseScreen {
  /** The "Betting" title. The tab bar also shows "Betting", but the title comes first in the tree. */
  readonly title: Locator;
  readonly setupHeader: Locator;
  readonly resultHeader: Locator;
  readonly tableMinimumInput: Locator;
  readonly bankrollInput: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.title = screen.getByText('Betting', { exact: true }).first();
    this.setupHeader = screen.getByText('Setup', { exact: true });
    this.resultHeader = screen.getByText('Where the bankroll ends', { exact: true });
    this.tableMinimumInput = screen.getByRole('textfield', { name: 'Table minimum in dollars' });
    this.bankrollInput = screen.getByRole('textfield', { name: 'Starting bankroll in dollars' });
  }

  /** Session name under the title. */
  sessionName(name: string): Locator {
    return this.screen.getByText(name, { exact: true }).first();
  }

  /** A table minimum chip, such as "Table minimum $25". */
  tableMinimumChip(dollars: number): Locator {
    return this.screen.getByRole('button', { name: `Table minimum $${dollars}` });
  }

  /** A strategy row by its name, such as "Field only". */
  strategy(name: string): Locator {
    return this.screen.getByRole('button', { name });
  }

  /** Static text on the screen: a note, an error under a field, or the bust message. */
  text(value: string): Locator {
    return this.screen.getByText(value, { exact: true });
  }

  /** A result tile, labelled with its caption and value ("Net -$15"). */
  tile(label: string): Locator {
    return this.screen.getByLabel(label, { exact: true });
  }

  /** The bankroll chart, an image whose label describes the run. */
  chart(label: string): Locator {
    return this.screen.getByRole('image', { name: label });
  }

  async chooseTableMinimum(dollars: number): Promise<void> {
    const chip = this.tableMinimumChip(dollars);
    await this.scrollTo(chip);
    await chip.tap();
  }

  async chooseStrategy(name: string): Promise<void> {
    const row = this.strategy(name);
    await this.scrollTo(row);
    await row.tap();
  }

  /**
   * Types a starting bankroll. The field saves when it loses focus (see finishEditing), which also
   * closes the keyboard; on iOS the keyboard covers the strategy rows.
   */
  async fillBankroll(dollars: string): Promise<void> {
    await this.fillField(this.bankrollInput, 'Starting bankroll', dollars);
  }

  /** Brings a result tile, a message or the chart into view, clear of the tab bar, and returns it. */
  async show(locator: Locator): Promise<Locator> {
    await this.scrollTo(locator);
    return locator;
  }

  /**
   * Scrolls back up to the setup form. The tab keeps its scroll position when the user leaves it or
   * switches session. Scrolls to "Setup", not the title: with the title off screen, "Betting" matches
   * the tab bar label instead.
   */
  async scrollToTop(): Promise<void> {
    await this.scrollTo(this.setupHeader);
  }

  async goToRollTab(): Promise<RollScreen> {
    await this.tab('Roll').tap();
    return new RollScreen(this.screen);
  }

  async goToSessionsTab(): Promise<SessionsScreen> {
    await this.tab('Sessions').tap();
    return new SessionsScreen(this.screen);
  }

  private async fillField(field: Locator, caption: string, value: string): Promise<void> {
    await this.scrollTo(field);
    await field.tap();
    await field.fill(value);
    await this.finishEditing(caption);
  }

  /**
   * Ends editing, so the field saves on blur. On iOS, tap Done on the bar above the number pad: tapping
   * the caption sometimes left the field focused and unsaved. On Android, tap the caption (there is no
   * Done bar, and keyboard.hide() can send Back). Waits for the keyboard to close.
   */
  private async finishEditing(caption: string): Promise<void> {
    const done = this.screen.getByRole('button', { name: 'Done' });
    if (isIos && (await done.isVisible().catch(() => false))) {
      await done.tap();
    } else {
      await this.screen.getByText(caption, { exact: true }).first().tap();
    }
    for (let i = 0; i < 6; i++) {
      if (!(await this.screen.keyboard.isVisible())) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`The keyboard stayed open after editing "${caption}"`);
  }
}
