import { describe, expect, it } from 'vitest';
import { loadLocale } from '@/i18n';
import gameEn from '@/i18n/locales/en/game.json';
import { finalScore, modelWpSeries, whatIfLink, whatIfSentence } from '@/utils/whatIf';
import { gameTimeline } from '@/whatIf/plays';
import { modelSeries, ripple } from '@/whatIf/ripple';
import { mergeEnglish } from '../helpers/i18n';
import {
    BRUNSON_MISSED_THREE,
    NESMITH_AND_ONE,
    TOWNS_LAST_MISS,
    TOWNS_MISSED_FREE_THROW,
    whatIfGame,
} from '../helpers/whatIf';

mergeEnglish(gameEn);

const timeline = gameTimeline(whatIfGame())!;
const teams = { home: timeline.homeAbbr, away: timeline.awayAbbr };
const sentence = (playId: string) => whatIfSentence(ripple(timeline, playId)!, teams);

describe('whatIfSentence', () => {
    it('says what a made three would have done', () => {
        expect(sentence(BRUNSON_MISSED_THREE)).toBe('If that 3 goes in, NY win by 1.');
    });

    it('mentions the and-one a missed layup takes away', () => {
        expect(sentence(NESMITH_AND_ONE)).toBe('If that 2 misses (no and-one), NY win by 1.');
    });

    it('sends a new tie to overtime', () => {
        expect(sentence(TOWNS_LAST_MISS)).toBe('If that 2 goes in, the game goes to overtime.');
    });

    it('has its own sentence for a free throw', () => {
        expect(sentence(TOWNS_MISSED_FREE_THROW)).toBe('If that free throw goes in, IND win by 1.');
    });

    it('follows the app language', async () => {
        await loadLocale('es');
        expect(sentence(BRUNSON_MISSED_THREE)).toBe('Si ese triple entra, NY gana por 1.');
    });
});

describe('finalScore', () => {
    it('puts the away team first', () => {
        const result = ripple(timeline, BRUNSON_MISSED_THREE)!;
        expect(finalScore(result.original, teams)).toBe('NY 104 – 106 IND');
        expect(finalScore(result.edited, teams)).toBe('NY 107 – 106 IND');
    });
});

describe('modelWpSeries', () => {
    it("pairs each play with our model's WP and ESPN's clock text", () => {
        const plays = timeline.plays.slice(0, 3);
        const model = modelSeries(timeline, plays);
        const clocks = new Map([[plays[1].id, '11:42']]);
        const series = modelWpSeries(plays, model, clocks);
        expect(series.map((p) => p.homeWp)).toEqual(model.map((p) => p.homeWp));
        expect(series.map((p) => p.clock)).toEqual(['', '11:42', '']);
        expect(series[1]).toMatchObject({ playId: plays[1].id, period: 1, text: plays[1].text, participants: [] });
    });
});

describe('whatIfLink', () => {
    it('links the game page with the flipped play', () => {
        expect(whatIfLink('401909296', BRUNSON_MISSED_THREE, { origin: 'https://nba.yusufaf.dev', base: '/', hash: false })).toBe(
            'https://nba.yusufaf.dev/game/401909296?whatif=401909296718',
        );
    });

    it('uses a hash route in a PR preview', () => {
        expect(
            whatIfLink('401909296', BRUNSON_MISSED_THREE, {
                origin: 'https://yusufaf.dev',
                base: '/nba-central/pr-preview/pr-9/',
                hash: true,
            }),
        ).toBe('https://yusufaf.dev/nba-central/pr-preview/pr-9/#/game/401909296?whatif=401909296718');
    });
});
