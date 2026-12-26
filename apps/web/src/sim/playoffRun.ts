import { runPlayoffJob, type PlayoffJob } from './playoffJob';
import type { PlayoffGame } from './playoffs';
import type { SeasonLeaders } from './summary';
import { runInWorker, type WorkerRun } from './worker';

type Job<K extends PlayoffJob['kind']> = Omit<Extract<PlayoffJob, { kind: K }>, 'kind'>;

const startWorker = () => new Worker(new URL('./playoffs.worker.ts', import.meta.url), { type: 'module' });

/** Plays playoff rounds off the main thread where it can. */
export const playPlayoffRun = (job: Job<'rounds'>): WorkerRun<PlayoffGame[]> =>
    runInWorker<PlayoffJob, PlayoffGame[]>(
        startWorker,
        { kind: 'rounds', ...job },
        (j) => runPlayoffJob(j) as PlayoffGame[],
        'playoffs',
    );

/** Finds the user's season leaders off the main thread where it can. */
export const playLeadersRun = (job: Job<'leaders'>): WorkerRun<SeasonLeaders> =>
    runInWorker<PlayoffJob, SeasonLeaders>(
        startWorker,
        { kind: 'leaders', ...job },
        (j) => runPlayoffJob(j) as SeasonLeaders,
        'leaders',
    );
