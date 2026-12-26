import { describe, expect, it } from 'vitest';
import gameEn from '@/i18n/locales/en/game.json';
import { gameLength, type WpPoint } from '@/utils/winProbability';
import { modelWpSeries } from '@/utils/whatIf';
import { whatIfCardData, whatIfChartPaths } from '@/utils/whatIfCard';
import { gameTimeline } from '@/whatIf/plays';
import { modelSeries, ripple } from '@/whatIf/ripple';
import { mergeEnglish } from '../helpers/i18n';
import { BRUNSON_MISSED_THREE, TOWNS_LAST_MISS, whatIfGame } from '../helpers/whatIf';

mergeEnglish(gameEn);

const point = (playId: string, elapsed: number, homeWp: number, period = 4): WpPoint => ({
    playId,
    elapsed,
    period,
    clock: '',
    text: '',
    type: '',
    scoring: false,
    homeScore: 0,
    awayScore: 0,
    homeWp,
    side: null,
    participants: [],
});

const END = gameLength(4);
const real = [point('a', 0, 0.5), point('b', END, 1)];
const edited = [point('a', 0, 0.5), point('b', END, 0)];

describe('whatIfChartPaths', () => {
    it('draws both lines edge to edge with no inset', () => {
        const chart = whatIfChartPaths(real, edited, 'b', { width: 400, height: 100, inset: 0 });
        expect(chart.real).toBe('M0.0 50.0 L400.0 0.0');
        expect(chart.edited).toMatch(/L400\.0 100\.0$/);
        expect(chart.midY).toBe(50);
        expect(chart.marker).toEqual({ x: 400, y: 100 });
        expect(whatIfChartPaths(real, edited, 'nope', { width: 400, height: 100, inset: 0 }).marker).toBeNull();
    });

    it('keeps the lines inside the inset', () => {
        const chart = whatIfChartPaths(real, edited, null, { width: 400, height: 100, inset: 8 });
        expect(chart.real).toBe('M8.0 50.0 L392.0 8.0');
        expect(chart.edited).toMatch(/L392\.0 92\.0$/);
        expect(chart.midY).toBe(50);
        expect(chart.marker).toBeNull();
    });

    it('stretches the time axis to an overtime', () => {
        const overtime = [point('a', 0, 0.5, 1), point('b', gameLength(5), 1, 5)];
        const chart = whatIfChartPaths(real, overtime, null, { width: 400, height: 100, inset: 0 });
        const atEnd = ((END / gameLength(5)) * 400).toFixed(1);
        expect(chart.real).toBe(`M0.0 50.0 L${atEnd} 0.0`);
        expect(chart.edited).toBe('M0.0 50.0 L400.0 0.0');
    });
});

describe('whatIfCardData', () => {
    const summary = whatIfGame();
    const timeline = gameTimeline(summary)!;
    const teams = { home: timeline.homeAbbr, away: timeline.awayAbbr };
    const clocks = new Map<string, string>();
    const realSeries = modelWpSeries(timeline.plays, modelSeries(timeline), clocks);
    const cardFor = (playId: string, abbrs = teams) => {
        const result = ripple(timeline, playId)!;
        return whatIfCardData(summary, result, abbrs, realSeries, modelWpSeries(result.plays, result.editedWp, clocks));
    };

    it('holds the teams, the date, the sentence, both finals and the chart', () => {
        const card = cardFor(BRUNSON_MISSED_THREE);
        expect(card.home).toEqual({ abbr: 'IND', name: 'Indiana Pacers', logo: expect.stringMatching(/\/logos\/current\/ind\./) });
        expect(card.away).toEqual({ abbr: 'NY', name: 'New York Knicks', logo: expect.stringMatching(/\/logos\/current\/ny\./) });
        expect(card.date).toBe('Friday, November 13, 2026');
        expect(card.sentence).toBe('If that 3 goes in, NY win by 1.');
        expect(card.realScore).toBe('NY 104 – 106 IND');
        expect(card.editedScore).toBe('NY 107 – 106 IND');
        expect(card.chart.real).toMatch(/^M/);
        expect(card.chart.marker).not.toBeNull();
    });

    it('leaves out a logo the CDN has no copy of', () => {
        const card = cardFor(BRUNSON_MISSED_THREE, { ...teams, home: 'SEA' });
        expect(card.home).toEqual({ abbr: 'SEA', name: 'Indiana Pacers', logo: null });
    });

    it('ends an edit that forces overtime at even odds', () => {
        const { chart } = cardFor(TOWNS_LAST_MISS);
        expect(chart.edited.split(' ').at(-1)).toBe(chart.midY.toFixed(1));
    });
});
