// The game sim. Everything under src/sim uses relative imports only, so
// apps/cdk's calibration script can import the same engine the browser runs.
//
// SimEnv and SimProfile mirror apps/cdk/models/sim.ts, the shape the sim
// profiles endpoint returns. Change the two together.

export type League = 'NBA' | 'BAA' | 'ABA';

export type IndexStat =
    | 'usage'
    | 'fg2'
    | 'fg3'
    | 'fg3Share'
    | 'ft'
    | 'ftRate'
    | 'tov'
    | 'orb'
    | 'drb'
    | 'ast'
    | 'stl'
    | 'blk'
    | 'pf'
    | 'def'
    | 'off';

/** One league season's baseline rates: the host era a game is played in. */
export interface SimEnv {
    league: League;
    year: number;
    // Possessions per team per 48 minutes.
    pace: number;
    ppg: number;
    minutes: number;
    fga: number;
    fg2Pct: number;
    // null when the season had no 3-point line.
    fg3Pct: number | null;
    fg3Share: number;
    ftPct: number;
    // Free-throw attempts per field-goal attempt.
    ftRate: number;
    // Turnovers per play (a shot, a trip to the line or a turnover).
    tovRate: number;
    // Share of rebounds that are offensive.
    orbPct: number;
    // Rebounds credited per missed field goal.
    rebPerMiss: number;
    // Assists per made field goal.
    astRate: number;
    // Steals per play.
    stlRate: number;
    // Blocks per 2-point attempt.
    blkRate: number;
    // Personal fouls per play.
    pfRate: number;
    imputed: boolean;
}

/** A player-season as indices against his own league-season (1 = average). */
export interface SimProfile {
    id: string;
    season: { league: League; year: number } | null;
    mpg: number;
    indices: Record<IndexStat, number>;
}

export interface SimPlayer {
    profile: SimProfile;
    name: string;
}

export interface SimTeam {
    name: string;
    // Roster order: the first five start, and when 240 minutes run out the
    // players earlier in the list keep theirs.
    players: SimPlayer[];
    // Fills the minutes nobody on the roster can play.
    replacement: SimProfile;
}

export interface GameInput {
    home: SimTeam;
    away: SimTeam;
    // The host season: every player's indices are applied to it.
    env: SimEnv;
    seed: number;
    neutral?: boolean;
}

export interface BoxLine {
    min: number;
    pts: number;
    fgm: number;
    fga: number;
    fg3m: number;
    fg3a: number;
    ftm: number;
    fta: number;
    orb: number;
    drb: number;
    ast: number;
    stl: number;
    blk: number;
    tov: number;
    pf: number;
}

export interface PlayerResult extends BoxLine {
    id: string;
    name: string;
    starter: boolean;
    // True for a replacement-level filler, not a player on the roster.
    filler: boolean;
}

export interface TeamResult {
    name: string;
    score: number;
    // Points per period, overtimes included.
    periods: number[];
    players: PlayerResult[];
    totals: BoxLine;
    possessions: number;
}

export interface GameResult {
    engineVersion: number;
    seed: number;
    home: TeamResult;
    away: TeamResult;
    overtimes: number;
}

/** A player in the sim profiles endpoint's answer. */
export interface SimPlayerProfile {
    // The visitor's token (a player id or "custom"), or the opponent's player id.
    id: string;
    name: string | null;
    profile: SimProfile;
}

/** A real team-season's side of an exhibition game, in its own season. */
export interface SimSeasonSide {
    code: string;
    name: string;
    league: League;
    year: number;
    label: string;
    players: SimPlayerProfile[];
    // Roster spots the stats snapshot couldn't fill.
    missing: number;
}

/** GET /api/data/get-sim-profiles, mirroring apps/cdk/models/sim.ts. */
export interface SimProfilesResponse {
    version: 1;
    // The opponent's season (current season: its own averages so far once
    // they have enough games, else the league's latest finished one): the
    // host, except for a real team side at home.
    env: SimEnv;
    replacement: SimProfile;
    // The visitor's; empty when `team` is set.
    players: SimPlayerProfile[];
    opponent: SimSeasonSide;
    // The user's side as a real team-season, with its own season's env.
    team?: SimSeasonSide & { env: SimEnv };
}

/**
 * GET /api/data/get-sim-profiles?season=CHI-1996&players=..: a whole season,
 * with the user's team in CHI's place. Mirrors apps/cdk/models/sim.ts.
 */
export interface SimSeasonProfilesResponse {
    version: 1;
    // The season's env (current season: its own averages so far once they
    // have enough games, else the league's latest finished one). It hosts every game.
    env: SimEnv;
    replacement: SimProfile;
    // The visitor's players at their peaks, in the order asked for.
    players: SimPlayerProfile[];
    // The team-season the user's team replaces; its players don't play.
    replaced: { code: string; name: string; league: League; year: number; label: string };
    // Every other team in the season file, in file order.
    teams: SimSeasonSide[];
}
