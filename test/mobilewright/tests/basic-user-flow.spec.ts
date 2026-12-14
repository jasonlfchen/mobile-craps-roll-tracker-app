import { test, expect } from '../src/fixtures/base';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
import data from './data/session.json';

const { session } = data;

test.describe('Basic user flow', () => {
  test.beforeEach(async ({ app, device }) => {
    await app.clearData();
    await device.launchApp(app.bundleId);
  });

  test(
    'create a session and move between Sessions, Roll and Stats',
    { tag: ['@smoke', '@critical'], annotation: { type: 'priority', description: 'P0' } },
    async ({ screen }) => {
      const sessions = new SessionsScreen(screen);

      await test.step('Start on Sessions with no active session', async () => {
        await expect(sessions.noActiveSessionText).toBeVisible();
        await expect(sessions.newButton).toBeEnabled();
        await expect(sessions.rollButton).not.toBeEnabled();
        await expect(sessions.statsButton).not.toBeEnabled();
      });

      const roll = await test.step('Create a session', async () => {
        const newSession = await sessions.goToNewSession();
        await newSession.fillSessionName(session.name);
        await newSession.setDie('Left', session.leftDie.top, session.leftDie.front);
        await newSession.setDie('Right', session.rightDie.top, session.rightDie.front);
        return newSession.startSession();
      });

      await test.step('Session starts on the Roll tab', async () => {
        await expect(roll.rollHeading).toBeVisible();
        await expect(roll.dieHint).toBeVisible();
        await expect(roll.sessionName(session.name)).toBeVisible();
      });

      const sessionsAfterCreate = await test.step('Return to Sessions', async () => {
        return roll.goToSessionsTab();
      });

      await test.step('Sessions shows the active session and enables Roll and Stats', async () => {
        await expect(sessionsAfterCreate.activeSessionName(session.name)).toBeVisible();
        await expect(sessionsAfterCreate.rollButton).toBeEnabled();
        await expect(sessionsAfterCreate.statsButton).toBeEnabled();
      });

      const rollFromSessions = await test.step('Open Roll from the Sessions quick action', async () => {
        return sessionsAfterCreate.goToRoll();
      });

      await test.step('Roll screen is shown', async () => {
        await expect(rollFromSessions.rollHeading).toBeVisible();
      });

      const sessionsAgain = await test.step('Return to Sessions', async () => {
        return rollFromSessions.goToSessionsTab();
      });

      await test.step('Open Stats from the Sessions quick action', async () => {
        const stats = await sessionsAgain.goToStats();
        await expect(stats.title).toBeVisible();
        await expect(stats.sessionName(session.name)).toBeVisible();
      });
    },
  );
});
