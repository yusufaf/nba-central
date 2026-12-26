import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import HistoricalJerseyPicker from '@/components/TeamBuilder/HistoricalJerseyPicker.vue';
import HistoricalLogoPicker from '@/components/TeamBuilder/HistoricalLogoPicker.vue';
import historicalLogos from '@/assets/data/historicalLogos.json';
import { loadLocale } from '@/i18n';
import teamBuilderEn from '@/i18n/locales/en/teamBuilder.json';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(teamBuilderEn);

let wrapper: VueWrapper | undefined;

afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    document.body.innerHTML = '';
});

const mountLogos = () => {
    wrapper = mount(HistoricalLogoPicker, { attachTo: document.body });
    return wrapper;
};

const search = async (w: VueWrapper, text: string) => {
    await w.get('input[type="search"]').setValue(text);
    await flushPromises();
};

describe('HistoricalLogoPicker', () => {
    it('counts and reports an empty search in English', async () => {
        const w = mountLogos();
        expect(w.get('.picker-count').text()).toBe(`${historicalLogos.length} logos`);
        await search(w, 'zzzz no such team');
        expect(w.get('.empty-state').text()).toBe('No logos match that search.');
        expect(w.get('.picker-count').text()).toBe(`0 logos of ${historicalLogos.length}`);
    });

    it('counts and reports an empty search in Spanish', async () => {
        await loadLocale('es');
        const w = mountLogos();
        expect(w.get('.picker-count').text()).toBe(`${historicalLogos.length} logos`);
        await search(w, 'zzzz no such team');
        expect(w.get('.empty-state').text()).toBe('Ningún logo coincide con esa búsqueda.');
    });
});

describe('HistoricalJerseyPicker', () => {
    const attribution = () => {
        wrapper = mount(HistoricalJerseyPicker, { attachTo: document.body });
        return wrapper.get('.picker-attribution');
    };

    it('credits the Basketball Jersey Database, with the link intact', () => {
        const line = attribution();
        expect(line.text()).toBe('Jersey artwork from the Basketball Jersey Database.');
        expect(line.get('a').attributes('href')).toBe('https://www.bballjerseys.com');
        expect(line.get('a').text()).toBe('Basketball Jersey Database');
    });

    it('credits it in Spanish too', async () => {
        await loadLocale('es');
        const line = attribution();
        expect(line.text()).toBe('Diseños de camisetas de la Basketball Jersey Database.');
        expect(line.get('a').attributes('href')).toBe('https://www.bballjerseys.com');
    });
});
