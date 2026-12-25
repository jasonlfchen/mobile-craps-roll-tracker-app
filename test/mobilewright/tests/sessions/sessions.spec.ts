import { test, expect } from '../../src/fixtures/base';
import { isIos } from '../../src/platform';
import { SessionsScreen } from '../../src/pageobjects/sessions.screen';
import sampleData from '../data/bonetracker-sessions.json';
import sessionData from '../data/session.json';

// Plan: specs/sessions-management.md, scenarios 1.x and 3.1. The New session form (2.x) is in new-session.spec.ts.
const { seedAlert, sessions: samples } = sampleData;
const { soloSession, deleteDialog, presetDiceHeader } = sessionData;
const sample = (name: string) => {
  const found = samples.find((s) => s.name.startsWith(name));
  if (!found) throw new Error(`no sample session "${name}"`);
  return found;
};
const july = sample('BoneTracker July');
const august = sample('BoneTracker August');
const september = sample('BoneTracker September');
const october = sample('BoneTracker October');

test.describe('Sessions management', () => {
  test.beforeEach(async ({ app, device }) => {
    await app.clearData();
    await device.launchApp(app.bundleId);
  });

  test.describe('with the sample sessions', () => {
    let sessions: SessionsScreen;

    test.beforeEach(async ({ screen }) => {
      // Seeding about 4,200 rolls takes several seconds on the emulator.
      test.setTimeout(180_000);
      sessions = new SessionsScreen(screen);
      expect(await sessions.loadSampleSessions()).toBe(seedAlert.added);
    });

    test(
      '1.1 One tap selects a session and the hero card shows it',
      { tag: ['@smoke'], annotation: { type: 'priority', description: 'P1' } },
      async () => {
        await test.step('October is active after loading', async () => {
          await expect(sessions.activeSessionName(october.name)).toBeVisible();
          for (const figure of [String(october.rollCount), october.srr, october.bsr, october.sevens]) {
            await expect(sessions.heroFigure(figure)).toBeVisible();
          }
        });

        await test.step('One tap on September selects it', async () => {
          await sessions.selectSession(september.name, september.rollCount);
          expect(await sessions.isTabSelected('Sessions')).toBe(true);
          await expect(sessions.row(september.name, september.rollCount)).toBeSelected();
          // The name updates before the figures, so each check waits.
          await expect(sessions.activeSessionName(september.name)).toBeVisible();
          for (const figure of [String(september.rollCount), september.srr, september.bsr, september.sevens]) {
            await expect(sessions.heroFigure(figure)).toBeVisible();
          }
        });
      },
    );

    test(
      '1.2 Double tap opens the session on the Roll tab',
      { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
      async () => {
        // Pending a decision (see specs/sessions-management.md 1.2): on iOS the test tool's two taps don't
        // reach the app within its 300 ms double-tap window, so the row is selected but Roll doesn't open.
        // A double tap by hand works on iOS. Reported as fixme, not skipped silently.
        test.fixme(isIos, "iOS: the tool's two taps arrive too far apart for the app's 300 ms double tap");
        const roll = await sessions.openSession(august.name, august.rollCount);
        await expect(roll.sessionName(august.name)).toBeVisible();
        await expect(roll.diceHeader(presetDiceHeader)).toBeVisible();
        await expect(roll.nextRollHeading(august.rollCount + 1)).toBeVisible();
        await expect(roll.comeOutText).toBeVisible();
        await expect(roll.rollRow(august.lastRoll!)).toBeVisible();
        // Checked last: the Roll screen above has loaded, so the tab switch has finished.
        expect(await roll.isTabSelected('Roll')).toBe(true);
      },
    );

    test(
      '1.3 Switching sessions changes the Roll and Stats tabs',
      { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
      async () => {
        await test.step('Roll shows October', async () => {
          const roll = await sessions.goToRoll();
          await expect(roll.sessionName(october.name)).toBeVisible();
          await expect(roll.nextRollHeading(october.rollCount + 1)).toBeVisible();
          await roll.goToSessionsTab();
        });

        await test.step('Select July', async () => {
          await sessions.selectSession(july.name, july.rollCount);
          await expect(sessions.activeSessionName(july.name)).toBeVisible();
          for (const figure of [String(july.rollCount), july.srr, july.bsr, july.sevens]) {
            await expect(sessions.heroFigure(figure)).toBeVisible();
          }
        });

        const roll = await test.step('Roll shows July', async () => {
          await sessions.scrollToTop();
          const roll = await sessions.goToRoll();
          await expect(roll.sessionName(july.name)).toBeVisible();
          await expect(roll.nextRollHeading(july.rollCount + 1)).toBeVisible();
          await expect(roll.rollRow(july.lastRoll!)).toBeVisible();
          return roll;
        });

        await test.step('Stats shows July', async () => {
          const stats = await roll.goToStatsTab();
          await expect(stats.sessionName(july.name)).toBeVisible();
          await expect(stats.rollCountTile(july.rollCount)).toBeVisible();
        });
      },
    );

    test(
      '1.4 Delete asks to confirm, and Cancel keeps the session',
      { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
      async () => {
        await sessions.revealDelete(september.name, september.rollCount);
        const dialog = await sessions.openDeleteDialog(september.name);
        // dialog.title() is empty on Android (Mobilewright looks for an "alertTitle" id; this alert uses
        // "alert_title"), so the title is checked as text on screen.
        await expect(sessions.dialogText(deleteDialog.title)).toBeVisible();
        expect(dialog.message()).toBe(deleteDialog.withRolls);
        await dialog.dismiss();
        // On iOS the swiped row leaves the tree while Delete shows, so look it up again.
        await expect(await sessions.sessionRow(september.name, september.rollCount)).toBeVisible();
      },
    );

    test(
      '1.5 Deleting the active session removes it and selects the most recent one',
      { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
      async () => {
        await sessions.selectSession(september.name, september.rollCount);
        await expect(sessions.heroFigure(String(september.rollCount))).toBeVisible();

        await test.step('Delete September', async () => {
          await sessions.revealDelete(september.name, september.rollCount);
          const dialog = await sessions.openDeleteDialog(september.name);
          await dialog.accept();
          await expect(sessions.row(september.name, september.rollCount)).toHaveCount(0);
          for (const other of [october, august, july]) {
            await expect(await sessions.sessionRow(other.name, other.rollCount)).toBeVisible();
          }
        });

        await test.step('October becomes active', async () => {
          await sessions.scrollToTop();
          await expect(sessions.activeSessionName(october.name)).toBeVisible();
          for (const figure of [String(october.rollCount), october.srr, october.bsr, october.sevens]) {
            await expect(sessions.heroFigure(figure)).toBeVisible();
          }
        });
      },
    );
  });

  test(
    '1.6 Deleting the only session returns to the empty state',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P2' } },
    async ({ screen }) => {
      const start = new SessionsScreen(screen);
      const roll = await start.startPresetSession(soloSession.name, soloSession.preset);
      const sessions = await roll.goToSessionsTab();

      await test.step('The dialog names the session without a roll count', async () => {
        await sessions.revealDelete(soloSession.name, 0);
        const dialog = await sessions.openDeleteDialog(soloSession.name);
        await expect(sessions.dialogText(deleteDialog.title)).toBeVisible();
        expect(dialog.message()).toBe(deleteDialog.empty);
        await dialog.accept();
      });

      await test.step('Back to the first-launch state', async () => {
        await expect(sessions.noActiveSessionText).toBeVisible();
        await expect(sessions.createOneText).toBeVisible();
        await expect(sessions.noSessionsText).toBeVisible();
        await expect(sessions.noSessionsHint).toBeVisible();
        await expect(sessions.newButton).toBeEnabled();
        await expect(sessions.rollButton).toBeDisabled();
        await expect(sessions.statsButton).toBeDisabled();
      });
    },
  );

  test(
    '3.1 With no session, the Roll, Stats, Betting and Dice Coach tabs explain what to do',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P2' } },
    async ({ screen }) => {
      const sessions = new SessionsScreen(screen);
      const tabs = [
        { tab: 'Roll', message: 'Create a session, then start rolling.' },
        { tab: 'Stats', message: 'Stats appear once you have a session with rolls.' },
        { tab: 'Betting', message: "Betting runs on a session's rolls. Start a session first." },
        { tab: 'Dice Coach', message: 'The recap appears once you have a session with rolls.' },
      ] as const;

      for (const { tab, message } of tabs) {
        await test.step(`${tab} explains what to do`, async () => {
          await sessions.goToTab(tab);
          await expect(sessions.emptyStateText('No session selected')).toBeVisible();
          await expect(sessions.emptyStateText(message)).toBeVisible();
          await expect(sessions.emptyStateNewSession).toBeVisible();
        });
      }

      await test.step('New session opens the form, and closing it returns to the tab', async () => {
        const form = await sessions.openNewSessionFromEmptyState();
        // The tab's button caption is also "New session", so the form is checked by its name field.
        await expect(form.sessionNameInput).toBeVisible();
        await form.close();
        await expect(form.sessionNameInput).toBeHidden();
        await expect(sessions.emptyStateText(tabs[3].message)).toBeVisible();
      });
    },
  );
});
