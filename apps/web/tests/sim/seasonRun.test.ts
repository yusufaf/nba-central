import { afterEach, describe, expect, it, vi } from 'vitest';
import { scheduleSeason } from '../../src/sim/schedule';
import { playSeasonGames, type SeasonLeague } from '../../src/sim/season';
import { playSeasonRun } from '../../src/sim/seasonRun';
import { modernEnv, team } from './fixtures';

const league: SeasonLeague = { teams: ['A', 'B', 'C', 'D'].map((name) => team(name)), env: modernEnv };
const schedule = scheduleSeason(4, 20, 5);
const request = { league, schedule, seed: 5, from: 3, to: 11 };

class FakeWorker {
    static last: FakeWorker | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: { message: string }) => void) | null = null;
    terminate = vi.fn();
    posted: unknown = null;
    constructor() {
        FakeWorker.last = this;
    }
    postMessage(data: unknown) {
        this.posted = data;
    }
}

afterEach(() => {
    vi.unstubAllGlobals();
    FakeWorker.last = null;
});

describe('playSeasonRun', () => {
    it('plays on the main thread where there are no workers', async () => {
        vi.stubGlobal('Worker', undefined);
        expect(await playSeasonRun(request).promise).toEqual(playSeasonGames(league, schedule, 5, 3, 11));
    });

    it('hands the games to a worker and ends it once it answers', async () => {
        vi.stubGlobal('Worker', FakeWorker);
        const run = playSeasonRun(request);
        const worker = FakeWorker.last!;
        expect(worker.posted).toEqual(request);
        worker.onmessage!({ data: [[100, 90]] });
        await expect(run.promise).resolves.toEqual([[100, 90]]);
        expect(worker.terminate).toHaveBeenCalledTimes(1);
    });

    it('ends a worker that is no longer needed', () => {
        vi.stubGlobal('Worker', FakeWorker);
        playSeasonRun(request).cancel();
        expect(FakeWorker.last!.terminate).toHaveBeenCalledTimes(1);
    });

    it('fails when the worker does', async () => {
        vi.stubGlobal('Worker', FakeWorker);
        const run = playSeasonRun(request);
        FakeWorker.last!.onerror!({ message: 'boom' });
        await expect(run.promise).rejects.toThrow('boom');
    });
});
