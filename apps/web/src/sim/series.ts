import { playGame } from './engine';
import type { GameInput } from './types';

export interface SeriesSummary {
    games: number;
    homeWins: number;
    // Home wins as a share of games.
    homeWinShare: number;
    homePoints: number;
    awayPoints: number;
    // Possessions a game for each side.
    homePossessions: number;
    awayPossessions: number;
    // Mean and standard deviation of home minus away points.
    margin: number;
    marginSd: number;
}

/** Plays the same matchup `games` times, on seeds `seed`, `seed + 1`, ... */
export const playSeries = (input: Omit<GameInput, 'seed'>, games: number, seed: number): SeriesSummary => {
    let homeWins = 0;
    let homePoints = 0;
    let awayPoints = 0;
    let homePossessions = 0;
    let awayPossessions = 0;
    const margins: number[] = [];
    for (let n = 0; n < games; n++) {
        const { home, away } = playGame({ ...input, seed: (seed + n) >>> 0 });
        if (home.score > away.score) homeWins++;
        homePoints += home.score;
        awayPoints += away.score;
        homePossessions += home.possessions;
        awayPossessions += away.possessions;
        margins.push(home.score - away.score);
    }
    const margin = margins.reduce((sum, m) => sum + m, 0) / games;
    const variance = margins.reduce((sum, m) => sum + (m - margin) ** 2, 0) / games;
    return {
        games,
        homeWins,
        homeWinShare: homeWins / games,
        homePoints: homePoints / games,
        awayPoints: awayPoints / games,
        homePossessions: homePossessions / games,
        awayPossessions: awayPossessions / games,
        margin,
        marginSd: Math.sqrt(variance),
    };
};
