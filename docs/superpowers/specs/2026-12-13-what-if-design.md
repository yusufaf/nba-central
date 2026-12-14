# Post-game what-if: design decisions

**Date:** 2026-12-13
**Status:** spike: design accepted for the build issues below
**Issue:** #204 (milestone "Midseason hooks")

## Why

A viewer changes one play in a finished game and sees what would have
happened. No mainstream NBA app offers this. The nearest prior art is the
NBA's Leverage Score, which compares each play with its opposite outcome, NFL
Next Gen Stats' Decision Guide, indie re-simulators like SportTwist, and ESPN's
Playoff Machine at standings level.

ESPN's win probability (shown on the game page since #202) cannot price a
game state that never happened, so the what-if uses a model of our own, and
it draws **both** lines with that model: the real game and the edited one.
The gap between the lines is then the edit, not the difference between two
models.

The prototype lives in `apps/web/src/whatIf/` (pure, tested, imported by
nothing in the app yet) and `apps/web/scripts/what-if/` (bun dev scripts).

## Win model and calibration

`src/whatIf/winModel.ts`, Stern's (1994) Brownian model with two additions:

```
WP(home) = Phi((d + S*tau + p*poss) / (sigma * sqrt(tau + f/2880)))
```

- `d` is home minus away, `tau` the share of regulation left (an overtime
  counts its own 300 s), `S` home's expected margin (`-pickcenter[0].spread`,
  0 when ESPN has no line), `poss` +1/-1/0 for who has the ball.
- `p` is a possession term in points, `f` a time floor in seconds that stops
  the spread of outcomes collapsing in the last minutes (fouling and clock
  management keep games less certain than plain Stern).
- With no time left the result is 1, 0 or 0.5 (level: another overtime).

**Shipped constants:** sigma 14.75, p 0.5, f 100 s (`WIN_MODEL`).

**Corpus.** `scripts/what-if/corpus.json`: 80 finished games from
2026-10-20 (opening night) to 2026-12-12, an even stride through the 364
finished games, keeping games with a spread and ESPN WP (all 80 had both).
39,576 plays carry an ESPN WP. Run `bun run calibrate:what-if` in
`apps/web`; summaries are cached in the OS temp dir, and `--refresh`
rebuilds the corpus.

**Method.** The fit minimises the mean absolute gap to ESPN's WP, play by
play, by grid search. Validation is 2-fold cross-validation by game (even and
odd corpus index), so every number below is out of sample; the shipped
constants are the chosen variant refit on all 80 games. Three variants: A is
plain Stern at sigma 12; B fits sigma and p; C adds the floor f. C wins if it
beats B by at least 0.5 points over the last two minutes and overtime.

Calibrate output (2026-12-13):

| Variant | Fold 0 fit | Fold 1 fit | All games |
|---|---|---|---|
| A: Stern, sigma 12 | sigma 12, possession 0, floor 0 s | sigma 12, possession 0, floor 0 s | sigma 12, possession 0, floor 0 s |
| B: sigma + possession | sigma 16, possession 0.5, floor 0 s | sigma 15, possession 0.5, floor 0 s | sigma 15.5, possession 0.5, floor 0 s |
| C: B + late floor | sigma 15.25, possession 0.5, floor 85 s | sigma 14.25, possession 0.5, floor 115 s | sigma 14.75, possession 0.5, floor 100 s |

Mean absolute gap to ESPN, by seconds of regulation left:

| Variant | Overall | >720 | 720-300 | 300-120 | 120-60 | <=60 | OT | Last 2:00 + OT | p95 | Brier |
|---|---|---|---|---|---|---|---|---|---|---|
| A: Stern, sigma 12 | 4.61% | 4.98% | 3.62% | 3.36% | 3.63% | 3.69% | 5.23% | 3.75% | 13.12% | 0.1546 |
| B: sigma + possession | 3.16% | 3.58% | 1.72% | 1.84% | 2.48% | 3.16% | 3.60% | 2.95% | 10.65% | 0.1514 |
| C: B + late floor | 3.00% | 3.53% | 1.59% | 1.25% | 1.16% | 2.06% | 1.90% | 1.75% | 10.54% | 0.1514 |

ESPN's own Brier score against the results is 0.1504. Rows per slice: >720
29,000; 720-300 5,886; 300-120 2,364; 120-60 777; <=60 1,430; OT 119.

Calibration of C, out of fold:

| Our WP | Plays | Mean ours | Mean ESPN | Home won |
|---|---|---|---|---|
| 0-10% | 7226 | 2.67% | 3.09% | 4.36% |
| 10-20% | 3613 | 15.11% | 15.90% | 15.47% |
| 20-30% | 3109 | 24.99% | 24.92% | 18.40% |
| 30-40% | 3197 | 34.97% | 34.22% | 20.83% |
| 40-50% | 3697 | 45.09% | 45.97% | 36.81% |
| 50-60% | 3266 | 54.81% | 55.71% | 41.55% |
| 60-70% | 3064 | 64.89% | 66.37% | 54.83% |
| 70-80% | 2808 | 75.01% | 75.55% | 63.71% |
| 80-90% | 2915 | 85.09% | 85.53% | 70.70% |
| 90-100% | 6681 | 97.36% | 97.18% | 95.14% |

