# Bet minimums: review sheet

Local reference (this folder is gitignored). Each row is a bet the engine knows (`BetId` in `src/domain/bets/edge.ts`), with the table-minimum rule the code enforces (`MINIMUM_RULES` in `src/domain/bets/minimums.ts`). Examples use a $15 table, the default `tableMinimum`.

**Rules**
- **At or above:** the wager must be at least the table minimum.
- **Below allowed:** the wager may be below the table minimum.
- **To confirm:** the owner has not ruled yet. Nothing is enforced.

## Bets in the engine

| Bet | Minimum rule | Where it exists today | How it is enforced | Note |
|---|---|---|---|---|
| Pass line | At or above | Strategy catalog (pass-max-odds); simulator; edge oracle | Validator and simulator reject a bet below the minimum | $15 minimum on $15 table. |
| Don't Pass | At or above | Strategy catalog (dont-pass-max-odds); simulator; edge oracle | Validator and simulator reject a bet below the minimum | $15 minimum on $15 table. |
| Odds (behind Pass or Don't Pass) | Below allowed (any amount) | Simulator (as max or multiple odds on a line bet); edge oracle (0%) | Not enforced | Odds are sized from the line bet. Owner to rule whether odds have their own minimum. |
| Field | At or above | Strategy catalog (field-only, iron-cross); simulator; edge oracle | Validator and simulator reject a bet below the minimum. `'minimum'` means exactly the table minimum. | $5 on a $15 table is refused. $20 is fine. |
| Any Seven | Below allowed | Simulator (strategy type); edge oracle | None | A $1 Any Seven is allowed on a $15 table. |
| Any Craps | Below allowed | Edge oracle only | None (no strategy bet type yet) | |
| Aces (1-1) | Below allowed (owner) | Edge oracle only | Not enforced (no strategy bet type yet) | |
| Boxcars (6-6) | Below allowed (owner) | Edge oracle only | Not enforced (no strategy bet type yet) | |
| Ace-Deuce (1-2, 3) | Below allowed (owner) | Edge oracle only | Not enforced (no strategy bet type yet) | |
| Place 4, 10 | At or above | Simulator (strategy type, catalog uses 'minimum' in Iron Cross); edge oracle | Explicit amounts must be at or above the minimum and a multiple of 5. `'minimum'` gives $15. | Place 4/10 at $20 or more auto-buys (2:1, 5% commission). |
| Place 5, 9 | At or above | Simulator; catalog (Iron Cross, Place 5); edge oracle | Explicit amounts must be at or above the minimum and a multiple of 5. `'minimum'` gives $15. | |
| Place 6, 8 | At or above | Simulator; catalog (place-6-8, Iron Cross); edge oracle | Explicit amounts must be at or above the minimum and a multiple of 6. `'minimum'` gives $18. | Only the exact-payout size is allowed explicitly. |
| Buy 4, 5, 6, 8, 9, 10 | At or above | Edge oracle only | Not enforced (no strategy bet type yet) | Buy is also how Place 4 and 10 pay at $20 or more. |
| Lay 4, 5, 6, 8, 9, 10 | At or above | Edge oracle only | Not enforced (no strategy bet type yet) | |
| Hard 4, Hard 10 | At or above | Edge oracle only | Not enforced (no strategy bet type yet) | |
| Hard 6, Hard 8 | At or above | Edge oracle only | Not enforced (no strategy bet type yet) | |

## In the payout doc but not in the engine

These are listed in `docs/craps-payouts.md`. They are not yet in `BetId`, so they have no rule and no enforcement.

| Bet | Minimum rule | Note |
|---|---|---|
| ATS (Small, Tall, All) | Below allowed (owner) | Payouts are listed; no engine code yet. |
| C&E | Below allowed (owner) | |
| Hop (easy and hard) | Below allowed (owner) | |
| Horn | Below allowed (owner) | |
| Come | At or above (owner; like a line bet). Odds behind a Come bet: any amount. | Not yet in the engine. |

## Open questions for the owner

1. **Strategy catalog:** the catalog line bets are fixed at $15, so they are invalid on a $25 table. Should line bets also accept `'minimum'`, as place and field do?

<!-- Temporary: tests that a docs-only pull request can merge. -->
