# Test Plan: Basic User Flow

**Target:** com.anonymous.crapsrolltracker on emulator `Pixel_9_API_35` (Android 15)
**Date:** 2026-12-13

## Overview
Covers the core touch path through the three bottom tabs (Scenario 1.1), and a second flow that
sets a dice preset, logs 10 rolls and checks the Stats numbers (Scenario 1.2). Verified by
driving the app with mobile-mcp on the Pixel AVD and reading the element tree at each step.

## Preconditions
- App installed on `Pixel_9_API_35` (`npx expo run:android -d emulator-5556`, Metro running).
- App data cleared (`adb -s emulator-5556 shell pm clear com.anonymous.crapsrolltracker`), so there is no active session and no saved sessions.
- Launch the app; it opens on the Sessions tab with "No active session" and the Roll and Stats quick actions disabled.

## Scenarios

### Scenario 1.1 — Create a session and move between Sessions, Roll and Stats
- **Priority:** P0
- **Tags:** @smoke, @critical
- **Preconditions:** Clean app data; no active session (see above).
- **Steps:**
  1. Tap the **New** quick action (`Button label="New"`) — expected: "New session" screen opens with fields "Session name" and "Session notes", a Presets control, and Left die / Right die face pickers.
  2. Tap the "Session name" field and type `Explore Test` — expected: the field shows `Explore Test`.
  3. Tap the "Session name" label (not the title; the title is outside the form and does not clear the keyboard) — expected: keyboard is hidden and the form is still open. (The keyboard and any emoji or GIF panel cover the lower half of the form, so taps there land on the panel.)
  4. Tap "Left die top face 1" then "Left die front face 2" — expected: both are selected, and the summary reads "Left face 4 · Right face 3".
  5. Tap "Right die top face 1" then "Right die front face 2" — expected: both are selected.
  6. Scroll up and tap the "Start session" button — expected: the modal closes and the **Roll** tab is selected, with the header "Explore Test", "Roll 1", and "Tap the left die, then the right die."
  7. Tap the **Sessions** tab — expected: Sessions is selected; "Explore Test" appears as the active session (hero shows "0 rolls"), the **Roll** and **Stats** quick actions are enabled, and "Explore Test, 0 rolls" is listed under "All sessions".
  8. Tap the **Roll** quick action — expected: the **Roll** tab is selected and shows "Roll 1" and "Recent rolls" with "No rolls yet".
  9. Tap the **Sessions** tab — expected: Sessions is selected again, showing "Explore Test".
  10. Tap the **Stats** quick action — expected: the **Stats** tab is selected, the title "Stats" is shown, and the subtitle is "Explore Test". Summary cards show "Roll count 0" and "SRR — rolls per 7".
- **Assertions:**
  - After Start session, the active tab is Roll, not Sessions, and the new session's name appears in the Roll header.
  - The Sessions hero shows the new session's name and "0 rolls" after the session is created.
  - The Roll and Stats quick actions change from disabled to enabled once a session is active.
  - Each tab shows its title: "Sessions", "Roll 1", "Stats".
  - The Stats subtitle matches the session name entered in step 2.
- **Edge cases considered:**
  - Roll and Stats quick actions are disabled before any session exists (precondition, not a separate scenario).
  - Session name left empty: Start session is not covered here (see Not covered).
  - Keyboard covering the dice pickers: handled by step 3.
  - Quick actions are used on the Sessions tab; the Stats tab can also be reached directly, which is not covered here.

### Scenario 1.2 — Log 10 rolls with a preset dice set and check Stats
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean app data; no active session (see above). Uses the "Hardways 4/5 4/5" preset.
- **Steps:**
  1. Tap the **New** quick action — expected: "New session" opens with an empty "Session name", Presets showing "Custom (set dice below)", and both dice unset.
  2. Tap the "Session name" field and type `Preset Test` — expected: the field shows `Preset Test`.
  3. Tap the "Session name" label to close the keyboard — expected: keyboard is hidden and the form is still open.
  4. Tap the Presets control and choose "Hardways 4/5 4/5" — expected: Presets shows "Hardways 4/5 4/5", the left die has top face 4 and front face 5 selected, the right die has top face 4 and front face 5 selected, and the summary reads "Left face 1 · Right face 6".
  5. Scroll up and tap "Start session" — expected: the modal closes and the **Roll** tab is selected, with the header "Preset Test", "Left 4/5 · Right 4/5", and "Roll 1".
  6. Log 10 rolls. For each roll, in order, tap "Left die not set", tap the left face, tap "Right die not set", then tap the right face. Expected after each roll: "Recent rolls" gains one row, labelled "Roll N, L and R, total T". Rolls (left, right → total): 1 (3, 4 → 7), 2 (3, 3 → 6), 3 (4, 4 → 8), 4 (2, 5 → 7), 5 (1, 3 → 4), 6 (4, 6 → 10), 7 (2, 3 → 5), 8 (1, 1 → 2), 9 (6, 6 → 12), 10 (3, 6 → 9). Send each roll's taps in order and check the result before the next roll: during exploration, batched taps produced wrong rolls (cause not confirmed).
  7. Confirm the "Recent rolls" count shows `10`, with "Roll 10, 3 and 6, total 9" at the top — expected: 10 rows, newest first.
  8. Tap the **Stats** tab — expected: the **Stats** tab is selected, with the title "Stats" and the subtitle "Preset Test".
- **Assertions:**
  - Roll count is `10`.
  - SRR is `5.00` ("rolls per 7") with "Probable 6.00" below it.
  - BSR is `3.00` ("box per 7") with "Probable 4.00" below it.
  - The Running SRR chart reads "Latest SRR 5.00 after 10 rolls, below the probable 6.00."
  - Number distribution total row reads "10 tossed, 10 probable".
  - Tossed counts by total are: 2:1, 3:0, 4:1, 5:1, 6:1, 7:2, 8:1, 9:1, 10:1, 11:0, 12:1. Probable values are shown per row (for example 2: 0.3, 7: 1.7, 12: 0.3).
- **Edge cases considered:**
  - Only 2 of the 10 rolls are sevens and 6 are box numbers (4, 5, 6, 8, 9, 10), so SRR and BSR are both below probable. This checks the "below" colour rule with real numbers.
  - The first roll is a seven, so SRR and BSR are numeric from the start, not "—".
  - The rolled totals include the extremes 2 and 12, which should appear in the distribution with their own rows.
  - Roll entry depends only on the faces tapped. The preset sets the dice shown on the Roll header, not the totals, and the totals here are not forced by the preset.
  - The "Hardways 5/4 5/4" variant and other presets, and custom dice, are not covered.

## Not covered (and why)
- **Empty session name and validation errors:** separate negative scenario, not part of the basic flow.
- **Undo, editing or deleting a roll, or deleting a session:** separate features. Scenario 1.2 only adds rolls.
- **Other presets and custom dice:** only "Hardways 4/5 4/5" is used (Scenario 1.2).
- **Navigate up (back arrow) on the New session modal:** the plan's "go back from the session screen" was read as returning to Sessions after Start session, because the app lands on Roll. Back-arrow behaviour is not verified here.
- **Other emulators:** only `Pixel_9_API_35` is used; `Medium_Phone_API_35` is reserved for manual verification.
