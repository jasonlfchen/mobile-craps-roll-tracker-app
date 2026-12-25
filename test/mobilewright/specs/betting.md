# Test Plan: Betting

**Target:** com.anonymous.crapsrolltracker (Android) / com.anonymous.craps-roll-tracker (iOS), on the emulator in `ANDROID_AVD_NAME` and the simulator in `IOS_SIMULATOR_NAME`
**Date:** 2026-12-24

## Overview
The Betting tab replays the active session's rolls with a chosen table minimum, starting bankroll and strategy, and shows where the bankroll ends. Each session keeps its own setup. These scenarios check the empty states, the setup controls and their validation, results worked out by hand for a three-roll session, a sample session that busts, and that the setup belongs to the session. Every scenario runs unchanged on Android and iOS, except the strategy choice, which needs an app change before it can run on iOS (Scenario 2.3).

## Preconditions
- App installed on the Android emulator (`ANDROID_AVD_NAME`) or the iOS simulator (`IOS_SIMULATOR_NAME`), Metro running on port 8081.
- App data cleared before each scenario.
- "Three-roll session" means: create a session "Bet Test" with the "Hardways 4/5 4/5" preset, then on the Roll tab log 1+2, 3+3 and 4+5 (totals 3, 6, 9), waiting for the "Recent rolls" count to rise after each. On a $15 table with Pass line: the 3 on the come-out loses the Pass bet, the 6 sets the point, the 9 does nothing, and the bet still open at the end is not counted.
- "Load the samples" means: tap **Load sample sessions (dev only)** on the Sessions tab and accept the dialog.
- Default setup for a new session: table minimum $15 (the "$15" chip selected and "15" in the field), starting bankroll 500, strategy "Pass line with max odds".

## Scenarios

### Scenario 1.1 — With no session, Betting says to start one
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Clean data; no sessions.
- **Steps:**
  1. Tap the **Betting** tab — expected: "No session selected" and "Betting runs on a session's rolls. Start a session first."
- **Assertions:**
  - No setup form or result is shown without a session.
- **Edge cases considered:**
  - The round "New session" button under the message is clipped and missing from the accessibility tree on both platforms (app bug, see `sessions-management.md` 3.1), so it is not tapped here.

### Scenario 1.2 — A session with no rolls shows the setup and a note instead of a result
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Clean data; create "Bet Test" with the "Hardways 4/5 4/5" preset and log no rolls.
- **Steps:**
  1. Tap the **Betting** tab — expected: the title "Betting", the subtitle "Bet Test", the "Setup" and "Where the bankroll ends" headers, and the note "No rolls yet. Roll some dice on the Roll tab to see where the bankroll ends."
  2. Check the setup — expected: "Table minimum $15" is selected, the "Table minimum in dollars" field holds "15", the "Starting bankroll in dollars" field holds "500".
- **Assertions:**
  - The default setup is shown, and no result tiles are shown until there are rolls.
- **Edge cases considered:**
  - The note text comes from `betting.tsx`; this state was not opened on a device during planning, so confirm the text when generating.

### Scenario 2.1 — The default result on the three-roll session matches a hand count
- **Priority:** P1
- **Tags:** @smoke
- **Preconditions:** Clean data; three-roll session.
- **Steps:**
  1. Tap the **Betting** tab and scroll to "Where the bankroll ends" — expected: the tiles "Ending bankroll $485", "Net -$15", "Lowest point $485", "Rolls bet 3 of 3" and "Total wagered $15", and the note "Starts at a come-out roll. Payouts round down to whole dollars. A bet still open after the last roll is not counted. This replays the rolls you recorded; it does not predict future rolls."
  2. Check the chart — expected: an image labelled "Bankroll chart, Pass line with max odds. Starts at $500. Ends at $485 after 3 rolls. Lowest point $485."
- **Assertions:**
  - Pass line $15 loses $15 on the come-out 3; the point-6 bet is still open and not counted, so the net is -$15.
- **Edge cases considered:**
  - Each tile is one element whose label joins the caption and the value ("Net -$15") on both platforms, so match the whole label.
  - The result is below the fold; scroll with `scrollTo` so it is clear of the iOS tab bar.

### Scenario 2.2 — Changing the table minimum and bankroll updates the result and is kept
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; three-roll session; on the Betting tab.
- **Steps:**
  1. Tap "Table minimum $25" — expected: it is selected, "Table minimum $15" is not, and the "Table minimum in dollars" field holds "25".
  2. Fill "Starting bankroll in dollars" with "1000" and submit — expected: no error under the field.
  3. Scroll to the result — expected: "Ending bankroll $975", "Net -$25", "Lowest point $975", "Rolls bet 3 of 3", "Total wagered $25".
  4. Tap the **Roll** tab, then the **Betting** tab — expected: "Table minimum $25" is still selected, and the fields hold "25" and "1000".
- **Assertions:**
  - The result follows the new minimum and bankroll (a $25 Pass bet lost from $1,000).
  - The setup is kept when the user leaves the tab.
