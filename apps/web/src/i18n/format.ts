import { i18n } from './index';
import { LANGUAGES, type LanguageCode } from './languages';

// User-visible numbers, percentages, ordinals and sort orders in the app's
// language. Each helper takes an optional language that defaults to the
// current one, read from a ref, so a computed or template that calls one
// re-renders when the language changes.
//
// Numbers use the language code, not the registry's dateLocale: es-419 writes
// `.` decimals, and Spanish here writes `,`.

export const appLanguage = (): LanguageCode => i18n.global.locale.value;

// English leaves dates to the browser's locale, as before languages existed,
// except the formats that write words out (long date, weekday), which were
// always en-US. Every other language uses its registry dateLocale.
export const dateLocale = (lng: LanguageCode = appLanguage(), words = false): string | undefined => {
    if (lng === 'en' && !words) return undefined;
    return LANGUAGES.find(({ code }) => code === lng)?.dateLocale;
};

const cached = <T>(make: (locale: string | undefined) => T) => {
    const cache = new Map<string | undefined, T>();
    return (locale: string | undefined): T => {
        let value = cache.get(locale);
        if (value === undefined) {
            value = make(locale);
            cache.set(locale, value);
        }
        return value;
    };
};

const grouped = cached((locale) => new Intl.NumberFormat(locale));
const fixedFormats = new Map<string, Intl.NumberFormat>();
const fixed = (locale: string, digits: number, style: 'decimal' | 'percent') => {
    const key = `${locale}|${digits}|${style}`;
    let format = fixedFormats.get(key);
    if (!format) {
        format = new Intl.NumberFormat(locale, {
            style,
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
            useGrouping: false,
        });
        fixedFormats.set(key, format);
    }
    return format;
};
const percentUnit = cached((locale) => new Intl.NumberFormat(locale, { style: 'unit', unit: 'percent' }));
const ordinalRules = cached((locale) => new Intl.PluralRules(locale, { type: 'ordinal' }));
const collators = cached((locale) => new Intl.Collator(locale));
const lists = cached((locale) => new Intl.ListFormat(locale, { type: 'conjunction' }));

/** A count, grouped: 19,200 (es 19.200). */
export const formatNumber = (value: number, lng: LanguageCode = appLanguage()): string => grouped(lng).format(value);

// Intl rounds decimal ties differently from toFixed (0.15 → 0.2, not 0.1), so
// round with toFixed first and let Intl only write the separator.

/** toFixed in the language's separators, ungrouped: 24.4 (es 24,4). */
export const formatFixed = (value: number, digits: number, lng: LanguageCode = appLanguage()): string =>
    fixed(lng, digits, 'decimal').format(Number(value.toFixed(digits)));

/** A 0-1 fraction as a percent: 51.2% (es 51,2 %). */
export const formatPercent = (fraction: number, digits: number, lng: LanguageCode = appLanguage()): string =>
    fixed(lng, digits, 'percent').format(Number((fraction * 100).toFixed(digits)) / 100);

/** A value already out of 100, with its own decimals: 47.5% (es 47,5 %). */
export const formatPercentValue = (points: number, lng: LanguageCode = appLanguage()): string =>
    percentUnit(lng).format(points);

/** A rate in the basketball style, leading zero dropped: .512 (es ,512). */
export const formatRate = (value: number, lng: LanguageCode = appLanguage()): string =>
    formatFixed(value, 3, lng).replace(/^0/, '');

// vue-i18n has no ordinals: the language's ordinal category picks a
// common.ordinal message, and a language without that category uses `other`.
export const formatOrdinal = (n: number, lng: LanguageCode = appLanguage()): string => {
    const key = `common.ordinal.${ordinalRules(lng).select(n)}`;
    const found = i18n.global.te(key, lng) ? key : 'common.ordinal.other';
    return i18n.global.t(found, { n: formatNumber(n, lng) }, { locale: lng });
};

/** Items joined as a list: city and country (es ciudad y país). */
export const formatList = (items: string[], lng: LanguageCode = appLanguage()): string => lists(lng).format(items);

// English keeps the browser's collation, as the bare localeCompare did.
export const compareText = (a: string, b: string, lng: LanguageCode = appLanguage()): number =>
    collators(lng === 'en' ? undefined : lng).compare(a, b);
