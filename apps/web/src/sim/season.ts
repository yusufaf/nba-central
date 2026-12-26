import { playGame } from './engine';
import { sideTeam, visitorTeam } from './exhibition';
import type { ScheduledGame } from './schedule';
import { standings, type GameScore, type StandingRow } from './standings';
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

// A played game with its day and matchup, so a stored season still shows its
// standings and schedule after the schedule it was played on changes.
export type PlayedGame = [day: number, home: number, away: number, homeScore: number, awayScore: number];

/** `scores[k]` is the result of `schedule[from + k]`. */
export const withMatchups = (schedule: ScheduledGame[], from: number, scores: GameScore[]): PlayedGame[] =>
    scores.map(([homeScore, awayScore], k) => {
        const { day, home, away } = schedule[from + k];
        return [day, home, away, homeScore, awayScore];
    });

export const playedStandings = (teamCount: number, played: PlayedGame[]): StandingRow[] =>
    standings(
        teamCount,
        played.map(([day, home, away]) => ({ day, home, away })),
        played.map(([, , , homeScore, awayScore]): GameScore => [homeScore, awayScore]),
    );

/** Whether `played` is the start of `schedule`, day and matchup alike. */
export const matchesSchedule = (played: PlayedGame[], schedule: ScheduledGame[]): boolean =>
    played.length <= schedule.length &&
    played.every(
        ([day, home, away], i) => schedule[i].day === day && schedule[i].home === home && schedule[i].away === away,
    );

/** How many days the played games cover. */
export const playedDays = (played: PlayedGame[]): number =>
    played.length === 0 ? 0 : played[played.length - 1][0] + 1;

/**
 * Where a replay of `played` on `schedule` stops: as many days, or the end
 * when the season was finished, since another schedule can pack the same
 * games into more days.
 */
export const replayEnd = (schedule: ScheduledGame[], played: PlayedGame[]): number =>
    played.length >= schedule.length ? schedule.length : endOfDays(schedule, 0, playedDays(played));
