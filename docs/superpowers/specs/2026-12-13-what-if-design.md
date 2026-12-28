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

The clock never changes for an edit, and only a shot flip changes the score.

Ripple offers shot flips only:

| Edit | Ripple | Notes |
|---|---|---|
| Made field goal to a miss | -2 or -3 | leaves the ball loose |
| And-one make to a miss | -2 or -3, and its "1 of 1" is removed (-1 more if made) | |
| Missed field goal to a make | +2 or +3 | other team's ball; a block counts as the shooter's miss |
| Free throw flip | +/-1 | technical free throws keep possession |

The replay also takes away turnovers and fouls (`src/whatIf/replayEdits.ts`).
It plays the edited state and the real state after the same play, with the
same model and seed, so the difference is the edit:

| Play | Offered when | Real state | Edited state |
|---|---|---|---|
| Missed field goal | always | loose | other team's ball |
| Made field goal | always | other team's ball | loose |
| Made field goal with an and-one | always | 1 free throw | the foul stands: 2 or 3 free throws |
| Last free throw | always | made: other team's ball; missed: loose | the other one |
| Earlier free throw | always | the rest of the trip | the rest of the trip, one point apart |
| Technical, or last "keeps the ball" free throw | always | ball unchanged | ball unchanged, one point apart |
| Turnover | time left | other team's ball | the offence keeps it |
| Shooting foul on a made shot | always | 1 free throw | the basket stands, fouling team's ball |
| Shooting foul on a miss | always | 2 or 3 free throws | a live miss: loose |
| Offensive foul or charge | time left | other team's ball | the offence keeps it |
| Personal, take, loose ball, away from play, transition take foul | the two states differ | its free throws, else the fouled team's ball | the ball as it was before the foul |

- **Not offered:** technical, flagrant and double fouls; an "Offensive Foul
  Turnover" (the foul is the edit); a non-bonus foul that only stops play,
  since both states are the same and the replay doesn't count team fouls; and
  any foul at 0.0 without free throws to shoot.
- **Free throws already awarded** are part of the state. They are read from
  the plays after the foul, up to the next foul, shot, rebound, turnover, jump
  ball or end of period, so a foul never takes a later foul's free throws.
  This looks ahead at the award only, never at whether they went in.

## Replay simulator

#395, `src/whatIf/replay.ts`. Drop every play after the edited one and play
the rest of the game out 10,000 times from the edited state.

- **State:** score, period, clock, pregame spread, and one of: who has the
  ball, a loose ball (after a field goal or a free throw), or pending free
  throws.
- **Possession loop:** a turnover, a two-shot trip, or a two or three that
  goes in or is rebounded. A level score at the end of Q4 or an overtime
  plays another 300 s, which starts with a coin toss for the ball. A missed
  and-one free throw can be rebounded by either team, like any missed last
  free throw.
- **Rates are league rates plus the pregame spread,** not this game's box
  score as first planned. A full-game box score includes the plays the replay
  drops, so it leaks the result: it cut the early Brier score to 0.1370,
  against 0.1780 for ESPN's own live model on the same 80 games. Using only
  the plays before the edit (100 possessions of shrinkage) avoids the leak but
  scored worse early (0.1879 against 0.1791 over 453 games) with no clear gain
  late. Season rates from `get-sim-profiles` weren't tested; they change
  weekly, so a link would stop giving the same numbers. The cost: the replay
  doesn't know how either team shot that night.
- **Spread and lead:** each point of spread is worth 0.0125 of field goal
  log-odds, and each point of lead costs the leader 0.003. Without the second,
  final margins spread too wide (SD 16.5 from tip-off; the real spread around
  the line is 13.6).
- **End-game fouling: needed,** but later than first planned (under 1:00, or
  2:00 when down two possessions). Share of the leader's possessions that end
  in a two- or three-shot trip, 453 games; 10-15% is ordinary:

  | Left | Up 1-3 | Up 4-8 |
  |---|---|---|
  | under 24 s | 0.71 | 0.51 |
  | 24-60 s | 0.24 | 0.45 |
  | 60-120 s | 0.13 | 0.19 |

  These count possessions where the leader ran out the clock. Teams stop
  fouling once it can't help: with 1 s or less when up 1-3 (1 of 15
  possessions, against 0.81 from 24 s to 1 s), 2 s or less when up 4-6 (1 of
  16, against 0.69 from 42 s to 2 s) and 20 s or less when up 7-8 (0.14,
  against 0.53 from 42 s to 20 s). So a team down 1-3 fouls from 24 s to 1 s,
  one down 4-6 from 42 s to 2 s and one down 7-8 from 42 s to 20 s, each time
  with chance 0.75.
