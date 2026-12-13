import { describe, it, expect } from 'vitest';
import { i18n, loadLocale } from '@/i18n';
import {
    appLanguage,
    compareText,
    dateLocale,
    formatFixed,
    formatList,
    formatNumber,
    formatOrdinal,
    formatPercent,
    formatPercentValue,
    formatRate,
} from '@/i18n/format';

// es separates a percent sign with a no-break space.
const NBSP = ' ';

describe('appLanguage', () => {
    it('follows the app locale', () => {
        expect(appLanguage()).toBe('en');
        i18n.global.locale.value = 'es';
        expect(appLanguage()).toBe('es');
    });
});

describe('dateLocale', () => {
    it('leaves English to the browser, except formats that write words', () => {
        expect(dateLocale('en')).toBeUndefined();
        expect(dateLocale('en', true)).toBe('en-US');
    });

    it("uses the registry's date locale for every other language", () => {
        expect(dateLocale('es')).toBe('es-419');
        expect(dateLocale('es', true)).toBe('es-419');
    });

    it('defaults to the app language', () => {
        i18n.global.locale.value = 'es';
        expect(dateLocale()).toBe('es-419');
    });
});

describe('formatFixed', () => {
    it.each([0.15, 0.0375, -0.04, 24.44, 1234.5, 0.05, 2.675])('matches toFixed in English for %s', (value) => {
        expect(formatFixed(value, 1)).toBe(value.toFixed(1));
        expect(formatFixed(value, 3)).toBe(value.toFixed(3));
    });

    it("uses the language's decimal separator", () => {
        expect(formatFixed(0.512, 3, 'es')).toBe('0,512');
        expect(formatFixed(24.44, 1, 'es')).toBe('24,4');
    });

    it('defaults to the app language', () => {
        i18n.global.locale.value = 'es';
        expect(formatFixed(24.44, 1)).toBe('24,4');
    });
});

describe('formatPercent', () => {
    it.each([0.512, 0.0015, 0.288, 1, 0])('matches the hand-rolled percent in English for %s', (fraction) => {
        expect(formatPercent(fraction, 1)).toBe(`${(fraction * 100).toFixed(1)}%`);
        expect(formatPercent(fraction, 0)).toBe(`${Math.round(fraction * 100)}%`);
    });

    it('writes the Spanish percent', () => {
        expect(formatPercent(0.512, 1, 'es')).toBe(`51,2${NBSP}%`);
    });
});

describe('formatPercentValue', () => {
    it.each([47.5, 50, 112.5, 0])('matches `${n}%` in English for %s', (points) => {
        expect(formatPercentValue(points)).toBe(`${points}%`);
    });

    it('writes the Spanish percent', () => {
        expect(formatPercentValue(47.5, 'es')).toBe(`47,5${NBSP}%`);
    });
});

describe('formatRate', () => {
    it('drops the leading zero, basketball style', () => {
        expect(formatRate(0.512)).toBe('.512');
        expect(formatRate(0)).toBe('.000');
        expect(formatRate(1)).toBe('1.000');
    });

    it("uses the language's decimal separator", () => {
        expect(formatRate(0.512, 'es')).toBe(',512');
        expect(formatRate(1, 'es')).toBe('1,000');
    });
});

describe('formatNumber', () => {
    it('groups thousands', () => {
        expect(formatNumber(19200)).toBe('19,200');
        expect(formatNumber(1234)).toBe('1,234');
        expect(formatNumber(19200, 'es')).toBe('19.200');
    });

    it('follows Spanish, which leaves four-digit numbers ungrouped', () => {
        expect(formatNumber(1234, 'es')).toBe('1234');
    });
});

describe('formatOrdinal', () => {
    it.each([
        [1, '1st'],
        [2, '2nd'],
        [3, '3rd'],
        [4, '4th'],
        [11, '11th'],
        [12, '12th'],
        [13, '13th'],
        [21, '21st'],
        [22, '22nd'],
        [23, '23rd'],
        [101, '101st'],
        [111, '111th'],
    ])('%i is %s in English', (n, text) => {
        expect(formatOrdinal(n)).toBe(text);
    });

    it('writes the Spanish ordinal', async () => {
        await loadLocale('es');
        expect(formatOrdinal(1)).toBe('1.º');
        expect(formatOrdinal(11)).toBe('11.º');
        expect(formatOrdinal(22, 'es')).toBe('22.º');
    });

    it('writes the French ordinal', async () => {
        await loadLocale('fr');
        expect(formatOrdinal(1, 'fr')).toBe('1er');
        expect(formatOrdinal(2, 'fr')).toBe('2e');
        expect(formatOrdinal(21, 'fr')).toBe('21e');
    });
});

describe('formatList', () => {
    it('joins items as the language writes a list', () => {
        expect(formatList(['city'])).toBe('city');
        expect(formatList(['city', 'country'])).toBe('city and country');
        expect(formatList(['ciudad', 'país'], 'es')).toBe('ciudad y país');
    });

    it('defaults to the app language', () => {
        i18n.global.locale.value = 'es';
        expect(formatList(['ciudad', 'país'])).toBe('ciudad y país');
    });
});

describe('compareText', () => {
    it("sorts in the language's order", () => {
        expect(['ña', 'nz'].sort((a, b) => compareText(a, b, 'en'))).toEqual(['ña', 'nz']);
        expect(['ña', 'nz'].sort((a, b) => compareText(a, b, 'es'))).toEqual(['nz', 'ña']);
    });

    it('defaults to the app language', () => {
        i18n.global.locale.value = 'es';
        expect(['ña', 'nz'].sort(compareText)).toEqual(['nz', 'ña']);
    });
});
