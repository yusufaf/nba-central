import { describe, expect, it } from 'vitest';
import { MAX_SEED } from '@/sim/exhibition';
import { REPLAY_VERSION } from '@/whatIf/replay';
import { parseReplayQuery, replayQuery } from '@/whatIf/replayLink';

describe('replay links', () => {
    it('round trips', () => {
        const query = replayQuery('401909296743', 7);
        expect(query).toEqual({ replay: '401909296743', seed: '7', v: String(REPLAY_VERSION) });
        expect(parseReplayQuery(query)).toEqual({ playId: '401909296743', seed: 7, version: REPLAY_VERSION });
    });

    it('needs a play', () => {
        expect(parseReplayQuery({})).toBeNull();
        expect(parseReplayQuery({ replay: '', seed: '7', v: '1' })).toBeNull();
        expect(parseReplayQuery({ replay: null })).toBeNull();
    });

    it('drops a bad seed and keeps zero', () => {
        for (const seed of ['-1', 'abc', '1.5', String(MAX_SEED + 1)]) {
            expect(parseReplayQuery({ replay: 'a', seed })?.seed).toBeNull();
        }
        expect(parseReplayQuery({ replay: 'a', seed: '0' })?.seed).toBe(0);
    });

    it('drops a bad version', () => {
        expect(parseReplayQuery({ replay: 'a', seed: '7', v: 'x' })?.version).toBeNull();
        expect(parseReplayQuery({ replay: 'a', seed: '7' })?.version).toBeNull();
    });

    it('takes the first of a repeated value', () => {
        expect(parseReplayQuery({ replay: ['a', 'b'], seed: ['7', '8'] })).toMatchObject({ playId: 'a', seed: 7 });
    });
});
