import { playGame } from './engine';
import { sideTeam, visitorTeam } from './exhibition';
import type { ScheduledGame } from './schedule';
import type { GameScore } from './standings';
import type { GameInput, SimEnv, SimSeasonProfilesResponse, SimTeam } from './types';

// A season played from one seed: the schedule comes from it, and each game
// from its own seed derived from it and the game's place in the schedule,
// so any game replays alone and a season played a day at a time matches
// one played all at once.

// The user's team's index in the league, the schedule and the standings.
export const USER_TEAM = 0;
export const DAYS_PER_WEEK = 7;

export interface SeasonLeague {
    teams: SimTeam[];
    // The season's env, which hosts every game.
    env: SimEnv;
}

/** The user's team first, then the season's other teams in the response's order. */
export const seasonLeague = (response: SimSeasonProfilesResponse, name: string): SeasonLeague => ({
    teams: [
        visitorTeam(response.players, response.replacement, name),
        ...response.teams.map((side) => sideTeam(side, response.replacement)),
    ],
    env: response.env,
});

/** Game `index`'s seed: spread by the golden ratio so neighbouring games don't share streams. */
export const gameSeed = (seasonSeed: number, index: number): number =>
    (seasonSeed + Math.imul(index + 1, 0x9e3779b9)) >>> 0;

export const seasonGameInput = (
    league: SeasonLeague,
    schedule: ScheduledGame[],
    seasonSeed: number,
    index: number,
): GameInput => ({
    home: league.teams[schedule[index].home],
    away: league.teams[schedule[index].away],
    env: league.env,
    seed: gameSeed(seasonSeed, index),
});

/** The scores of games `from` up to, not including, `to`. */
export const playSeasonGames = (
    league: SeasonLeague,
    schedule: ScheduledGame[],
    seasonSeed: number,
    from: number,
    to: number,
): GameScore[] => {
    const scores: GameScore[] = [];
    for (let i = from; i < Math.min(to, schedule.length); i += 1) {
        const result = playGame(seasonGameInput(league, schedule, seasonSeed, i));
        scores.push([result.home.score, result.away.score]);
    }
    return scores;
};

/** The index just past the last game of the `days` days starting with game `from`'s. */
export const endOfDays = (schedule: ScheduledGame[], from: number, days: number): number => {
    if (from >= schedule.length) return schedule.length;
    const stop = schedule[from].day + days;
    let end = from;
    while (end < schedule.length && schedule[end].day < stop) end += 1;
    return end;
};
