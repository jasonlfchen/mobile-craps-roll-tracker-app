import { test, expect } from '../src/fixtures/base';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
import type { StatsMarker } from '../src/pageobjects/stats.screen';
import data from './data/session.json';
import rollData from './data/rolls.json';
import sectionData from './data/stats-sections.json';

const { presetSession } = data;

/** Which marker set to check: no rolls yet, or the 10 rolls logged below. */
type Phase = 'empty' | 'withRolls';
type SectionFixture = { title: string; empty: StatsMarker[]; withRolls: StatsMarker[] };

// Top to bottom, as on screen.
const sections = sectionData.sections as SectionFixture[];

test.describe('Stats screen sections', () => {
  test.beforeEach(async ({ app, device }) => {
    await app.clearData();
    await device.launchApp(app.bundleId);
  });

  test(
    'collapses and expands all sections',
    { tag: '@smoke', annotation: { type: 'priority', description: 'P1' } },
    async ({ screen }) => {
      // Collapsing and expanding all five sections takes longer than the default 30 s test timeout.
      test.setTimeout(120_000);
      const sessions = new SessionsScreen(screen);
      const roll = await sessions.startPresetSession(presetSession.name, presetSession.preset);
      const stats = await roll.goToStatsTab();
      const phase: Phase = 'empty';

      await test.step('Collapse all five sections, top to bottom', async () => {
        await stats.collapseSectionsTopToBottom(sections, async (section) => {
          for (const m of section[phase]) {
            await expect(stats.marker(m)).toBeHidden();
          }
        });
      });

      await test.step('Expand all five sections, bottom to top', async () => {
        await stats.expandSectionsBottomToTop(sections, async (section) => {
          await expect(stats.marker(section[phase][0])).toBeVisible();
        });
      });
    },
  );

  test(
    'collapses and expands all sections with 10 rolls logged',
    { tag: '@regression', annotation: { type: 'priority', description: 'P1' } },
    async ({ screen }) => {
      // 10 rolls plus the collapse and expand steps take longer than the default 30 s test timeout.
      test.setTimeout(180_000);
      const sessions = new SessionsScreen(screen);
      const roll = await sessions.startPresetSession(presetSession.name, presetSession.preset);
      const phase: Phase = 'withRolls';

      await test.step('Log 10 rolls, checking each one appears in Recent rolls', async () => {
        for (const [index, r] of rollData.rolls.entries()) {
          await roll.enterRoll(r.left, r.right);
          await expect(roll.recentRoll(index + 1, r.left, r.right, r.total)).toBeVisible();
        }
      });

      const stats = await roll.goToStatsTab();

      await test.step('Collapse all five sections, top to bottom', async () => {
        await stats.collapseSectionsTopToBottom(sections, async (section) => {
          for (const m of section[phase]) {
            await expect(stats.marker(m)).toBeHidden();
          }
        });
      });

      await test.step('Expand all five sections, bottom to top', async () => {
        await stats.expandSectionsBottomToTop(sections, async (section) => {
          await expect(stats.marker(section[phase][0])).toBeVisible();
        });
      });
    },
  );
});
