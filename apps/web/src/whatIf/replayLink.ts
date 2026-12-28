import { parseSeed, parseVersion, single, type QueryValue } from '../sim/exhibition';
import { REPLAY_VERSION } from './replay';

export interface ReplayLink {
    playId: string;
    seed: number | null;
    version: number | null;
}

/** The replay a query names, or null without one. Whether the play can be replayed is the caller's check. */
export const parseReplayQuery = (query: Record<string, QueryValue>): ReplayLink | null => {
    const playId = single(query.replay);
    if (!playId) return null;
    return { playId, seed: parseSeed(single(query.seed)), version: parseVersion(single(query.v)) };
};

export const replayQuery = (playId: string, seed: number): { replay: string; seed: string; v: string } => ({
    replay: playId,
    seed: String(seed),
    v: String(REPLAY_VERSION),
});
