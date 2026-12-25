import { test, expect } from '../src/fixtures/base';
import type { BettingScreen } from '../src/pageobjects/betting.screen';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
import sampleData from './data/bonetracker-sessions.json';
import rollData from './data/rolls.json';
import sessionData from './data/session.json';

// Plan: specs/betting.md.
const { betSession, bettingSetup: setup } = sessionData;
const { rolls: threeRolls, betting: results } = rollData.threeRolls;
const { seedAlert, julyBust } = sampleData;
const july = sampleData.sessions.find((s) => s.name === 'BoneTracker July 2025')!;

/** Creates "Bet Test" and logs the three rolls, waiting for each to be saved. */
async function startThreeRollSession(screen: SessionsScreen) {
  const roll = await screen.startPresetSession(betSession.name, betSession.preset);
  for (const r of threeRolls) await roll.logRoll(r.left, r.right, r.label);
  return roll;
}

async function expectTiles(betting: BettingScreen, tiles: readonly string[]) {
  for (const tile of tiles) {
    await expect(await betting.show(betting.tile(tile))).toBeVisible();
  }
}

/** The setup form shows this table minimum and bankroll. */
async function expectSetup(betting: BettingScreen, tableMinimum: number, bankroll: string) {
  await betting.scrollToTop();
  await expect(betting.tableMinimumChip(tableMinimum)).toBeSelected();
  await expect(betting.tableMinimumInput).toHaveValue(String(tableMinimum));
  await expect(betting.bankrollInput).toHaveValue(bankroll);
}

