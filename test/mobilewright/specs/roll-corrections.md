# Test Plan: Roll Corrections

**Target:** com.anonymous.crapsrolltracker (Android) / com.anonymous.craps-roll-tracker (iOS), on the emulator in `ANDROID_AVD_NAME` and the simulator in `IOS_SIMULATOR_NAME`
**Date:** 2026-12-24

## Overview
On the Roll screen a user fixes mistakes in four ways: Undo the last roll, Cancel a roll after only the left die, edit an earlier roll by tapping it and entering new dice, and delete a roll after a confirmation. These scenarios cover each one on a small preset session, so every step is quick and the expected values are worked out by hand. Every scenario runs unchanged on Android and iOS.

## Preconditions
- App installed on the Android emulator (`ANDROID_AVD_NAME`) or the iOS simulator (`IOS_SIMULATOR_NAME`), Metro running on port 8081.
- App data cleared, so there is no active session and no saved sessions.
- Each scenario creates its own session: tap **New**, enter the name "Fix Test", choose the "Hardways 4/5 4/5" preset, and tap **Start session**. The Roll tab opens with the header "Fix Test" and "Left 4/5 · Right 4/5".
- "Log L+R" below means: tap **Die face L**, then **Die face R**, then wait until the "Recent rolls" count goes up by one before the next tap. The save is slow on the CI emulator, and a tap while it runs is dropped (the keypad and Undo are disabled while saving).

## Scenarios

### Scenario 1.1 — Undo removes the last roll, and is disabled with no rolls
- **Priority:** P0
- **Tags:** @regression @critical
- **Preconditions:** New "Fix Test" session (see above), no rolls.
- **Steps:**
  1. Check the controls before any roll — expected: "Roll 1", "No rolls yet" and "Each roll you enter appears here, newest first." are shown, and the **Undo** button is disabled.
  2. Log 1+2, then log 2+2 — expected: the "Recent rolls" count is 2, the header reads "Roll 3" and "Point: 4", and the rows "Roll 2, 2 and 2, total 4, point set" and "Roll 1, 1 and 2, total 3, craps" are listed.
  3. Tap **Undo** — expected: the count is 1, the header reads "Roll 2" and "Come-out", the row "Roll 2, …" is gone, and "Roll 1, 1 and 2, total 3, craps" is still listed.
  4. Tap **Undo** again — expected: the count is 0, "Roll 1" and "No rolls yet" are shown, and **Undo** is disabled again.
- **Assertions:**
  - Each Undo removes only the newest roll; older rows keep their labels.
  - The table state follows the remaining rolls (Point: 4 after roll 2, Come-out after undoing it).
  - Undo is disabled when the session has no rolls.
- **Edge cases considered:**
  - Two quick Undo taps on a long session both apply, but the screen shows the first only after re-analysing every roll. Wait for the count to change between taps, or a later tap removes a second roll the test did not expect.
  - A roll's outcome label ("craps", "point set") comes from the table state, so the check covers the analysis as well as the delete.

### Scenario 1.2 — Cancel clears a roll that has only its left die
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** New "Fix Test" session; log 1+2 so the count is 1.
- **Steps:**
  1. Tap **Die face 2** only — expected: the left die reads "Left die 2", the total shows "…", the hint reads "Now tap the right die.", the button under the keypad is labelled **Cancel**, and **Die face 2** is selected.
  2. Tap **Cancel** — expected: "Left die not set" and "Right die not set" are shown, the hint reads "Tap the left die, then the right die.", the button is labelled **Undo** again, and the count is still 1 with "Roll 1, 1 and 2, total 3, craps" listed.
- **Assertions:**
  - Cancel discards only the half-entered roll; no saved roll is removed.
  - The button label switches Undo → Cancel → Undo with the half-entered state.
- **Edge cases considered:**
  - Cancel is the same button as Undo. A test that taps "Undo" by name in step 2 finds nothing, which is the point of checking the label.

### Scenario 1.3 — Editing an earlier roll replaces its dice and replays the outcomes after it
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** New "Fix Test" session; log 1+2, 2+2, 3+3 (count 3). Roll 3 then reads "Roll 3, 3 and 3, total 6" (point 4 is on, so a 6 has no outcome).
- **Steps:**
  1. Tap the row "Roll 2, 2 and 2, total 4, point set" — expected: the edit bar reads "Editing roll 2" with **Delete roll** and **Done editing** buttons, the header reads "Editing 2" with the total 4, "Left die 2" and "Right die 2", the hint reads "Tap both dice to replace this roll.", and the button under the keypad is **Cancel**.
  2. Tap **Die face 6**, then **Die face 6**, and wait for the save — expected: edit mode ends on its own ("Roll 4" header, **Undo** button, no edit bar), and the count is still 3.
  3. Read the rows — expected: "Roll 2, 6 and 6, total 12, craps" and "Roll 3, 3 and 3, total 6, point set".
