import { afterEach } from 'vitest';
import { config } from '@vue/test-utils';
import { i18n } from '@/i18n';

config.global.plugins.push(i18n);

// en ends every fallback chain, so a key missing only in another locale falls
// back to English; one missing in English fails the test that renders it.
i18n.global.setMissingHandler((locale, key) => {
    if (locale === 'en') throw new Error(`Missing i18n key "${key}"`);
});

afterEach(() => {
    i18n.global.locale.value = 'en';
});
