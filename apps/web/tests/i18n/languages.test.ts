import { describe, it, expect } from 'vitest';
import { LANGUAGES, resolveLanguage, type Language } from '@/i18n/languages';

const REGISTRY: Language[] = [
    { code: 'en', nativeName: 'English', dir: 'ltr', dateLocale: 'en-US', status: 'complete' },
    { code: 'es', nativeName: 'Español', dir: 'ltr', dateLocale: 'es', status: 'complete' },
    { code: 'pt-BR', nativeName: 'Português (Brasil)', dir: 'ltr', dateLocale: 'pt-BR', status: 'complete' },
    { code: 'fr', nativeName: 'Français', dir: 'ltr', dateLocale: 'fr', status: 'beta' },
];

describe('resolveLanguage', () => {
    it.each([
        [['es-MX'], 'es'],
        [['pt'], 'pt-BR'],
        [['PT-br'], 'pt-BR'],
        [['fr-FR', 'es'], 'es'],
        [['fr'], 'en'],
        [[], 'en'],
        [['de', 'en-GB'], 'en'],
    ])('picks %j → %s', (preferred, expected) => {
        expect(resolveLanguage(preferred, REGISTRY)).toBe(expected);
    });

    it('picks Spanish for a Spanish browser from the shipped registry', () => {
        expect(LANGUAGES.find((language) => language.code === 'es')?.status).toBe('complete');
        expect(resolveLanguage(['es-MX'])).toBe('es');
    });

    it('ships pt-BR, French, Simplified Chinese and Japanese as opt-in betas', () => {
        expect(LANGUAGES.filter((language) => language.status === 'beta').map(({ code }) => code)).toEqual([
            'pt-BR',
            'fr',
            'zh-CN',
            'ja',
        ]);
        expect(resolveLanguage(['pt-BR', 'fr-FR', 'zh-CN', 'ja-JP'])).toBe('en');
        expect(resolveLanguage(['ja', 'es'])).toBe('es');
    });
});