- **Assertions:**
  - The edited row keeps its number and gets the new dice and total.
  - The roll count does not change.
  - Roll 3's outcome changes from none to "point set", because a 12 on the come-out is craps and leaves the next roll on a come-out.
- **Edge cases considered:**
  - Editing replays the whole sequence (`table-state.ts`), so a later row's label is the real check that the replay ran.
  - The rows are in the list below the keypad. On iOS, scroll with `scrollTo` from `base.screen.ts` so a row is not under the translucent tab bar.

### Scenario 1.4 — Delete roll asks to confirm; Cancel keeps it, Delete removes it
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** New "Fix Test" session; log 1+2, 2+2, 3+3 (count 3).
- **Steps:**
  1. Tap the row "Roll 3, 3 and 3, total 6", then **Delete roll** — expected: a dialog titled "Delete roll?" with the message "Roll 3 (3-3) will be removed." and the buttons Cancel and Delete.
  2. Dismiss the dialog (Cancel) — expected: the roll is kept (count 3), and the edit bar still reads "Editing roll 3".
  3. Tap **Delete roll** again and accept (Delete) — expected: the count is 2, the row "Roll 3, …" is gone, edit mode has ended, and the header reads "Roll 3" and "Point: 4".
- **Assertions:**
  - Nothing is removed until Delete is pressed.
  - After the delete, the header and the table state follow the remaining rolls.
- **Edge cases considered:**
  - The dialog is native. Read it with `screen.waitForEvent('dialog')` started before the tap, as `SessionsScreen.loadSampleSessions` does. `dialog.dismiss()` presses Cancel and `dialog.accept()` presses Delete on both platforms.
  - Android shows the buttons as "CANCEL" and "DELETE", iOS as "Cancel" and "Delete". Do not assert their case; if a test presses by caption, the match ignores case.

### Scenario 1.5 — After deleting a middle roll, the next roll gets the number the header shows
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** New "Fix Test" session; log 1+2, 2+2, 3+3 (count 3).
- **Steps:**
  1. Tap the row "Roll 2, 2 and 2, total 4, point set", tap **Delete roll**, and accept the dialog — expected: the count is 2, the old roll 3 is renumbered "Roll 2, 3 and 3, total 6, point set", "Roll 1, 1 and 2, total 3, craps" is listed, and the header reads "Roll 3".
  2. Log 4+5 — expected: the new row is "Roll 3, 4 and 5, total 9", the count is 3 and the header reads "Roll 4".
- **Assertions:**
  - Rolls after a deleted one move down by one, so the numbers run 1..N with no gap.
  - The number in the header ("Roll N") is the number the next roll is saved with.
- **Edge cases considered:**
  - Regression test for a bug where a delete left a gap: the header showed "Roll 3" but the next roll was saved as "Roll 4". Deleting a roll now renumbers the later ones (`deleteRoll` in `src/db/rolls-repo.ts`), and migration 4 closed gaps already saved.
  - The old roll 3 keeps its own table state: after the delete it is the roll that sets the point (6), because the 4 that set the point is gone.

### Scenario 1.6 — Done editing and Cancel leave edit mode without changing the roll
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** New "Fix Test" session; log 1+2 and 2+2 (count 2).
- **Steps:**
  1. Tap the row "Roll 1, 1 and 2, total 3, craps", then **Done editing** — expected: the edit bar is gone, the header reads "Roll 3", and the row label is unchanged.
  2. Tap the same row again, tap **Die face 5** (left die only), then tap **Cancel** — expected: the left die goes back to "Left die 1" (the roll's own die) and the edit bar still reads "Editing roll 1".
  3. Tap **Cancel** again — expected: edit mode ends, the header reads "Roll 3", and the row still reads "Roll 1, 1 and 2, total 3, craps".
- **Assertions:**
  - Leaving edit mode by either control saves nothing.
  - The first Cancel clears only the half-entered die; the second leaves edit mode (`roll.tsx` `undo`).
- **Edge cases considered:**
  - Tapping the row that is being edited also toggles edit mode off; not checked separately.

## Not covered (and why)
- **Editing or deleting on a long sample session:** each change re-analyses every roll and takes seconds on the CI emulator. The logic is the same on a short session.
- **The "Could not save / undo / delete" alerts:** they need a database failure, which the UI cannot cause.
- **The empty Roll screen ("No session selected"):** covered in `sessions-management.md`.
- **Icons on the Undo/Cancel button:** the SF Symbol does not draw on Android (blank circle). Visual only; the button is found by its label.
