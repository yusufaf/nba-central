import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/network/scores', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/network/scores')>()),
    getGameSummary: vi.fn(),
}));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('@/components/BoxScore/whatIfCard', () => ({
    renderWhatIfCard: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
}));

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { track } from '@/lib/analytics';
import { getGameSummary } from '@/network/scores';
import BoxScore from '@/views/BoxScore.vue';
import { BRUNSON_MISSED_THREE, TURNOVER, whatIfGameWithWp } from '../helpers/whatIf';

let wrapper: VueWrapper;

const mountPage = async (query = '') => {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/game/:gameId', component: BoxScore },
            { path: '/scores', name: 'scores', component: { template: '<div/>' } },
        ],
    });
    await router.push(`/game/401909296${query}`);
    wrapper = mount(BoxScore, { global: { plugins: [router] }, attachTo: document.body });
    await flushPromises();
    return router;
};
const replayDone = () => vi.waitFor(() => expect(wrapper.find('[data-testid="replay-table"]').exists()).toBe(true));

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getGameSummary).mockResolvedValue(whatIfGameWithWp());
    window.matchMedia = vi.fn(
        (media: string) => Object.assign(new EventTarget(), { media, matches: true }) as unknown as MediaQueryList,
    );
});
afterEach(() => {
    wrapper.unmount();
    delete (window as { matchMedia?: unknown }).matchMedia;
});

describe('BoxScore replays', () => {
    it('plays a turnover out from play-by-play on the Box Score tab', async () => {
        const router = await mountPage();
        await wrapper.findAll('[role="tab"]')[1].trigger('mousedown', { button: 0 });
        await flushPromises();
        const before = wrapper.findAll('[data-testid="pbp-replay"]');
        const button = before.find((b) => b.attributes('aria-label') === 'What if this turnover never happened?')!;
        await button.trigger('click');
        await flushPromises();
        await replayDone();
        expect(wrapper.findAll('[role="tab"]')[0].attributes('aria-selected')).toBe('true');
        expect(router.currentRoute.value.query).toMatchObject({ replay: expect.any(String), v: '1' });
        expect(vi.mocked(track).mock.calls).toEqual([['what_if_replayed', { edit: 'turnover' }]]);
    });

    it('goes from a flip to its replay and back', async () => {
        const router = await mountPage(`?whatif=${BRUNSON_MISSED_THREE}`);
        await wrapper.get('[data-testid="wp-play-out"]').trigger('click');
        await flushPromises();
        await replayDone();
        expect(track).toHaveBeenLastCalledWith('what_if_replayed', { edit: 'shot' });
        await wrapper.get('[data-testid="wp-keep-plays"]').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ whatif: BRUNSON_MISSED_THREE });
        expect(track).toHaveBeenLastCalledWith('what_if_flipped', { source: 'replay' });
        expect(wrapper.find('[data-testid="wp-what-if-result"]').exists()).toBe(true);
    });

    it('counts nothing when a link opens a replay', async () => {
        await mountPage(`?replay=${TURNOVER}&seed=7&v=1`);
        await replayDone();
        expect(track).not.toHaveBeenCalled();
    });
});
