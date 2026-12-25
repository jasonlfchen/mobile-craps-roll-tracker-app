import type { Locator, Screen } from 'mobilewright';

import { BaseScreen } from './base.screen';
import { RollScreen } from './roll.screen';

type DieSide = 'Left' | 'Right';

export class NewSessionScreen extends BaseScreen {
  readonly title: Locator;
  readonly sessionNameLabel: Locator;
  readonly sessionNameInput: Locator;
  readonly startSessionButton: Locator;
  readonly presetsControl: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.title = screen.getByText('New session', { exact: true });
    this.sessionNameLabel = screen.getByText('Session name', { exact: true });
    // By role, not label: on iOS the "Session name" caption carries the same label as the field.
    this.sessionNameInput = screen.getByRole('textfield', { name: 'Session name' });
    this.startSessionButton = screen.getByRole('button', { name: 'Start session' });
    this.presetsControl = screen.getByLabel('Dice preset', { exact: true });
  }

  async fillSessionName(name: string): Promise<void> {
    await this.sessionNameInput.tap();
    await this.sessionNameInput.fill(name);
    // The keyboard (and any emoji or GIF panel above it) covers the dice pickers. Tapping the
    // form label moves focus off the input, which closes the keyboard without touching the
    // modal. keyboard.hide() is not used: it can send BACK and close this modal.
    await this.sessionNameLabel.tap();
    for (let i = 0; i < 6; i++) {
      if (!(await this.screen.keyboard.isVisible())) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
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

  private face(side: DieSide, kind: 'top' | 'front', value: number): Locator {
    return this.screen.getByLabel(`${side} die ${kind} face ${value}`, { exact: true });
  }
}
