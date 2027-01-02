import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';

vi.mock('vue-sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

import puzzles from '@/assets/data/bankShotPuzzles.json';
import BankShot from '@/views/BankShot.vue';
import { BANK_SHOT_DAYS, BANK_SHOT_FIRST_DATE } from '@/constants/bankShot';
import { loadLocale } from '@/i18n';
import { track } from '@/lib/analytics';
import { writeBankShotGame } from '@/utils/bankShot';
import { addDays, parseIsoDate } from '@/utils/date';

const questions = puzzles[0].questions;
let wrapper: VueWrapper | null = null;

const at = (day: string) => {
    const date = parseIsoDate(day)!;
    date.setHours(12);
    vi.useFakeTimers({ toFake: ['Date'], now: date });
};
const mountPage = async () => {
    const empty = { template: '<div />' };
    const router = createRouter({
        history: createMemoryHistory(),
        routes: ['/bank-shot', '/daily', '/cap-five'].map((path) => ({ path, component: empty })),
    });
    await router.push('/bank-shot');
    wrapper = mount(BankShot, { attachTo: document.body, global: { plugins: [router] } });
    await flushPromises();
    return wrapper;
};
const click = (w: VueWrapper, testid: string) => w.get(`[data-testid="${testid}"]`).trigger('click');

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.scrollTo = vi.fn() as typeof window.scrollTo;
    at(BANK_SHOT_FIRST_DATE);
});
afterEach(async () => {
    wrapper?.unmount();
    wrapper = null;
    await loadLocale('en');
    vi.useRealTimers();
});

describe('BankShot', () => {
    it('opens on question 1, and shows what a stack pays', async () => {
        const w = await mountPage();
        expect(w.text()).toContain('Question 1 of 5');
        expect(w.get('[data-testid="bank-shot-lock"]').attributes('disabled')).toBeDefined();
        await click(w, 'bank-shot-place-0');
        expect(w.text()).toContain('Pays 3');
        expect(w.get('[data-testid="bank-shot-note"]').text()).toBe('Chips left to place: 9');
        await click(w, 'bank-shot-remove-0');
        expect(w.get('[data-testid="bank-shot-note"]').text()).toBe('Chips left to place: 10');
    });

    it('plays all five to a shareable score without naming an answer', async () => {
        const w = await mountPage();
        const writeText = vi.fn(async () => {});
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        for (const q of questions) {
            await click(w, q.options.length === 2 ? `bank-shot-place-${q.answer}` : `bank-shot-rest-${q.answer}`);
            await click(w, 'bank-shot-lock');
            expect(w.get('[data-testid="bank-shot-note"]').text()).toContain(q.options[q.answer]);
            await click(w, 'bank-shot-next');
            await flushPromises();
            expect(document.activeElement?.tagName).toBe('H1');
        }
        expect(w.get('[data-testid="bank-shot-score"]').text()).toContain('50 / 50');
        expect(w.findAll('[data-testid="bank-shot-recap"]')).toHaveLength(5);
        // "Most wins" is only true among the choices, so the recap has to show them.
        const wins = questions.findIndex((q) => q.kind === 'wins');
        for (const team of questions[wins].options) {
            expect(w.findAll('[data-testid="bank-shot-recap"]')[wins].text()).toContain(team);
        }
        await click(w, 'share-copy');
        await flushPromises();
        expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^Bank Shot #1 50\/50 🟩🟩🟩🟩🟩 🔥1 http\S+\/bank-shot$/));
        expect(track).toHaveBeenCalledWith('bank_shot_shared', { puzzleNumber: 1, method: 'copy' });
    });

    it('keeps keyboard focus when the pressed button goes away', async () => {
        const w = await mountPage();
        const press = async (testid: string) => {
            w.get<HTMLElement>(`[data-testid="${testid}"]`).element.focus();
            await click(w, testid);
            await flushPromises();
            return (document.activeElement as HTMLElement).dataset.testid;
        };
        expect(await press('bank-shot-rest-0')).toBe('bank-shot-lock');
        expect(await press('bank-shot-lock')).toBe('bank-shot-next');
    });

    it('promises no next puzzle after the last one', async () => {
        const day = addDays(BANK_SHOT_FIRST_DATE, BANK_SHOT_DAYS - 1);
        at(day);
        writeBankShotGame(day, { bets: Array(5).fill([10, 0]), points: [10, 10, 10, 10, 10], late: false });
        const w = await mountPage();
        expect(w.text()).toContain('50 / 50');
        expect(w.text()).not.toContain('Next puzzle in');
        expect(w.find('[data-testid="play-today"]').exists()).toBe(false);
    });

    it.each([
        ['before the first puzzle', addDays(BANK_SHOT_FIRST_DATE, -1)],
        ['after the last', addDays(BANK_SHOT_FIRST_DATE, BANK_SHOT_DAYS)],
    ])('points to the other dailies %s', async (_, day) => {
        at(day);
        const w = await mountPage();
        const links = w.findAll('[data-testid="bank-shot-unavailable"] a').map((a) => a.attributes('href'));
        expect(links).toEqual(['/daily', '/cap-five']);
    });

    it('asks in Spanish', async () => {
        await loadLocale('es');
        const w = await mountPage();
        expect(w.get('[data-testid="bank-shot-question"]').text()).toMatch(/^¿Quién entrenó a /);
    });
});
