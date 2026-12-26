import { test, expect } from '../src/fixtures/base';
import type { DiceCoachScreen } from '../src/pageobjects/dice-coach.screen';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
import { findSample } from '../src/utils/sample-sessions';
import sampleData from './data/bonetracker-sessions.json';
import rollData from './data/rolls.json';
import sessionData from './data/session.json';

// Plan: specs/dice-coach.md. No test presses Get recap or Find strategy ideas: each calls a paid model API.
const { coachSession, diceCoach: text } = sessionData;
const { rolls: threeRolls, diceCoach: short } = rollData.threeRolls;
const { seedAlert, julyCoach } = sampleData;
const july = findSample(sampleData.sessions, 'BoneTracker July');

test.describe('Dice Coach', () => {
  test.beforeEach(async ({ app, device }) => {
    await app.clearData();
    await device.launchApp(app.bundleId);
  });

  test(
    '1.1 With no session, Dice Coach says a session is needed',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P2' } },
    async ({ screen }) => {
      const coach = await new SessionsScreen(screen).goToDiceCoachTab();
      await expect(coach.emptyStateText('No session selected')).toBeVisible();
      await expect(coach.emptyStateText(text.noSessionMessage)).toBeVisible();
      await expect(coach.recapHeading).toBeHidden();
      await expect(coach.edgeFinderHeading).toBeHidden();
    },
  );

  test(
    '1.2 A short session explains the recap and Edge finder minimums',
    { tag: ['@smoke'], annotation: { type: 'priority', description: 'P1' } },
    async ({ screen }) => {
      const roll = await new SessionsScreen(screen).startSessionWithRolls(
        coachSession.name,
        coachSession.preset,
        threeRolls,
      );
      const coach = await roll.goToDiceCoachTab();

      await test.step('Title and session', async () => {
        await expect(coach.title).toBeVisible();
        await expect(coach.sessionName(coachSession.name)).toBeVisible();
      });

      await test.step('The recap needs 36 rolls', async () => {
        await expect(coach.recapHeading).toBeVisible();
        await expect(coach.text(short.recapMinimum)).toBeVisible();
        await expect(coach.getRecapButton).toBeDisabled();
        await expect(coach.text(text.recapPrivacy)).toBeVisible();
      });

      await test.step('The Edge finder needs 360 rolls and offers no ideas', async () => {
        await expect(await coach.show(coach.edgeFinderHeading)).toBeVisible();
        await expect(await coach.show(coach.text(short.edgeMinimum))).toBeVisible();
        await expect(await coach.show(coach.text(text.disclaimer))).toBeVisible();
        await expect(coach.findIdeasButton).toHaveCount(0);
      });
    },
  );

  test.describe('with the July sample session', () => {
    let coach: DiceCoachScreen;

    test.beforeEach(async ({ screen }) => {
      // Seeding about 4,200 rolls takes several seconds on the emulator.
      test.setTimeout(180_000);
      const sessions = new SessionsScreen(screen);
      expect(await sessions.loadSampleSessions()).toBe(seedAlert.added);
      await sessions.selectSession(july.name, july.rollCount);
      // July is the last row: the list scrolls past the hero card to reach it, so go back up.
      await sessions.scrollToTop();
      await expect(sessions.activeSessionName(july.name)).toBeVisible();
      coach = await sessions.goToDiceCoachTab();
      await expect(coach.sessionName(july.name)).toBeVisible();
    });

    test(
      '2.1 A sample session shows its findings and the Edge finder summary',
      { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
      async () => {
        await test.step('Recap findings, and Get recap is enabled', async () => {
          for (const finding of julyCoach.recapFindings) {
            await expect(await coach.show(coach.text(finding))).toBeVisible();
          }
          await expect(await coach.show(coach.getRecapButton)).toBeEnabled();
        });

        await test.step('Edge finder summary', async () => {
          await expect(await coach.show(coach.text(julyCoach.edgeSummary))).toBeVisible();
        });

        // Each check scrolls further down the card, so the headers and lines are met in the plan's order.
        await test.step('Sections, the lines between 7s, and the pressing note', async () => {
          const [fairDice, between7s, pressing, ideas] = julyCoach.sections;
          await expect(await coach.show(coach.text(fairDice))).toBeVisible();
          await expect(await coach.show(coach.text(between7s))).toBeVisible();
          for (const line of julyCoach.between7s) {
            await expect(await coach.show(coach.text(line))).toBeVisible();
          }
          await expect(await coach.show(coach.text(pressing))).toBeVisible();
          await expect(await coach.show(coach.text(julyCoach.pressingNote))).toBeVisible();
          await expect(await coach.show(coach.text(ideas))).toBeVisible();
        });

        await test.step('Find strategy ideas is enabled', async () => {
          await expect(await coach.show(coach.findIdeasButton)).toBeEnabled();
        });
      },
    );

    test(
      '2.2 The per-bet rows show each bet against fair dice, and each press style',
      { tag: ['@regression'], annotation: { type: 'priority', description: 'P2' } },
      async () => {
        // On iOS only the row's label is listed, not its visible lines, so the whole label is matched.
        await expect(await coach.show(coach.row(julyCoach.firstFairDiceRow))).toBeVisible();
        await expect(await coach.show(coach.row(julyCoach.firstPressRow))).toBeVisible();
      },
    );
  });
});
