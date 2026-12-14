import { describe, expect, it } from 'vitest';
import {
    STERN_PARAMS,
    homeWinProbability,
    normalCdf,
    secondsToPlay,
    type WinModelParams,
    type WinState,
} from '@/whatIf/winModel';

const tipOff = (overrides: Partial<WinState> = {}): WinState => ({
    margin: 0,
    period: 1,
    secondsLeft: 720,
    spread: 0,
    possession: null,
    ...overrides,
});

describe('normalCdf', () => {
    it('is 0.5 at 0', () => {
        expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    });

    it('is about 0.975 at 1.96', () => {
        expect(normalCdf(1.96)).toBeCloseTo(0.975, 4);
    });

    it('is symmetric', () => {
        for (const x of [0.3, 1, 2.5]) expect(normalCdf(-x)).toBeCloseTo(1 - normalCdf(x), 7);
    });
});

describe('secondsToPlay', () => {
    it('counts the rest of regulation, or of the current overtime', () => {
        expect(secondsToPlay(1, 720)).toBe(2880);
        expect(secondsToPlay(4, 0)).toBe(0);
        expect(secondsToPlay(3, 100)).toBe(820);
        expect(secondsToPlay(5, 300)).toBe(300);
    });
});

describe('homeWinProbability', () => {
    it("is 0.5 for a pick'em at tip-off", () => {
        expect(homeWinProbability(tipOff(), STERN_PARAMS)).toBeCloseTo(0.5, 7);
    });

    it('prices an 8-point favourite at tip-off from the spread alone', () => {
        const params: WinModelParams = { sigma: 13, possessionPoints: 0.5, floorSeconds: 30 };
        expect(homeWinProbability(tipOff({ spread: 8 }), params)).toBeCloseTo(
            normalCdf(8 / (13 * Math.sqrt(1 + 30 / 2880))),
            7,
        );
    });

    it('rises with the margin', () => {
        const at = (margin: number) =>
            homeWinProbability(tipOff({ margin, period: 3, secondsLeft: 300 }), STERN_PARAMS);
        expect(at(-5)).toBeLessThan(at(0));
        expect(at(0)).toBeLessThan(at(5));
    });

    it('is settled once no time is left', () => {
        const over = (margin: number) => homeWinProbability(tipOff({ margin, period: 4, secondsLeft: 0 }));
        expect(over(1)).toBe(1);
        expect(over(-1)).toBe(0);
        expect(over(0)).toBe(0.5);
    });

    it('favours the team with the ball when possession counts', () => {
        const params: WinModelParams = { sigma: 12, possessionPoints: 1, floorSeconds: 0 };
        const state = tipOff({ period: 4, secondsLeft: 30 });
        expect(homeWinProbability({ ...state, possession: 'home' }, params)).toBeGreaterThan(
            homeWinProbability({ ...state, possession: 'away' }, params),
        );
    });

    it('is surer of the same lead late in overtime than at tip-off', () => {
        const lead = { margin: 3 };
        expect(homeWinProbability(tipOff({ ...lead, period: 5, secondsLeft: 60 }), STERN_PARAMS)).toBeGreaterThan(
            homeWinProbability(tipOff(lead), STERN_PARAMS),
        );
    });
});
