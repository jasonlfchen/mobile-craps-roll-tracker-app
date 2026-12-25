# Test Plan: Dice Coach

**Target:** com.anonymous.crapsrolltracker (Android) / com.anonymous.craps-roll-tracker (iOS), on the emulator in `ANDROID_AVD_NAME` and the simulator in `IOS_SIMULATOR_NAME`
**Date:** 2026-12-24

## Overview
The Dice Coach tab has two cards. Session recap lists the findings worth a look and has a Get recap button that asks a model for a write-up. Edge finder plays bets on the first half of the rolls and checks them on the second half, compares the rolls with fair dice, and has a Find strategy ideas button that asks a model for ideas. These scenarios check what the app works out by itself, for a short session and a sample session, and that the two model buttons are in the right state. They never press a model button. Every scenario runs unchanged on Android and iOS.

## Preconditions
- App installed on the Android emulator (`ANDROID_AVD_NAME`) or the iOS simulator (`IOS_SIMULATOR_NAME`), Metro running on port 8081.
- App data cleared before each scenario.
- "Load the samples" means: tap **Load sample sessions (dev only)** on the Sessions tab and accept the dialog.
- The recap starts at 36 rolls, and the Edge finder needs 360 (`EDGE_MIN_ROLLS`), half to find a pattern and half to check it.

## Scenarios

### Scenario 1.1 — With no session, Dice Coach says a session is needed
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Clean data; no sessions.
- **Steps:**
  1. Tap the **Dice Coach** tab — expected: "No session selected" and "The recap appears once you have a session with rolls."
- **Assertions:**
  - Neither card is shown without a session.
- **Edge cases considered:**
  - The round "New session" button under the message is not testable (app bug, see `sessions-management.md` 3.1).

### Scenario 1.2 — A short session explains the recap and Edge finder minimums
- **Priority:** P1
- **Tags:** @smoke
- **Preconditions:** Clean data; create "Coach Test" with the "Hardways 4/5 4/5" preset and log 1+2, 3+3 and 4+5 on the Roll tab (count 3).
- **Steps:**
  1. Tap the **Dice Coach** tab — expected: the title "Dice Coach" and the subtitle "Coach Test".
  2. Read the Session recap card — expected: "Session recap", "3 of 36 rolls so far. The recap starts at 36 rolls.", the **Get recap** button disabled, and "Recaps are written by a model. Only the findings are sent, never your rolls."
  3. Read the Edge finder card — expected: "Edge finder", "The Edge finder needs 360 rolls: half to find a pattern, half to check it. This session has 3.", and the disclaimer "Results describe past rolls and cannot promise future ones. Ideas are written by a model and tested by the app. Gambling can cost more than you plan to spend: set a limit before you play."
  4. Look for the **Find strategy ideas** button — expected: it is not shown.
- **Assertions:**
  - Both cards say how many rolls they need and how many the session has.
  - Get recap cannot be pressed below 36 rolls, and Find strategy ideas is not offered below 360.
- **Edge cases considered:**
  - **Known app bug, scroll position:** Dice Coach keeps its scroll offset when the active session changes. After viewing a long session scrolled down, a short session showed a blank screen on Android until scrolled back up. Starting from clean data avoids it here; a test that switches sessions should scroll to the top first.

### Scenario 2.1 — A sample session shows its findings and the Edge finder summary
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Clean data; load the samples; select "BoneTracker July 2025, 738 rolls" with one tap.
- **Steps:**
  1. Tap the **Dice Coach** tab — expected: the subtitle "BoneTracker July 2025".
  2. Read the Session recap card — expected: "Worth a look in 738 rolls:", "9 ran above: 106 rolls, 82.0 expected", "SRR 6.83 against a probable 6 (above)", "BSR 4.58 against a probable 4 (above)", and the **Get recap** button enabled. Do not press it.
  3. Read the start of the Edge finder card — expected: "Each bet was played at a $25 table on your first 369 rolls, then checked on the other 369. No bet beat the house on the held-out rolls, which is what fair dice give."
  4. Scroll through the card — expected, in order: the headers "YOUR ROLLS VS FAIR DICE", "BETWEEN 7S", "PRESSING ON YOUR ROLLS" and "STRATEGY IDEAS"; under BETWEEN 7S, "6 or 8 before the 7: 63.9% of stretches (fair dice: 62.5%), 1.61 per stretch (fair: 1.67)", "9 before the 7: 55.6% of stretches (fair dice: 40%), 0.98 per stretch (fair: 0.67)" and "5 or 9 before the 7: 69.4% of stretches (fair dice: 57.1%), 1.90 per stretch (fair: 1.33)"; under PRESSING ON YOUR ROLLS, "Each bet shows its best press style on your first half, checked on the held-out half. Pressing changes how much you bet, not the house edge."; and the **Find strategy ideas** button enabled. Do not press it.
- **Assertions:**
  - The recap findings and the split (369 + 369 of 738 rolls) come from the session's rolls.
  - Both model buttons are enabled for a session of 360+ rolls.
- **Edge cases considered:**
  - The section headers read in capitals on both platforms (seen on both), so match them as shown.
  - All these values were seen on Android and iOS, from fresh sample data. They change if the sample data changes; keep them in `tests/data/` next to the other sample figures.
  - The card is long; scroll with `scrollTo` and keep each line clear of the iOS tab bar.

### Scenario 2.2 — The per-bet rows show each bet against fair dice, and each press style
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** As 2.1.
- **Steps:**
  1. Under YOUR ROLLS VS FAIR DICE, read the first row — expected: a text element labelled "Hop easy 10 (point on): Matched chance. House edge on fair dice 11.11% · Your first half +43.8% · Held-out half -35.3%."
  2. Under PRESSING ON YOUR ROLLS, read the first row — expected: a text element labelled "Place 10, regress, then full press ×1. Bets: Place 10 ($50, regress to $25, then full press ×1, point on). On $2,000: first half ends $2,872 (+$872) · held-out half ends $1,897 (-$103). Flat on the held-out half: +$33, so pressing cost $136."
- **Assertions:**
  - Each fair-dice row reads the bet, its verdict, the house edge and both halves' results as one element.
  - Each press row reads the bet and style, its bets, the replay on both halves and the flat comparison as one element.
- **Edge cases considered:**
  - Each row is one `accessible` element with `accessibilityRole="text"`. Its label joins the row's lines, ending each with a full stop. Find it with `getByLabel` on the whole label. The visible lines are also listed on Android, but not on iOS, so assert only the label.
  - Before this change the rows were groups with no role, which iOS left out of the tree. They also read only their titles to screen readers.
  - Values seen on Android and iOS from fresh sample data. Keep them in `tests/data/`.

## Not covered (and why)
- **Pressing Get recap or Find strategy ideas:** both call the model API, which costs money, and CI has no API key. The request, caching, refusal and parsing paths are unit-tested with fake clients.
- **The error shown when no API key is set:** left out at the user's request.
- **The recap's "Refresh recap" state:** only reachable after a model reply.
- **"Couldn't load the recap":** needs a database failure.