**Answer: yes, Stern plus the floor tracks ESPN closely enough.** The mean
gap is 3.0 points overall and 1.75 in the last two minutes and overtime;
every bin sits within 1.5 points of ESPN. The "home won" column runs below
both models in the middle bins: 80 games is a small sample of outcomes
(plays within a game are correlated), and ESPN shows the same offset, so it
is the sample, not the model. The floor more than halved the late-game gap
of B (2.95 to 1.75), so the late-game correction is built in and needs no
separate issue.

The largest remaining gap is early in the game (3.5 points above 12 minutes
left). ESPN prices tip-off beyond the spread, and an 8-point favourite
starts at 70.3% here, below Stern's quoted 76-79% (that range needs sigma
near 10-11). For a what-if this matters little: the edited and real lines
share every early point before the edit, and the edits people care about
are late.

**Why not a lookup grid or a learned model now.** A second x margin x
possession grid is about 700 KB as uint8 and a logistic or boosted model
needs play-by-play training data whose licensing we'd have to clear. Stern
with three constants is already within about 3 points of ESPN, ships as a
few lines of code, and runs in a worker or a Lambda unchanged.

**Data note.** Three constants fitted offline to ESPN's WP ship in
`WIN_MODEL`; no ESPN data or WP series ships. The one trimmed game summary
in `tests/fixtures/whatIf/` is test-only, like the existing visual fixture.
The spread comes from `pickcenter` in the summary `/api/scores/game/{id}`
already serves.

## Ripple semantics

`src/whatIf/ripple.ts`. An edit flips one shot: a make becomes a miss or a
miss a make, field goal or free throw. Every later play is kept as it
happened. The shooter's team's score shifts by the shot's points from the
edited play on, and nothing else changes: not the clock, not later plays,
not their possession. Only the edited play's own possession is recomputed
(a make gives the ball away, a miss leaves it loose).

- **And-ones.** Flipping a made field goal that drew an and-one also removes
  its free throw (-1 more if it was made), since that free throw can't exist
  after a miss. The and-one is a same-team "Free Throw - 1 of 1" after an
  opposing "Shooting Foul", before the next field goal, rebound, turnover or
  jump ball, with no clock bound. This matched 175 of 175 real and-ones in
  22 games, 4 of them with the foul a second or more after the shot. ESPN
  reuses "1 of 1" for technical, away-from-play and transition-take free
  throws, so those are told apart by the foul before them.
- **Possession** is inferred forward only, from the plays so far: makes and
  last free throws give the ball away, misses leave it loose until the
  rebound, turnovers (travelling included) give it away, jump balls go to
  the team ESPN credits, technical free throws never move it, and after a
  flagrant, clear-path, away-from-play or transition-take foul the fouled
  team keeps it. No look-ahead, so a miss's WP never knows who rebounded.
- **Overtime.** If the edited game is no longer level at the end of
  regulation (or of an overtime the real game went past), it ends there and
  later plays are dropped. If the edit leaves it level at the end, the
  result is "goes to overtime" and the edited line ends at 50%: ripple
  doesn't invent an overtime; the replay can.
- **Copy direction.** Say what it is: "keeps every later play as it
  happened, so this is a score shift, not a replayed game". The headline
  sentence is "If that 3 goes in, NY win by 1."

## Edits

The clock never changes for an edit.

| Edit | Ripple | Replay | Possession after | Notes |
|---|---|---|---|---|
| Made field goal to a miss | -2 or -3 | live miss: rebound draw | loose | |
| And-one make to a miss | -2 or -3, and its "1 of 1" is removed (-1 more if made) | a fouled miss: 2 or 3 free throws | loose, or the shooter's team for the free throws | |
| Missed field goal to a make | +2 or +3 | possession switches | other team | a block counts as the shooter's miss |
| Free throw flip | +/-1 | last free throw missed: live ball | made last: other team; missed last: loose | technical free throws keep possession |
| Remove a turnover | not offered (no score change) | offence keeps the ball | offence | |
| Remove a foul | not offered; flip its free throws instead | shooting foul: the shot stands as a live miss; other fouls: offence keeps the ball | as left | |

## Replay simulator

#395. Drop every play after the edited one and play the rest of the
game out 10,000 times from the edited state.

- **State:** the edited play's score, period, clock and possession (a loose
  ball is resolved by a rebound draw first).
- **Possession loop:** pick an action from the offence's rates (2PA, 3PA,
  free-throw trip, turnover), resolve make or miss, offensive rebound at the
  team's rate (league `SimEnv.orbPct`, about 25-30%), draw the possession
  length from the game's pace, switch, and go to overtime at a tie.
- **Rates:** this game's box-score rates shrunk toward the team's season
  rates with a weight of k possessions (start k = 100), season rates from
  `get-sim-profiles`' `env` and team side. `src/sim/engine.ts` is a
  player-level engine for whole games; the replay needs a team-level loop,
  so it gets its own small module next to ripple, reusing `seededRandom`.
