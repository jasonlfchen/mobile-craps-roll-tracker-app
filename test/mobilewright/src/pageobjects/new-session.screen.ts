import type { Locator, Screen } from 'mobilewright';

import { BaseScreen } from './base.screen';
import { RollScreen } from './roll.screen';

type DieSide = 'Left' | 'Right';

export class NewSessionScreen extends BaseScreen {
  readonly title: Locator;
  readonly sessionNameInput: Locator;
  readonly startSessionButton: Locator;

  constructor(screen: Screen) {
    super(screen);
    this.title = screen.getByText('New session', { exact: true });
    this.sessionNameInput = screen.getByLabel('Session name', { exact: true });
    this.startSessionButton = screen.getByRole('button', { name: 'Start session' });
  }

  async fillSessionName(name: string): Promise<void> {
    await this.sessionNameInput.tap();
    await this.sessionNameInput.fill(name);
    // The keyboard covers the lower half of the form, including the dice pickers.
    await this.screen.keyboard.hide();
  }

  /** Pick a die's top face, then its front face. Faces are 1–6. */
  async setDie(side: DieSide, top: number, front: number): Promise<void> {
    await this.face(side, 'top', top).tap();
    await this.face(side, 'front', front).tap();
  }

  /** Starting a session dismisses this modal and lands on the Roll tab. */
  async startSession(): Promise<RollScreen> {
    await this.startSessionButton.scrollIntoViewIfNeeded();
    await this.startSessionButton.tap();
    return new RollScreen(this.screen);
  }

  private face(side: DieSide, kind: 'top' | 'front', value: number): Locator {
    return this.screen.getByLabel(`${side} die ${kind} face ${value}`, { exact: true });
  }
}