- **Other late rules:** the leader uses about 18 s and runs out the clock, a
  team behind hurries and takes more threes from down 3, and a level team
  holds for the last shot from 30 s to 2.5 s.
- **Output:** win % with its standard error sqrt(p(1-p)/N) (10k runs: 0.5%
  or better), a histogram of final margins and how many runs went to a new
  overtime. `REPLAY_VERSION` goes in links. No old engine is kept, so a link
  replays the same only while the version is unchanged.

### Calibration

`bun run calibrate:replay` in `apps/web` replays real states and compares them
with the results of `outcomes.json`: 453 finished games from 2026-10-20 to
2026-12-24. It exits 1 if a gate fails.

**What is held out.** The rates come from the 80 `corpus.json` games, and the
gates run on the other 373. The fouling chance and stop times minimise the log
loss of trip or no trip on 267 games (the 80 and every other held-out game). On
the other 186, log loss fell from 197.3 with the first constants to 166.2. The
window starts, the shape of the fouling rule, the spread edge and the lead
effect were chosen having seen all 453, so the 373 are not a clean holdout for
any of these.

Brier score against real results (lower is better), 2026-12-26:

| States | Plays | Replay | Without fouling | Stern | ESPN | Replay - Stern, 95% CI |
|---|---|---|---|---|---|---|
| Last 2:00 + OT, within 6 | 2,377 | 0.0869 | 0.0875 | 0.0946 | 0.0964 | -0.0117 to -0.0034 |
| Same, free throws pending | 520 | 0.0681 | 0.0676 | 0.0755 | 0.0796 | -0.0136 to 0.0003 |
| More than 5:00 left | 8,240 | 0.1644 | | 0.1668 | 0.1648 | -0.0038 to -0.0008 |

Fouling hardly moves the Brier score, so it has its own gate, the share of the
leader's possessions that end in a trip:

| Cell | Possessions | Real | Replay | Without fouling |
|---|---|---|---|---|
| <=24 s, up 1-3 | 103 | 0.718 | 0.690 | 0.017 |
| <=24 s, up 4-8 | 184 | 0.505 | 0.532 | 0.022 |
| 24-60 s, up 1-3 | 82 | 0.232 | 0.157 | 0.099 |
| 24-60 s, up 4-8 | 168 | 0.452 | 0.484 | 0.098 |
| 60-120 s, up 1-3 | 131 | 0.145 | 0.106 | 0.105 |
| 60-120 s, up 4-8 | 205 | 0.185 | 0.112 | 0.106 |

| Gate | Limit | Measured |
|---|---|---|
| Brier, last 2:00 + OT within 6 | at least 0.002 below Stern | 0.0077 below |
| Brier, free throws pending | no worse than Stern | 0.0074 below |
| Brier, more than 5:00 left | at most 0.002 above Stern | 0.0024 below |
| Trip share, each cell | within 0.12 of real | largest gap 0.075 |
| Tip-off, no spread: home WP | 0.48 to 0.52 | 0.495 |
| Tip-off: margin SD | 13 to 16 | 14.6 |
| Tip-off: overtime share | 0.025 to 0.055 (real 0.040) | 0.035 |
| Tip-off, home by 8: home WP | 0.66 to 0.74 | 0.698 |

**Known gaps.** From level late states the replay seems to reach overtime too
rarely: 0.68 against 0.88 real in the last 3 s and 0.45 against 0.67 at 3-12 s.
With 16 and 15 such states that is too few to tune or gate on. The replay also
fouls too often in two small groups: up 4-6 with 2-4 s left (0.74 against 0.35
real, 20 possessions) and up 7-8 with 24-42 s left (0.79 against 0.51, 37
possessions).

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
- A flipped shot's result offers "Play out the rest"; turnovers and fouls
  start their replay from play-by-play (#395). The replay takes the result's
  place: real and what-if win % side by side, both from the replay and each
  with its standard error, the overtime share, and the what-if final margins
  in fixed 3-point bins (22+ folded), so one-point bars needn't fit a phone.
- In a replay the solid line stops at the edited play and the real game goes
  on dashed. No replay number is drawn on the chart: it is another model.
- Strings go in the `game` area, en and es (`area:i18n`).

## Sharing

- **Link:** `/game/:id?whatif=<playId>` (the flip is implied). The replay has
  its own, `/game/:id?replay=<playId>&seed=<n>&v=<REPLAY_VERSION>`, never with
  `whatif`: link previews read `whatif` and would describe the score shift, so
  a replay link shows the default preview.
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
