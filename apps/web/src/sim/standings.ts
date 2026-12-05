import type { ScheduledGame } from './schedule';

// Basketball-Reference's exponent for the Pythagorean record.
export const PYTHAGOREAN_EXPONENT = 14;

// A played game's final score.
export type GameScore = [home: number, away: number];

export interface StandingRow {
    team: number;
    wins: number;
    losses: number;
    pointsFor: number;
    pointsAgainst: number;
    // Behind the first row; below 0 when the leader by percentage has
    // played fewer games.
    gamesBack: number;
    // The record the points scored and allowed would predict.
    expectedWins: number;
}

/** Wins the points predict, by the ratio form so nothing is raised to the 14th whole. */
export const expectedWins = (pointsFor: number, pointsAgainst: number, games: number): number =>
    games === 0 || pointsFor === 0 ? 0 : games / (1 + (pointsAgainst / pointsFor) ** PYTHAGOREAN_EXPONENT);

const winPct = (row: StandingRow) => (row.wins + row.losses === 0 ? 0 : row.wins / (row.wins + row.losses));

/**
 * The table after the games played so far: `scores[i]` is `schedule[i]`'s
 * result, and a game past the end of `scores` hasn't been played. Ordered
 * by win percentage, then wins over losses, then point differential.
 */
export const standings = (teamCount: number, schedule: ScheduledGame[], scores: GameScore[]): StandingRow[] => {
    const rows: StandingRow[] = Array.from({ length: teamCount }, (_, team) => ({
        team,
        wins: 0,
        losses: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        gamesBack: 0,
        expectedWins: 0,
    }));
    scores.forEach(([homeScore, awayScore], i) => {
        const { home, away } = schedule[i];
        rows[home].pointsFor += homeScore;
        rows[home].pointsAgainst += awayScore;
        rows[away].pointsFor += awayScore;
        rows[away].pointsAgainst += homeScore;
        const [winner, loser] = homeScore > awayScore ? [home, away] : [away, home];
        rows[winner].wins += 1;
        rows[loser].losses += 1;
    });
    for (const row of rows) row.expectedWins = expectedWins(row.pointsFor, row.pointsAgainst, row.wins + row.losses);
    rows.sort(
        (a, b) =>
            winPct(b) - winPct(a) ||
            b.wins - b.losses - (a.wins - a.losses) ||
            b.pointsFor - b.pointsAgainst - (a.pointsFor - a.pointsAgainst) ||
            a.team - b.team,
    );
    const lead = rows[0] ? rows[0].wins - rows[0].losses : 0;
    for (const row of rows) row.gamesBack = (lead - (row.wins - row.losses)) / 2;
    return rows;
};
