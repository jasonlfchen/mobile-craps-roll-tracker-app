import { test, expect } from '../src/fixtures/base';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
import sampleData from './data/bonetracker-sessions.json';

const { seedAlert, sessions: samples } = sampleData;

test.describe('Dev seed: BoneTracker sample sessions', () => {
  test.beforeEach(async ({ app, device }) => {
    await app.clearData();
    await device.launchApp(app.bundleId);
  });

  for (const sample of samples) {
    test(
      `${sample.name} shows its workbook stats`,
      { tag: '@regression', annotation: { type: 'priority', description: 'P1' } },
      async ({ screen }) => {
        // Seeding up to 1,479 rolls takes several seconds on the emulator, on top of the stats checks.
        test.setTimeout(180_000);
        const sessions = new SessionsScreen(screen);
        expect(await sessions.loadSampleSessions()).toBe(seedAlert.added);

        await sessions.selectSession(sample.name, sample.rollCount);
        // A row low in the list (July is last) scrolls the hero card off screen, so go back up.
        await sessions.scrollToTop();
        await expect(sessions.activeSessionName(sample.name)).toBeVisible();

        const stats = await sessions.goToStats();
        await expect(stats.rollCountTile(sample.rollCount)).toBeVisible();
        await expect(stats.srrTile(sample.srr)).toBeVisible();
        await expect(stats.bsrTile(sample.bsr)).toBeVisible();
      },
    );
  }

  test(
    'pressing the seed button again does not add the sessions twice',
    { tag: '@regression', annotation: { type: 'priority', description: 'P2' } },
    async ({ screen }) => {
      test.setTimeout(180_000);
      const sessions = new SessionsScreen(screen);
      expect(await sessions.loadSampleSessions()).toBe(seedAlert.added);
      expect(await sessions.loadSampleSessions()).toBe(seedAlert.alreadyLoaded);

      const first = samples[0];
      await expect(await sessions.sessionRow(first.name, first.rollCount)).toBeVisible();
    },
  );
});
