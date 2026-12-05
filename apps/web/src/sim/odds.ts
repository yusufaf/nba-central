import { playSeries, type SeriesSummary } from './series';
import type { GameInput } from './types';

export const ODDS_GAMES = 1000;

export interface OddsRequest {
    input: Omit<GameInput, 'seed'>;
    games: number;
    seed: number;
}

export interface OddsRun {
    promise: Promise<SeriesSummary>;
    // Ends the worker; the promise then never settles.
    cancel: () => void;
}

/**
 * Plays `request` in a Web Worker, or on the main thread where workers aren't
 * available (tests, very old browsers). A worker per request: cancel a run
 * that a newer game replaces, or it keeps playing its 1,000 games.
 */
export const playOdds = (request: OddsRequest): OddsRun => {
    let worker: Worker;
    try {
        worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
    } catch {
        return { promise: Promise.resolve(playSeries(request.input, request.games, request.seed)), cancel: () => {} };
    }
    const promise = new Promise<SeriesSummary>((resolve, reject) => {
        worker.onmessage = (event: MessageEvent<SeriesSummary>) => {
            worker.terminate();
            resolve(event.data);
        };
        worker.onerror = (event) => {
            worker.terminate();
            reject(new Error(event.message || 'The odds worker failed'));
        };
        worker.postMessage(request);
    });
    return { promise, cancel: () => worker.terminate() };
};
