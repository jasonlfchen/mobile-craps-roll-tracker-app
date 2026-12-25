import { expect } from '../fixtures/base';
import type { BettingScreen } from '../pageobjects/betting.screen';

/** Each result tile ("Net -$15") is on screen. Scrolls to each one, clear of the tab bar, before checking. */
export async function expectResultTiles(betting: BettingScreen, tiles: readonly string[]): Promise<void> {
  for (const tile of tiles) {
    await expect(await betting.show(betting.tile(tile))).toBeVisible();
  }
}

/** The setup form shows this table minimum (its chip selected and in the field) and this bankroll. */
export async function expectSetup(betting: BettingScreen, tableMinimum: number, bankroll: string): Promise<void> {
  await betting.scrollToTop();
  await expect(betting.tableMinimumChip(tableMinimum)).toBeSelected();
  await expect(betting.tableMinimumInput).toHaveValue(String(tableMinimum));
  await expect(betting.bankrollInput).toHaveValue(bankroll);
}
