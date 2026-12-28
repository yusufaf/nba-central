import { runInWorker, type WorkerRun } from '../sim/worker';
import { playReplayJob, type ReplayJob, type ReplayOutcome } from './replayJob';

const startWorker = () => new Worker(new URL('./replay.worker.ts', import.meta.url), { type: 'module' });

/** Plays the replays off the main thread where it can. */
export const startReplay = (job: ReplayJob): WorkerRun<ReplayOutcome> =>
    runInWorker<ReplayJob, ReplayOutcome>(startWorker, job, playReplayJob, 'replay');
