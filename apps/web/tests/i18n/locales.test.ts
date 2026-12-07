// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LANGUAGES, type Language } from '@/i18n/languages';
import { checkLocaleParity, readLocaleTree, type LocaleTree } from '../helpers/localeParity';

const LOCALES_DIR = fileURLToPath(new URL('../../src/i18n/locales', import.meta.url));

describe('the shipped locales', () => {
    it('match English', () => {
        expect(checkLocaleParity(readLocaleTree(LOCALES_DIR), LANGUAGES)).toEqual([]);
    });
});

const REGISTRY: Language[] = [
    { code: 'en', nativeName: 'English', dir: 'ltr', dateLocale: 'en-US', status: 'complete' },
    { code: 'es', nativeName: 'Español', dir: 'ltr', dateLocale: 'es-419', status: 'beta' },
    { code: 'fr', nativeName: 'Français', dir: 'ltr', dateLocale: 'fr', status: 'complete' },
    { code: 'ja', nativeName: '日本語', dir: 'ltr', dateLocale: 'ja', status: 'complete' },
];

const messages = (common: Record<string, unknown>) => ({ common: { common } });

const EN = {
    hello: 'Hello {name}',
    page: 'Page {0} of {1}',
    items: '{count} item | {count} items',
    home: 'Home',
    email: "you{'@'}example.com",
    link: '@:common.home',
};
const ES = {
    hello: 'Hola {name}',
    page: 'Página {0} de {1}',
    items: '{count} elemento | {count} de elementos | {count} elementos',
    home: 'Inicio',
    email: "tu{'@'}ejemplo.com",
    link: '@:common.home',
};
const FR = {
    hello: 'Bonjour {name}',
    page: 'Page {0} sur {1}',
    items: '{count} élément | {count} d’éléments | {count} éléments',
    home: 'Accueil',
    email: "vous{'@'}exemple.fr",
    link: '@:common.home',
};
const JA = {
    hello: 'こんにちは {name}',
    page: '{1} ページ中 {0} ページ',
    items: '{count} 件',
    home: 'ホーム',
    email: "you{'@'}example.jp",
    link: '@:common.home',
};

const tree = (overrides: Partial<Record<'en' | 'es' | 'fr' | 'ja', Record<string, unknown>>> = {}): LocaleTree => ({
    en: messages({ ...EN, ...overrides.en }),
    es: messages({ ...ES, ...overrides.es }),
    fr: messages({ ...FR, ...overrides.fr }),
    ja: messages({ ...JA, ...overrides.ja }),
});

const check = (locales: LocaleTree) => checkLocaleParity(locales, REGISTRY);

describe('checkLocaleParity', () => {
    it('passes a clean tree', () => {
        expect(check(tree())).toEqual([]);
    });

    it('flags a missing area file', () => {
        const locales = tree();
        locales.es = {};
        expect(check(locales)).toEqual([{ locale: 'es', area: 'common', problem: 'missing-area' }]);
    });

    it('flags an area English does not have', () => {
        const locales = tree();
        locales.es.extra = { extra: { x: 'y' } };
        expect(check(locales)).toEqual([{ locale: 'es', area: 'extra', problem: 'extra-area' }]);
    });

    it('flags an extra key', () => {
        expect(check(tree({ es: { extra: 'Extra' } }))).toEqual([
            { locale: 'es', area: 'common', key: 'common.extra', problem: 'extra-key' },
        ]);
    });

    it.each([
        ['hello', 'Hola {nombre}'],
        ['page', 'Página {0} de {2}'],
    ])('flags a mismatched placeholder in %s', (key, value) => {
        expect(check(tree({ es: { [key]: value } }))).toEqual([
            expect.objectContaining({ locale: 'es', key: `common.${key}`, problem: 'placeholders' }),
        ]);
    });

    it('ignores literals and linked messages when comparing placeholders', () => {
        expect(check(tree({ es: { email: "correo{'@'}otro.mx", link: '@:common.hello' } }))).toEqual([]);
    });

    it('flags a plural message with the wrong number of branches for the language', () => {
        expect(
            check(tree({ es: { items: '{count} elemento | {count} elementos' }, ja: { items: '{count} 件 | {count} 件' } })),
        ).toEqual([
            {
                locale: 'es',
                area: 'common',
                key: 'common.items',
                problem: 'plural-branches',
                detail: 'expected 3, got 2',
            },
            {
                locale: 'ja',
                area: 'common',
                key: 'common.items',
                problem: 'plural-branches',
                detail: 'expected 1, got 2',
            },
        ]);
    });

    it('flags an English plural with more branches than vue-i18n reads', () => {
        expect(check(tree({ en: { items: '{count} a | {count} b | {count} c | {count} d' } }))).toEqual([
            expect.objectContaining({ locale: 'en', key: 'common.items', problem: 'plural-branches' }),
        ]);
    });

    it.each([['Hola @usuario'], ['Hola { nombre'], ['<b>Hola</b>']])('flags a message that does not compile: %s', (value) => {
        expect(check(tree({ es: { home: value } }))).toEqual([
            expect.objectContaining({ locale: 'es', key: 'common.home', problem: 'compile' }),
        ]);
    });

    it('flags an empty string and a value that is not a string', () => {
        expect(check(tree({ es: { home: '  ', hello: 3 } }))).toEqual([
            { locale: 'es', area: 'common', key: 'common.hello', problem: 'not-a-string', detail: 'number' },
            { locale: 'es', area: 'common', key: 'common.home', problem: 'empty' },
        ]);
    });

    it('requires every key of a complete locale, but not of a beta one', () => {
        const locales = tree();
        delete (locales.fr.common as { common: Record<string, unknown> }).common.home;
        delete (locales.es.common as { common: Record<string, unknown> }).common.home;
        expect(check(locales)).toEqual([{ locale: 'fr', area: 'common', key: 'common.home', problem: 'missing-key' }]);
    });

    it('flags a locale folder the registry does not list, and a listed language with no folder', () => {
        const locales = tree();
        locales.de = messages({ ...EN });
        delete locales.fr;
        expect(check(locales)).toEqual([
            { locale: 'de', problem: 'unregistered-locale' },
            { locale: 'fr', problem: 'missing-locale' },
        ]);
    });
});
