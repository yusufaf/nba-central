// ESPN's public NBA endpoints for the what-if dev scripts, cached in the OS
// temp dir so reruns don't refetch. Nothing here ships in the app.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ESPNGameSummary } from '../../src/models/types';

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
export const CACHE_DIR = join(tmpdir(), 'nba-central-what-if');
const REQUEST_GAP_MS = 300;

export interface ScoreboardEvent {
    id: string;
    status: { type: { state: string } };
}

let lastRequest = 0;

const fetchJson = async (url: string): Promise<unknown> => {
    const wait = lastRequest + REQUEST_GAP_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequest = Date.now();
    const response = await fetch(url, { headers: { 'User-Agent': 'what-if-calibration/1.0' } });
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    return response.json();
};

// A cached file is used only if it parses and passes `valid`; anything else is
// fetched again. A fetched body is written only if it is also `final`.
const cached = async <T>(
    file: string,
    url: string,
    valid: (body: unknown) => body is T,
    final: (body: T) => boolean = () => true,
): Promise<T> => {
    const path = join(CACHE_DIR, file);
    try {
        const body: unknown = JSON.parse(readFileSync(path, 'utf8'));
        if (valid(body) && final(body)) return body;
    } catch {
        // missing or unreadable: fetch it
    }
    const body = await fetchJson(url);
    if (!valid(body)) throw new Error(`unexpected body for ${url}`);
    if (final(body)) {
        mkdirSync(CACHE_DIR, { recursive: true });
        writeFileSync(path, JSON.stringify(body));
    }
    return body;
};

const isSummary =
    (id: string) =>
    (body: unknown): body is ESPNGameSummary =>
        typeof body === 'object' && body !== null && (body as ESPNGameSummary).header?.id === id;

const isScoreboard = (body: unknown): body is { events: ScoreboardEvent[] } =>
    typeof body === 'object' && body !== null && Array.isArray((body as { events?: unknown }).events);

// A day fetched while games were still on is fetched again next time.
const allFinished = (body: { events: ScoreboardEvent[] }) =>
    body.events.every((event) => event.status?.type?.state === 'post');

export const isFinished = (summary: ESPNGameSummary) =>
    summary.header?.competitions?.[0]?.status?.type?.state === 'post';

// A game fetched before it finished is fetched again next time.
export const fetchSummary = (id: string): Promise<ESPNGameSummary> =>
    cached(`${id}.json`, `${BASE}/summary?event=${id}`, isSummary(id), isFinished);

/** date as YYYYMMDD */
export const fetchScoreboard = async (date: string): Promise<ScoreboardEvent[]> =>
    (await cached(`scoreboard-${date}.json`, `${BASE}/scoreboard?dates=${date}`, isScoreboard, allFinished)).events;