- **Edge cases considered:**
  - The fields save on submit or when they lose focus. Submit with Enter after filling; on iOS make sure the keyboard does not cover the next control.
  - Use `getByRole('textfield', { name: … })` for the fields; on iOS a caption can share a field's label.
  - The strategy descriptions keep their "$15 table" example amounts after the minimum changes. They are fixed example text in the catalog, not live values; do not assert them.

### Scenario 2.3 — Choosing a strategy changes the result (needs an app change on iOS)
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; three-roll session; on the Betting tab; the app change below is in place.
- **Steps:**
  1. Tap "Table minimum $25", fill "Starting bankroll in dollars" with "1000" and submit.
  2. Select the strategy "Field only" — expected: "Field only" is checked and "Pass line with max odds" is not.
  3. Scroll to the result — expected: "Ending bankroll $1,025", "Net +$25", "Lowest point $1,000", "Rolls bet 3 of 3", "Total wagered $75".
- **Assertions:**
  - A $25 Field bet on each roll wins on 3, loses on 6 and wins on 9: +$25 net from $75 wagered.
  - Exactly one strategy is checked.
- **Edge cases considered:**
  - **Needs app change (approval).** The seven strategy rows have `accessibilityRole="radio"`. Android lists them as RadioButton with a checked state, but iOS reports them as `Other` (value "radio button, checked"), which Mobilewright's tree leaves out, so they cannot be found or tapped on iOS. A fix could be a role iOS exposes (with the selected state kept), or a testID that Mobilewright can find. Do not write this scenario as Android-only.
  - Values seen on Android during planning, with the same setup.

### Scenario 2.4 — An invalid bankroll shows an error and is not saved
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Clean data; three-roll session; on the Betting tab.
- **Steps:**
  1. Fill "Starting bankroll in dollars" with "0" and submit — expected: the error "Bankroll must be a whole dollar amount from 1 to 1,000,000" under the field.
  2. Scroll to the result — expected: it still shows the $500 result ("Ending bankroll $485").
  3. Fill the field with "750" and submit — expected: the error is gone, and the result shows "Ending bankroll $735".
- **Assertions:**
  - An invalid value is rejected with a message and leaves the saved setup unchanged.
  - Fixing the value clears the error.
- **Edge cases considered:**
  - The table minimum has its own message ("Table minimum must be a whole dollar amount from 1 to …"); not checked separately.

### Scenario 3.1 — A sample session that busts shows the bust message
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; load the samples; select "BoneTracker July 2025, 738 rolls" with one tap.
- **Steps:**
  1. Tap the **Betting** tab — expected: the subtitle "BoneTracker July 2025" and the default setup.
  2. Scroll to the result — expected: the message "Busted on roll 387. Play stopped there. That roll cost $25 more than was left.", and the tiles "Ending bankroll $0", "Net -$525", "Lowest point $0", "Rolls bet 387 of 738", "Total wagered $6,180".
  3. Check the chart — expected: an image labelled "Bankroll chart, Pass line with max odds. Starts at $500. Busted on roll 387. Lowest point $0."
- **Assertions:**
  - Play stops at the roll that the bankroll cannot cover, and the message says by how much.
- **Edge cases considered:**
  - Net (-$525) is below the starting bankroll because it counts the whole losing roll, while the ending bankroll stops at $0; the message explains the $25 difference. This is how the app is written (`result-summary.tsx`), not a test error. It may be worth a product look.
  - Values seen on both Android and iOS during planning.

### Scenario 3.2 — Each session keeps its own setup
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; three-roll session "Bet Test"; load the samples (October becomes active).
- **Steps:**
  1. On Sessions, tap the "Bet Test, 3 rolls" row once; open **Betting**; tap "Table minimum $25" and set the bankroll to "1000" — expected: the result shows "Ending bankroll $975".
  2. On Sessions, tap "BoneTracker July 2025, 738 rolls" once; open **Betting** — expected: "Table minimum $15" is selected and the fields hold "15" and "500".
  3. On Sessions, tap "Bet Test, 3 rolls" again; open **Betting** — expected: "Table minimum $25" is selected and the fields hold "25" and "1000".
- **Assertions:**
  - The setup is stored on the session (`use-betting-setup.ts`), so changing one session's setup does not change another's.
- **Edge cases considered:**
  - The form copies the saved setup into its own state when it first renders. On Android the form showed the right values after each switch; if a test sees the previous session's values, that is an app bug, not a timing problem.
  - Selecting a session moves it to the top of the list only after it changes; the rows' order is not asserted.

## Not covered (and why)
- **Every strategy's result:** the replay maths is unit-tested in `src/domain/bets/`; one strategy change (2.3) checks that the UI passes the choice through.
- **The "Other amount" placeholder and very large values:** validation limits are unit-tested.
- **The chart's drawing:** only its accessibility label is checked.
- **"Couldn't load betting":** needs a database failure.
