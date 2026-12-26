import type { GameInput, SimPlayerProfile, SimProfile, SimProfilesResponse, SimSeasonSide, SimTeam } from './types';

// An exhibition game as a link: /sim/game?sim=<tokens>&opp=CHI-1996&seed=..&court=home&v=1&name=..
// or, with a real team-season on the user's side,
// /sim/game?team=CHI-1996&opp=GSW-2016&seed=..&court=home&v=1
// The link carries the inputs, not the result, so it replays the game; the
// profiles behind it can still move (weekly for current players).

export const CUSTOM_TOKEN = 'custom';
export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 15;
export const MAX_NAME_LENGTH = 40;
export const DEFAULT_TEAM_NAME = 'Your team';
export const CUSTOM_PLAYER_NAME = 'Custom player';

export type Court = 'home' | 'away' | 'neutral';
const COURTS: readonly Court[] = ['home', 'away', 'neutral'];

const ID_PATTERN = /^[a-z0-9.'-]+$/i;
export const TEAM_SEASON_PATTERN = /^[A-Z]{3}-\d{4}$/;
export const MAX_SEED = 2 ** 32 - 1;

export interface SimQuery {
    // Player ids or CUSTOM_TOKEN, in roster order: the first five start.
    // Empty when `team` is set.
    players: string[];
    // A team-season playing the user's side in its own season, instead of
    // `players`.
    team: string | null;
    // A team-season, e.g. "CHI-1996".
    opp: string;
    // null when the link has none yet: the page picks one and writes it back.
    seed: number | null;
    // Where the visitor's team plays.
    court: Court;
    // The engine version the link was made with, if it says.
    version: number | null;
    name: string;
}

export type QueryValue = string | null | (string | null)[] | undefined;

export const single = (value: QueryValue): string | null => {
    const first = Array.isArray(value) ? value[0] : value;
    return typeof first === 'string' ? first : null;
};

/** A link's roster tokens, or null unless there are 5 to 15 valid ones. */
export const parseTokens = (text: string | null): string[] | null => {
    const tokens = (text ?? '').split(',').map((t) => t.trim());
    if (tokens.length < MIN_PLAYERS || tokens.length > MAX_PLAYERS) return null;
    if (tokens.some((t) => t !== CUSTOM_TOKEN && !ID_PATTERN.test(t))) return null;
    return tokens;
};

export const parseSeed = (text: string | null): number | null => {
    const seed = text !== null && /^\d{1,10}$/.test(text) ? Number(text) : null;
    return seed !== null && seed <= MAX_SEED ? seed : null;
};

export const parseVersion = (text: string | null): number | null =>
    text && /^\d{1,4}$/.test(text) ? Number(text) : null;

export const cleanName = (text: string | null): string =>
    (text ?? '').trim().slice(0, MAX_NAME_LENGTH) || DEFAULT_TEAM_NAME;

/** The game a link asks for, or null when it doesn't name one. */
export const parseSimQuery = (query: Record<string, QueryValue>): SimQuery | null => {
    // A real team side names itself, so it ignores sim and name.
    const team = single(query.team);
    let players: string[] = [];
    if (team !== null) {
        if (!TEAM_SEASON_PATTERN.test(team)) return null;
    } else {
        const tokens = parseTokens(single(query.sim));
        if (tokens === null) return null;
        players = tokens;
    }
    const opp = single(query.opp) ?? '';
    if (!TEAM_SEASON_PATTERN.test(opp)) return null;

    const court = single(query.court) as Court | null;
    return {
        players,
        team,
        opp,
        seed: parseSeed(single(query.seed)),
        court: court && COURTS.includes(court) ? court : 'home',
        version: parseVersion(single(query.v)),
        name: team === null ? cleanName(single(query.name)) : DEFAULT_TEAM_NAME,
    };
};

/** The link's query for `game`, in a stable order. */
export const simQuery = (game: SimQuery & { seed: number }, version: number): Record<string, string> =>
    game.team !== null
        ? { team: game.team, opp: game.opp, seed: String(game.seed), court: game.court, v: String(version) }
        : {
              sim: game.players.join(','),
              opp: game.opp,
              seed: String(game.seed),
              court: game.court,
              v: String(version),
              ...(game.name === DEFAULT_TEAM_NAME ? {} : { name: game.name }),
          };

export const randomSeed = (): number => Math.floor(Math.random() * MAX_SEED);

/**
 * Each roster spot's id in the game: its place and token, so a player listed
 * twice, or two custom players, stay two box score rows.
 */
export const spotId = (index: number, token: string) => `${index}-${token}`;

/** A real team-season's side, each player in its roster spot. */
export const sideTeam = (side: SimSeasonSide, replacement: SimProfile): SimTeam => ({
    name: side.name,
    replacement,
    players: side.players.map((p, i) => ({
        name: p.name ?? p.id,
        profile: { ...p.profile, id: spotId(i, p.id) },
    })),
});

/** The visitor's players as a team named `name`. */
export const visitorTeam = (players: SimPlayerProfile[], replacement: SimProfile, name: string): SimTeam => ({
    name,
    replacement,
    players: players.map((p, i) => ({
        name: p.id === CUSTOM_TOKEN ? CUSTOM_PLAYER_NAME : (p.name ?? p.id),
        profile: { ...p.profile, id: spotId(i, p.id) },
    })),
});

export interface ExhibitionTeams {
    input: Omit<GameInput, 'seed'>;
    // Which side of the game is the visitor's.
    visitorSide: 'home' | 'away';
}

/**
 * The engine's input for the game a link asks for. A real team side hosts
 * its home games in its own season; every other game is in the opponent's.
 */
export const exhibitionInput = (response: SimProfilesResponse, game: SimQuery): ExhibitionTeams => {
    const real = response.team ?? null;
    const visitor = real
        ? sideTeam(real, response.replacement)
        : visitorTeam(response.players, response.replacement, game.name);
    const opponent = sideTeam(response.opponent, response.replacement);
    const visitorSide = game.court === 'away' ? 'away' : 'home';
    return {
        input: {
            home: visitorSide === 'home' ? visitor : opponent,
            away: visitorSide === 'home' ? opponent : visitor,
            env: real && game.court === 'home' ? real.env : response.env,
            neutral: game.court === 'neutral',
        },
        visitorSide,
    };
};
