import { test, expect } from '../src/fixtures/base';
import type { RollScreen } from '../src/pageobjects/roll.screen';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
import rollData from './data/rolls.json';
import sessionData from './data/session.json';

// Plan: specs/roll-corrections.md. Each test starts a fresh "Fix Test" session on the Hardways preset.
const { fixSession } = sessionData;
const data = rollData.corrections;
const [roll1, roll2, roll3] = data.rolls;

async function logRolls(roll: RollScreen, count: number): Promise<void> {
  for (const r of data.rolls.slice(0, count)) await roll.logRoll(r.left, r.right, r.label);
}

test.describe('Roll corrections', () => {
  let roll: RollScreen;

  test.beforeEach(async ({ app, device, screen }) => {
    await app.clearData();
    await device.launchApp(app.bundleId);
    roll = await new SessionsScreen(screen).startPresetSession(fixSession.name, fixSession.preset);
  });

  test(
    '1.1 Undo removes the last roll, and is disabled with no rolls',
    { tag: ['@smoke', '@critical'], annotation: { type: 'priority', description: 'P0' } },
    async () => {
      await test.step('Before any roll, Undo is disabled', async () => {
        await expect(roll.nextRollHeading(1)).toBeVisible();
        await expect(roll.noRollsText).toBeVisible();
        await expect(roll.emptyListHint).toBeVisible();
        await expect(roll.undoButton).toBeDisabled();
      });

      await test.step('Log two rolls', async () => {
        await logRolls(roll, 2);
        await expect(roll.nextRollHeading(3)).toBeVisible();
        await expect(roll.tableState('Point: 4')).toBeVisible();
        await expect(roll.rollRow(roll1.label)).toBeVisible();
      });

      await test.step('Undo removes only roll 2', async () => {
        await roll.undoButton.tap();
        await expect(roll.rollRow(roll2.label)).toHaveCount(0);
        await expect(roll.nextRollHeading(2)).toBeVisible();
        await expect(roll.comeOutText).toBeVisible();
        await expect(roll.rollRow(roll1.label)).toBeVisible();
      });

      await test.step('Undo again empties the session and disables Undo', async () => {
        await roll.undoButton.tap();
        await expect(roll.noRollsText).toBeVisible();
        await expect(roll.nextRollHeading(1)).toBeVisible();
        await expect(roll.undoButton).toBeDisabled();
      });
    },
  );

  test(
    '1.2 Cancel clears a roll that has only its left die',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
    async () => {
      await logRolls(roll, 1);

      await test.step('Tap only the left die', async () => {
        await roll.keypadFace(2).tap();
        await expect(roll.headerDie('Left', 2)).toBeVisible();
        await expect(roll.rightDieHint).toBeVisible();
        await expect(roll.cancelButton).toBeVisible();
        await expect(roll.keypadFace(2)).toBeSelected();
      });

      await test.step('Cancel discards it and keeps the saved roll', async () => {
        await roll.cancelButton.tap();
        await expect(roll.leftDieNotSet).toBeVisible();
        await expect(roll.rightDieNotSet).toBeVisible();
        await expect(roll.dieHint).toBeVisible();
        await expect(roll.undoButton).toBeVisible();
        await expect(roll.rollRow(roll1.label)).toBeVisible();
        await expect(roll.nextRollHeading(2)).toBeVisible();
      });
    },
  );

  test(
    '1.3 Editing an earlier roll replaces its dice and replays the outcomes after it',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
    async () => {
      await logRolls(roll, 3);

      await test.step('Tap roll 2 to edit it', async () => {
        await roll.tapRow(roll2.label);
        await roll.scrollToTop();
        await expect(roll.editBar(2)).toBeVisible();
        await expect(roll.deleteRollButton).toBeVisible();
        await expect(roll.doneEditingButton).toBeVisible();
        await expect(roll.editingHeading(2)).toBeVisible();
        await expect(roll.headerDie('Left', 2)).toBeVisible();
        await expect(roll.headerDie('Right', 2)).toBeVisible();
        await expect(roll.editHint).toBeVisible();
        await expect(roll.cancelButton).toBeVisible();
      });

      await test.step('Enter 6 and 6', async () => {
        const { left, right } = data.afterEditRoll2;
        await roll.keypadFace(left).tap();
        await roll.keypadFace(right).tap();
        await expect(roll.nextRollHeading(4)).toBeVisible();
        await expect(roll.undoButton).toBeVisible();
        await expect(roll.editBar(2)).toHaveCount(0);
      });

      await test.step('Roll 2 is replaced and roll 3 is replayed', async () => {
        await expect(await roll.showRow(data.afterEditRoll2.roll2)).toBeVisible();
        await expect(await roll.showRow(data.afterEditRoll2.roll3)).toBeVisible();
        // Rows scrolled off screen leave the Android tree, so scroll back to roll 1 to check it.
        await expect(await roll.showRow(roll1.label)).toBeVisible();
      });
    },
  );

  test(
    '1.4 Delete roll asks to confirm; Cancel keeps it, Delete removes it',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
    async () => {
      await logRolls(roll, 3);
      const { dialogTitle, dialogMessage, point } = data.afterDeleteRoll3;

      await test.step('Cancel keeps the roll', async () => {
        await roll.tapRow(roll3.label);
        await roll.scrollToTop();
        const dialog = await roll.openDeleteDialog();
        // dialog.title() is empty on Android: Mobilewright looks for an "alertTitle" id, and this alert's
        // title has "alert_title". The title is plain text on screen on both platforms, so check it there.
        await expect(roll.dialogText(dialogTitle)).toBeVisible();
        expect(dialog.message()).toBe(dialogMessage);
        await dialog.dismiss();
        await expect(roll.editBar(3)).toBeVisible();
        await expect(await roll.showRow(roll3.label)).toBeVisible();
      });

      await test.step('Delete removes it', async () => {
        const dialog = await roll.openDeleteDialog();
        await dialog.accept();
        await expect(roll.rollRow(roll3.label)).toHaveCount(0);
        await expect(roll.editBar(3)).toHaveCount(0);
        await expect(roll.nextRollHeading(3)).toBeVisible();
        await expect(roll.tableState(point)).toBeVisible();
      });
    },
  );

  test(
    '1.5 After deleting a middle roll, the next roll gets the number the header shows',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P1' } },
    async () => {
      await logRolls(roll, 3);
      const { roll2: renumbered, next } = data.afterDeleteRoll2;

      await test.step('Delete roll 2; roll 3 moves down to 2', async () => {
        await roll.tapRow(roll2.label);
        await roll.scrollToTop();
        const dialog = await roll.openDeleteDialog();
        await dialog.accept();
        await expect(roll.nextRollHeading(3)).toBeVisible();
        await expect(await roll.showRow(renumbered)).toBeVisible();
        await expect(await roll.showRow(roll1.label)).toBeVisible();
      });

      await test.step('The next roll is saved as roll 3', async () => {
        await roll.scrollToTop();
        await roll.logRoll(next.left, next.right, next.label);
        await expect(roll.nextRollHeading(4)).toBeVisible();
      });
    },
  );

  test(
    '1.6 Done editing and Cancel leave edit mode without changing the roll',
    { tag: ['@regression'], annotation: { type: 'priority', description: 'P2' } },
    async () => {
      await logRolls(roll, 2);

      await test.step('Done editing leaves edit mode', async () => {
        await roll.tapRow(roll1.label);
        await roll.scrollToTop();
        await roll.doneEditingButton.tap();
        await expect(roll.editBar(1)).toHaveCount(0);
        await expect(roll.nextRollHeading(3)).toBeVisible();
      });

      await test.step('The first Cancel clears a half-entered die only', async () => {
        await roll.tapRow(roll1.label);
        await roll.scrollToTop();
        await roll.keypadFace(5).tap();
        await roll.cancelButton.tap();
        await expect(roll.headerDie('Left', 1)).toBeVisible();
        await expect(roll.editBar(1)).toBeVisible();
      });

      await test.step('The second Cancel leaves edit mode and saves nothing', async () => {
        await roll.cancelButton.tap();
        await expect(roll.editBar(1)).toHaveCount(0);
        await expect(roll.nextRollHeading(3)).toBeVisible();
        await expect(await roll.showRow(roll1.label)).toBeVisible();
      });
    },
  );
});
