import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, reactive } from 'vue';

const mocks = vi.hoisted(() => ({
    route: null as unknown as { query: Record<string, string> },
    replace: vi.fn(),
    track: vi.fn(),
    webgl: true,
    probe: vi.fn(),
    sceneMounts: 0,
    sceneProps: [] as Record<string, unknown>[],
}));

vi.mock('@/network/api', () => ({ teamApi: { getPublicTeam: vi.fn() } }));
vi.mock('vue-router', () => ({
    useRouter: () => ({ push: vi.fn(), replace: mocks.replace }),
    useRoute: () => mocks.route,
}));
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ track: mocks.track }));
vi.mock('@/utils/webgl', () => ({
    isWebGLAvailable: () => {
        mocks.probe();
        return mocks.webgl;
    },
}));
vi.mock('@/components/scene3d', async () => {
    const { defineComponent: define, h: render } = await import('vue');
    return {
        TeamScene3DAsync: define({
            name: 'TeamScene3DStub',
            props: ['court', 'logoUrl', 'drawingUrl', 'capacity', 'venue', 'label', 'people', 'jerseyUrl', 'teamName', 'uniform'],
            setup(props) {
                mocks.sceneMounts++;
                mocks.sceneProps.push({ ...props });
                return () => render('div', { 'data-testid': 'scene-stub' });
            },
        }),
        Scene3DUnavailable: define({
            props: ['reason'],
            setup: (props) => () => render('p', { 'data-testid': 'unavailable' }, props.reason),
        }),
    };
});

import PublicTeam from '@/views/PublicTeam.vue';
import { teamApi } from '@/network/api';
import { loadLocale } from '@/i18n';

const court = (wood: 'maple' | 'walnut') => ({
    version: 1 as const,
    wood,
    paint: '#4b2a7b',
    apron: '#4b2a7b',
    lines: '#ffffff',
    centerLogo: 'none' as const,
    baselineText: '',
    sidelineText: '',
});

const teamWith = (uuid: string, wood: 'maple' | 'walnut') => ({
    teamUUID: uuid,
    username: 'yusuf',
    title: `Team ${uuid}`,
    description: '',
    roster: [],
    coach: null,
    gm: null,
    arena: { name: 'Nest', capacity: 21000, isCustom: true, court: court(wood), venue: { version: 1, seats: { primary: '#111111', secondary: '#eeeeee', pattern: 'rows' }, upperDeck: true } },
    createdAt: 1,
    updatedAt: 2,
    public: true,
    publishedAt: 2,
    cardUrl: 'https://cdn/x.png',
});

const mountView = (teamUUID = 't1') =>
    mount(PublicTeam, {
        props: { teamUUID },
        global: { stubs: { PageShell: defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }) } },
    });

const button = (wrapper: ReturnType<typeof mountView>, label: string) =>
    wrapper.findAll('button').find((b) => b.text().includes(label));

beforeEach(() => {
    vi.clearAllMocks();
    mocks.route = reactive({ query: {} as Record<string, string> });
    mocks.webgl = true;
    mocks.sceneMounts = 0;
    mocks.sceneProps.length = 0;
    vi.mocked(teamApi.getPublicTeam).mockImplementation(async (uuid: string) => ({
        success: true,
        data: teamWith(uuid, uuid === 't1' ? 'maple' : 'walnut') as never,
    }));
});

