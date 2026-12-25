import { test, expect } from '../src/fixtures/base';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
import sessionData from './data/session.json';

// Plan: specs/sessions-management.md, scenarios 2.1 and 2.2.
const { formSession } = sessionData;

test.describe('New session form', () => {
  test.beforeEach(async ({ app, device }) => {
    await app.clearData();
    await device.launchApp(app.bundleId);
  });

  test(
    '2.1 The New session form enables Start only for a name and two valid dice',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
    async ({ screen }) => {
      const form = await new SessionsScreen(screen).goToNewSession();
      const { leftDie, rightDie, derivedFaces } = formSession;

      await test.step('An empty form has every front face disabled', async () => {
        await expect(form.title).toBeVisible();
        await expect(form.sessionNameInput).toBeVisible();
        await expect(form.notesInput).toBeVisible();
        await expect(form.customPresetText).toBeVisible();
        for (const side of ['Left', 'Right'] as const) {
          for (let face = 1; face <= 6; face++) {
            await expect(form.faceButton(side, 'front', face)).toBeDisabled();
          }
        }
        // One hint under each die. Not counted: iOS lists each static text twice.
        await expect(form.chooseFacesHint.first()).toBeVisible();
        await form.showStartSession();
        await expect(form.startSessionButton).toBeDisabled();
      });

      await test.step('A top face disables the same and the opposite front face', async () => {
        await form.faceButton('Left', 'top', leftDie.top).tap();
        await expect(form.faceButton('Left', 'top', leftDie.top)).toBeSelected();
        await expect(form.faceButton('Left', 'front', leftDie.top)).toBeDisabled();
        await expect(form.faceButton('Left', 'front', 7 - leftDie.top)).toBeDisabled();
        for (const face of [1, 2, 3, 4, 5, 6].filter((f) => f !== leftDie.top && f !== 7 - leftDie.top)) {
          await expect(form.faceButton('Left', 'front', face)).toBeEnabled();
        }
      });

      await test.step('Both dice set: the derived faces show, Start still needs a name', async () => {
        await form.faceButton('Left', 'front', leftDie.front).tap();
        await form.setDie('Right', rightDie.top, rightDie.front);
        await expect(form.derivedFacesHint(derivedFaces.left, derivedFaces.right).first()).toBeVisible();
        await form.showStartSession();
        await expect(form.startSessionButton).toBeDisabled();
      });

      await test.step('A name enables Start; notes are optional', async () => {
        await form.scrollToTop();
        await form.fillSessionName(formSession.name);
        await form.fillNotes(formSession.notes);
        await form.showStartSession();
        await expect(form.startSessionButton).toBeEnabled();
      });

      await test.step('Start opens the session on Roll', async () => {
        const roll = await form.startSession();
        await expect(roll.sessionName(formSession.name)).toBeVisible();
        await expect(roll.diceHeader(formSession.diceHeader)).toBeVisible();
        await expect(roll.rollHeading).toBeVisible();
      });
    },
  );

  test(
    '2.2 Double tapping New opens one form',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
    async ({ screen }) => {
      const sessions = new SessionsScreen(screen);
      const form = await sessions.doubleTapNew();
      await expect(form.sessionNameInput).toBeVisible();
      await form.close();
      await expect(form.sessionNameInput).toBeHidden();
      await expect(sessions.newButton).toBeVisible();
      await expect(sessions.noActiveSessionText).toBeVisible();
    },
  );
});
