import type { Locator, Screen } from 'mobilewright';

import { BaseScreen } from './base.screen';
import { BettingScreen } from './betting.screen';
import { DiceCoachScreen } from './dice-coach.screen';
import { NewSessionScreen } from './new-session.screen';
import { RollScreen } from './roll.screen';
import { StatsScreen } from './stats.screen';

export class SessionsScreen extends BaseScreen {
  readonly newButton: Locator;
  readonly rollButton: Locator;
  readonly statsButton: Locator;
  readonly noActiveSessionText: Locator;
  /** Dev builds only. Shown above the session list. */
  readonly loadSampleSessionsButton: Locator;
  readonly createOneText: Locator;
  readonly noSessionsText: Locator;
  readonly noSessionsHint: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.newButton = screen.getByRole('button', { name: 'New' });
    this.rollButton = screen.getByRole('button', { name: 'Roll' });
    this.statsButton = screen.getByRole('button', { name: 'Stats' });
    this.noActiveSessionText = screen.getByText('No active session', { exact: true });
    this.loadSampleSessionsButton = screen.getByRole('button', { name: 'Load sample sessions (dev only)' });
    this.createOneText = screen.getByText('Create one to begin rolling', { exact: true });
    this.noSessionsText = screen.getByText('No sessions yet', { exact: true });
    this.noSessionsHint = screen.getByText('Start a session to set your dice set and log rolls.', { exact: true });
  }

  /**
   * A figure in the hero card ("675", "7.26"). The card is at the top and comes first in the tree,
   * and the rows below show counts only inside longer text, so take the first exact match.
   */
  heroFigure(text: string): Locator {
    return this.screen.getByText(text, { exact: true }).first();
  }

  /** A session row by its label, without scrolling. */
  row(name: string, rollCount: number): Locator {
    return this.screen.getByRole('button', { name: `${name}, ${rollCount} rolls` });
  }

  /** The Delete button behind a row. On iOS it is in the tree only after the row is swiped. */
  deleteButton(name: string): Locator {
    return this.screen.getByRole('button', { name: `Delete ${name}` });
  }

  /**
   * Swipes a row to the left until its Delete button shows, up to 3 swipes.
   * A visible Delete button doesn't prove the row opened: on Android it is in the tree, transparent,
   * behind the closed row. So the row counts as open only once its right edge is clear of Delete's left
   * edge, or (iOS) the row has left the tree. A swipe that didn't open the row was seen on Android; the
   * Delete tap then landed on the row and no dialog came.
   */
  async revealDelete(name: string, rollCount: number): Promise<void> {
    const deleteButton = this.deleteButton(name);
    for (let i = 0; i < 3; i++) {
      const row = await this.sessionRow(name, rollCount);
      await row.swipe({ direction: 'left' });
      for (let check = 0; check < 4; check++) {
        const del = await deleteButton.boundingBox({ timeout: 500 }).catch(() => null);
        const box = await row.boundingBox({ timeout: 500 }).catch(() => null);
        if (del && (box == null || box.x + box.width <= del.x)) {
          await this.waitUntilStill(deleteButton);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    throw new Error(`revealDelete: the ${name} row did not open`);
  }

  /** Taps a revealed Delete button and returns the confirmation dialog, still open. The wait starts before the tap. */
  async openDeleteDialog(name: string) {
    const dialog = this.screen.waitForEvent('dialog');
    await this.deleteButton(name).tap();
    return dialog;
  }

  /** Static text in an open dialog, such as its title. */
  dialogText(text: string): Locator {
    return this.screen.getByText(text, { exact: true });
  }

  /**
   * Double taps a row, which selects the session and opens it on the Roll tab. The row recognises a
   * native double tap; locator.doubleTap() sends one through the patched driver (see patches/).
   */
  async openSession(name: string, rollCount: number): Promise<RollScreen> {
    const row = await this.sessionRow(name, rollCount);
    await row.doubleTap();
    return new RollScreen(this.screen);
  }

  /**
   * Two separate taps at the element's centre. Unlike a native double tap, which a React Native
   * Pressable receives as one press on iOS, these reach the app as two presses (about 0.5 s apart on iOS).
   */
  private async tapTwice(locator: Locator): Promise<void> {
    const box = await locator.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await this.screen.tap(x, y);
    await new Promise((resolve) => setTimeout(resolve, 120));
    await this.screen.tap(x, y);
  }

  /**
   * Taps "Load sample sessions (dev only)", dismisses the result alert and waits for the sample rows.
   * Returns the alert's message so the test can check it.
   */
  async loadSampleSessions(): Promise<string> {
    // Seeding about 4,200 rolls takes longer than the default 5 s dialog wait. The wait starts before the tap.
    const alert = this.screen.waitForEvent('dialog', { timeout: 60_000 });
    await this.loadSampleSessionsButton.tap();
    const dialog = await alert;
    const message = dialog.message();
    await dialog.accept();
    // The alert shows when the list reload has only started. The sample rows then land above any older
    // session, so a row the test already found can be pushed off screen. All rows arrive together, so
    // once one sample row shows, the list is final.
    await this.screen
      .getByRole('button', { name: /^BoneTracker .+, \d+ rolls$/ })
      .first()
      .waitFor({ state: 'visible', timeout: 20_000 });
    return message;
  }

  /**
   * Session row, labelled like "BoneTracker July 2025, 738 rolls". Scrolled into view first, because
   * the list can run below the fold.
   */
  async sessionRow(name: string, rollCount: number): Promise<Locator> {
    const row = this.screen.getByRole('button', { name: `${name}, ${rollCount} rolls` });
    await this.scrollTo(row);
    return row;
  }

  /** Selects a session with one tap, as the app does. Double tapping would open the Roll screen. */
  async selectSession(name: string, rollCount: number): Promise<void> {
    const row = await this.sessionRow(name, rollCount);
    await row.tap();
  }

  /** Name of the active session in the hero card. The session row below repeats the name, so take the first match. */
  activeSessionName(name: string): Locator {
    return this.screen.getByText(name, { exact: true }).first();
  }

  /**
   * Scrolls back up to the hero card and quick actions: swipes down until the "Sessions" title, the
   * first thing on the page, is on screen. It checks before each swipe, so a page already at the top is
   * not swiped. A swipe there only bounces the list, and on Android the tap that follows can be lost
   * (seen as a Stats quick action that did not open Stats).
   *
   * The tab bar's "Sessions" label matches the same text, so a match below the tab bar's top edge is
   * the tab, not the title.
   */
  async scrollToTop(): Promise<void> {
    const title = this.screen.getByText('Sessions', { exact: true }).first();
    const bottom = (await this.tab('Sessions').boundingBox()).y;
    for (let i = 0; i < 8; i++) {
      const box = await title.boundingBox({ timeout: 500 }).catch(() => null);
      if (box && box.y >= 0 && box.y < bottom) {
        await this.waitUntilStill(title);
        return;
      }
      await this.screen.swipe('down', { startY: bottom / 2, distance: bottom / 3, duration: 900 });
    }
    throw new Error('scrollToTop: the Sessions title did not come back on screen');
  }

  /** Taps the round "New session" button on a tab's empty state. */
  async openNewSessionFromEmptyState(): Promise<NewSessionScreen> {
    await this.emptyStateNewSession.tap();
    return new NewSessionScreen(this.screen);
  }

  /**
   * Taps New twice in quick succession: two presses, as a fast double tap gives. The app should open one form.
   * Right after launch both taps were once lost on a busy Android emulator (no form at all, New not moved),
   * so if no form comes within 5 s, the pair is sent once more. The test still checks there is one form.
   */
  async doubleTapNew(): Promise<NewSessionScreen> {
    const form = new NewSessionScreen(this.screen);
    await this.waitUntilStill(this.newButton);
    for (let i = 0; i < 2; i++) {
      await this.tapTwice(this.newButton);
      const opened = await form.sessionNameInput
        .waitFor({ state: 'visible', timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      if (opened) break;
    }
    return form;
  }

  async goToNewSession(): Promise<NewSessionScreen> {
    await this.newButton.tap();
    return new NewSessionScreen(this.screen);
  }

  /** Starts a preset session, then logs these rolls on the Roll tab. */
  async startSessionWithRolls(
    name: string,
    preset: string,
    rolls: readonly { left: number; right: number; label: string }[],
  ): Promise<RollScreen> {
    const roll = await this.startPresetSession(name, preset);
    await roll.logRolls(rolls);
    return roll;
  }

  /** Creates a session with the given name and dice preset, and lands on the Roll tab. */
  async startPresetSession(name: string, preset: string): Promise<RollScreen> {
    const newSession = await this.goToNewSession();
    await newSession.fillSessionName(name);
    await newSession.choosePreset(preset);
    return newSession.startSession();
  }

  async goToDiceCoachTab(): Promise<DiceCoachScreen> {
    await this.tab('Dice Coach').tap();
    return new DiceCoachScreen(this.screen);
  }

  async goToBettingTab(): Promise<BettingScreen> {
    await this.tab('Betting').tap();
    return new BettingScreen(this.screen);
  }

  async goToRoll(): Promise<RollScreen> {
    await this.rollButton.tap();
    return new RollScreen(this.screen);
  }

  async goToStats(): Promise<StatsScreen> {
    await this.statsButton.tap();
    return new StatsScreen(this.screen);
  }
}
