import { describe, expect, it } from 'vitest';
import { gameTimeline } from '@/whatIf/plays';
import { replayGame } from '@/whatIf/replay';
import { editedState, realState } from '@/whatIf/replayEdits';
import { playReplayJob } from '@/whatIf/replayJob';
import { startReplay } from '@/whatIf/replayRun';
import { TURNOVER, whatIfGame } from '../helpers/whatIf';

const timeline = gameTimeline(whatIfGame())!;
const job = { edited: editedState(timeline, TURNOVER)!, real: realState(timeline, TURNOVER)!, runs: 500, seed: 7 };

describe('playReplayJob', () => {
    it('plays both states out with the same seed', () => {
        expect(playReplayJob(job)).toEqual({
            edited: replayGame({ state: job.edited, runs: 500, seed: 7 }),
            real: replayGame({ state: job.real, runs: 500, seed: 7 }),
        });
    });
});

describe('startReplay', () => {
    it('plays the job without a worker', async () => {
        expect(typeof Worker).toBe('undefined');
        await expect(startReplay(job).promise).resolves.toEqual(playReplayJob(job));
    });
});
