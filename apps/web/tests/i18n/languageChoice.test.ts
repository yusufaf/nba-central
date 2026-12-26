import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseLanguage, i18n, initialLanguage, LANGUAGE_STORAGE_KEY } from '@/i18n';

afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
});

describe('chooseLanguage', () => {
    // Must run first in this file: it needs Spanish not loaded yet, so its
    // load is slower than English's, which needs no fetch.
    it('keeps the newest choice when an older load finishes last', async () => {
        const slow = chooseLanguage('es');
        await chooseLanguage('en');
        await slow;
        expect(i18n.global.locale.value).toBe('en');
        expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
    });

    it('switches and stores a choice', async () => {
        await chooseLanguage('es');
        expect(i18n.global.locale.value).toBe('es');
        expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('es');
        expect(i18n.global.t('common.nav.home')).toBe('Inicio');
    });

    it('still switches when storage is blocked', async () => {
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        await expect(chooseLanguage('es')).resolves.toBeUndefined();
        expect(i18n.global.locale.value).toBe('es');
    });
});

describe('initialLanguage', () => {
    it('picks Spanish for a Spanish browser', () => {
        vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-MX']);
        expect(initialLanguage()).toBe('es');
    });

    it('prefers the stored choice to the browser', () => {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
        expect(initialLanguage(['es-MX'])).toBe('en');
    });

    it('uses a stored beta choice, which the browser never picks', () => {
        expect(initialLanguage(['ja-JP'])).toBe('en');
        localStorage.setItem(LANGUAGE_STORAGE_KEY, 'ja');
        expect(initialLanguage(['ja-JP'])).toBe('ja');
    });

    it("ignores a stored code the app doesn't ship", () => {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, 'xx');
        expect(initialLanguage(['en-US'])).toBe('en');
    });

    it('falls back to the browser when storage is blocked', () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        expect(initialLanguage(['es-MX'])).toBe('es');
    });

    it('survives a reload', async () => {
        await chooseLanguage('es');
        expect(initialLanguage(['en-US'])).toBe('es');
    });
});
