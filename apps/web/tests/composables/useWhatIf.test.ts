import { describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { useWhatIf } from '@/composables/useWhatIf';
import type { ESPNGameSummary } from '@/models/types';
import type { WpPoint } from '@/utils/winProbability';
import { gameTimeline } from '@/whatIf/plays';
import { BRUNSON_MISSED_THREE, NESMITH_AND_ONE, TOWNS_LAST_MISS, TURNOVER, whatIfGame } from '../helpers/whatIf';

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

    describe('replay', () => {
        const replayAt = async (query: Record<string, string>, options?: Parameters<typeof mountAt>[1]) => {
            const mounted = await mountAt(query, options);
            await vi.waitFor(() => expect(mounted.state.replay.value?.status).toBe('done'));
            return mounted;
        };
        const SEEDED = { replay: TURNOVER, seed: '7', v: '1' };
        const SUBSTITUTION = whatIfGame().plays!.find((play) => play.type.text === 'Substitution')!.id;

        it('knows what each play can be replayed as', async () => {
            const { state } = await mountAt();
            expect(state.replayable.value.get(TURNOVER)).toBe('turnover');
            expect(state.replayable.value.get(BRUNSON_MISSED_THREE)).toBe('shot');
            expect(state.replayable.value.has(SUBSTITUTION)).toBe(false);
            for (const options of [{ summary: live() }, { espn: [espnPoint('a', 0.5)] }]) {
                expect((await mountAt(SEEDED, options)).state.replayable.value.size).toBe(0);
            }
        });

        it('plays the replay a link names', async () => {
            const { state } = await replayAt(SEEDED);
            expect(state.mode.value).toBe('replay');
            expect(state.active.value).toBe(true);
            expect(state.playId.value).toBe(TURNOVER);
            expect(state.result.value).toBeNull();
            expect(state.replay.value).toMatchObject({
                edit: { kind: 'turnover', shot: null, andOne: false, period: 4 },
                spreadKnown: true,
                otherVersion: false,
            });
            const { edited, real } = state.replay.value!.outcome!;
            expect([edited.homeWins, real.homeWins]).toEqual([9945, 6926]);
        });

        it('ends the edited line at the edited play', async () => {
            const { state } = await replayAt(SEEDED);
            const index = state.realSeries.value.findIndex((point) => point.playId === TURNOVER);
            expect(state.editedSeries.value).toEqual(state.realSeries.value.slice(0, index + 1));
            expect(state.editedSeries.value.at(-1)!.playId).toBe(TURNOVER);
        });

        it('replays the same numbers from its own link', async () => {
            const { state } = await replayAt({ ...SEEDED, tab: 'x' });
            const url = new URL(state.link.value!);
            expect(Object.fromEntries(url.searchParams)).toEqual(SEEDED);
            const reopened = await replayAt(Object.fromEntries(url.searchParams));
            expect(reopened.state.replay.value!.outcome).toEqual(state.replay.value!.outcome);
        });

        it('writes a seed when the link has none', async () => {
            const { state, router } = await replayAt({ replay: TURNOVER, tab: 'x' });
            const { query } = router.currentRoute.value;
            expect(query).toEqual({ replay: TURNOVER, tab: 'x', seed: expect.stringMatching(/^\d+$/), v: '1' });
            expect(state.link.value).toContain(`seed=${query.seed}`);
        });

        it('ignores a play it cannot replay', async () => {
            for (const replay of ['nope', SUBSTITUTION]) {
                const { state, router } = await mountAt({ replay });
                expect(state.mode.value).toBeNull();
                expect(state.replay.value).toBeNull();
                expect(router.currentRoute.value.query).toEqual({ replay });
            }
        });

        it('lets a valid flip win over a replay', async () => {
            const { state } = await mountAt({ ...SEEDED, whatif: BRUNSON_MISSED_THREE });
            expect(state.mode.value).toBe('ripple');
            expect(state.replay.value).toBeNull();
            expect((await mountAt({ ...SEEDED, whatif: 'nope' })).state.mode.value).toBe('replay');
        });

        it('keeps one edit in the query at a time', async () => {
            const { state, router } = await mountAt({ whatif: BRUNSON_MISSED_THREE, tab: 'x' });
            const keys = () => Object.keys(router.currentRoute.value.query).sort();
            await state.playOut(BRUNSON_MISSED_THREE);
            expect(state.mode.value).toBe('replay');
            expect(keys()).toEqual(['replay', 'seed', 'tab', 'v']);
            await state.flip(BRUNSON_MISSED_THREE);
            expect(state.mode.value).toBe('ripple');
            expect(keys()).toEqual(['tab', 'whatif']);
            await state.playOut(SUBSTITUTION);
            expect(keys()).toEqual(['tab', 'whatif']);
            await state.playOut(TURNOVER);
            await state.reset();
            expect(keys()).toEqual(['tab']);
            expect(state.active.value).toBe(false);
        });

        it('says when a link is from another version', async () => {
            const { state } = await replayAt({ ...SEEDED, v: '99' });
            expect(state.replay.value!.otherVersion).toBe(true);
            expect(new URL(state.link.value!).searchParams.get('v')).toBe('1');
            expect((await replayAt({ replay: TURNOVER, seed: '7' })).state.replay.value!.otherVersion).toBe(false);
        });

        it('knows a flipped and-one', async () => {
            const { state } = await replayAt({ ...SEEDED, replay: NESMITH_AND_ONE });
            expect(state.replay.value!.edit).toMatchObject({ kind: 'shot', andOne: true, shot: { made: true } });
        });
    });
});
