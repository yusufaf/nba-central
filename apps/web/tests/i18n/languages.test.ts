import { describe, it, expect } from 'vitest';
import { resolveLanguage, type Language } from '@/i18n/languages';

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

    it('only offers English from the shipped registry today', () => {
        expect(resolveLanguage(['es-MX'])).toBe('en');
    });
});
