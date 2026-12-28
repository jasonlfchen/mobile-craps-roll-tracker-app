# Test Plan: Sessions Management

**Target:** com.anonymous.crapsrolltracker (Android) / com.anonymous.craps-roll-tracker (iOS), on the emulator in `ANDROID_AVD_NAME` and the simulator in `IOS_SIMULATOR_NAME`
**Date:** 2026-12-24

## Overview
The Sessions tab lists every session. One tap selects a session and shows it in the hero card, a double tap opens it on the Roll tab, and a swipe reveals Delete. The New session form checks its input before Start session is enabled. These scenarios cover selecting, opening, switching, deleting and the form's checks, plus the empty "No session selected" screens. Every scenario runs unchanged on Android and iOS.

## Preconditions
- App installed on the Android emulator (`ANDROID_AVD_NAME`) or the iOS simulator (`IOS_SIMULATOR_NAME`), Metro running on port 8081.
- App data cleared before each scenario.
- "Load the samples" means: tap **Load sample sessions (dev only)** and accept the "Sample sessions" dialog ("Added 4 sample sessions."), as `SessionsScreen.loadSampleSessions` does. The list is then ordered by last change: October (675 rolls, active), September (1313), August (1479), July (738).
- Sample figures used below, from fresh sample data:

  | Session | Rolls | SRR | BSR | Sevens |
  |---|---|---|---|---|
  | BoneTracker October 2025 (44 hardways) | 675 | 7.26 | 4.87 | 93 |
  | BoneTracker September 2025 (44 hardways) | 1313 | 6.31 | 4.25 | 208 |
  | BoneTracker August 2025 (44 hardways) | 1479 | 6.72 | 4.65 | 220 |
  | BoneTracker July 2025 | 738 | 6.83 | 4.58 | 108 |

## Scenarios

### Scenario 1.1 — One tap selects a session and the hero card shows it
- **Priority:** P1
- **Tags:** @smoke
- **Preconditions:** Clean data; load the samples.
- **Steps:**
  1. Check the hero card — expected: "BoneTracker October 2025 (44 hardways)", "675", "7.26", "4.87", "93".
  2. Tap the row "BoneTracker September 2025 (44 hardways), 1313 rolls" once — expected: the Sessions tab stays selected, the row is selected, and the hero card shows "BoneTracker September 2025 (44 hardways)", "1313", "6.31", "4.25" and "208".
- **Assertions:**
  - One tap changes the active session without leaving the Sessions tab.
  - The hero card's figures match the selected session, not the previous one.
- **Edge cases considered:**
  - The name updates before the figures: for about a second the card showed September's name with October's figures on the emulator. Assert the figures with auto-waiting `expect`, never read them once straight after the tap.
  - Rows below the fold: use `SessionsScreen.sessionRow`, which scrolls with `scrollTo` and keeps the row above the iOS tab bar.

### Scenario 1.2 — Double tap opens the session on the Roll tab
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; load the samples.
- **Steps:**
  1. Double tap the row "BoneTracker August 2025 (44 hardways), 1479 rolls" (`locator.doubleTap()`) — expected: the Roll tab is selected.
  2. Read the Roll header — expected: "BoneTracker August 2025 (44 hardways)", "Left 4/5 · Right 4/5", "Roll 1480", "Come-out", and the "Recent rolls" count 1479 with "Roll 1479, 4 and 3, total 7, seven out" at the top.
- **Assertions:**
  - A double tap both selects the session and opens it on the Roll tab.
