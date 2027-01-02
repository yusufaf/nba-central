# Bank Shot: design

Approved 2027-01-01. A third daily game at `/bank-shot`, modelled on the TV
show Money Drop: split chips across the answers, keep what you put on the right
one.

## Why, and what it is not

No NBA game we found lets a player split chips across answers. The existing
dailies have few players and no social referrers, so this is the smallest
version that shows whether people play: web only, 30 days of checked
questions, no backend.

Out of scope until it has an audience: leaderboards, accounts, timers,
multiplayer, an archive, a share image, its own link preview, and
jersey-image questions (they would spoil Which Era?).

## Rules

- Five questions a day: coach (4 answers), player (4), most wins (3),
  player (3), taller player (2).
- Ten fresh chips for each question. All ten must be placed and at least one
  answer left empty, so the last question is all-in.
- Points by chips on the right answer, 0 to 10:
  `0, 3, 4, 5, 6, 7, 8, 8, 9, 9, 10`. The maximum is 50. One point a chip would
  make all-in on your favourite always at least as good as splitting. With this
  table a 50/50 split averages 7 against 5, and someone 80% sure should still
  go all-in.
- Everyone plays all five. One play per local date, no timer. Each locked
  question is saved at once, so a reload can't replay it.
- The streak counts consecutive days finished on the day, whatever the score.
- The share text holds the score and emoji, never an answer.

## Approaches

| Approach | Tradeoff |
|---|---|
| **Questions in a JSON file in the web app (chosen)** | Smallest build, and the file reviewed in the PR is what ships. The answers reach the browser, which only spoils the player's own game |
| Private list plus API, like Which Era? | Hides the answers, but needs Lambdas and a production deploy before we know if anyone plays |
| Daily publisher Lambda, like Cap Five | Never runs out, but questions go live unreviewed |

## Questions

`refresh-bank-shot` builds them from Basketball-Reference's season pages for
finished NBA seasons since 1979-80, and appends to `bankShotPuzzles.json`.
Existing days never change. It doesn't use our published team-season files for
the facts: they keep one coach a team and 18 players.

- **Coach:** the team's only listed coach that season. The wrong answers
  coached elsewhere that season and never coached that franchise. Seasons where
  an assistant ran the team for a long stretch are left out by hand
  (`ACTING_COACH_SEASONS`), because the source credits the listed coach.
- **Player:** everyone offered was in their team's top eight by minutes that
  season, played for one team, and meets a rating floor. The wrong answers
  never played for that franchise.
- **Most wins:** the winner leads by at least 3.
- **Taller player:** both retired, same position group, 2 to 3 inches apart.
- A name too close to another player's is never used (two Eddie Johnsons, Cliff
  and Clifford Robinson).
- No name or season repeats within a day. An answer is used at most twice
  across the list and never two days running. The first week uses bigger names.

Questions are stored as data (`kind`, `team`, `season`, `options`), and the web
words them through its locale messages.

## Launch and decision

Day 1 (`BANK_SHOT_FIRST_DATE`) is the day the launch post goes out. Three weeks
later, count only `nba.yusufaf.dev` visitors from the post's tagged links. The
target is 50 viewers with 30% locking question 1; 20% to 40% is inconclusive.
Above it, add days and the features listed as out of scope. Below it, fix the
first screen or retire the game. With fewer than 50 viewers the test says
nothing about the game, and reach is the problem to work on.