describe('PublicTeam ?view=3d', () => {
    it('does not probe WebGL for visitors who never open 3D', async () => {
        mountView();
        await flushPromises();
        expect(mocks.probe).not.toHaveBeenCalled();
    });

    it('shows no scene without ?view=3d', async () => {
        const wrapper = mountView();
        await flushPromises();
        expect(wrapper.find('[data-testid="scene-stub"]').exists()).toBe(false);
        expect(button(wrapper, 'View in 3D')).toBeTruthy();
    });

    it('the 3D toggle carries its state in its label only (#300)', async () => {
        const wrapper = mountView();
        await flushPromises();
        expect(button(wrapper, 'View in 3D')!.attributes('aria-pressed')).toBeUndefined();
        mocks.route.query = { view: '3d' };
        await flushPromises();
        expect(button(wrapper, 'Hide 3D')!.attributes('aria-pressed')).toBeUndefined();
    });

    it("mounts the scene with the arena's court, capacity and venue", async () => {
        mocks.route.query = { view: '3d' };
        const wrapper = mountView();
        await flushPromises();
        expect(wrapper.find('[data-testid="scene-stub"]').exists()).toBe(true);
        expect(mocks.sceneProps.at(-1)).toMatchObject({ court: court('maple'), capacity: 21000, venue: { version: 1, seats: { primary: '#111111', secondary: '#eeeeee', pattern: 'rows' }, upperDeck: true } });
        expect(button(wrapper, 'Hide 3D')).toBeTruthy();
    });

    // The guard for PublicTeam merging scene3d: in en, a missing key throws.
    it('labels the scene in English', async () => {
        mocks.route.query = { view: '3d' };
        mountView();
        await flushPromises();
        expect(mocks.sceneProps.at(-1)?.label).toMatch(/^3D view of /);
    });

    it('labels the scene in Spanish', async () => {
        await loadLocale('es');
        mocks.route.query = { view: '3d' };
        mountView();
        await flushPromises();
        expect(mocks.sceneProps.at(-1)?.label).toMatch(/^Vista 3D de la cancha de /);
    });

    it('the button toggles the query and keeps other params', async () => {
        mocks.route.query = { ref: 'x' };
        const wrapper = mountView();
        await flushPromises();
        await button(wrapper, 'View in 3D')!.trigger('click');
        expect(mocks.replace).toHaveBeenCalledWith({ query: { ref: 'x', view: '3d' } });
        expect(mocks.track).toHaveBeenCalledWith('scene3d_view_clicked', { on: true });
    });

    it('turning it off drops only view', async () => {
        mocks.route.query = { ref: 'x', view: '3d' };
        const wrapper = mountView();
        await flushPromises();
        await button(wrapper, 'Hide 3D')!.trigger('click');
        expect(mocks.replace).toHaveBeenCalledWith({ query: { ref: 'x' } });
    });

    it('navigating to another team remounts the scene with its court', async () => {
        mocks.route.query = { view: '3d' };
        const wrapper = mountView('t1');
        await flushPromises();
        await wrapper.setProps({ teamUUID: 't2' });
        await flushPromises();
        expect(mocks.sceneMounts).toBe(2);
        expect(mocks.sceneProps.at(-1)).toMatchObject({ court: court('walnut') });
    });

    it('without WebGL it shows the unavailable card and tracks no-webgl once', async () => {
        mocks.webgl = false;
        mocks.route.query = { view: '3d' };
        const wrapper = mountView();
        await flushPromises();
        expect(wrapper.find('[data-testid="scene-stub"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="unavailable"]').text()).toBe('no-webgl');
        const noWebgl = mocks.track.mock.calls.filter(([event, data]) => event === 'scene3d_failed' && data?.reason === 'no-webgl');
        expect(noWebgl).toHaveLength(1);
    });

    const opens = () => mocks.track.mock.calls.filter(([event]) => event === 'scene3d_opened');

    it('counts one open across team changes while 3D stays on (#300)', async () => {
        mocks.route.query = { view: '3d' };
        const wrapper = mountView('t1');
        await flushPromises();
        await wrapper.setProps({ teamUUID: 't2' });
        await flushPromises();
        expect(opens()).toEqual([['scene3d_opened', { page: 'public' }]]);
    });

    it('a new open after hiding 3D counts again (#300)', async () => {
        mocks.route.query = { view: '3d' };
        mountView('t1');
        await flushPromises();
        mocks.route.query = {};
        await flushPromises();
        mocks.route.query = { view: '3d' };
        await flushPromises();
        expect(opens()).toHaveLength(2);
    });

    it('builds people from starters, coach and GM in order', async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({
            success: true,
            data: {
                ...teamWith('t1', 'maple'),
                roster: [
                    { slot: 6, player: { fullName: 'Bench Guy' } },
                    { slot: 2, player: { fullName: 'Two', position: 'SG', height_feet: 6, height_inches: 5, weight_pounds: 205 } },
                    { slot: 1, player: { fullName: 'One', position: 'PG', heightFeet: 6, heightInches: 1, weightPounds: 180 } },
                ],
                coach: { name: 'Hale', isCustom: true },
                gm: { name: 'Ortiz', isCustom: false },
            } as never,
        });
        mocks.route.query = { view: '3d' };
        mountView();
        await flushPromises();
        expect(mocks.sceneProps.at(-1)?.people).toEqual([
            { id: 'player-1', name: 'One', role: 'player', position: 'PG', heightInches: 73, weightPounds: 180 },
            { id: 'player-2', name: 'Two', role: 'player', position: 'SG', heightInches: 77, weightPounds: 205 },
            { id: 'coach', name: 'Hale', role: 'coach', heightInches: null, weightPounds: null },
            { id: 'gm', name: 'Ortiz', role: 'gm', heightInches: null, weightPounds: null },
        ]);
    });

    it("passes the stored uniform and each starter's number to the scene", async () => {
        const uniform = { primary: '#aa0000', secondary: '#ffffff', trim: '#000000' };
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({
            success: true,
            data: {
                ...teamWith('t1', 'maple'),
                roster: [
                    { slot: 1, player: { fullName: 'One' }, number: '00' },
                    { slot: 2, player: { fullName: 'Two' } },
                ],
                uniform,
            } as never,
        });
        mocks.route.query = { view: '3d' };
        mountView();
        await flushPromises();
        const props = mocks.sceneProps.at(-1)!;
        expect(props.uniform).toEqual(uniform);
        expect((props.people as { number?: string }[]).map((person) => person.number)).toEqual(['00', undefined]);
    });

    it('passes no uniform for a team without one', async () => {
        mocks.route.query = { view: '3d' };
        mountView();
        await flushPromises();
        expect(mocks.sceneProps.at(-1)?.uniform).toBeNull();
    });

    it('a roster with two starters and no staff gives two people', async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({
            success: true,
            data: {
                ...teamWith('t1', 'maple'),
                roster: [
                    { slot: 1, player: { fullName: 'One' } },
                    { slot: 3, player: { fullName: 'Three' } },
                ],
            } as never,
        });
        mocks.route.query = { view: '3d' };
        mountView();
        await flushPromises();
        expect((mocks.sceneProps.at(-1)?.people as unknown[]).length).toBe(2);
    });
});
