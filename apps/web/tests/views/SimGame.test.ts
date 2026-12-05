import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';

vi.mock('@/network/api', () => ({ dataApi: { getSimProfiles: vi.fn() } }));
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { dataApi } from '@/network/api';
import { track } from '@/lib/analytics';
import SimGame from '@/views/SimGame.vue';
import type { SimProfilesResponse } from '@/sim/types';
import { modernEnv, noLineEnv, profile } from '../sim/fixtures';

const getSimProfiles = vi.mocked(dataApi.getSimProfiles);

const response = (over: Partial<SimProfilesResponse['opponent']> = {}, env = modernEnv): SimProfilesResponse => ({
    version: 1,
    env,
    replacement: { ...profile('replacement', 12), season: null },
    players: ['a01', 'b01', 'c01', 'd01', 'custom'].map((id) => ({
        id,
        name: id === 'custom' ? null : `Player ${id}`,
        profile: profile(id, 36, { fg2: 1.1 }),
    })),
    opponent: {
        code: 'CHI',
        name: 'Chicago Bulls',
        league: 'NBA',
        year: 2016,
        label: '2015-16',
        players: Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, name: `Bull ${i}`, profile: profile(`o${i}`, 24) })),
        missing: 0,
        ...over,
    },
});

const LINK = '/sim/game?sim=a01,b01,c01,d01,custom&opp=CHI-2016&seed=5&court=home&v=1&name=Dream';

let wrapper: VueWrapper | null = null;
let router: Router;

const mountPage = async (path = LINK) => {
    router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/sim/game', name: 'simGame', component: SimGame },
            { path: '/teambuilder', component: { template: '<div />' } },
        ],
    });
    await router.push(path);
    await router.isReady();
    wrapper = mount(SimGame, {
        global: { plugins: [router], stubs: { PageShell: { template: '<div><slot /></div>' } } },
    });
    await flushPromises();
    return wrapper;
};

const score = (w: VueWrapper) => w.get('[data-testid="sim-score"]').text();

beforeEach(() => {
    vi.clearAllMocks();
    getSimProfiles.mockResolvedValue(response());
});

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
});

describe('SimGame', () => {
    it('plays the linked game, with both box scores and the odds', async () => {
        const w = await mountPage();
        expect(getSimProfiles).toHaveBeenCalledWith('CHI-2016', ['a01', 'b01', 'c01', 'd01', 'custom']);
        expect(score(w)).toContain('Dream');
        expect(score(w)).toContain('Chicago Bulls (2015-16)');
        expect(w.text()).toContain('Player a01');
        expect(w.text()).toContain('Custom player');
        expect(w.text()).toContain('Bull 0');
        expect(w.get('[data-testid="sim-odds"]').text()).toMatch(/Your team wins \d+% of 1,000 games/);
        expect(track).toHaveBeenCalledWith('sim_game_finished', expect.objectContaining({ opp: 'CHI-2016', source: 'link' }));
    });

    it('replays the same score from the same link', async () => {
        const first = score(await mountPage());
        wrapper!.unmount();
        expect(score(await mountPage())).toBe(first);
    });

    it('writes a seed into a link that has none, keeping the rest', async () => {
        await mountPage('/sim/game?sim=a01,b01,c01,d01,custom&opp=CHI-2016');
        expect(router.currentRoute.value.query).toMatchObject({ sim: 'a01,b01,c01,d01,custom', opp: 'CHI-2016', v: '1' });
        expect(router.currentRoute.value.query.seed).toMatch(/^\d+$/);
    });

    it('plays again on a new seed without asking for the profiles again', async () => {
        const w = await mountPage();
        const games = new Set([score(w)]);
        // A few tries: two seeds can end in the same score.
        for (let i = 0; i < 5 && games.size < 2; i++) {
            await w.get('[data-testid="sim-play-again"]').trigger('click');
            await flushPromises();
            games.add(score(w));
        }
        expect(router.currentRoute.value.query.seed).not.toBe('5');
        expect(games.size).toBeGreaterThan(1);
        expect(getSimProfiles).toHaveBeenCalledTimes(1);
        expect(w.get('[data-testid="sim-odds"]').text()).toMatch(/Your team wins \d+%/);
    });

    it("never plays a new link's game with the old link's teams", async () => {
        const w = await mountPage();
        let answer: (value: SimProfilesResponse) => void = () => {};
        getSimProfiles.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
        await router.push(LINK.replace('CHI-2016', 'BOS-2016'));
        await flushPromises();
        expect(w.find('[data-testid="sim-score"]').exists()).toBe(false);
        answer(response({ code: 'BOS', name: 'Boston Celtics' }));
        await flushPromises();
        expect(score(w)).toContain('Boston Celtics');
    });

    it('says how custom players and players without stats play', async () => {
        const base = response();
        getSimProfiles.mockResolvedValue({
            ...base,
            players: base.players.map((p) => (p.id === 'd01' ? { ...p, profile: { ...p.profile, season: null } } : p)),
        });
        const w = await mountPage();
        expect(w.text()).toContain('Custom players have no stats');
        expect(w.text()).toContain("1 of your players isn't in our stats yet");
    });

    it('goes back to the bare builder, which restores the kept team', async () => {
        const w = await mountPage();
        window.history.replaceState({ ...window.history.state, back: '/teambuilder?real=CHI-1996' }, '');
        await w.get('[data-testid="sim-back"]').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe('/teambuilder');
    });

    it('says when a link is broken or the team-season is unknown', async () => {
        expect((await mountPage('/sim/game?sim=a01&opp=CHI-2016')).find('[data-testid="sim-bad-link"]').exists()).toBe(true);
        wrapper!.unmount();
        getSimProfiles.mockRejectedValueOnce(Object.assign(new Error('Bad'), { isAxiosError: true, response: { status: 400 } }));
        const w = await mountPage();
        expect(w.get('[data-testid="sim-error"]').text()).toContain("don't have that team-season");
    });

    it('notes a host season with no 3-point line and players the stats are missing', async () => {
        getSimProfiles.mockResolvedValue(response({ missing: 2, year: 1965, label: '1964-65' }, noLineEnv));
        const w = await mountPage('/sim/game?sim=a01,b01,c01,d01,custom&opp=CHI-1965&seed=5');
        expect(w.text()).toContain('Played under 1964-65 rules: no 3-point line.');
        expect(w.text()).toContain("2 of the Chicago Bulls' players aren't in our stats yet");
        expect(w.text()).not.toContain('Current-season players');
    });

    it('warns that a link from another engine version may play differently', async () => {
        const w = await mountPage(LINK.replace('v=1', 'v=0'));
        expect(w.text()).toContain('older version of the sim');
    });
});
