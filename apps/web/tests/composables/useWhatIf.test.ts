import { describe, expect, it } from 'vitest';
import { defineComponent, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { useWhatIf } from '@/composables/useWhatIf';
import type { ESPNGameSummary } from '@/models/types';
import type { WpPoint } from '@/utils/winProbability';
import { gameTimeline } from '@/whatIf/plays';
import { BRUNSON_MISSED_THREE, TOWNS_LAST_MISS, TURNOVER, whatIfGame } from '../helpers/whatIf';

const espnPoint = (playId: string, homeWp: number): WpPoint => ({
    playId,
    elapsed: 0,
    period: 1,
    clock: '12:00',
    text: '',
    type: '',
    scoring: false,
    homeScore: 0,
    awayScore: 0,
    homeWp,
    side: null,
    participants: [],
});

const twoPoints = [espnPoint('a', 0.5), espnPoint('b', 0.6)];

const mountAt = async (
    query: Record<string, string> = {},
    { summary = whatIfGame(), espn = twoPoints }: { summary?: ESPNGameSummary; espn?: WpPoint[] } = {},
) => {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/game/:gameId', component: { template: '<div/>' } }],
    });
    let state!: ReturnType<typeof useWhatIf>;
    const Host = defineComponent({
        setup() {
            state = useWhatIf(ref(summary), ref(espn));
            return () => null;
        },
    });
    const search = new URLSearchParams(query).toString();
    await router.push(`/game/401909296${search ? `?${search}` : ''}`);
    mount(Host, { global: { plugins: [router] } });
    await flushPromises();
    return { router, state };
};

const live = (): ESPNGameSummary => {
    const summary = whatIfGame();
    summary.header!.competitions[0].status.type.state = 'in';
    return summary;
};

describe('useWhatIf', () => {
    it('links to the edit it shows', async () => {
        const { state } = await mountAt({ whatif: BRUNSON_MISSED_THREE });
        expect(state.link.value).toBe(`${location.origin}/game/401909296?whatif=${BRUNSON_MISSED_THREE}`);
        expect((await mountAt()).state.link.value).toBeNull();
        expect((await mountAt({ whatif: TURNOVER })).state.link.value).toBeNull();
    });

    it('opens the same edit from its link', async () => {
        const { state } = await mountAt({ whatif: BRUNSON_MISSED_THREE, tab: 'box-score' });
        const url = new URL(state.link.value!);
        expect([...url.searchParams.keys()]).toEqual(['whatif']);
        const reopened = (await mountAt(Object.fromEntries(url.searchParams))).state;
        expect(reopened.playId.value).toBe(state.playId.value);
        expect(reopened.result.value?.edited).toEqual(state.result.value?.edited);
    });

    it('opens the edit a link names', async () => {
        const { state } = await mountAt({ whatif: BRUNSON_MISSED_THREE });
        const timeline = gameTimeline(whatIfGame())!;
        expect(state.playId.value).toBe(BRUNSON_MISSED_THREE);
        expect(state.active.value).toBe(true);
        expect(state.teams.value).toEqual({ home: 'IND', away: 'NY' });
        expect(state.result.value?.edited.awayScore).toBe(107);
        expect(state.editedSeries.value).toHaveLength(state.result.value!.plays.length);
        expect(state.realSeries.value).toHaveLength(timeline.plays.length);
        expect(state.editedSeries.value.at(-1)!.clock).not.toBe('');
    });

    it('ignores a play that is missing or not a shot', async () => {
        for (const whatif of ['nope', TURNOVER]) {
            const { state, router } = await mountAt({ whatif });
            expect(state.playId.value).toBeNull();
            expect(state.active.value).toBe(false);
            expect(router.currentRoute.value.query.whatif).toBe(whatif);
        }
    });

    it('suggests the biggest flips once started', async () => {
        const { state } = await mountAt();
        expect(state.available.value).toBe(true);
        expect(state.active.value).toBe(false);
        expect(state.flips.value).toEqual([]);
        expect(state.realSeries.value).toEqual([]);

        state.start();
        expect(state.active.value).toBe(true);
        expect(state.result.value).toBeNull();
        expect(state.flips.value).toHaveLength(5);
        expect(state.flips.value[0]).toMatchObject({ playId: TOWNS_LAST_MISS, side: 'away', made: false });
        expect(state.flips.value[0].clock).not.toBe('');
        expect(state.realSeries.value.length).toBeGreaterThan(0);
    });

    it('keeps the rest of the query when it flips and resets', async () => {
        const { state, router } = await mountAt({ tab: 'x' });
        await state.flip(BRUNSON_MISSED_THREE);
        expect(router.currentRoute.value.query).toEqual({ tab: 'x', whatif: BRUNSON_MISSED_THREE });
        expect(state.playId.value).toBe(BRUNSON_MISSED_THREE);

        await state.reset();
        expect(router.currentRoute.value.query).toEqual({ tab: 'x' });
        expect(state.active.value).toBe(false);
        expect(state.result.value).toBeNull();
    });

    it('stays off for a live game or one without ESPN win probability', async () => {
        for (const options of [{ summary: live() }, { espn: [espnPoint('a', 0.5)] }]) {
            const { state } = await mountAt({ whatif: BRUNSON_MISSED_THREE }, options);
            expect(state.available.value).toBe(false);
            expect(state.active.value).toBe(false);
            expect(state.playId.value).toBeNull();
            expect(state.result.value).toBeNull();
            expect(state.flippable.value.size).toBe(0);
        }
    });
});