- **End-game fouling: needed.** In the 26 corpus games within 6 points at
  the 2:00 mark, the last two minutes had 1.27 free-throw trips and 0.33
  take fouls per minute, against 0.40 trips and 0.002 take fouls per minute
  in the rest of regulation (a trip counts the first free throw of a 2- or
  3-shot trip only). Without it, a team down 4 with 40 s left looks almost
  dead. Rule: under 1:00 (or 2:00 and down two possessions), the trailing
  team fouls on its next defensive possession, and the leader shoots two at
  its free-throw rate.
- **Output:** win % with its standard error sqrt(p(1-p)/N) (10k runs: 0.5%
  or better) and a histogram of final margins. An `ENGINE_VERSION`-style
  constant goes in links so an old link replays the same way.

## Worker vs Lambda

**Web Worker.** `runInWorker` (`src/sim/worker.ts`) already runs the game
sim off the main thread with a synchronous fallback; a seeded run reproduces
from a link with no server state, and it costs nothing per run. A Lambda is
only needed for link previews (below), and those use ripple, which is
cheap enough to recompute server-side.

## UI

Game page (`/game/:id`), Box Score tab, #392.

- `WinProbabilityCard` gets a "What if?" action. In what-if mode the chart
  draws our model's real line (dashed) and the edited line, both credited to
  our model, and hides ESPN's line; a reset leaves the mode.
- Eligible shots get a flip action in Biggest plays and in play-by-play.
- **Rank by leverage, not by "changed the result".** The prototype game
  (below) had 92 of its 220 shots flip the result: in a two-point game every
  missed NY two ties it and every missed three wins it. A list of "deciding"
  edits is noise. Rank by the WP swing at the edited play (Towns' miss with
  0.9 s left moves it 19 points; a first-quarter layup about 2), as the
  NBA's Leverage Score does, and show the top few.
- A result banner carries the sentence and the edited final score, with the
  score-shift caveat in small print.
- Mobile opens the flip list and result in a sheet.
- Strings go in the `game` area, en and es (`area:i18n`).

## Sharing

- **Link:** `/game/:id?whatif=<playId>` (the flip is implied). The replay
  adds `mode=replay&seed=<n>&v=<engine>`.
- **Card:** the result card renders client-side with `renderCardPng`, for
  download and native share, like the team cards.
- **Link previews:** a `getGamePage` Lambda behind a CloudFront `/game/*`
  behavior, like `getPublicTeamPage` behind `/t/*`, recomputes ripple from a
  copy of the core (apps/cdk never imports apps/web) for og:title and
  og:description, with a static image. A per-edit image waits until shares
  justify it (satori + resvg is the documented fallback).

## Prototype

Game 401909296: NY 104 @ IND 106, 2026-27 regular season, NY favoured by
7.5. The first corpus game decided in regulation by two points or fewer.
`bun run what-if:ripple 401909296` lists the 92 flips that change the
result; three of them in detail:

```
$ bun scripts/what-if/ripple.ts 401909296 401909296718
NY 104 @ IND 106 (Q4 final), spread IND +7.5, 220 editable shots
Q4   42.1  NY  Jalen Brunson misses 26-foot three point pullup jump shot
If that 3 goes in, NY win by 1.
Final: NY 104-106 IND -> NY 107-106 IND
Our IND win probability, real game vs edited:
  after the edited play   96.4% ->  85.0%
  end of Q4              100.0% ->   0.0%

$ bun scripts/what-if/ripple.ts 401909296 40190929654
NY 104 @ IND 106 (Q4 final), spread IND +7.5, 220 editable shots
Q1   6:34  IND  Aaron Nesmith makes driving layup
If that 2 misses (no and-one), NY win by 1.
Final: NY 104-106 IND -> NY 104-103 IND (and-one free throw 40190929657 removed)
Our IND win probability, real game vs edited:
  after the edited play   15.9% ->  13.5%
  end of Q1               29.3% ->  21.9%
  end of Q2               67.0% ->  56.4%
  end of Q3               43.1% ->  28.9%
  end of Q4              100.0% ->   0.0%

$ bun scripts/what-if/ripple.ts 401909296 401909296748
NY 104 @ IND 106 (Q4 final), spread IND +7.5, 220 editable shots
Q4    0.9  NY  Karl-Anthony Towns misses 15-foot turnaround jump shot
If that 2 goes in, the game goes to overtime at 106-106.
Final: NY 104-106 IND -> NY 106-106 IND
Our IND win probability, real game vs edited:
  after the edited play   76.5% ->  57.2%
  end of Q4              100.0% ->  50.0%
```

The Brunson line shows the caveat: right after the edited three, IND are
still 85% because the score after the edit is the real one shifted by three,
and the 42 seconds that follow are the real ones.

## Build issues

1. #392 What-if ripple on the game page (UI, link param, en + es).
2. #393 Share a what-if: link and result card. Depends on #392.
3. #394 Link previews for what-if links. Depends on #392.
4. #395 What-if replay: Monte Carlo from the edited play. Depends on #392.

A separate late-game correction issue isn't needed: the floor's out-of-fold
gap in the last two minutes (1.75) is below its overall gap (3.0).
