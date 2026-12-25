import { $, driver } from '@wdio/globals';

import Page from './page.js';
import { RollPage } from './roll.page.js';
import { isIos } from '../utils/platform.js';

type DieSide = 'Left' | 'Right';

/** The New session form, opened from the New quick action. */
export class NewSessionPage extends Page {
  public get title() {
    return this.text('New session');
  }

  /** The caption above the name field. Tapping it moves focus off the field and closes the keyboard. */
  private get sessionNameLabel() {
    return this.text('Session name');
  }

  /**
   * The name field. On Android only the field has this accessibility id. On iOS the caption above it
   * has the same label (and is listed twice), so match the text field by its type, as
   * ../mobilewright does with getByRole('textfield').
   */
  public get sessionNameInput() {
    return isIos
      ? $('-ios predicate string:type == "XCUIElementTypeTextField" AND name == "Session name"')
      : $('~Session name');
  }

  public get startSessionButton() {
    return $('~Start session');
  }

  /** A face button in the dice pickers, such as "Left die front face 3". */
  public faceButton(side: DieSide, kind: 'top' | 'front', value: number) {
    return $(`~${side} die ${kind} face ${value}`);
  }

  /**
   * Types the session name, then closes the keyboard, which covers the dice pickers. The caption is
   * tapped instead of driver.hideKeyboard(): on Android that sends Back, which closes this form.
   */
  public async fillSessionName(name: string) {
    await this.sessionNameInput.click();
    // Keys typed while the keyboard is still sliding in can be lost (iOS typed "Elore Test" for
    // "Explore Test"), so wait for it, and type again if the field doesn't read back the name.
    await driver.waitUntil(() => driver.isKeyboardShown(), { timeoutMsg: 'The keyboard did not open' });
    for (let attempt = 1; attempt <= 2; attempt++) {
      await this.sessionNameInput.setValue(name);
      if ((await this.sessionNameInput.getText()) === name) break;
    }
    await this.sessionNameLabel.click();
    // Best effort, as in ../mobilewright: wait up to 3 s for the keyboard to go, then carry on. On
    // an iOS simulator with a hardware keyboard connected no keyboard shows, but XCUITest reports
    // one while the field has focus, and tapping the caption doesn't move focus on iOS.
    await driver
      .waitUntil(async () => !(await driver.isKeyboardShown()), { timeout: 3_000, interval: 500 })
      .catch(() => undefined);
  }

  /**
   * Scrolls the form until the element with this accessibility id is on screen. click() doesn't
   * scroll by itself.
   * - Android: WebdriverIO's swipe-based scrollIntoView() (also what tap() falls back to) doesn't
   *   work on this form. Its default container, the first `//android.widget.ScrollView`, is a wrapper that doesn't
   *   scroll, and its swipes start so close to the screen edges that Android takes them as system
   *   gestures (one opened Quick Settings). UiScrollable scrolls the form itself, the only
   *   scrollable view, and returns the element once it is on screen.
   * - iOS: elements below the fold are in the tree, so a tap goes off screen without a scroll.
   *   While the element ends below the window, scroll the form down a step with XCUITest's
   *   `mobile: scroll`. That needs the form's scroll view: the Sessions list behind the sheet is a
   *   scroll view too, but not visible. (Scrolling to the element by name only works for table
   *   cells, which this form has none of. A downward drag at the top of this sheet would close it;
   *   this scroll only moves the content up.)
   */
  private async scrollToId(id: string) {
    if (isIos) {
      const target = $(`~${id}`);
      const { height: windowHeight } = await driver.getWindowRect();
      for (let i = 0; i < 6; i++) {
        const { y } = await target.getLocation();
        const { height } = await target.getSize();
        if (y >= 0 && y + height <= windowHeight) return;
        const form = await $('-ios predicate string:type == "XCUIElementTypeScrollView" AND visible == 1').getElement();
        await driver.execute('mobile: scroll', { elementId: form.elementId, direction: 'down' });
      }
      throw new Error(`"${id}" did not come on screen after scrolling the form`);
    }
    const target = `new UiSelector().description(${JSON.stringify(id)})`;
    await $(`android=new UiScrollable(new UiSelector().scrollable(true)).scrollIntoView(${target})`).waitForExist();
  }

  /** Picks a die's top face, then its front face. Faces are 1–6. */
  public async setDie(side: DieSide, top: number, front: number) {
    for (const [kind, value] of [
      ['top', top],
      ['front', front],
    ] as const) {
      await this.scrollToId(`${side} die ${kind} face ${value}`);
      await this.faceButton(side, kind, value).click();
    }
  }

  /**
   * Starts the session. The form closes and the app lands on the Roll tab.
   *
   * The first tap right after the scroll is often lost on Android (seen 3 runs out of 3), even after
   * waitUntilStill: the form is still settling, and a tap on a moving list only stops it. A tap on the
   * still form works the first time. So, as ../mobilewright's startSession does, tap again while the
   * form is open and the button enabled, up to three times. That can't create a second session: while
   * a save runs the button is disabled, and a successful save closes the form.
   */
  public async startSession() {
    await this.scrollToId('Start session');
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (attempt > 1 && !(await this.startSessionButton.isEnabled().catch(() => false))) break;
      await this.waitUntilStill(this.startSessionButton);
      await this.startSessionButton.click();
      const closed = await this.title.waitForDisplayed({ reverse: true, timeout: 3_000 }).then(
        () => true,
        () => false,
      );
      if (closed) return new RollPage();
    }
    await this.title.waitForDisplayed({ reverse: true });
    return new RollPage();
  }
}
