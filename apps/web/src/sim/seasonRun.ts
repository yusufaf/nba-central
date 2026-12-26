import type { ScheduledGame } from './schedule';
import { playSeasonGames, type SeasonLeague } from './season';
import type { GameScore } from './standings';
import { runInWorker, type WorkerRun } from './worker';

export interface SeasonRunRequest {
    league: SeasonLeague;
    schedule: ScheduledGame[];
    seed: number;
    // Games `from` up to, not including, `to`.
    from: number;
    to: number;
}

/** Plays a stretch of the season off the main thread where it can. */
export const playSeasonRun = (request: SeasonRunRequest): WorkerRun<GameScore[]> =>
    runInWorker(
        () => new Worker(new URL('./season.worker.ts', import.meta.url), { type: 'module' }),
        request,
        (r) => playSeasonGames(r.league, r.schedule, r.seed, r.from, r.to),
        'season',
    );
