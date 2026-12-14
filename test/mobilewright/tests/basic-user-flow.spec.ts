import { test, expect } from '../src/fixtures/base';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
import data from './data/session.json';
import rollData from './data/rolls.json';

const { session, presetSession } = data;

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

  test(
    'log 10 rolls with a preset and check Stats',
    { tag: '@regression', annotation: { type: 'priority', description: 'P1' } },
    async ({ screen }) => {
      // 10 rolls plus the Stats checks take longer than the default 30 s test timeout.
      test.setTimeout(180_000);
      const sessions = new SessionsScreen(screen);

      const roll = await test.step('Create a session with the Hardways preset', async () => {
        const newSession = await sessions.goToNewSession();
        await newSession.fillSessionName(presetSession.name);
        await newSession.choosePreset(presetSession.preset);
        return newSession.startSession();
      });

      await test.step('Log 10 rolls, checking each one appears in Recent rolls', async () => {
        for (const [index, r] of rollData.rolls.entries()) {
          await roll.enterRoll(r.left, r.right);
          await expect(roll.recentRoll(index + 1, r.left, r.right, r.total)).toBeVisible();
        }
      });

      await test.step('Stats match the 10 rolls', async () => {
        const stats = await roll.goToStatsTab();
        const expected = rollData.stats;

        await expect(stats.rollCountTile(expected.rollCount)).toBeVisible();
        await expect(stats.srrTile(expected.srr)).toBeVisible();
        await expect(stats.bsrTile(expected.bsr)).toBeVisible();
        await expect(stats.runningSrrChart(expected.runningSrrLabel)).toBeVisible();
        await expect(await stats.distributionTotal(expected.rollCount)).toBeVisible();

        for (const [total, tossed] of Object.entries(expected.tossed)) {
          const row = await stats.numberRow(Number(total), tossed);
          await expect(row).toBeVisible();
        }
      });
    },
  );
});
