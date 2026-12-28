import { afterEach, describe, expect, it } from 'vitest';
import type { ReplayEdit } from '@/composables/useWhatIf';
import { loadLocale } from '@/i18n';
import gameEn from '@/i18n/locales/en/game.json';
import { formatError, formatShare, marginBins, replaySentence, winShares } from '@/utils/whatIfReplay';
import type { ReplayResult } from '@/whatIf/replay';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(gameEn);

const result = (over: Partial<ReplayResult> = {}): ReplayResult => ({
    version: 1,
    seed: 7,
    runs: 100,
    homeWins: 25,
    homeWp: 0.25,
    standardError: 0.005,
    margins: [],
    overtimes: 0,
    ...over,
});

afterEach(() => loadLocale('en'));

describe('formatShare', () => {
    it('never rounds to a certainty', () => {
        for (const share of [0, 0.0005, 0.0009, 1 - 0.9995]) expect(formatShare(share)).toBe('<0.1%');
        for (const share of [0.9991, 0.9995, 1]) expect(formatShare(share)).toBe('>99.9%');
        expect([0.001, 1 - 0.999, 0.5, 0.999].map(formatShare)).toEqual(['0.1%', '0.1%', '50.0%', '99.9%']);
    });
});

describe('winShares', () => {
    it('always adds up to 100%', () => {
        const at = (homeWins: number) => winShares(result({ runs: 10_000, homeWins, homeWp: homeWins / 10_000 }));
        expect(at(6955)).toEqual({ home: '69.6%', away: '30.4%' });
        expect(at(9995)).toEqual({ home: '>99.9%', away: '<0.1%' });
        expect(at(0)).toEqual({ home: '<0.1%', away: '>99.9%' });
        for (let wins = 10; wins <= 9990; wins++) {
            const { home, away } = at(wins);
            expect(parseFloat(home) + parseFloat(away)).toBeCloseTo(100, 5);
        }
    });
});

describe('formatError', () => {
    it('rounds up to a tenth of a point', () => {
        expect(formatError(0)).toBe('±0.1');
        expect(formatError(0.0021)).toBe('±0.3');
        expect(formatError(0.003)).toBe('±0.3');
        expect(formatError(0.005)).toBe('±0.5');
    });
});

describe('marginBins', () => {
    it('puts margins in 3-point bins, away wins on the left', () => {
        const margins: [number, number][] = [-60, -22, -21, -4, -3, -1, 1, 3, 4, 21, 22, 60].map((m) => [m, 1]);
        const bins = marginBins(result({ runs: 12, margins }));
        expect(bins).toHaveLength(16);
        expect(bins.map((bin) => Math.round(bin.share * 12))).toEqual([2, 1, 0, 0, 0, 0, 1, 2, 2, 1, 0, 0, 0, 0, 1, 2]);
        expect(bins[0]).toMatchObject({ side: 'away', label: '22+' });
        expect(bins[7]).toMatchObject({ side: 'away', label: '1–3' });
        expect(bins[8]).toMatchObject({ side: 'home', label: '1–3' });
        expect(bins[15]).toMatchObject({ side: 'home', label: '22+' });
        expect(bins.reduce((sum, bin) => sum + bin.share, 0)).toBeCloseTo(1);
    });
});

describe('replaySentence', () => {
    const teams = { home: 'IND', away: 'NY' };
    const outcome = { edited: result(), real: result() };
    const edit = (over: Partial<ReplayEdit>): ReplayEdit => ({
        playId: 'p',
        kind: 'shot',
        side: 'away',
        shot: null,
        andOne: false,
        period: 4,
        clock: '1:00',
        text: '',
        ...over,
    });
    const shot = (kind: 'fg' | 'ft', points: 1 | 2 | 3, made: boolean) => ({
        shot: { kind, points, made, lastFreeThrow: false, ftKind: null },
    });
    const say = (over: Partial<ReplayEdit>) => replaySentence(edit(over), outcome, teams);

    it('words each edit for the team that made the play', () => {
        expect(say({ kind: 'turnover' })).toBe('If that turnover never happens, NY win 75.0% of replays.');
        expect(say({ kind: 'foul', side: 'home' })).toBe('If that foul never happens, IND win 25.0% of replays.');
        expect(say(shot('fg', 2, false))).toBe('If that 2 goes in, NY win 75.0% of replays.');
        expect(say(shot('fg', 2, true))).toBe('If that 2 misses, NY win 75.0% of replays.');
        expect(say(shot('fg', 3, false))).toBe('If that 3 goes in, NY win 75.0% of replays.');
        expect(say(shot('fg', 3, true))).toBe('If that 3 misses, NY win 75.0% of replays.');
        expect(say(shot('ft', 1, false))).toBe('If that free throw goes in, NY win 75.0% of replays.');
        expect(say(shot('ft', 1, true))).toBe('If that free throw misses, NY win 75.0% of replays.');
    });

    it('keeps the foul on a missed and-one', () => {
        expect(say({ ...shot('fg', 2, true), andOne: true })).toBe('If that 2 misses and the foul stands, NY win 75.0% of replays.');
        expect(say({ ...shot('fg', 3, true), andOne: true })).toBe('If that 3 misses and the foul stands, NY win 75.0% of replays.');
    });

    it('follows the language', async () => {
        await loadLocale('es');
        expect(say({ kind: 'turnover' })).toBe('Si esa pérdida no ocurre, NY gana el 75,0\u00a0% de las simulaciones.');
    });
});
