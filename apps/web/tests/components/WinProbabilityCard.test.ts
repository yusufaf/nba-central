import { afterEach, describe, it, expect, vi } from 'vitest';

// The share block pre-renders its card; html-to-image can't run in jsdom.
vi.mock('@/components/BoxScore/whatIfCard', () => ({
    renderWhatIfCard: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
}));

import { computed, defineComponent, h, reactive, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import WinProbabilityCard from '@/components/BoxScore/WinProbabilityCard.vue';
import { useWhatIf } from '@/composables/useWhatIf';
import type { ESPNGameSummary } from '@/models/types';
import gameEn from '@/i18n/locales/en/game.json';
import { summaryWpSeries } from '@/utils/winProbability';
import { mergeEnglish } from '../helpers/i18n';
import { BRUNSON_MISSED_THREE, TOWNS_LAST_MISS, TURNOVER, whatIfGameWithWp } from '../helpers/whatIf';

mergeEnglish(gameEn);

type State = 'pre' | 'in' | 'post';

// [homeWp, acting team] per play, a minute apart in Q1.
type Row = [number, 'H' | 'A'];

const summary = (rows: Row[], state: State = 'post', withWp = true): ESPNGameSummary =>
    ({
        header: {
            competitions: [
                {
                    status: { type: { state, completed: state === 'post' } },
                    competitors: [
                        { homeAway: 'home', team: { id: 'H', abbreviation: 'NY', color: '1d428a', alternateColor: 'f58426' } },
                        { homeAway: 'away', team: { id: 'A', abbreviation: 'SA', color: '000000', alternateColor: 'c4ced4' } },
                    ],
                },
            ],
        },
        plays: rows.map(([, team], i) => ({
            id: `p${i}`,
            sequenceNumber: `${i}`,
            type: { id: '1', text: 'Jump Shot' },
            text: `Play ${i}`,
            period: { number: 1, displayValue: '1st Quarter' },
            clock: { displayValue: `${11 - i}:00` },
            team: { id: team },
        })),
        winprobability: withWp
            ? rows.map(([homeWp], i) => ({ playId: `p${i}`, homeWinPercentage: homeWp, tiePercentage: 0 }))
            : [],
    }) as unknown as ESPNGameSummary;

// Swings of 0.10, 0.05, 0.20, 0.03 and 0.02.
const ROWS: Row[] = [
    [0.5, 'H'],
    [0.6, 'H'],
    [0.55, 'A'],
    [0.75, 'H'],
    [0.72, 'A'],
    [0.74, 'H'],
];

const pressed = (wrapper: ReturnType<typeof mount>) =>
    wrapper
        .findAll('[data-testid="wp-play"]')
        .filter((row) => row.attributes('aria-pressed') === 'true')
        .map((row) => row.text());

describe('WinProbabilityCard', () => {
    it('shows the chart, the biggest plays and the credit for a finished game', () => {
        const wrapper = mount(WinProbabilityCard, { props: { gameSummary: summary(ROWS) } });
        expect(wrapper.find('svg').exists()).toBe(true);
        expect(wrapper.findAll('[data-testid="wp-play"]')).toHaveLength(5);
        expect(wrapper.text()).toContain('Win probability: ESPN Analytics');
        expect(wrapper.find('[data-testid="wp-live"]').exists()).toBe(false);
    });

    it("shows each team's current WP while live", () => {
        const wrapper = mount(WinProbabilityCard, { props: { gameSummary: summary(ROWS, 'in') } });
        const live = wrapper.find('[data-testid="wp-live"]').text();
        expect(live).toContain('NY 74%');
        expect(live).toContain('SA 26%');
    });

    it.each<[string, ESPNGameSummary]>([
        ['a scheduled game', summary(ROWS, 'pre')],
        ['a game without WP data', summary(ROWS, 'post', false)],
        ['a single WP point', summary(ROWS.slice(0, 1))],
    ])('renders nothing for %s', (_, gameSummary) => {
        const wrapper = mount(WinProbabilityCard, { props: { gameSummary } });
        expect(wrapper.find('svg').exists()).toBe(false);
        expect(wrapper.text()).toBe('');
    });

    it('keeps the selected play across live updates until it leaves the top five', async () => {
        const wrapper = mount(WinProbabilityCard, { props: { gameSummary: summary(ROWS, 'in') } });
        // Rank 2 is Play 1 (+0.10).
        await wrapper.findAll('[data-testid="wp-play"]')[1].trigger('click');
        expect(pressed(wrapper)).toEqual([expect.stringContaining('Play 1')]);
        const active = () => wrapper.findAll('[data-testid="wp-swing"]').filter((d) => d.attributes('data-active') !== undefined);
        expect(active().map((d) => d.text())).toEqual(['2']);

        // A bigger swing arrives: Play 1 drops to rank 3 but stays selected.
        await wrapper.setProps({ gameSummary: summary([...ROWS, [0.3, 'A']], 'in') });
        expect(pressed(wrapper)).toEqual([expect.stringContaining('Play 1')]);
        expect(active().map((d) => d.text())).toEqual(['3']);

        // Five bigger swings push it out of the list.
        const bigger: Row[] = [[0.9, 'H'], [0.3, 'A'], [0.9, 'H'], [0.3, 'A'], [0.9, 'H']];
        await wrapper.setProps({ gameSummary: summary([...ROWS, ...bigger], 'in') });
        expect(pressed(wrapper)).toEqual([]);
        expect(active()).toHaveLength(0);
    });
});

// What-if mode, on a real game (NY @ IND) with a WP series varied enough to have swings.
const setWide = (wide: boolean) => {
    window.matchMedia = vi.fn(
        (media: string) => Object.assign(new EventTarget(), { media, matches: wide }) as unknown as MediaQueryList,
    );
};

const mountWhatIf = async (query: Record<string, string> = {}) => {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/game/:gameId', component: { template: '<div/>' } }],
    });
    const gameSummary = whatIfGameWithWp();
    const Host = defineComponent({
        emits: ['whatIfStart', 'flip', 'playOut', 'whatIfReset'],
        setup(_, { emit }) {
            const espn = computed(() => summaryWpSeries(gameSummary));
            const whatIf = reactive(useWhatIf(ref(gameSummary), espn));
            return () =>
                h(WinProbabilityCard, {
                    gameSummary,
                    whatIf,
                    onWhatIfStart: () => {
                        whatIf.start();
                        emit('whatIfStart');
                    },
                    onFlip: (id: string, source: string) => {
                        emit('flip', id, source);
                        void whatIf.flip(id);
                    },
                    onPlayOut: (id: string) => {
                        emit('playOut', id);
                        void whatIf.playOut(id);
                    },
                    onWhatIfReset: () => {
                        emit('whatIfReset');
                        void whatIf.reset();
                    },
                });
        },
    });
    const search = new URLSearchParams(query).toString();
    await router.push(`/game/401909296${search ? `?${search}` : ''}`);
    const wrapper = mount(Host, { global: { plugins: [router] }, attachTo: document.body });
    await flushPromises();
    return { wrapper, router };
};

