import { describe, it, expect } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { i18n, syncDocumentLanguage } from '@/i18n';
import { LANGUAGES } from '@/i18n/languages';

describe('syncDocumentLanguage', () => {
    it('keeps <html lang> and dir in step with the locale', async () => {
        const scope = effectScope();
        scope.run(() =>
            syncDocumentLanguage([
                ...LANGUAGES,
                { code: 'ar', nativeName: 'العربية', dir: 'rtl', dateLocale: 'ar', status: 'beta' },
            ]),
        );
        expect(document.documentElement.lang).toBe('en');
        expect(document.documentElement.dir).toBe('ltr');

        i18n.global.locale.value = 'ar';
        await nextTick();
        expect(document.documentElement.lang).toBe('ar');
        expect(document.documentElement.dir).toBe('rtl');
        scope.stop();
    });
});
