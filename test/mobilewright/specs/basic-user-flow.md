# Test Plan: Basic User Flow

**Target:** com.anonymous.crapsrolltracker on emulator `Pixel_9_API_35` (Android 15)
**Date:** 2026-12-13

## Overview
Covers the core touch path through the three bottom tabs: create a session, reach the Roll
screen from the Sessions quick actions, return to Sessions, and reach Stats. Verified by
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
  3. Dismiss the keyboard by tapping the "New session" title — expected: keyboard is hidden. (The keyboard covers the lower half of the form, so taps there land on the keyboard.)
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

## Not covered (and why)
- **Empty session name and validation errors:** separate negative scenario, not part of the basic flow.
- **Recording rolls** (die keypad, Undo, Recent rolls contents): belongs in a roll-entry scenario.
- **Editing or deleting a roll or session:** separate features.
- **Presets dropdown and custom dice:** setup detail; only the face pickers are exercised here.
- **Stats values after rolls:** requires roll data; this scenario only checks that Stats opens with the session.
- **Navigate up (back arrow) on the New session modal:** the plan's "go back from the session screen" was read as returning to Sessions after Start session, because the app lands on Roll. Back-arrow behaviour is not verified here.
- **Other emulators:** only `Pixel_9_API_35` is used; `Medium_Phone_API_35` is reserved for manual verification.
