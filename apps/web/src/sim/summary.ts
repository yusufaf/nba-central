import { playGame } from './engine';
import type { Finish } from './playoffs';
import type { ScheduledGame } from './schedule';
import { seasonGameInput, USER_TEAM, type PlayedGame, type SeasonLeague } from './season';

export interface SeasonLeader {
    name: string;
    perGame: number;
}

export interface SeasonLeaders {
    points: SeasonLeader | null;
    rebounds: SeasonLeader | null;
    assists: SeasonLeader | null;
}

// Named ...Data so it doesn't collide with the SeasonSummary.vue component imported beside it.
export interface SeasonSummaryData {
    name: string;
    // The replaced team's season, e.g. 1995-96.
    label: string;
    replacedName: string;
    wins: number;
    losses: number;
    rank: number;
    teams: number;
    // Null when the team didn't reach the bracket proper.
    seed: number | null;
    finish: Finish;
    leaders: SeasonLeaders;
}

const NO_LEADERS: SeasonLeaders = { points: null, rebounds: null, assists: null };

interface Totals {
    name: string;
    games: number;
    pts: number;
    reb: number;
    ast: number;
}

/**
 * The team's per-game leaders over the played games, replayed from their
 * seeds; none if a replay drifts from the stored score. Current-season
 * players' stats move weekly, so leaders from drifted games wouldn't match
 * the record. A player qualifies with at least half the team's games.
 */
export const seasonLeaders = (
    league: SeasonLeague,
    schedule: ScheduledGame[],
    seasonSeed: number,
    played: PlayedGame[],
    team = USER_TEAM,
): SeasonLeaders => {
    const totals = new Map<string, Totals>();
    let teamGames = 0;
    for (let i = 0; i < played.length; i += 1) {
        const [, home, away, homeScore, awayScore] = played[i];
        if (home !== team && away !== team) continue;
        const result = playGame(seasonGameInput(league, schedule, seasonSeed, i));
        if (result.home.score !== homeScore || result.away.score !== awayScore) return NO_LEADERS;
        teamGames += 1;
        for (const player of (home === team ? result.home : result.away).players) {
            if (player.filler || player.min <= 0) continue;
            const row = totals.get(player.id) ?? { name: player.name, games: 0, pts: 0, reb: 0, ast: 0 };
            row.games += 1;
            row.pts += player.pts;
            row.reb += player.orb + player.drb;
            row.ast += player.ast;
            totals.set(player.id, row);
        }
    }
    const qualified = [...totals.values()].filter((row) => row.games >= Math.ceil(teamGames / 2));
    const leader = (stat: 'pts' | 'reb' | 'ast'): SeasonLeader | null => {
        let best: SeasonLeader | null = null;
        for (const row of qualified) {
            const perGame = row[stat] / row.games;
            if (!best || perGame > best.perGame) best = { name: row.name, perGame };
        }
        return best;
    };
    return { points: leader('pts'), rebounds: leader('reb'), assists: leader('ast') };
};

export type LeaderStat = 'points' | 'rebounds' | 'assists';

/** The leaders shown on the page and the card; each component labels the stat and formats the per-game value. */
export const leaderRows = (leaders: SeasonLeaders): { stat: LeaderStat; perGame: number; name: string }[] =>
    (['points', 'rebounds', 'assists'] as const).flatMap((stat) => {
        const leader = leaders[stat];
        return leader ? [{ stat, perGame: leader.perGame, name: leader.name }] : [];
    });
