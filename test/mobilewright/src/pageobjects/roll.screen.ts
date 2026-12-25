import type { Locator, Screen } from 'mobilewright';

import { BaseScreen } from './base.screen';
import { BettingScreen } from './betting.screen';
import { DiceCoachScreen } from './dice-coach.screen';
import { SessionsScreen } from './sessions.screen';
import { StatsScreen } from './stats.screen';

export class RollScreen extends BaseScreen {
  readonly rollHeading: Locator;
  readonly dieHint: Locator;
  readonly leftDieNotSet: Locator;
  readonly rightDieNotSet: Locator;
  /** The button under the keypad. It reads "Cancel" while a roll is half entered or being edited. */
  readonly undoButton: Locator;
  readonly cancelButton: Locator;
  readonly deleteRollButton: Locator;
  readonly doneEditingButton: Locator;
  readonly noRollsText: Locator;
  readonly emptyListHint: Locator;
  readonly rightDieHint: Locator;
  readonly editHint: Locator;
  readonly comeOutText: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.rollHeading = screen.getByText('Roll 1', { exact: true });
    this.dieHint = screen.getByText('Tap the left die, then the right die.', { exact: true });
    this.leftDieNotSet = screen.getByLabel('Left die not set', { exact: true });
    this.rightDieNotSet = screen.getByLabel('Right die not set', { exact: true });
    this.undoButton = screen.getByRole('button', { name: 'Undo' });
    this.cancelButton = screen.getByRole('button', { name: 'Cancel' });
    this.deleteRollButton = screen.getByRole('button', { name: 'Delete roll' });
    this.doneEditingButton = screen.getByRole('button', { name: 'Done editing' });
    this.noRollsText = screen.getByText('No rolls yet', { exact: true });
    this.emptyListHint = screen.getByText('Each roll you enter appears here, newest first.', { exact: true });
    this.rightDieHint = screen.getByText('Now tap the right die.', { exact: true });
    this.editHint = screen.getByText('Tap both dice to replace this roll.', { exact: true });
    this.comeOutText = screen.getByText('Come-out', { exact: true });
  }

  /** The dice line under the session name, such as "Left 4/5 · Right 4/5" (top/front of each die). */
  diceHeader(text: string): Locator {
    return this.screen.getByText(text, { exact: true });
  }

  /** The header's "Roll N": the number the next roll is saved under. */
  nextRollHeading(n: number): Locator {
    return this.screen.getByText(`Roll ${n}`, { exact: true });
  }

  /** The header's "Editing N" while a roll is being edited. */
  editingHeading(n: number): Locator {
    return this.screen.getByText(`Editing ${n}`, { exact: true });
  }

  /** The edit bar's "Editing roll N". */
  editBar(n: number): Locator {
    return this.screen.getByText(`Editing roll ${n}`, { exact: true });
  }

  /** Table state under the header, such as "Point: 4". */
  tableState(text: string): Locator {
    return this.screen.getByText(text, { exact: true });
  }

  /** One die in the header, labelled "Left die 2" or "Left die not set". */
  headerDie(side: 'Left' | 'Right', face: number): Locator {
    return this.screen.getByLabel(`${side} die ${face}`, { exact: true });
  }

  /** A row in "Recent rolls" by its whole label, such as "Roll 1, 1 and 2, total 3, craps". */
  rollRow(label: string): Locator {
    return this.screen.getByRole('button', { name: label });
  }

  /** Keypad button for one face. Selected while it is the half-entered left die. */
  keypadFace(value: number): Locator {
    return this.dieFace(value);
  }

  /**
   * Logs one roll from the keypad and waits for its row. The keypad is disabled while a save runs,
   * so a tap before the row appears could be dropped.
   */
  async logRoll(left: number, right: number, rowLabel: string): Promise<void> {
    await this.dieFace(left).tap();
    await this.dieFace(right).tap();
    await this.rollRow(rowLabel).waitFor({ state: 'visible' });
  }

  /** Logs rolls in order, waiting for each row (see logRoll). */
  async logRolls(rolls: readonly { left: number; right: number; label: string }[]): Promise<void> {
    for (const r of rolls) await this.logRoll(r.left, r.right, r.label);
  }

  /** Taps a "Recent rolls" row, scrolling it clear of the tab bar first. Tapping a row starts editing it. */
  async tapRow(label: string): Promise<void> {
    const row = this.rollRow(label);
    await this.scrollTo(row);
    await row.tap();
  }

  /** Scrolls a row into view, for checking it. */
  async showRow(label: string): Promise<Locator> {
    const row = this.rollRow(label);
    await this.scrollTo(row);
    return row;
  }

  /** Scrolls back to the header and keypad. */
  async scrollToTop(): Promise<void> {
    await this.scrollTo(this.undoButton.or(this.cancelButton));
  }

  /** Static text in an open dialog, such as its title. */
  dialogText(text: string): Locator {
    return this.screen.getByText(text, { exact: true });
  }

  /** Taps Delete roll and returns the confirmation dialog, still open. The wait starts before the tap. */
  async openDeleteDialog() {
    const dialog = this.screen.waitForEvent('dialog');
    await this.deleteRollButton.tap();
    return dialog;
  }

  /** Session name shown in the Roll header. */
  sessionName(name: string): Locator {
    return this.screen.getByText(name, { exact: true }).first();
  }

  /**
   * A row in "Recent rolls", labelled like "Roll 10, 3 and 6, total 9", and then, when the roll
   * decides something, the outcome ("Roll 1, 3 and 4, total 7, natural"). The outcome is left to
   * the app; the row is matched on the dice and total alone.
   */
  recentRoll(seq: number, left: number, right: number, total: number): Locator {
    return this.screen.getByRole('button', {
      name: new RegExp(`^Roll ${seq}, ${left} and ${right}, total ${total}(, .+)?$`),
    });
  }

  /** Enter one roll: the left die, its face, then the right die and its face. */
  async enterRoll(left: number, right: number): Promise<void> {
    await this.leftDieNotSet.tap();
    await this.dieFace(left).tap();
    await this.rightDieNotSet.tap();
    await this.dieFace(right).tap();
  }

  async goToSessionsTab(): Promise<SessionsScreen> {
    await this.tab('Sessions').tap();
    return new SessionsScreen(this.screen);
  }

  async goToDiceCoachTab(): Promise<DiceCoachScreen> {
    await this.tab('Dice Coach').tap();
    return new DiceCoachScreen(this.screen);
  }

  async goToBettingTab(): Promise<BettingScreen> {
    await this.tab('Betting').tap();
    return new BettingScreen(this.screen);
  }

  async goToStatsTab(): Promise<StatsScreen> {
    await this.tab('Stats').tap();
    return new StatsScreen(this.screen);
  }

  private dieFace(value: number): Locator {
    return this.screen.getByLabel(`Die face ${value}`, { exact: true });
  }
}