test.describe('Betting', () => {
  test.beforeEach(async ({ app, device }) => {
    await app.clearData();
    await device.launchApp(app.bundleId);
  });

  test(
    '1.1 With no session, Betting says to start one',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P2' } },
    async ({ screen }) => {
      const sessions = new SessionsScreen(screen);
      const betting = await sessions.goToBettingTab();
      await expect(betting.emptyStateText('No session selected')).toBeVisible();
      await expect(betting.emptyStateText(setup.noSessionMessage)).toBeVisible();
      await expect(betting.setupHeader).toBeHidden();
    },
  );

  test(
    '1.2 A session with no rolls shows the setup and a note instead of a result',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P2' } },
    async ({ screen }) => {
      const roll = await new SessionsScreen(screen).startPresetSession(betSession.name, betSession.preset);
      const betting = await roll.goToBettingTab();
      await expect(betting.title).toBeVisible();
      await expect(await betting.show(betting.sessionName(betSession.name))).toBeVisible();
      await expect(betting.setupHeader).toBeVisible();
      await expectSetup(betting, setup.defaults.tableMinimum, setup.defaults.bankroll);
      await expect(await betting.show(betting.resultHeader)).toBeVisible();
      await expect(await betting.show(betting.text(setup.noRollsNote))).toBeVisible();
      await expect(betting.tile(results.default.tiles[0])).toHaveCount(0);
    },
  );

  test.describe('with the three-roll session', () => {
    let betting: BettingScreen;

    test.beforeEach(async ({ screen }) => {
      const roll = await startThreeRollSession(new SessionsScreen(screen));
      betting = await roll.goToBettingTab();
    });

    test(
      '2.1 The default result on the three-roll session matches a hand count',
      { tag: ['@smoke'], annotation: { type: 'priority', description: 'P1' } },
      async () => {
        await expect(betting.strategy(setup.defaults.strategy)).toBeSelected();
        await expectTiles(betting, results.default.tiles);
        await expect(await betting.show(betting.text(setup.resultNote))).toBeVisible();
        await expect(await betting.show(betting.chart(results.default.chart))).toBeVisible();
      },
    );

    test(
      '2.2 Changing the table minimum and bankroll updates the result and is kept',
      { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
      async () => {
        const { tableMinimum, bankroll } = setup.changed;

        await test.step('Choose a $25 table and a $1,000 bankroll', async () => {
          await betting.chooseTableMinimum(tableMinimum);
          await expect(betting.tableMinimumChip(tableMinimum)).toBeSelected();
          await expect(betting.tableMinimumChip(setup.defaults.tableMinimum)).not.toBeSelected();
          await expect(betting.tableMinimumInput).toHaveValue(String(tableMinimum));
          await betting.fillBankroll(bankroll);
          await expect(betting.text(setup.bankrollError)).toBeHidden();
        });

        await test.step('The result follows', async () => {
          await expectTiles(betting, results.table25Bankroll1000.tiles);
        });

        await test.step('The setup is kept after leaving the tab', async () => {
          const roll = await betting.goToRollTab();
          betting = await roll.goToBettingTab();
          await expectSetup(betting, tableMinimum, bankroll);
        });
      },
    );

    test(
      '2.3 Choosing a strategy changes the result',
      { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
      async () => {
        const { tableMinimum, bankroll, strategy } = setup.changed;
        await betting.chooseTableMinimum(tableMinimum);
        await betting.fillBankroll(bankroll);

        await test.step('Field only replaces the default strategy', async () => {
          await betting.chooseStrategy(strategy);
          await expect(betting.strategy(strategy)).toBeSelected();
          await expect(betting.strategy(setup.defaults.strategy)).not.toBeSelected();
        });

        await test.step('The result follows', async () => {
          await expectTiles(betting, results.table25Bankroll1000Field.tiles);
        });
      },
    );

    test(
      '2.4 An invalid bankroll shows an error and is not saved',
      { tag: ['@regression'], annotation: { type: 'priority', description: 'P2' } },
      async () => {
        await test.step('0 is rejected and the $500 result stays', async () => {
          await betting.fillBankroll(setup.invalidBankroll);
          await expect(await betting.show(betting.text(setup.bankrollError))).toBeVisible();
          await expect(await betting.show(betting.tile(results.default.tiles[0]))).toBeVisible();
        });

        await test.step('750 clears the error and updates the result', async () => {
          await betting.fillBankroll(setup.fixedBankroll);
          await expect(betting.text(setup.bankrollError)).toBeHidden();
          await expect(await betting.show(betting.tile(results.table15Bankroll750.endingBankroll))).toBeVisible();
        });
      },
    );
  });

  test(
    '3.1 A sample session that busts shows the bust message',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
    async ({ screen }) => {
      // Seeding about 4,200 rolls takes several seconds on the emulator.
      test.setTimeout(180_000);
      const sessions = new SessionsScreen(screen);
      expect(await sessions.loadSampleSessions()).toBe(seedAlert.added);
      await sessions.selectSession(july.name, july.rollCount);
      await expect(sessions.activeSessionName(july.name)).toBeVisible();

      const betting = await sessions.goToBettingTab();
      await expect(await betting.show(betting.sessionName(july.name))).toBeVisible();
      await expect(await betting.show(betting.text(julyBust.message))).toBeVisible();
      await expectTiles(betting, julyBust.tiles);
      await expect(await betting.show(betting.chart(julyBust.chart))).toBeVisible();
    },
  );

  test(
    '3.2 Each session keeps its own setup',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
    async ({ screen }) => {
      test.setTimeout(240_000);
      const { tableMinimum, bankroll } = setup.changed;
      let sessions = await (await startThreeRollSession(new SessionsScreen(screen))).goToSessionsTab();
      expect(await sessions.loadSampleSessions()).toBe(seedAlert.added);

      await test.step('Change Bet Test to $25 and $1,000', async () => {
        await sessions.selectSession(betSession.name, threeRolls.length);
        const betting = await sessions.goToBettingTab();
        await expect(await betting.show(betting.sessionName(betSession.name))).toBeVisible();
        await betting.chooseTableMinimum(tableMinimum);
        await betting.fillBankroll(bankroll);
        await expect(await betting.show(betting.tile(results.table25Bankroll1000.tiles[0]))).toBeVisible();
        sessions = await betting.goToSessionsTab();
      });

      await test.step('July still has the default setup', async () => {
        await sessions.selectSession(july.name, july.rollCount);
        const betting = await sessions.goToBettingTab();
        await expect(await betting.show(betting.sessionName(july.name))).toBeVisible();
        await expectSetup(betting, setup.defaults.tableMinimum, setup.defaults.bankroll);
        sessions = await betting.goToSessionsTab();
      });

      await test.step('Bet Test kept its setup', async () => {
        await sessions.selectSession(betSession.name, threeRolls.length);
        const betting = await sessions.goToBettingTab();
        await expect(await betting.show(betting.sessionName(betSession.name))).toBeVisible();
        await expectSetup(betting, tableMinimum, bankroll);
      });
    },
  );
});
