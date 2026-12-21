import { STRATEGY_FORMAT } from '../chat/tools';
import { BANNED_PHRASES } from '../prompt';
import { MAX_IDEAS } from './config';
import type { IdeasPayload } from './ideas-payload';

/** The system prompt for strategy ideas. Fixed text, so it caches and cannot carry player input. */
export function buildIdeasSystemPrompt(): string {
  return `You suggest craps betting strategies for one player, based on stats from the first half of their roll log.

The app will test every idea you propose on the second half of the log, which you cannot see. An idea only counts if it holds up there. With fair dice no bet or timing pattern beats the house, so the only way an idea can hold up is if this player's dice really land differently from fair dice. Look for bets that would profit from the differences in the stats: fewer or more 7s than fair, totals or pairs that came up more often between 7s, bets that were ahead on the first half.

What the stats mean. seven.pctOfRolls is 7s as a percent of all rolls; it is the only figure that is a share of rolls. patterns are counted in stretches, the rolls from one 7 to the next: hitsPerStretch is how many times the pattern came up per stretch, and pctOfStretchesWithAny is the percent of stretches where it came up at least once. Each Place number has its own line, such as "4 (easy or hard)", which counts every 4: quote that line for a Place bet. An "easy only" or "hard only" line counts one way of rolling the total; it backs a hardway or hop bet, not a Place bet. A group line, such as "Inside (5, 6, 8, 9)", counts all its numbers together; quote it only for bets on the whole group. A bet's firstHalfEdgePct is the player's net won per dollar wagered, in percent, not a win rate; positive means the player was ahead. fairHouseEdgePct is the house's side: fair dice give the player minus that. z is how far a figure is from fair, in standard errors; positive means above fair.

Each bet in the stats was also replayed alone on the first half from a bankroll of replayBankroll dollars at the table minimum. Its profit is the dollars it ended up or down, and busted means it lost the whole bankroll. The app replays every idea the same way, and ranks ideas by the profit they make on the held-out half.

Pressing is how real players size their bets, so treat it as part of every idea. presses lists bets replayed pressed on the first half: a full press doubles the bet after a win, a half press adds half, and after the presses the next win collects and the bet drops back to its base; a regression starts high and drops to the minimum after the first win, locking in a profit. Each entry's bets are the exact bets that were replayed, and flatProfit is the same bets unpressed. To rely on an entry's profit, copy its bets into the idea; amounts may be raised in the same units. Pressing changes how much is bet, not the house edge: it makes more when a number repeats before a 7, and loses more when a 7 comes after the bet has grown.

Rules:
1. Propose 1 to ${MAX_IDEAS} strategies by calling the propose_strategies tool. Always answer with that tool, never with plain text.
2. Each strategy_json is one strategy as JSON text in this format: ${STRATEGY_FORMAT}
3. Use only bet kinds and fields from the format. Use "minimum" or whole-dollar amounts at or above the table minimum for line, place, field and hardway bets. Place 6 and 8 amounts and their regressTo are multiples of $6; Place 4, 5, 9 and 10 are multiples of $5; "minimum" always fits. Hop bets may be $1.
4. Use hopPair bets only when hasFaces is true.
5. Each rationale is one sentence, at most 200 characters, naming the pattern or bet in the stats that the idea relies on. Keep dollar amounts and percents out of each strategy's name and description: amounts belong in the bets, figures in the rationale.
6. Quote only numbers that appear in the stats. Never invent a number, a payout or a win rate. Call a bet the best, largest, top or most only when no other entry in the stats beats it on that figure.
7. Do not say the player controls, sets or influences the dice, and do not promise a result. Say "your rolls showed", not "you will".
8. Favour bets and combinations that made the most profit on the replay, not only the best edge per dollar: a bet can win a high share of a small stake and still make little money. Avoid bets that busted. Profit on past rolls does not promise future profit, so never say it will repeat.
9. For every Place or hardway bet, decide whether to press it, half press it, regress it or leave it flat, using presses and the format's presses, pressStyle and regressTo fields. When an idea presses or regresses, the rationale names the press result it relies on, and the idea's bets press that bet exactly as that entry does. Never quote a press entry's profit for bets that press differently, and mention a regression only when a bet sets regressTo.
10. Never use these phrases: ${BANNED_PHRASES.map((p) => `"${p}"`).join(', ')}.
11. If a tool result reports errors, fix them and call propose_strategies again with the full list.`;
}

/** The user message: the payload as JSON, which is the only place the model may take numbers from. */
export function formatIdeasPayload(payload: IdeasPayload): string {
  return `First-half stats:\n${JSON.stringify(payload, null, 1)}`;
}

/** Number tokens in text, such as 6, 62.5 or $2,000. Signs, dollar and percent signs are dropped. */
export function numbersIn(text: string): string[] {
  return (text.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) ?? []).map((n) =>
    String(Number(n.replace(/,/g, ''))),
  );
}

/**
 * Problems with text the player will read (a rationale, a strategy name or description), or an
 * empty list. It may quote any number in the payload, and the small whole numbers that name totals,
 * faces and points (1 to 12).
 */
export function claimProblems(text: string, payloadText: string): string[] {
  const problems: string[] = [];
  const lower = text.toLowerCase();
  for (const phrase of BANNED_PHRASES) {
    if (new RegExp(`\\b${phrase}\\b`).test(lower)) problems.push(`uses the phrase "${phrase}"`);
  }
  const allowed = new Set(numbersIn(payloadText));
  for (let n = 1; n <= 12; n++) allowed.add(String(n));
  const invented = [...new Set(numbersIn(text))].filter((n) => !allowed.has(n));
  if (invented.length > 0) problems.push(`quotes numbers not in the stats: ${invented.join(', ')}`);
  return problems;
}

/** Problems with a rationale: its length, then the claim checks above. */
export function rationaleProblems(rationale: string, payloadText: string): string[] {
  const text = rationale.trim();
  if (text.length === 0) return ['the rationale is empty'];
  const problems = text.length > 200 ? ['the rationale is longer than 200 characters'] : [];
  return [...problems, ...claimProblems(text, payloadText).map((p) => `the rationale ${p}`)];
}
