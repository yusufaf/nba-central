import { describe, expect, it } from 'vitest';
import { seededRandom } from '@/utils/seededRandom';
import type { Side } from '@/whatIf/winModel';
import {
    playPossession,
    replayGame,
    REPLAY_PARAMS,
    REPLAY_RUNS,
    REPLAY_VERSION,
    type Live,
    type ReplayParams,
    type ReplayState,
} from '@/whatIf/replay';

// margin is home minus away; Q4 with no spread unless a test says otherwise
const stateOf = (margin: number, secondsLeft: number, over: Partial<ReplayState> = {}): ReplayState => ({
    homeScore: 100 + margin,
    awayScore: 100,
    period: 4,
    secondsLeft,
    spread: 0,
    possession: null,
    loose: null,
    freeThrows: null,
    ...over,
});

const play = (state: ReplayState, params?: ReplayParams, seed = 1) =>
    replayGame({ state, runs: REPLAY_RUNS, seed }, params);

const tipOff = (spread: number) => stateOf(0, 720, { homeScore: 0, awayScore: 0, period: 1, spread });

describe('replayGame', () => {
    it('gives the same result for the same seed and another for another seed', () => {
        const state = stateOf(-1, 45, { possession: 'home' });
        expect(play(state)).toEqual(play(state));
        expect(play(state, undefined, 2).margins).not.toEqual(play(state).margins);
    });

    it('reports counts, win probability and standard error that agree', () => {
        const result = play(stateOf(3, 600, { period: 3, possession: 'away' }));
        expect(result).toMatchObject({ version: REPLAY_VERSION, seed: 1, runs: REPLAY_RUNS });
        expect(result.margins.reduce((sum, [, count]) => sum + count, 0)).toBe(REPLAY_RUNS);
        const margins = result.margins.map(([margin]) => margin);
        expect(margins).not.toContain(0);
        expect(margins).toEqual([...margins].sort((a, b) => a - b));
        const wins = result.margins.reduce((sum, [margin, count]) => sum + (margin > 0 ? count : 0), 0);
        expect(result.homeWins).toBe(wins);
        expect(result.homeWp).toBe(wins / REPLAY_RUNS);
        expect(result.standardError).toBeCloseTo(Math.sqrt((result.homeWp * (1 - result.homeWp)) / REPLAY_RUNS), 12);
    });

    it('is certain when time is up and a team leads', () => {
        expect(play(stateOf(1, 0)).homeWp).toBe(1);
        expect(play(stateOf(-1, 0)).homeWp).toBe(0);
    });

    it('shoots pending free throws with no time left', () => {
        const { homeWp } = play(stateOf(-1, 0, { freeThrows: { side: 'home', count: 2, keepsBall: false } }));
        expect(homeWp).toBeGreaterThan(0.7);
        expect(homeWp).toBeLessThan(0.85);
    });

    it('sends a level game to overtime when time runs out', () => {
        expect(play(stateOf(0, 0)).overtimes).toBe(REPLAY_RUNS);
        expect(play(stateOf(0, 1, { possession: 'home' })).overtimes / REPLAY_RUNS).toBeGreaterThan(0.8);
    });

    it('favours the team holding for the last shot', () => {
        expect(play(stateOf(0, 24, { possession: 'home' })).homeWp).toBeGreaterThan(0.55);
    });

    it('lets a trailing team foul its way back', () => {
        const state = stateOf(-4, 40, { possession: 'away' });
        const letItRun = play(state, { ...REPLAY_PARAMS, foulChance: 0 });
        expect(play(state).homeWp).toBeGreaterThan(letItRun.homeWp + 0.005);
    });

    it('starts an 8-point favourite near 70%', () => {
        const { homeWp } = play(tipOff(8));
        expect(homeWp).toBeGreaterThan(0.66);
        expect(homeWp).toBeLessThan(0.74);
    });

    it('treats both sides alike', () => {
        const home = play(stateOf(2, 60, { spread: 3, possession: 'home' }));
        const away = play(stateOf(-2, 60, { spread: -3, possession: 'away' }));
        const error = Math.hypot(home.standardError, away.standardError);
        expect(Math.abs(home.homeWp - (1 - away.homeWp))).toBeLessThan(3 * error);
    });

    it('rates having the ball above a missed field goal above a missed free throw', () => {
        const ball = play(stateOf(-1, 10, { possession: 'home' })).homeWp;
        const missedShot = play(stateOf(-1, 10, { loose: { side: 'home', shot: 'fg' } })).homeWp;
        const missedFreeThrow = play(stateOf(-1, 10, { loose: { side: 'home', shot: 'ft' } })).homeWp;
        expect(ball).toBeGreaterThan(missedShot + 0.1);
        expect(missedShot).toBeGreaterThan(missedFreeThrow + 0.02);
    });

    it('gives the ball back after free throws that keep it', () => {
        const shots = (keepsBall: boolean) =>
            play(stateOf(-2, 10, { freeThrows: { side: 'home', count: 2, keepsBall } })).homeWp;
        expect(shots(true)).toBeGreaterThan(shots(false) + 0.1);
    });
});

describe('playPossession', () => {
    it('never adds time to the clock or takes it below zero', () => {
        const random = seededRandom(1);
        const clocks = [0.1, 0.3, 1, 1.5, 2.4, 2.5, 5, 10, 24, 30, 42, 60, 90, 120, 150];
        let violations = 0;
        for (const period of [1, 4, 5])
            for (let margin = -9; margin <= 9; margin++)
                for (const offence of ['home', 'away'] as Side[])
                    for (const fresh of [true, false])
                        for (const left of clocks)
                            for (let i = 0; i < 20; i++) {
                                const live: Live = { margin, period, left, offence, fresh };
                                playPossession(live, 0, REPLAY_PARAMS, random);
                                if (live.left > left || live.left < 0) violations++;
                            }
        expect(violations).toBe(0);
    });

    it('stops fouling once the trailing team is out of time', () => {
        const random = seededRandom(1);
        const params = { ...REPLAY_PARAMS, foulChance: 1, turnover: 0, trip: 0 };
        const fouled = (margin: number, left: number) =>
            playPossession({ margin, period: 4, left, offence: 'home', fresh: true }, 0, params, random) === 'trip';
        expect([fouled(3, 24.1), fouled(3, 24), fouled(3, 1.1), fouled(3, 1)]).toEqual([false, true, true, false]);
        expect([fouled(6, 42.1), fouled(6, 42), fouled(6, 2.1), fouled(6, 2)]).toEqual([false, true, true, false]);
        expect([fouled(8, 42.1), fouled(8, 42), fouled(8, 20.1), fouled(8, 20)]).toEqual([false, true, true, false]);
        expect([fouled(9, 30), fouled(0, 10), fouled(-3, 10)]).toEqual([false, false, false]);
    });

    it('lets the shooting team rebound a missed and-one free throw', () => {
        // every shot is a made two with an and-one that misses and comes back
        const params = {
            ...REPLAY_PARAMS,
            turnover: 0,
            trip: 0,
            threeShare: 0,
            twoPct: 1 - 1e-9,
            andOne: 1,
            ftPct: 0,
            ftOrb: 1,
        };
        const live: Live = { margin: 0, period: 1, left: 700, offence: 'home', fresh: true };
        expect(playPossession(live, 0, params, seededRandom(1))).toBe('make');
        expect(live).toMatchObject({ margin: 2, offence: 'home', fresh: false });
    });
});
