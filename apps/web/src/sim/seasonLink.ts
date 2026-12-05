import {
    DEFAULT_TEAM_NAME,
    TEAM_SEASON_PATTERN,
    cleanName,
    parseSeed,
    parseTokens,
    parseVersion,
    single,
    type QueryValue,
} from './exhibition';
import { DEFAULT_SEASON_LENGTH, SEASON_LENGTHS } from './schedule';

// A season as a link: /sim/season?season=CHI-1996&sim=<tokens>&seed=..&games=82&v=1&name=..[&days=34][&rounds=3]
// Like /sim/game it carries the inputs, so it replays the season. `days` and
// `rounds` carry the sharer's progress: the page plays that far, then drops them.

export interface SeasonLink {
    // The team-season the user's team replaces, e.g. "CHI-1996".
    season: string;
    // Player ids or CUSTOM_TOKEN, in roster order.
    players: string[];
    // null when the link has none yet: the page picks one and writes it back.
    seed: number | null;
    // Games per team, one of SEASON_LENGTHS.
    games: number;
    // The engine version the link was made with, if it says.
    version: number | null;
    name: string;
    // Days to play on opening the link.
    days: number | null;
    // Playoff rounds to play on opening the link, after the regular season.
    rounds: number | null;
}

/** The season a link asks for, or null when it doesn't name one. */
export const parseSeasonQuery = (query: Record<string, QueryValue>): SeasonLink | null => {
    const season = single(query.season) ?? '';
    if (!TEAM_SEASON_PATTERN.test(season)) return null;
    const players = parseTokens(single(query.sim));
    if (players === null) return null;
    const games = Number(single(query.games));
    const daysText = single(query.days);
    const days = daysText !== null && /^\d{1,4}$/.test(daysText) ? Number(daysText) : 0;
    const roundsText = single(query.rounds);
    const rounds = roundsText !== null && /^\d{1,2}$/.test(roundsText) ? Number(roundsText) : 0;
    return {
        season,
        players,
        seed: parseSeed(single(query.seed)),
        games: (SEASON_LENGTHS as readonly number[]).includes(games) ? games : DEFAULT_SEASON_LENGTH,
        version: parseVersion(single(query.v)),
        name: cleanName(single(query.name)),
        days: days >= 1 ? days : null,
        rounds: rounds >= 1 ? rounds : null,
    };
};

/** The link's query for `link`, in a stable order. */
export const seasonQuery = (
    link: SeasonLink & { seed: number },
    version: number,
    days: number | null = null,
    rounds: number | null = null,
): Record<string, string> => ({
    season: link.season,
    sim: link.players.join(','),
    seed: String(link.seed),
    games: String(link.games),
    v: String(version),
    ...(link.name === DEFAULT_TEAM_NAME ? {} : { name: link.name }),
    ...(days === null ? {} : { days: String(days) }),
    ...(rounds === null ? {} : { rounds: String(rounds) }),
});

/**
 * Where a season is stored: what decides its games. A new name, engine
 * version, day or round count finds the same season.
 */
export const seasonKey = (link: Pick<SeasonLink, 'season' | 'players' | 'games'> & { seed: number }): string =>
    `${link.season}|${link.players.join(',')}|${link.seed}|${link.games}`;
