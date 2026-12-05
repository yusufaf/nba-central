import { playSeries, type SeriesSummary } from './series';
import type { GameInput } from './types';
import { runInWorker, type WorkerRun } from './worker';

export const ODDS_GAMES = 1000;

export interface OddsRequest {
    input: Omit<GameInput, 'seed'>;
    games: number;
    seed: number;
}

export type OddsRun = WorkerRun<SeriesSummary>;

/** Plays `request`'s 1,000 games off the main thread where it can. */
export const playOdds = (request: OddsRequest): OddsRun =>
    runInWorker(
        () => new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' }),
        request,
        (r) => playSeries(r.input, r.games, r.seed),
        'odds',
    );
