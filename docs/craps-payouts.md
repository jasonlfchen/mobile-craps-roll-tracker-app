# Craps payouts and house edge (project reference)

Defaults for the app's bets/odds module and the Dice Coach prompt. Fixed rules (which totals win) never change. Configurable values are marked **[config]**. House edge is always derived from rules + payouts, never stored.

Edge convention: house edge is the expected loss per unit of resolved bet, i.e. `-(expected net return per unit wagered)`. For a single-roll bet that wins on `w` of the 36 combinations and pays `p`:1, the edge is `1 - w*(p+1)/36`, computed over resolved outcomes only where the bet can be resolved early (for example, hardways and ATS).

Status: payouts below come from general Vegas knowledge, adjusted to the owner's stated defaults. Verify against a real table before shipping.

## Line bets
| Bet | Wins | Pays | House edge |
|---|---|---|---|
| Pass / Come | 7 or 11 on the come-out; point repeats before a 7 | 1:1 | 1.41% |
| Don't Pass / Don't Come | 2 or 3 on the come-out (12 pushes); 7 before the point | 1:1 | 1.36% |
| Odds behind Pass/Come | Point repeats before a 7 | 4/10 2:1, 5/9 3:2, 6/8 6:5 | 0% |
| Odds behind Don't | 7 before the point | 4/10 1:2, 5/9 2:3, 6/8 5:6 | 0% |

Max odds **[config]** default: 3-4-5x (3x on 4/10, 4x on 5/9, 5x on 6/8).

## Number bets
| Bet | Pays | House edge |
|---|---|---|
| Place 4/10 | 9:5 | 6.67% |
| Place 5/9 | 7:5 | 4.00% |
| Place 6/8 | 7:6 | 1.52% |

### Buy and Lay (commission)
**[config]** defaults: commission is **5% of the bet amount**, charged **only when the bet wins**, and **rounded down to the whole dollar**. Example from the owner: a $25 Buy on 4/10 pays $50, less a $1 vig, so it pays $49 (5% of $25 is $1.25, rounded down to $1).

Per unit wagered, charged on a win only. Buy commission is 5% of the bet; Lay commission is 5% of the amount won (confirmed by the owner):

| Bet | True odds | House edge (before dollar rounding) |
|---|---|---|
| Buy 4/10 | 2:1 | 1.67% |
| Buy 5/9 | 3:2 | 2.00% |
| Buy 6/8 | 6:5 | 2.27% |
| Lay 4/10 | 1:2 | 1.67% |
| Lay 5/9 | 2:3 | 2.00% |
| Lay 6/8 | 5:6 | 2.27% |

Lay example (confirmed by the owner): lay $50 against the 4. It wins $25 when a 7 comes first, the vig is 5% of $25 = $1.25, rounded down to $1, so the player collects $24.

Dollar rounding makes the real edge depend on bet size, so compute it from the actual amounts. The table is the unrounded figure.

**Auto-buy [config]:** a Place bet of **$20 or more on 4 or 10** is treated as a Buy (2:1 with the 5% commission, as above). Below $20, Place 4/10 pays 9:5. Standard craps: 4/10 only. Crapless craps: also the extremes (2 and 12; confirm whether 3 and 11 too).

**Place sizing (owner rule):** users place bets accurately, so each Place bet pays exactly. The stake is the table minimum, raised to the next multiple of the bet's unit (4/10 and 5/9 unit 5, 6/8 unit 6). Example: $15 table, Place 6 or 8 = $18; $25 table, Place 6 or 8 = $30; Place 4/10 stays at the table minimum below $20.

## One-roll bets
| Bet | Wins | Pays | House edge |
|---|---|---|---|
| Field, 3/4/9/10/11 | those totals | 1:1 | see overall row |
| Field, 2 **[config]** | 2 | 2:1 | see overall row |
| Field, 12 **[config]** | 12 | 3:1 | see overall row |
| Field overall (defaults) | 14 ways @1:1, 2 @2:1, 12 @3:1, 20 losing ways | | 2.78% (1/36) |
| Any 7 | 7 | 4:1 | 16.67% |
| Any Craps | 2, 3, 12 | 7:1 | 11.11% |
| Aces / Boxcars **[config]** | 2 / 12 | 30:1 | 13.89% |
| Ace-Deuce / Yo | 3 / 11 | 15:1 | 11.11% |
| Horn | 2, 3, 11, 12 | 30:1 on 2/12, 15:1 on 3/11 | 12.50% |
| C&E | craps or 11 | 3:1 on craps, 7:1 on 11 | 11.11% |
| Hop, hard | exact double | 30:1 | 13.89% |
| Hop, easy | exact pair | 15:1 | 11.11% |

Field variants: both 2 and 12 at 2:1 gives 5.56%; 2 at 2:1 and 12 at 3:1 gives 2.78%; both at 3:1 gives 0%. Aces/Boxcars at 31:1 (some casinos) gives 11.11%.

## Hardways
| Bet | Wins | Pays | House edge |
|---|---|---|---|
| Hard 4 / Hard 10 | the double before a 7 or the easy way | 7:1 | 11.11% |
| Hard 6 / Hard 8 | the double before a 7 or the easy way | 9:1 | 9.09% |

## ATS (All, Tall, Small)
Payouts are casino-set, not derived from the odds. **[config]** defaults:

| Bet | Wins when | Pays | Approx. win probability | House edge |
|---|---|---|---|---|
| Small | 2, 3, 4, 5, 6 all roll before a 7 | 30:1 | 2.635% | about 18.3% |
| Tall | 8, 9, 10, 11, 12 all roll before a 7 | 30:1 | 2.635% | about 18.3% |
| All | all ten (2-6 and 8-12) roll before a 7 | 150:1 | 0.524% | about 20.9% |

Win probabilities are backed out of the commonly quoted full-pay figures (34:1 and 175:1 at 7.76%). Compute them once (Markov chain or simulation), store as unit-tested constants, and verify independently. Full-pay preset (34:1 / 34:1 / 175:1) is an optional alternative.

## Dice probabilities (reuse code, do not duplicate)
`waysToRoll(total) = 6 - abs(7 - total)` in `src/domain/number-stats.ts`; probability = ways / 36.