- **Edge cases considered:**
  - **Fixed: passes on iOS and Android.** The row now recognises a native double tap (react-native-gesture-handler, `5198e45`), and `locator.doubleTap()` sends mobilecli's native `device.io.doubletap` through the patch in `patches/`. Why this was needed, measured on the test simulator, with temporary logging that was later removed (2026-12-25):
    - Two separate taps (`device.io.tap`, which unpatched Mobilewright's `doubleTap` and the old `SessionsScreen.openSession` used) reached the app 476 ms apart by touch time: XCTest waits for the app to go idle between taps. So they could never land within the old 300 ms window. Android has no such wait.
    - After a tap that switches session, the second `onPress` ran 768 ms after the first by `Date.now()`, about 290 ms later than the touches. A busy JS thread (select, stats) can push a real double tap past 300 ms too.
    - mobilecli's native `device.io.doubletap` delivers only one press: one press-in, one press-out, one `onPress`, on a session row and on a plain keypad face alike. Its second touch never reaches React Native's touch system, so switching the test to it doesn't help on its own.
  - The tab bar on iOS starts at y=769; a row partly under it gets the tap on the tab bar instead. Scroll the row clear first.

### Scenario 1.3 — Switching sessions changes the Roll and Stats tabs
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; load the samples (October is active).
- **Steps:**
  1. Tap the **Roll** quick action — expected: the header reads "BoneTracker October 2025 (44 hardways)" and "Roll 676".
  2. Go back to Sessions and tap the row "BoneTracker July 2025, 738 rolls" once — expected: the hero card shows "BoneTracker July 2025", "738", "6.83", "4.58", "108".
  3. Tap the **Roll** quick action — expected: the header reads "BoneTracker July 2025" and "Roll 739", and the top row is "Roll 738, 3 and 4, total 7, seven out".
  4. Tap the **Stats** tab — expected: the subtitle "BoneTracker July 2025" and `Roll count 738`.
- **Assertions:**
  - Roll and Stats both follow the active session after a switch.
- **Edge cases considered:**
  - On iOS the tab bar has buttons named "Roll" and "Stats" as well as the quick actions; use the page objects' `goToTab()` to tap tabs and the quick-action locators for the buttons, as the existing specs do.

### Scenario 1.4 — Delete asks to confirm, and Cancel keeps the session
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; load the samples.
- **Steps:**
  1. Swipe the row "BoneTracker September 2025 (44 hardways), 1313 rolls" to the left — expected: the button "Delete BoneTracker September 2025 (44 hardways)" is visible.
  2. Tap that Delete button — expected: a dialog titled "Delete session?" with the message `"BoneTracker September 2025 (44 hardways)" and its 1313 rolls will be removed.` and the buttons Cancel and Delete.
  3. Dismiss the dialog (Cancel) — expected: the row "BoneTracker September 2025 (44 hardways), 1313 rolls" is listed again and the Delete button is hidden.
- **Assertions:**
  - The message names the session and its roll count.
  - Nothing is removed when the dialog is cancelled.
- **Edge cases considered:**
  - **Always swipe before tapping Delete.** On Android the Delete buttons are in the accessibility tree even when hidden under the row; on iOS they appear only after the swipe. A test that skips the swipe passes on Android and fails on iOS.
  - On iOS the swiped row drops out of the tree while Delete is showing; look the row up again after the dialog closes.
  - Swipe distance: about 40% of the row width from its right half. A full-width fling may scroll or open nothing; tune in the page object.
  - Android shows "CANCEL"/"DELETE", iOS "Cancel"/"Delete". Use `dialog.dismiss()` and `dialog.accept()`, not captions.

### Scenario 1.5 — Deleting the active session removes it and selects the most recent one
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; load the samples; tap the September row once so it is active (hero card shows "1313").
- **Steps:**
  1. Swipe the September row left, tap its Delete button, and accept the dialog — expected: the September row is gone, and the rows "BoneTracker October 2025 (44 hardways), 675 rolls", "BoneTracker August 2025 (44 hardways), 1479 rolls" and "BoneTracker July 2025, 738 rolls" are listed.
  2. Read the hero card — expected: "BoneTracker October 2025 (44 hardways)", "675", "7.26", "4.87", "93".
- **Assertions:**
  - The deleted session's row is gone.
  - When the active session is deleted, the most recently changed session becomes active.
- **Edge cases considered:**
  - Deleting a session that is not active should leave the hero card alone; not a separate scenario.

### Scenario 1.6 — Deleting the only session returns to the empty state
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Clean data; create one session "Solo" with the "Hardways 4/5 4/5" preset, then open the Sessions tab.
- **Steps:**
  1. Swipe the row "Solo, 0 rolls" left and tap "Delete Solo" — expected: a "Delete session?" dialog with the message `"Solo" will be removed.` (no roll count for an empty session).
  2. Accept the dialog — expected: "No active session", "Create one to begin rolling", "No sessions yet" and "Start a session to set your dice set and log rolls." are shown.
  3. Check the quick actions — expected: **New** is enabled, **Roll** and **Stats** are disabled.
- **Assertions:**
  - With no sessions left, the app is back in its first-launch state, and Roll and Stats cannot be opened from the quick actions.
- **Edge cases considered:**
  - The empty-state texts are the ones seen on first launch; deleting the last session was not run end to end during planning. The message comes from `deleteSessionMessage` (`src/domain/session-delete.ts`).

### Scenario 2.1 — The New session form enables Start only for a name and two valid dice
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; tap **New**.
- **Steps:**
  1. Check the form — expected: the title "New session", the "Session name" and "Session notes" fields, the preset dropdown showing "Custom (set dice below)", every "Left die front face N" and "Right die front face N" button disabled, the hint "Choose a top face, then a front face." under each die, and **Start session** disabled.
  2. Tap "Left die top face 3" — expected: it is selected; "Left die front face 3" (same face) and "Left die front face 4" (opposite face) stay disabled, and front faces 1, 2, 5 and 6 are enabled.
  3. Tap "Left die front face 2", "Right die top face 4" and "Right die front face 5" — expected: the hint under each die reads "Left face 1 · Right face 6"; **Start session** is still disabled (no name).
  4. Fill "Session name" with "Form Test" and "Session notes" with "Felt is fast" — expected: **Start session** is enabled.
  5. Tap **Start session** — expected: the Roll tab opens with the header "Form Test", "Left 3/2 · Right 4/5" and "Roll 1".
- **Assertions:**
  - Front faces equal or opposite to the chosen top face cannot be picked.
  - Start session needs both a name and both dice; notes are optional.
  - The derived left/right faces follow from top and front (3/2 and 4/5 both give left face 1, right face 6).
- **Edge cases considered:**
  - Use `getByRole('textfield', { name: 'Session name' })`: on iOS the caption "Session name" shares the label.
  - The form scrolls; Start session is below the fold on both platforms.
  - The header shows top/front for each die (`roll.tsx`), so custom dice read "Left 3/2 · Right 4/5" like the preset's "Left 4/5 · Right 4/5".

### Scenario 2.2 — Double tapping New opens one form
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; on the Sessions tab.
- **Steps:**
  1. Double tap **New** (`getByRole('button', { name: 'New' })` then `doubleTap()`) — expected: the "New session" form opens.
  2. Close the form once (Android: the system Back; iOS: swipe the sheet down from its header) — expected: the Sessions tab shows, with **New** visible and no "New session" form.
- **Assertions:**
  - A second tap while the form is opening does not stack a second form.
- **Edge cases considered:**
  - **Checked to catch the bug on both platforms (2026-12-25):** with `dangerouslySingular` removed from `src/app/_layout.tsx`, the test failed on Android and on iOS (a second form stayed open after closing one). It sends two separate taps (`SessionsScreen.doubleTapNew`), not `locator.doubleTap()`: a native double tap reaches a React Native `Pressable` as one press on iOS, so it couldn't reproduce two pushes.
  - Regression test for the bug fixed in `29a1462` (`dangerouslySingular` on the new-session screen in `src/app/_layout.tsx`). Before the fix, one Back left a second form showing (seen on Android); after it, one Back or swipe returns to Sessions on both platforms.
  - The empty-state "New session" buttons use the same route, so the fix covers them too.

### Scenario 3.1 — With no session, the Roll, Stats, Betting and Dice Coach tabs explain what to do
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Clean data; no sessions.
- **Steps:**
  1. Tap the **Roll** tab — expected: "No session selected", "Create a session, then start rolling." and a **New session** button.
  2. Tap the **Stats** tab — expected: "No session selected", "Stats appear once you have a session with rolls." and a **New session** button.
  3. Tap the **Betting** tab — expected: "No session selected", "Betting runs on a session's rolls. Start a session first." and a **New session** button.
  4. Tap the **Dice Coach** tab — expected: "No session selected", "The recap appears once you have a session with rolls." and a **New session** button.
  5. Tap **New session** (`getByRole('button', { name: 'New session' })`) — expected: the "New session" form opens. Close it (Android: Back; iOS: swipe the sheet down) — expected: the Dice Coach tab shows again.
- **Assertions:**
  - Each tab shows its own explanation and a way to start a session, instead of an empty or broken screen.
- **Edge cases considered:**
  - Regression test for the bug where the empty-state button was 0 pt tall (`RoundAction` had `flex: 1` in a column with no set height). The circle still drew and could be tapped, but the "New session" caption was hidden and the button was missing from the accessibility tree on both platforms. Fixed by moving `flex: 1` to the rows that share space (Sessions quick actions, Undo). Seen on both platforms after the fix.
  - The circle has no plus icon on Android (SF Symbols don't draw there); find the button by its label.

## Not covered (and why)
- **Data surviving an app restart:** left out at the user's request.
- **Leaving the New session form without saving:** Android's Back button closes it and discards the input (seen during planning); the iOS way out (header back button or swipe down) was not explored.
- **Session notes after saving:** the notes are not shown anywhere after the session starts, so there is nothing to assert.
- **The "Could not delete" alert:** needs a database failure.
- **TalkBack/VoiceOver "Open roll screen" action:** Mobilewright has no API for custom accessibility actions.
