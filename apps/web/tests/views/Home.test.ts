import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock('@/composables/useDisplayPreferences', async () => {
    const { ref } = await import('vue');
    return { useReducedMotion: () => ref(motion.reduce) };
});

// Home's <video poster> compiles to an import of a public/ file, which the
// test runner resolves from the filesystem root instead of public/.
vi.mock('/hero/hero-poster.jpg', () => ({ default: '/hero/hero-poster.jpg' }));

import Home from '@/views/Home.vue';
import { TYPE_WRITER_WORDS } from '@/constants/constants';
import { i18n } from '@/i18n';

const mountHome = async () => {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: Home },
            { path: '/teambuilder', component: { template: '<div />' } },
        ],
    });
    void router.push('/');
    await router.isReady();
    const wrapper = mount(Home, { global: { plugins: [router] } });
    await flushPromises();
    return wrapper;
};

describe('Home', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        motion.reduce = false;
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('types each word into a whole-sentence headline', async () => {
        const wrapper = await mountHome();
        expect(wrapper.get('h1').text()).toBe('Build the | team');
        vi.advanceTimersByTime(2200);
        await flushPromises();
        expect(wrapper.get('h1').text()).toBe('Build the GOAT| team');
    });

    it('keeps the space before "team" with motion reduced', async () => {
        motion.reduce = true;
        const wrapper = await mountHome();
        expect(wrapper.get('h1').text()).toBe('Build the GOAT team');
    });

    it('shows the new language\'s word after a locale change', async () => {
        motion.reduce = true;
        const wrapper = await mountHome();
        i18n.global.mergeLocaleMessage('xx', {
            home: { hero: { goat: { sentence: 'Arma el equipo {word}', word: 'CABRA' } } },
        });
        i18n.global.locale.value = 'xx';
        await flushPromises();
        expect(wrapper.get('h1').text()).toBe('Arma el equipo CABRA');
    });

    it('labels the call to action', async () => {
        const wrapper = await mountHome();
        expect(wrapper.get('button').text()).toBe('Get Started Now');
    });

    it('has a sentence with a word slot for every hero word', async () => {
        await mountHome();
        for (const id of TYPE_WRITER_WORDS) {
            expect(i18n.global.t(`home.hero.${id}.sentence`, { word: 'X' })).toBe('Build the X team');
        }
    });
});
