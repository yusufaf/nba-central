import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/whatIf/replayRun', () => ({ startReplay: vi.fn() }));

import { defineComponent, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { useWhatIf } from '@/composables/useWhatIf';
import { summaryWpSeries } from '@/utils/winProbability';
import type { ReplayOutcome } from '@/whatIf/replayJob';
import { startReplay } from '@/whatIf/replayRun';
import { BRUNSON_MISSED_THREE, TURNOVER, whatIfGameWithWp } from '../helpers/whatIf';

interface ControlledRun {
    resolve(outcome: ReplayOutcome): void;
    reject(err: Error): void;
    cancel: ReturnType<typeof vi.fn>;
}
const runs: ControlledRun[] = [];
const start = vi.mocked(startReplay);
const outcome = (label: string) => ({ label }) as unknown as ReplayOutcome;

beforeEach(() => {
    runs.length = 0;
    start.mockReset();
    start.mockImplementation(() => {
        const cancel = vi.fn();
        const promise = new Promise<ReplayOutcome>((resolve, reject) => {
            runs.push({ resolve, reject, cancel });
        });
        return { promise, cancel };
    });
});

const mountReplay = async (query = `replay=${TURNOVER}&seed=7&v=1`) => {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/game/:gameId', component: { template: '<div/>' } }],
    });
    const summary = whatIfGameWithWp();
    let state!: ReturnType<typeof useWhatIf>;
    const Host = defineComponent({
        setup() {
            state = useWhatIf(ref(summary), ref(summaryWpSeries(summary)));
            return () => null;
        },
    });
    await router.push(`/game/401909296?${query}`);
    const wrapper = mount(Host, { global: { plugins: [router] } });
    await flushPromises();
    return { state, wrapper };
};

describe('useWhatIf replay runs', () => {
    it('runs once per link and shows it as running', async () => {
        const { state } = await mountReplay();
        expect(start).toHaveBeenCalledTimes(1);
        expect(start.mock.calls[0][0]).toMatchObject({ runs: 10_000, seed: 7 });
        expect(state.replay.value).toMatchObject({ status: 'running', outcome: null });
        runs[0].resolve(outcome('first'));
        await flushPromises();
        expect(state.replay.value).toMatchObject({ status: 'done', outcome: outcome('first') });
    });

    it('starts no run for a flip', async () => {
        await mountReplay(`whatif=${BRUNSON_MISSED_THREE}&replay=${TURNOVER}&seed=7&v=1`);
        expect(start).not.toHaveBeenCalled();
    });

    it('cancels a run that a newer edit replaces and ignores its result', async () => {
        const { state } = await mountReplay();
        await state.playOut(BRUNSON_MISSED_THREE);
        await flushPromises();
        expect(runs).toHaveLength(2);
        expect(runs[0].cancel).toHaveBeenCalled();
        runs[0].resolve(outcome('late'));
        await flushPromises();
        expect(state.replay.value).toMatchObject({ status: 'running', outcome: null });
        runs[1].resolve(outcome('second'));
        await flushPromises();
        expect(state.replay.value!.outcome).toEqual(outcome('second'));
        expect(state.replay.value!.edit.playId).toBe(BRUNSON_MISSED_THREE);
    });

    it('cancels on reset and on unmount', async () => {
        const first = await mountReplay();
        await first.state.reset();
        await flushPromises();
        expect(runs[0].cancel).toHaveBeenCalled();
        expect(first.state.replay.value).toBeNull();

        const second = await mountReplay();
        second.wrapper.unmount();
        expect(runs[1].cancel).toHaveBeenCalled();
    });

    it('reports a run that fails, however it fails', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const rejected = await mountReplay();
        runs[0].reject(new Error('worker died'));
        await flushPromises();
        expect(rejected.state.replay.value).toMatchObject({ status: 'failed', outcome: null });

        start.mockImplementation(() => {
            throw new Error('no worker');
        });
        expect((await mountReplay()).state.replay.value!.status).toBe('failed');
        expect(error).toHaveBeenCalledTimes(2);
        error.mockRestore();
    });
});
