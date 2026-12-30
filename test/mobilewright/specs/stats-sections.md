# Test Plan: Stats Sections

**Target:** com.anonymous.crapsrolltracker on emulator `Pixel_9_API_35` (Android 15)
**Date:** 2026-12-14

## Overview
The Stats tab has six collapsible sections: Summary, Running SRR, Number distribution, Bet Groups, Hard Way Numbers and Dice Influence. These scenarios collapse every section, then expand them all again, once with no rolls logged and once after the 10 rolls in `tests/data/rolls.json`. The marker text checked here comes from `tests/data/stats-sections.json`.

## Preconditions
- App installed on `Pixel_9_API_35`, Metro running on port 8081.
- App data cleared, so there is no active session and no saved sessions.
- Launch the app; it opens on the Sessions tab.

## Scenarios

### Scenario 1.1 — Collapse and expand all sections with no rolls
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean app data; no active session (see above).
- **Steps:**
  1. Tap the **New** quick action, enter the session name "Preset Test", choose the "Hardways 4/5 4/5" preset, and tap **Start session** — expected: the **Roll** tab is selected.
  2. Tap the **Stats** tab — expected: the title "Stats" and the subtitle "Preset Test" are shown, with all six section headers visible.
  3. Tap the **Summary** header — expected: its content disappears, so `Roll count 0`, `SRR — rolls per 7` and `BSR — box per 7` are gone.
  4. Tap the **Running SRR** header — expected: `SRR appears after the first seven.` is gone.
  5. Tap the **Number distribution** header — expected: `Total, 0 rolls tossed, 0 probable` and `Number 7, tossed 0,` are gone.
  6. Tap the **Bet Groups** header — expected: `Across, tossed 0,` is gone.
  7. Tap the **Hard Way Numbers** header — expected: `Hard way 4, tossed 0,` is gone.
  8. Tap the **Dice Influence** header — expected: `This session has 0.` is gone.
  9. Tap the **Dice Influence** header — expected: `This session has 0.` is shown again.
  10. Tap the **Hard Way Numbers** header — expected: `Hard way 4, tossed 0,` is shown again.
  11. Tap the **Bet Groups** header — expected: `Across, tossed 0,` is shown again.
  12. Tap the **Number distribution** header — expected: `Total, 0 rolls tossed, 0 probable` is shown again.
  13. Tap the **Running SRR** header — expected: `SRR appears after the first seven.` is shown again.
  14. Tap the **Summary** header — expected: `Roll count 0`, `SRR — rolls per 7` and `BSR — box per 7` are shown again.
- **Assertions:**
  - After each collapse tap, that section's content is hidden.
  - After each expand tap, that section's first item is visible.
  - All six section headers stay visible throughout.
- **Edge cases considered:**
  - Content outside the screen is not in the accessibility tree, so the taps run top to bottom when collapsing and bottom to top when expanding. Each header stays on screen when it is tapped, and no scrolling is needed.
  - The collapsed and expanded state is read from the content, not from an `expanded` flag, because `getByRole` in Mobilewright has no such filter.

### Scenario 1.2 — Collapse and expand all sections after 10 rolls
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean app data; no active session (see above). Uses the "Hardways 4/5 4/5" preset.
- **Steps:**
  1. Tap the **New** quick action, enter the session name "Preset Test", choose the "Hardways 4/5 4/5" preset, and tap **Start session** — expected: the **Roll** tab is selected.
  2. Log the 10 rolls in `tests/data/rolls.json`, in order. For each roll, tap the left die, its face, the right die, then its face — expected: "Recent rolls" gains a row labelled "Roll N, L and R, total T".
  3. Tap the **Stats** tab — expected: the title "Stats" and all six section headers are visible.
  4. Tap the **Summary** header, then the **Running SRR**, **Number distribution**, **Bet Groups**, **Hard Way Numbers** and **Dice Influence** headers, top to bottom — expected: each section's content disappears. The markers are listed in the Assertions below.
  5. Tap the **Dice Influence** header, then the **Hard Way Numbers**, **Bet Groups**, **Number distribution**, **Running SRR** and **Summary** headers, bottom to top — expected: each section's first item returns.
- **Assertions:**
  - Before collapsing, the 10-roll values are shown: `Roll count 10`, `SRR 5.00 rolls per 7`, `BSR 3.00 box per 7`, the Running SRR chart label "Running SRR chart. Latest SRR 5.00 after 10 rolls, below the probable 6.00.", `Total, 10 rolls tossed, 10 probable`, `Number 7, tossed 2,`, `Across, tossed 6,`, `Hard way 6, tossed 1,` and `Aces, tossed 1,`.
  - After each collapse tap, that section's content is hidden.
  - After each expand tap, that section's first item is visible.
- **Edge cases considered:**
  - The same top-to-bottom collapse and bottom-to-top expand order as Scenario 1.1, with more content per section.
  - The Summary tiles stay in step with the rolls logged (roll count, SRR and BSR).

## Not covered (and why)
- **Collapsed state across an app relaunch:** the state is saved in the kv-store (`stats.collapsedSections`). It is not checked here, because `app.clearData()` runs before each test.
- **Collapsing one section on its own:** the tests cover collapsing and expanding all six sections together.
- **Info (i) buttons on the section headers:** their text is not checked.
- **The "No session selected" Stats state:** the Stats tab with no active session is not covered here.
- **Partial collapse combinations:** for example, collapsing some sections and leaving others open.