const resultsInBody = () => document.body.querySelectorAll('[data-testid="wp-what-if-result"]');

describe('WinProbabilityCard what-if', () => {
    let wrapper: VueWrapper | null = null;

    afterEach(() => {
        wrapper?.unmount();
        wrapper = null;
        delete (window as { matchMedia?: unknown }).matchMedia;
    });

    it('has no what-if action without what-if state', () => {
        const card = mount(WinProbabilityCard, { props: { gameSummary: summary(ROWS) } });
        expect(card.find('[data-testid="wp-what-if"]').exists()).toBe(false);
        expect(card.find('[data-testid="wp-flip"]').exists()).toBe(false);
    });

    it('offers the what-if and a flip on the biggest plays that are shots', async () => {
        setWide(true);
        ({ wrapper } = await mountWhatIf());
        const rows = wrapper.findAll('[data-testid="wp-play"]');
        const flips = wrapper.findAll('[data-testid="wp-flip"]');
        expect(flips.length).toBeGreaterThanOrEqual(1);
        expect(flips.length).toBeLessThan(rows.length);

        expect(wrapper.find('[data-testid="wp-what-if"]').exists()).toBe(true);

        await flips[0].trigger('click');
        await flushPromises();
        expect(wrapper.emitted('flip')![0]).toEqual([expect.any(String), 'biggest_plays']);
        expect(wrapper.find('[data-testid="wp-what-if-reset"]').exists()).toBe(true);
        expect(wrapper.find('[data-testid="wp-what-if-result"]').exists()).toBe(true);
    });

    it('draws both of our lines and the result for a flipped shot', async () => {
        setWide(true);
        ({ wrapper } = await mountWhatIf({ whatif: BRUNSON_MISSED_THREE }));
        expect(wrapper.text()).not.toContain('ESPN Analytics');
        expect(wrapper.text()).toContain("Both lines: our win probability model, not ESPN's. Dashed: the real game.");
        expect(wrapper.find('[data-testid="wp-compare-line"]').exists()).toBe(true);
        expect(wrapper.find('[data-testid="wp-edit-marker"]').exists()).toBe(true);
        expect(wrapper.find('[data-testid="wp-swing"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="wp-play"]').exists()).toBe(false);

        const result = wrapper.get('[data-testid="wp-what-if-result"]').text();
        expect(result).toContain('If that 3 goes in, NY win by 1.');
        expect(result).toContain('Real final: NY 104 – 106 IND');
        expect(result).toContain('What-if final: NY 107 – 106 IND');
        expect(result).toContain('so this is a score shift, not a replayed game.');

        await wrapper.get('[data-testid="wp-what-if-reset"]').trigger('click');
        await flushPromises();
        expect(wrapper.emitted('whatIfReset')).toHaveLength(1);
        expect(wrapper.find('[data-testid="wp-what-if-result"]').exists()).toBe(false);
        expect(wrapper.text()).toContain('Win probability: ESPN Analytics');
    });

    it('suggests the biggest flips before one is picked', async () => {
        setWide(true);
        ({ wrapper } = await mountWhatIf());
        await wrapper.get('[data-testid="wp-what-if"]').trigger('click');
        expect(wrapper.emitted('whatIfStart')).toHaveLength(1);
        expect(wrapper.find('[data-testid="wp-compare-line"]').exists()).toBe(false);
        expect(wrapper.text()).toContain("Win probability: our model, not ESPN's.");
        const suggestions = wrapper.findAll('[data-testid="wp-flip-suggestion"]');
        expect(suggestions).toHaveLength(5);
        expect(suggestions[0].text()).toContain('Towns');

        await suggestions[0].trigger('click');
        expect(wrapper.emitted('flip')).toEqual([[TOWNS_LAST_MISS, 'suggested']]);
        await flushPromises();
        expect(wrapper.get('[data-testid="wp-what-if-result"]').text()).toContain('the game goes to overtime');
    });

    it('picks flips from a sheet on a narrow screen', async () => {
        setWide(false);
        ({ wrapper } = await mountWhatIf());
        await wrapper.get('[data-testid="wp-what-if"]').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-testid="wp-flip-suggestion"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="wp-open-flips"]').exists()).toBe(true);
        const dialog = document.body.querySelector('[role="dialog"]');
        expect(dialog?.querySelectorAll('[data-testid="wp-flip-suggestion"]')).toHaveLength(5);

        (dialog!.querySelector('[data-testid="wp-flip-suggestion"]') as HTMLElement).click();
        await flushPromises();
        expect(document.body.querySelector('[role="dialog"] [data-testid="wp-what-if-result"]')).not.toBeNull();
        expect(resultsInBody()).toHaveLength(1);
    });

    it('opens the sheet on a narrow screen for a link that names a flip', async () => {
        setWide(false);
        ({ wrapper } = await mountWhatIf({ whatif: BRUNSON_MISSED_THREE }));
        await flushPromises();
        const inDialog = document.body.querySelector('[role="dialog"] [data-testid="wp-what-if-result"]');
        expect(inDialog?.textContent).toContain('If that 3 goes in, NY win by 1.');
        expect(resultsInBody()).toHaveLength(1);

        const close = [...document.body.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent?.trim() === 'Close');
        (close as HTMLElement).click();
        await flushPromises();
        expect(document.body.querySelector('[role="dialog"]')).toBeNull();
        expect(wrapper.find('[data-testid="wp-what-if-result"]').exists()).toBe(true);
        expect(resultsInBody()).toHaveLength(1);
    });

    it('offers the share actions under a result, outside its live region', async () => {
        setWide(true);
        ({ wrapper } = await mountWhatIf());
        expect(wrapper.find('[data-testid="what-if-copy-link"]').exists()).toBe(false);
        await wrapper.get('[data-testid="wp-what-if"]').trigger('click');
        expect(wrapper.find('[data-testid="what-if-copy-link"]').exists()).toBe(false);
        wrapper.unmount();

        ({ wrapper } = await mountWhatIf({ whatif: BRUNSON_MISSED_THREE }));
        const result = wrapper.get('[data-testid="wp-what-if-result"]');
        expect(result.find('[data-testid="what-if-copy-link"]').exists()).toBe(true);
        expect(result.find('[data-testid="what-if-download"]').exists()).toBe(true);
        expect(result.get('[role="status"]').find('[data-testid="what-if-copy-link"]').exists()).toBe(false);
        expect(result.get('[role="status"]').text()).toContain('If that 3 goes in, NY win by 1.');
    });

    it('offers the share actions in the sheet on a narrow screen', async () => {
        setWide(false);
        ({ wrapper } = await mountWhatIf({ whatif: BRUNSON_MISSED_THREE }));
        await flushPromises();
        expect(document.body.querySelector('[role="dialog"] [data-testid="what-if-copy-link"]')).not.toBeNull();
        expect(document.body.querySelectorAll('[data-testid="what-if-copy-link"]')).toHaveLength(1);
    });

    it('plays a flip out and goes back, keeping focus on the panel', async () => {
        setWide(true);
        ({ wrapper } = await mountWhatIf({ whatif: BRUNSON_MISSED_THREE }));
        const panel = () => wrapper!.get('[data-testid="wp-what-if-panel"]').element;
        await wrapper.get('[data-testid="wp-play-out"]').trigger('click');
        await flushPromises();
        expect(wrapper.emitted('playOut')).toEqual([[BRUNSON_MISSED_THREE]]);
        await vi.waitFor(() => expect(wrapper!.find('[data-testid="replay-table"]').exists()).toBe(true));
        expect(document.activeElement).toBe(panel());
        expect(wrapper.text()).toContain("Line: our win probability model, not ESPN's. Dashed: what really happened next.");
        expect(wrapper.find('[data-testid="what-if-copy-link"]').exists()).toBe(true);
        expect(wrapper.find('[data-testid="what-if-download"]').exists()).toBe(false);
        expect(wrapper.findAll('[data-testid="wp-flip-suggestion"][aria-pressed="true"]')).toHaveLength(0);

        await wrapper.get('[data-testid="wp-keep-plays"]').trigger('click');
        await flushPromises();
        expect(wrapper.emitted('flip')).toEqual([[BRUNSON_MISSED_THREE, 'replay']]);
        expect(wrapper.find('[data-testid="wp-what-if-result"]').exists()).toBe(true);
        expect(document.activeElement).toBe(panel());
    });

    it('opens the sheet on a narrow screen for a replay link', async () => {
        setWide(false);
        ({ wrapper } = await mountWhatIf({ replay: TURNOVER, seed: '7', v: '1' }));
        await vi.waitFor(() =>
            expect(document.body.querySelector('[role="dialog"] [data-testid="replay-table"]')).not.toBeNull(),
        );
        expect(document.body.querySelectorAll('[data-testid="wp-what-if-panel"]')).toHaveLength(1);
    });
});
