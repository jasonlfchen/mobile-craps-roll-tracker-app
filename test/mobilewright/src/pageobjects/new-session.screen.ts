import type { Locator, Screen } from 'mobilewright';

import { isIos } from '../platform';
import { BaseScreen } from './base.screen';
import { RollScreen } from './roll.screen';

type DieSide = 'Left' | 'Right';

export class NewSessionScreen extends BaseScreen {
  readonly title: Locator;
  readonly sessionNameLabel: Locator;
  readonly sessionNameInput: Locator;
  readonly startSessionButton: Locator;
  readonly presetsControl: Locator;
  /**
   * On iOS the notes field's label also carries its placeholder ("Session notes Optional"), and as a
   * multi-line field it has the text role, not textfield. So match its label, not exactly.
   */
  readonly notesInput: Locator;
  readonly customPresetText: Locator;
  /** Shown under each die until both its faces are chosen. */
  readonly chooseFacesHint: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.title = screen.getByText('New session', { exact: true });
    this.sessionNameLabel = screen.getByText('Session name', { exact: true });
    // By role, not label: on iOS the "Session name" caption carries the same label as the field.
    this.sessionNameInput = screen.getByRole('textfield', { name: 'Session name' });
    this.startSessionButton = screen.getByRole('button', { name: 'Start session' });
    this.presetsControl = screen.getByLabel('Dice preset', { exact: true });
    this.notesInput = screen.getByLabel('Session notes', { exact: false });
    this.customPresetText = screen.getByText('Custom (set dice below)', { exact: true });
    this.chooseFacesHint = screen.getByText('Choose a top face, then a front face.', { exact: true });
  }

  /** A face button in the dice pickers, such as "Left die front face 3". */
  faceButton(side: DieSide, kind: 'top' | 'front', value: number): Locator {
    return this.face(side, kind, value);
  }

  /** The hint under a die once both are set, such as "Left face 1 · Right face 6". */
  derivedFacesHint(left: number, right: number): Locator {
    return this.screen.getByText(`Left face ${left} · Right face ${right}`, { exact: true });
  }

  async fillNotes(notes: string): Promise<void> {
    await this.notesInput.tap();
    await this.notesInput.fill(notes);
    if (!isIos) return this.endEditing(this.notesInput, 'Notes');
    // Return adds a line in this multi-line field, so end editing from the name field.
    await this.sessionNameInput.tap();
    await this.endEditing(this.sessionNameInput, 'Session name');
  }

  /**
   * Scrolls the form back to its top, where the name and notes fields are.
   * - iOS: swipes down only while the "Session name" caption is off screen. The form is a sheet, and a
   *   downward drag once the form is at its top drags the sheet down and closes it (seen on a taller
   *   iPhone 17, where two fixed swipes overshot).
   * - Android: two slow downward drags, all the way to the top (extra drag only overscrolls). Stopping
   *   as soon as the caption shows isn't enough there: the keyboard then pushes the caption off screen,
   *   and Android drops off-screen nodes, so fillSessionName can't tap it.
   */
  async scrollToTop(): Promise<void> {
    if (isIos) {
      await this.sessionNameLabel.scrollIntoViewIfNeeded({ direction: 'down', maxSwipes: 4 });
    } else {
      for (let i = 0; i < 2; i++) {
        await this.screen.swipe('down', { distance: 500, duration: 600 });
      }
    }
    await this.sessionNameLabel.waitFor({ state: 'visible' });
    // A tap while the form still coasts lands beside the field and doesn't focus it.
    await this.waitUntilStill(this.sessionNameInput);
  }

  /** Brings Start session into view, to check whether it is enabled. */
  async showStartSession(): Promise<void> {
    await this.startSessionButton.scrollIntoViewIfNeeded();
  }

  /**
   * Closes the form without saving: Back on Android. On iOS the form is a sheet with no close button,
   * so drag it down from its header.
   */
  async close(): Promise<void> {
    if (isIos) {
      // A quick drag sometimes doesn't dismiss the sheet (about 1 run in 3 on the iPhone 16), so drag
      // again while the form is still up.
      for (let i = 0; i < 3; i++) {
        await this.screen.swipe('down', { startY: 95, distance: 550, duration: 120 });
        const hidden = await this.sessionNameInput
          .waitFor({ state: 'hidden', timeout: 2000 })
          .then(() => true)
          .catch(() => false);
        if (hidden) return;
      }
    } else {
      await this.screen.goBack();
    }
  }

  async fillSessionName(name: string): Promise<void> {
    await this.sessionNameInput.tap();
    await this.sessionNameInput.fill(name);
    await this.endEditing(this.sessionNameInput, 'Session name');
  }

  /** Choose a preset from the Presets dropdown by its label, e.g. "Hardways 4/5 4/5". */
  async choosePreset(label: string): Promise<void> {
    await this.presetsControl.tap();
    await this.screen.getByText(label, { exact: true }).tap();
  }

  /** Pick a die's top face, then its front face. Faces are 1–6. */
  async setDie(side: DieSide, top: number, front: number): Promise<void> {
    await this.face(side, 'top', top).tap();
    await this.face(side, 'front', front).tap();
  }

  /**
   * Starting a session dismisses this modal and lands on the Roll tab.
   *
   * On iOS about one tap in 15 to 30 on this button is lost and the form stays open, likely a tap that
   * lands while the scroll that brought the button into view is still settling. Once on CI, the
   * second tap was lost too. So each tap waits for the button to stop moving, and while the form is
   * still open with the button enabled, it taps again, up to three times. That can't create a second
   * session: while a save runs the button reads "Saving…" and is disabled, and a successful save
   * closes the form. The final wait makes lost taps fail here rather than later on the Roll screen.
   */
  async startSession(): Promise<RollScreen> {
    await this.startSessionButton.scrollIntoViewIfNeeded();
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (attempt > 1 && !(await this.startSessionButton.isEnabled().catch(() => false))) break;
      await this.waitUntilStill(this.startSessionButton);
      await this.startSessionButton.tap();
      try {
        await this.title.waitFor({ state: 'hidden', timeout: 3_000 });
        return new RollScreen(this.screen);
      } catch {
        // Still open: the tap was lost, or the save is slow. The next pass checks which.
      }
    }
    await this.title.waitFor({ state: 'hidden' });
    return new RollScreen(this.screen);
  }

  /**
   * Takes focus off a field, which closes the keyboard. The keyboard (and any emoji or GIF panel above it)
   * covers the dice pickers. keyboard.hide() is not used: it can send Back and close the form.
   * - iOS: presses Return. Typing briefly connects a hardware keyboard, which moves the on-screen one away
   *   for up to 2 s. A caption tap then leaves the field focused, so the keyboard comes back.
   * - Android: taps the field's caption. Return closes the keyboard there, but the name field keeps focus.
   */
  private async endEditing(field: Locator, caption: string): Promise<void> {
    if (isIos) {
      // Without focus here, Return would go to another field, such as the notes.
      await this.waitUntilFine(async () =>
        (await field.isFocused()) ? null : `"${caption}" has no focus, so Return was not pressed`,
      );
      await this.screen.pressButton('ENTER');
    } else {
      await this.screen.getByText(caption, { exact: true }).tap();
    }
    await this.waitUntilFine(async () => {
      // isFocused() is also false for a field that isn't there.
      if (!(await field.isVisible())) return `"${caption}" is not visible after typing`;
      if (await field.isFocused()) return `"${caption}" kept focus after typing`;
      if (await this.screen.keyboard.isVisible()) return `The keyboard stayed open after "${caption}" lost focus`;
      return null;
    });
  }

  /** Looks up to six times, half a second apart, until `findProblem` finds none. Throws the last one it found. */
  private async waitUntilFine(findProblem: () => Promise<string | null>): Promise<void> {
    let problem: string | null = null;
    for (let i = 0; i < 6; i++) {
      problem = await findProblem();
      if (problem == null) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`New session form: ${problem}`);
  }

  private face(side: DieSide, kind: 'top' | 'front', value: number): Locator {
    return this.screen.getByLabel(`${side} die ${kind} face ${value}`, { exact: true });
  }
}
