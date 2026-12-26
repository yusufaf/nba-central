// The game sim's inputs. sim/league-env.json (finished seasons,
// refresh-league-env) and sim/league-env-current.json (the current season so
// far, setPlayersData weekly) sit in the private static-data bucket, and the
// sim profiles endpoint reads them. Browsers only ever get numbers derived
// from them (one era's baseline rates and each player's indices against his
// own era), never the table.

import type { League } from "./team-seasons";

export type { League };

/**
 * One league season's per-team-game averages, from Basketball-Reference's
 * League Averages page. null means the league didn't record it that season.
 */
export interface LeagueSeasonAverages {
	league: League;
	// Season end year, e.g. 1996 for 1995-96.
	year: number;
	// Team minutes per game, 240 plus overtime.
	mp: number | null;
	fg: number;
	fga: number;
	fg3: number | null;
	fg3a: number | null;
	ft: number;
	fta: number;
	orb: number | null;
	drb: number | null;
	trb: number | null;
	ast: number | null;
	stl: number | null;
	blk: number | null;
	tov: number | null;
	pf: number | null;
	pts: number;
	// Possessions per 48 minutes.
	pace: number | null;
}

export interface LeagueEnvFile {
	version: 1;
	generatedAt: string;
	// Finished seasons only, newest first.
	seasons: LeagueSeasonAverages[];
}

/** sim/league-env-current.json: the current season's row so far, written weekly by setPlayersData. */
export interface CurrentLeagueEnvFile {
	version: 1;
	generatedAt: string;
	// League games played so far, each game counted once (the page's G column).
	games: number;
	season: LeagueSeasonAverages;
}

/**
 * The baseline rates of one league season, with every gap filled in. The
 * engine plays a game in this environment: a player's indices scale these.
 */
export interface SimEnv {
	league: League;
	year: number;
	// Possessions per team per 48 minutes.
	pace: number;
	// Team points per game, for calibration.
	ppg: number;
	// Team minutes per game (240 plus overtime) and field-goal attempts per
	// game, which with the rates below rebuild a league-average team-game.
	minutes: number;
	fga: number;
	fg2Pct: number;
	// null when the season had no 3-point line.
	fg3Pct: number | null;
	// Share of field-goal attempts that are threes; 0 without a line.
	fg3Share: number;
	ftPct: number;
	// Free-throw attempts per field-goal attempt.
	ftRate: number;
	// Turnovers per play, a play being a field-goal attempt, a trip to the
	// line (0.44 FTA) or a turnover; an offensive rebound starts a new play,
	// not a new possession.
	tovRate: number;
	// Share of rebounds that are offensive: the engine's chance that a miss
	// goes back to the shooting team.
	orbPct: number;
	// Rebounds credited per missed field goal (team rebounds and missed free
	// throws are why it isn't 1).
	rebPerMiss: number;
	// Assists per made field goal.
	astRate: number;
	// Steals per play.
	stlRate: number;
	// Blocks per 2-point attempt.
	blkRate: number;
	// Personal fouls per play.
	pfRate: number;
	// True for any value imputed from another season, not recorded in this one.
	imputed: boolean;
}

/**
 * One player-season as the sim sees it. Each index is 1 for that season's
 * league-average player, so a profile carries no era: the engine applies it
 * to the host season's SimEnv.
 */
export interface SimProfile {
	id: string;
	// The season it was built from (end year), or null for a replacement-level
	// stand-in.
	season: { league: League; year: number } | null;
	// Minutes a game, the cap on his court time.
	mpg: number;
	indices: Record<IndexStat, number>;
}

export type IndexStat =
	| "usage"
	| "fg2"
	| "fg3"
	| "fg3Share"
	| "ft"
	| "ftRate"
	| "tov"
	| "orb"
	| "drb"
	| "ast"
	| "stl"
	| "blk"
	| "pf"
	// Team defense: points his teams allowed per possession against the
	// league's, below 1 for a better defense.
	| "def"
	// Team offense: points his teams scored per possession against the
	// league's, above 1 for a better offense.
	| "off";

/**
 * How an index turns a host baseline into the player's rate.
 * - odds: a probability, scaled on the odds scale (log5), so it stays in 0-1.
 * - ratio: a rate, multiplied straight through.
 */
export type IndexKind = "odds" | "ratio";

/** One team-season's record and ratings, from its league season page. */
export interface TeamSeasonRatings {
	// Basketball-Reference team code for that season.
	code: string;
	// null where the season page leaves the record blank (a team that folded
	// partway through, such as the 1954-55 Baltimore Bullets).
	wins: number | null;
	losses: number | null;
	// Points scored and allowed per 100 possessions; null where the season
	// page has none.
	ortg: number | null;
	drtg: number | null;
}

export interface TeamRatingsSeason {
	league: League;
	year: number;
	teams: TeamSeasonRatings[];
}

/**
 * sim/team-ratings.json in the private static-data bucket, written by
 * refresh-team-ratings. Box scores say little about defense (and less than
 * they could about offense), so each player also carries his teams' ratings.
 */
export interface TeamRatingsFile {
	version: 1;
	generatedAt: string;
	// Finished seasons only, newest first.
	seasons: TeamRatingsSeason[];
	// "id:year" to [off, def]: his teams' ratings that season against the
	// league's (1 = average), over every team-season roster he's on.
	players: Record<string, [number, number]>;
}

/** A player in a sim profiles response. */
export interface SimPlayerProfile {
	// The token asked for (a BBRef id or "custom") for the visitor's players;
	// a BBRef id for the opponent's.
	id: string;
	// players.json's name, or null for "custom" and ids it doesn't know.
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
	// Roster order, alternates already swapped in.
	players: SimPlayerProfile[];
	// Roster spots with no career in the snapshot even after alternates,
	// which play at replacement level.
	missing: number;
}

/** GET /api/data/get-sim-profiles: both sides of an exhibition game. */
export interface SimProfilesResponse {
	version: 1;
	// The opponent's season environment. For the current season, this
	// season's averages so far once they have CURRENT_ENV_MIN_GAMES league
	// games, before that the league's latest finished one. It hosts every game
	// but a real team side's home game.
	env: SimEnv;
	replacement: SimProfile;
	// The visitor's, in the order asked for; empty when `team` is set.
	players: SimPlayerProfile[];
	opponent: SimSeasonSide;
	// The user's side as a real team-season, when asked for with team=
	// instead of players=. Its env hosts the game when it plays at home.
	team?: SimSeasonSide & { env: SimEnv };
}

/**
 * GET /api/data/get-sim-profiles?season=CHI-1996&players=..: a whole season,
 * with the user's team in CHI's place.
 */
export interface SimSeasonProfilesResponse {
	version: 1;
	// The season's environment. For the current season, this season's
	// averages so far once they have CURRENT_ENV_MIN_GAMES league games, before
	// that the league's latest finished one. It hosts every game.
	env: SimEnv;
	replacement: SimProfile;
	// The visitor's players at their peaks, in the order asked for.
	players: SimPlayerProfile[];
	// The team-season the user's team replaces; its players don't play.
	replaced: { code: string; name: string; league: League; year: number; label: string };
	// Every other team in the season file, in file order.
	teams: SimSeasonSide[];
}
