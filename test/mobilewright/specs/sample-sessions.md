# Test Plan: Sample Sessions (dev seed)

**Target:** com.anonymous.crapsrolltracker on emulator `Pixel_9_API_35` (Android 15), dev build
**Date:** 2026-12-19

## Overview
The Sessions screen has a "Load sample sessions (dev only)" button in dev builds. It adds four BoneTracker workbook sessions (July, August, September and October 2025) with about 4,200 rolls between them. Scenarios 1.1 to 1.4 check each session's roll count, SRR and BSR on the Stats tab. Scenario 1.5 checks that pressing the button again adds nothing. The expected values come from `tests/data/bonetracker-sessions.json`, which is generated from the same fixture the Jest tests use. The steps follow `tests/sample-sessions.spec.ts`; this plan was written from that spec and its passing runs, not from exploring the app with mobile-mcp.

## Preconditions
- A dev build installed on `Pixel_9_API_35`, with Metro running on port 8081. The button does not appear in release builds.
- App data cleared, so there are no sessions.
- Launch the app; it opens on the Sessions tab with "No active session".
- Seeding takes several seconds on the emulator. Allow up to 60 s for the result alert.

## Scenarios

### Scenario 1.1 — BoneTracker July 2025 shows the workbook stats
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean app data; no sessions (see above).
- **Steps:**
  1. Tap "Load sample sessions (dev only)" — expected: an alert titled "Sample sessions" reads "Added 4 sample sessions."
  2. Tap OK on the alert — expected: the alert closes and the session list shows the four sample sessions.
  3. Scroll to "BoneTracker July 2025, 738 rolls" and tap it once — expected: the hero card shows "BoneTracker July 2025" as the active session.
  4. Tap the **Stats** quick action — expected: the Stats screen opens with "Roll count 738", "SRR 6.83 rolls per 7" and "BSR 4.58 box per 7".
- **Assertions:**
  - The seed alert reads exactly "Added 4 sample sessions.".
  - Roll count is `738`.
  - SRR is `6.83` and BSR is `4.58`, each shown to two decimals.
- **Edge cases considered:**
  - A single tap selects the session. A double tap would open the Roll screen instead, so the spec does not double tap.
  - The July workbook's Hard column is missing formulas for its last 18 rolls. SRR and BSR are unaffected, since they depend only on the totals.

### Scenario 1.2 — BoneTracker August 2025 (44 hardways) shows the workbook stats
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Same as Scenario 1.1.
- **Steps:**
  1. Tap "Load sample sessions (dev only)", then OK — expected: the alert reads "Added 4 sample sessions.".
  2. Scroll to "BoneTracker August 2025 (44 hardways), 1479 rolls" and tap it once — expected: the hero card shows that session name.
  3. Tap the **Stats** quick action — expected: "Roll count 1479", "SRR 6.72 rolls per 7" and "BSR 4.65 box per 7".
- **Assertions:**
  - Roll count is `1479`, the largest of the four sessions.
  - SRR is `6.72` and BSR is `4.65`.
- **Edge cases considered:**
  - The longest session, so it is the one most likely to hit the seed's time limit.
  - The session name includes parentheses, which must match the list label exactly.

### Scenario 1.3 — BoneTracker September 2025 (44 hardways) shows the workbook stats
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Same as Scenario 1.1.
- **Steps:**
  1. Tap "Load sample sessions (dev only)", then OK — expected: the alert reads "Added 4 sample sessions.".
  2. Scroll to "BoneTracker September 2025 (44 hardways), 1313 rolls" and tap it once — expected: the hero card shows that session name.
  3. Tap the **Stats** quick action — expected: "Roll count 1313", "SRR 6.31 rolls per 7" and "BSR 4.25 box per 7".
- **Assertions:**
  - Roll count is `1313`.
  - SRR is `6.31` and BSR is `4.25`.
- **Edge cases considered:**
  - Its BSR is the lowest of the four sessions (4.25). It is above the probable 4.00 by less than the 0.5 tolerance, so it counts as on par, not above.

### Scenario 1.4 — BoneTracker October 2025 (44 hardways) shows the workbook stats
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Same as Scenario 1.1.
- **Steps:**
  1. Tap "Load sample sessions (dev only)", then OK — expected: the alert reads "Added 4 sample sessions.".
  2. Scroll to "BoneTracker October 2025 (44 hardways), 675 rolls" and tap it once — expected: the hero card shows that session name.
  3. Tap the **Stats** quick action — expected: "Roll count 675", "SRR 7.26 rolls per 7" and "BSR 4.87 box per 7".
- **Assertions:**
  - Roll count is `675`, the smallest of the four sessions.
  - SRR is `7.26` and BSR is `4.87`, the highest SRR in the set.
- **Edge cases considered:**
  - SRR above the probable 6.00 and BSR above the probable 4.00, which checks the "above" colour rule with real numbers.

### Scenario 1.5 — Pressing the seed button again adds no sessions
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Clean app data; no sessions (see above).
- **Steps:**
  1. Tap "Load sample sessions (dev only)", then OK — expected: the alert reads "Added 4 sample sessions.".
  2. Tap "Load sample sessions (dev only)" again — expected: a second alert reads "The sample sessions are already loaded.".
  3. Tap OK — expected: the alert closes.
  4. Check that "BoneTracker July 2025, 738 rolls" is still listed — expected: the row is visible.
- **Assertions:**
  - The second alert reads exactly "The sample sessions are already loaded.".
  - Each session name is still listed.
- **Edge cases considered:**
  - The seed skips sessions by name, so a second press creates no duplicates.
  - Step 4 checks one row only. A full count of the list is not covered (see Not covered).

## Not covered (and why)
- **Exact session count after a second press:** the spec checks the alert text and one row, not the number of rows. Mobilewright's API used here does not give a row count, so this is an indirect check.
- **Distribution, Box Numbers, Hard Way Numbers and Running SRR for the sample sessions:** the Jest tests check these against the workbooks. The Stats UI is covered for the basic flow and the stats-sections plan.
- **Hard-way counts:** the workbook's Hard column is incomplete for July, so the Jest fixture uses the dice counts. Checking hard ways on the UI would test that choice, which is out of scope for this plan.
- **Release builds:** the button is absent in release builds. This is not automated; it is covered by the `__DEV__` guard in the code.
- **Other emulators:** only `Pixel_9_API_35` is used; `Medium_Phone_API_35` is reserved for manual verification.
