import { describe, it, expect } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import { useI18n } from 'vue-i18n';
import { i18n, loadLocale } from '@/i18n';
import common from '@/i18n/locales/en/common.json';

const rendering = (key: string) =>
    defineComponent({
        setup() {
            const { t } = useI18n();
            return () => h('p', t(key));
        },
    });

describe('i18n test harness', () => {
    it('fails a mount that uses a missing key', () => {
        expect(() => mount(rendering('common.noSuchKey'))).toThrow(/common\.noSuchKey/);
    });

    it('falls back to English for a key another locale lacks', () => {
        i18n.global.locale.value = 'xx';
        expect(mount(rendering('common.nav.home')).text()).toBe('Home');
    });

    it('resets the locale to English after each test', () => {
        expect(i18n.global.locale.value).toBe('en');
    });

    it('keeps re-rendering on a locale change after another wrapper unmounts', async () => {
        mount(rendering('common.nav.home')).unmount();
        const wrapper = mount(rendering('common.nav.home'));
        i18n.global.mergeLocaleMessage('xx', { common: { nav: { home: 'Inicio' } } });
        i18n.global.locale.value = 'xx';
        await nextTick();
        expect(wrapper.text()).toBe('Inicio');
    });

    it('precompiles locale files in tests, as the build does', () => {
        expect(typeof common.common.nav.home).not.toBe('string');
    });

    it('loads Spanish on demand', async () => {
        await loadLocale('es');
        expect(i18n.global.locale.value).toBe('es');
        expect(i18n.global.t('common.nav.home')).toBe('Inicio');
        expect(i18n.global.t('home.getStarted')).toBe('Empieza ahora');
    });

    it('loads English without switching away from it', async () => {
        await loadLocale('en');
        expect(i18n.global.locale.value).toBe('en');
    });
});
