import { replayGame, type ReplayResult, type ReplayState } from './replay';

export interface ReplayJob {
    edited: ReplayState;
    real: ReplayState;
    runs: number;
    seed: number;
}

export interface ReplayOutcome {
    edited: ReplayResult;
    real: ReplayResult;
}

/** Plays the rest of the game out from both states, with the same seed. */
export const playReplayJob = ({ edited, real, runs, seed }: ReplayJob): ReplayOutcome => ({
    edited: replayGame({ state: edited, runs, seed }),
    real: replayGame({ state: real, runs, seed }),
});
