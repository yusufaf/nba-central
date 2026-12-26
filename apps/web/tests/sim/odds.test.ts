import { afterEach, describe, expect, it, vi } from 'vitest';
import { playOdds } from '../../src/sim/odds';
import { playSeries } from '../../src/sim/series';
import { modernEnv, team } from './fixtures';

const request = { input: { home: team('H'), away: team('A'), env: modernEnv }, games: 20, seed: 3 };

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

describe('playOdds', () => {
    it('plays on the main thread where there are no workers', async () => {
        vi.stubGlobal('Worker', undefined);
        expect(await playOdds(request).promise).toEqual(playSeries(request.input, 20, 3));
    });

    it('hands the series to a worker and ends it once it answers', async () => {
        vi.stubGlobal('Worker', FakeWorker);
        const run = playOdds(request);
        const worker = FakeWorker.last!;
        expect(worker.posted).toEqual(request);
        worker.onmessage!({ data: { homeWinShare: 0.6 } });
        await expect(run.promise).resolves.toEqual({ homeWinShare: 0.6 });
        expect(worker.terminate).toHaveBeenCalledTimes(1);
    });

    it('ends a worker a newer game no longer needs', () => {
        vi.stubGlobal('Worker', FakeWorker);
        playOdds(request).cancel();
        expect(FakeWorker.last!.terminate).toHaveBeenCalledTimes(1);
    });

    it('fails when the worker does', async () => {
        vi.stubGlobal('Worker', FakeWorker);
        const run = playOdds(request);
        FakeWorker.last!.onerror!({ message: 'boom' });
        await expect(run.promise).rejects.toThrow('boom');
    });
});
