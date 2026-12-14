// Our own win probability, for the what-if: ESPN can't price a game state
// that never happened, so both lines of a what-if chart use this model.
// Stern (1994): the final margin is Brownian, so with tau of the game left
// WP = Phi((margin + spread * tau + possession) / (sigma * sqrt(tau))).
// floorSeconds keeps the spread of outcomes from collapsing in the last
// minutes, where ESPN (and real games: fouling, clock management) stays less
// certain than plain Stern.

import { QUARTER_SECONDS, REGULATION_PERIODS } from '../utils/gameClock';

export type Side = 'home' | 'away';

export interface WinState {
    // home - away
    margin: number;
    period: number;
    // left in the current period
    secondsLeft: number;
    // home's expected final margin before the game (= -pickcenter spread)
    spread: number;
    possession: Side | null;
}

export interface WinModelParams {
    sigma: number;
    possessionPoints: number;
    floorSeconds: number;
}

const GAME_SECONDS = REGULATION_PERIODS * QUARTER_SECONDS;

export const STERN_PARAMS: WinModelParams = { sigma: 12, possessionPoints: 0, floorSeconds: 0 };

// Fitted by scripts/what-if/calibrate.ts against ESPN's WP on 80 games from
// 2026-10-20..2026-12-12 (39,576 plays). Out-of-fold mean gap to ESPN: 3.0
// points overall, 1.75 in the last two minutes and overtime.
export const WIN_MODEL: WinModelParams = { sigma: 14.75, possessionPoints: 0.5, floorSeconds: 100 };

// Abramowitz and Stegun 7.1.26, |error| < 1.5e-7.
const erf = (x: number): number => {
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
    return sign * (1 - poly * Math.exp(-ax * ax));
};

export const normalCdf = (z: number): number => 0.5 * (1 + erf(z / Math.SQRT2));

/** Seconds left in regulation, or in the current overtime. */
export const secondsToPlay = (period: number, secondsLeft: number): number =>
    period <= REGULATION_PERIODS ? (REGULATION_PERIODS - period) * QUARTER_SECONDS + secondsLeft : secondsLeft;

export const homeWinProbability = (state: WinState, params: WinModelParams = WIN_MODEL): number => {
    const left = secondsToPlay(state.period, state.secondsLeft);
    if (left <= 0) return state.margin > 0 ? 1 : state.margin < 0 ? 0 : 0.5;
    const tau = left / GAME_SECONDS;
    const possession = state.possession === 'home' ? 1 : state.possession === 'away' ? -1 : 0;
    const mean = state.margin + state.spread * tau + params.possessionPoints * possession;
    return normalCdf(mean / (params.sigma * Math.sqrt(tau + params.floorSeconds / GAME_SECONDS)));
};
