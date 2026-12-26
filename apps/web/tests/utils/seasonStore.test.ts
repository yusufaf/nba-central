import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ENGINE_VERSION } from '@/sim/engine';
import { SCHEDULE_VERSION, scheduleSeason } from '@/sim/schedule';
import type { PlayoffGame } from '@/sim/playoffs';
import type { PlayedGame } from '@/sim/season';
import {
    loadSeason,
    MAX_STORED_SEASONS,
    resumeState,
    saveSeason,
    SEASON_DB,
    SEASON_STORE,
    type StoredSeason,
} from '@/utils/seasonStore';

const schedule = scheduleSeason(6, 20, 9);
const played: PlayedGame[] = schedule.slice(0, 4).map(({ day, home, away }, i) => [day, home, away, 100 + i, 95]);
const playoffs: PlayoffGame[] = [
    [0, 2, 5, 101, 99],
    [0, 5, 2, 98, 104],
];

const record = (overrides: Partial<StoredSeason> = {}): StoredSeason => ({
    key: 'CHI-1996|a,b,c,d,e|9|20',
    season: 'CHI-1996',
    tokens: ['a', 'b', 'c', 'd', 'e'],
    name: 'Your team',
    seed: 9,
    games: 20,
    engineVersion: ENGINE_VERSION,
    scheduleVersion: SCHEDULE_VERSION,
    played,
    updatedAt: 1,
    ...overrides,
});

// Writes `value` past saveSeason's types, as a corrupted or foreign record would be.
const putRaw = async (factory: IDBFactory, value: unknown) => {
    await saveSeason(record({ key: 'seed' }), factory);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = factory.open(SEASON_DB, 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SEASON_STORE, 'readwrite');
        tx.objectStore(SEASON_STORE).put(value);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
    db.close();
};

let factory: IDBFactory;
beforeEach(() => {
    factory = new IDBFactory();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    vi.restoreAllMocks();
});

describe('loadSeason and saveSeason', () => {
    it('round-trip a season', async () => {
        expect(await saveSeason(record(), factory)).toBe(true);
        expect(await loadSeason(record().key, factory)).toEqual(record());
    });

    it('round-trip a season with its playoff games', async () => {
        await saveSeason(record({ playoffs }), factory);
        expect((await loadSeason(record().key, factory))!.playoffs).toEqual(playoffs);
    });

    it('load a season saved before the playoffs, with no playoffs field', async () => {
        await putRaw(factory, record());
        const loaded = await loadSeason(record().key, factory);
        expect(loaded).not.toBeNull();
        expect(loaded).not.toHaveProperty('playoffs');
        expect(resumeState(loaded, schedule, 6)).toEqual({ kind: 'resume', played, playoffs: [] });
    });

    it('find nothing under an unknown key', async () => {
        await saveSeason(record(), factory);
        expect(await loadSeason('nope', factory)).toBeNull();
    });

    it('overwrite a season saved again', async () => {
        await saveSeason(record(), factory);
        await saveSeason(record({ played: played.slice(0, 1), updatedAt: 2 }), factory);
        expect((await loadSeason(record().key, factory))!.played).toEqual(played.slice(0, 1));
    });

    it('do nothing without IndexedDB', async () => {
        expect(await loadSeason(record().key, null)).toBeNull();
        expect(await saveSeason(record(), null)).toBe(false);
    });

    it.each([
        ['a negative team', [0, -1, 2, 100, 90]],
        ['a fractional score', [0, 1, 2, 100.5, 90]],
        ['four fields', [0, 1, 2, 100]],
        ['a team playing itself', [0, 1, 1, 100, 90]],
    ])('ignore a stored season with %s', async (_, game) => {
        await putRaw(factory, { ...record(), played: [game] });
        expect(await loadSeason(record().key, factory)).toBeNull();
        await putRaw(factory, { ...record(), playoffs: [game] });
        expect(await loadSeason(record().key, factory)).toBeNull();
    });

    it('ignore a stored season whose playoffs are not a list', async () => {
        await putRaw(factory, { ...record(), playoffs: 'none' });
        expect(await loadSeason(record().key, factory)).toBeNull();
    });

    it('reopen after the database is deleted under them', async () => {
        await saveSeason(record(), factory);
        await new Promise<void>((resolve, reject) => {
            const request = factory.deleteDatabase(SEASON_DB);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(new Error('blocked by an open connection'));
        });
        expect(await loadSeason(record().key, factory)).toBeNull();
        expect(await saveSeason(record(), factory)).toBe(true);
        expect(await loadSeason(record().key, factory)).toEqual(record());
    });

    it(`keep only the newest ${MAX_STORED_SEASONS}`, async () => {
        for (let i = 0; i <= MAX_STORED_SEASONS; i += 1) {
            await saveSeason(record({ key: `k${i}`, updatedAt: 100 + i }), factory);
        }
        expect(await loadSeason('k0', factory)).toBeNull();
        expect(await loadSeason('k1', factory)).not.toBeNull();
        expect(await loadSeason(`k${MAX_STORED_SEASONS}`, factory)).not.toBeNull();
    });
});

describe('resumeState', () => {
    it('starts fresh with nothing stored', () => {
        expect(resumeState(null, schedule, 6)).toEqual({ kind: 'fresh' });
    });

    it('resumes a season played on this engine and schedule', () => {
        expect(resumeState(record(), schedule, 6)).toEqual({ kind: 'resume', played, playoffs: [] });
        expect(resumeState(record({ playoffs }), schedule, 6)).toEqual({ kind: 'resume', played, playoffs });
    });

    it('keeps a season from another engine read-only', () => {
        expect(resumeState(record({ engineVersion: ENGINE_VERSION + 1, playoffs }), schedule, 6)).toEqual({
            kind: 'stale',
            reason: 'engine',
            played,
            playoffs,
        });
    });

    it('keeps a season from another schedule read-only', () => {
        expect(resumeState(record({ scheduleVersion: SCHEDULE_VERSION + 1 }), schedule, 6)).toMatchObject({
            kind: 'stale',
            reason: 'schedule',
        });
        const swapped: PlayedGame[] = played.map(([d, h, a, hs, as]) => [d, a, h, hs, as]);
        expect(resumeState(record({ played: swapped }), schedule, 6)).toMatchObject({ kind: 'stale', reason: 'schedule' });
    });

    it('blames the engine when both changed', () => {
        expect(
            resumeState(record({ engineVersion: ENGINE_VERSION + 1, scheduleVersion: SCHEDULE_VERSION + 1 }), schedule, 6),
        ).toMatchObject({ reason: 'engine' });
    });

    it('starts fresh when the league no longer has its teams', () => {
        expect(resumeState(record(), schedule, 3)).toEqual({ kind: 'fresh' });
        const outside: PlayoffGame[] = [[0, 1, 6, 100, 90]];
        expect(resumeState(record({ playoffs: outside }), schedule, 6)).toEqual({ kind: 'fresh' });
    });
});
