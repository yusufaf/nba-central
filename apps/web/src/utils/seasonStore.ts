import { ENGINE_VERSION } from '@/sim/engine';
import { SCHEDULE_VERSION, type ScheduledGame } from '@/sim/schedule';
import type { PlayoffGame } from '@/sim/playoffs';
import { matchesSchedule, type PlayedGame } from '@/sim/season';

// Played seasons, so a reload resumes one. Only the scores are kept: box
// scores regenerate from each game's seed when opened.

export const SEASON_DB = 'nba-central-sim';
export const SEASON_STORE = 'seasons';
export const MAX_STORED_SEASONS = 20;

export interface StoredSeason {
    // seasonKey() of the link.
    key: string;
    season: string;
    tokens: string[];
    name: string;
    seed: number;
    games: number;
    // The versions the games were played with: either changing means the
    // same seed now plays different games.
    engineVersion: number;
    scheduleVersion: number;
    played: PlayedGame[];
    // Whole rounds only. Absent from seasons saved before the playoffs: read as none.
    playoffs?: PlayoffGame[];
    updatedAt: number;
}

const isIndex = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

// A PlayoffGame has the same shape, its series index in place of the day.
const isPlayedGame = (value: unknown): value is PlayedGame & PlayoffGame =>
    Array.isArray(value) && value.length === 5 && value.every(isIndex) && value[1] !== value[2];

export const isStoredSeason = (value: unknown): value is StoredSeason => {
    if (typeof value !== 'object' || value === null) return false;
    const r = value as Record<string, unknown>;
    return (
        typeof r.key === 'string' &&
        typeof r.season === 'string' &&
        Array.isArray(r.tokens) &&
        r.tokens.every((t) => typeof t === 'string') &&
        typeof r.name === 'string' &&
        isIndex(r.seed) &&
        isIndex(r.games) &&
        isIndex(r.engineVersion) &&
        isIndex(r.scheduleVersion) &&
        Array.isArray(r.played) &&
        r.played.every(isPlayedGame) &&
        (r.playoffs === undefined || (Array.isArray(r.playoffs) && r.playoffs.every(isPlayedGame))) &&
        typeof r.updatedAt === 'number'
    );
};

const defaultFactory = (): IDBFactory | null => (typeof indexedDB === 'undefined' ? null : indexedDB);

const done = <T>(request: IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });

const connections = new WeakMap<IDBFactory, Promise<IDBDatabase>>();

const open = (factory: IDBFactory): Promise<IDBDatabase> => {
    const cached = connections.get(factory);
    if (cached) return cached;
    const request = factory.open(SEASON_DB, 1);
    request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(SEASON_STORE, { keyPath: 'key' });
        store.createIndex('updatedAt', 'updatedAt');
    };
    const connection = done(request).then((db) => {
        // Another tab upgrading, or the browser deleting the database, closes
        // this connection: the next call opens a new one.
        const forget = () => {
            if (connections.get(factory) === connection) connections.delete(factory);
        };
        db.onversionchange = () => {
            forget();
            db.close();
        };
        db.onclose = forget;
        return db;
    });
    connection.catch(() => {
        if (connections.get(factory) === connection) connections.delete(factory);
    });
    connections.set(factory, connection);
    return connection;
};

/** The stored season under `key`, or null. Never rejects. */
export const loadSeason = async (
    key: string,
    factory: IDBFactory | null = defaultFactory(),
): Promise<StoredSeason | null> => {
    if (!factory) return null;
    try {
        const db = await open(factory);
        const value: unknown = await done(db.transaction(SEASON_STORE).objectStore(SEASON_STORE).get(key));
        return isStoredSeason(value) ? value : null;
    } catch (error) {
        console.error('Loading the season failed:', error);
        return null;
    }
};

/** Stores `record`, keeping the newest MAX_STORED_SEASONS. Never rejects. */
export const saveSeason = async (
    record: StoredSeason,
    factory: IDBFactory | null = defaultFactory(),
): Promise<boolean> => {
    if (!factory) return false;
    try {
        const db = await open(factory);
        const tx = db.transaction(SEASON_STORE, 'readwrite');
        const complete = new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error ?? new Error('The season save was aborted'));
        });
        const store = tx.objectStore(SEASON_STORE);
        store.put(record);
        const count = store.count();
        count.onsuccess = () => {
            let extra = count.result - MAX_STORED_SEASONS;
            if (extra <= 0) return;
            const cursor = store.index('updatedAt').openCursor();
            cursor.onsuccess = () => {
                const c = cursor.result;
                if (!c || extra <= 0) return;
                c.delete();
                extra -= 1;
                c.continue();
            };
        };
        await complete;
        return true;
    } catch (error) {
        console.error('Saving the season failed:', error);
        return false;
    }
};

export type Resume =
    | { kind: 'fresh' }
    | { kind: 'resume'; played: PlayedGame[]; playoffs: PlayoffGame[] }
    | { kind: 'stale'; reason: 'engine' | 'schedule'; played: PlayedGame[]; playoffs: PlayoffGame[] };

/** What to do with a stored season on opening its link. */
export const resumeState = (record: StoredSeason | null, schedule: ScheduledGame[], teamCount: number): Resume => {
    if (!record) return { kind: 'fresh' };
    // The league changed under it: its team indices no longer name the same teams.
    const { played } = record;
    const playoffs = record.playoffs ?? [];
    if ([...played, ...playoffs].some(([, home, away]) => home >= teamCount || away >= teamCount)) {
        return { kind: 'fresh' };
    }
    if (record.engineVersion !== ENGINE_VERSION) return { kind: 'stale', reason: 'engine', played, playoffs };
    if (record.scheduleVersion !== SCHEDULE_VERSION || !matchesSchedule(played, schedule)) {
        return { kind: 'stale', reason: 'schedule', played, playoffs };
    }
    return { kind: 'resume', played, playoffs };
};
