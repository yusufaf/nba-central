import { describe, expect, it, vi } from 'vitest';
import { runInWorker } from '../../src/sim/worker';

describe('runInWorker', () => {
    it('runs the fallback when no worker starts', async () => {
        const fallback = vi.fn((n: number) => n * 2);
        const run = runInWorker(
            () => {
                throw new Error('no workers here');
            },
            21,
            fallback,
            'test',
        );
        await expect(run.promise).resolves.toBe(42);
        expect(fallback).toHaveBeenCalledWith(21);
        expect(() => run.cancel()).not.toThrow();
    });

    it("names the worker in a failure that doesn't say what went wrong", async () => {
        const worker = { postMessage: vi.fn(), terminate: vi.fn() } as unknown as Worker;
        const run = runInWorker(() => worker, 1, (n) => n, 'season');
        worker.onerror!({ message: '' } as ErrorEvent);
        await expect(run.promise).rejects.toThrow('The season worker failed');
        expect(worker.terminate).toHaveBeenCalledTimes(1);
    });
});
