import { expect } from '@wdio/globals';

import { SessionsPage } from '../pageobjects/sessions.page.js';
import data from '../data/session.json' with { type: 'json' };

// Plan: ../mobilewright/specs/basic-user-flow.md. Mirrors ../mobilewright/tests/basic-user-flow.spec.ts.
const { session } = data;

describe('Basic user flow', () => {
  const sessions = new SessionsPage();

  beforeEach(async () => {
    await sessions.launchClean();
  });

  it('1.1 create a session and move between Sessions, Roll and Stats @smoke @critical P0', async () => {
    // Start on Sessions with no active session.
    await expect(sessions.noActiveSessionText).toBeDisplayed();
    await expect(sessions.newButton).toBeEnabled();
    await expect(await sessions.rollButton()).toBeDisabled();
    await expect(await sessions.statsButton()).toBeDisabled();

    // Create a session.
    const newSession = await sessions.goToNewSession();
    await newSession.fillSessionName(session.name);
    await newSession.setDie('Left', session.leftDie.top, session.leftDie.front);
    await newSession.setDie('Right', session.rightDie.top, session.rightDie.front);
    const roll = await newSession.startSession();

    // The session starts on the Roll tab.
    await expect(roll.rollHeading).toBeDisplayed();
    await expect(roll.dieHint).toBeDisplayed();
    await expect(roll.sessionName(session.name)).toBeDisplayed();

    // Sessions shows the active session and enables Roll and Stats.
    const sessionsAfterCreate = await roll.goToSessionsTab();
    await expect(sessionsAfterCreate.activeSessionName(session.name)).toBeDisplayed();
    await expect(await sessionsAfterCreate.rollButton()).toBeEnabled();
    await expect(await sessionsAfterCreate.statsButton()).toBeEnabled();

    // The Roll quick action opens Roll.
    const rollFromSessions = await sessionsAfterCreate.goToRoll();
    await expect(rollFromSessions.rollHeading).toBeDisplayed();

    // The Stats quick action opens Stats for this session.
    const sessionsAgain = await rollFromSessions.goToSessionsTab();
    const stats = await sessionsAgain.goToStats();
    await expect(stats.title).toBeDisplayed();
    await expect(stats.sessionName(session.name)).toBeDisplayed();
  });
});
