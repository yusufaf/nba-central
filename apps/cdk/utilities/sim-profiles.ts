/**
 * Turns players' career lines into the game sim's profiles. Each season is
 * measured against its own league's averages (an index of 1 is that season's
 * league-average player), so the engine can replay any player in any era.
 *
 * Pure: the sim profiles endpoint and the local calibrate-sim script call it
 * with data they loaded themselves.
 */
import type { SeasonStats } from "./player-stats";
import type {
	CurrentLeagueEnvFile,
	IndexKind,
	IndexStat,
	League,
	LeagueEnvFile,
	LeagueSeasonAverages,
	SimEnv,
	SimProfile,
	TeamRatingsFile,
} from "../models/sim";

/** Finished seasons' league averages in the static-data bucket (refresh-league-env). */
export const LEAGUE_ENV_KEY = "sim/league-env.json";
/** The current season's league averages so far in the static-data bucket (setPlayersData). */
export const CURRENT_LEAGUE_ENV_KEY = "sim/league-env-current.json";

/** Player stats that a league's box scores don't carry in every season. */
export type TrackedStat = "min" | "fg3" | "trb" | "orbDrb" | "stl" | "blk" | "tov";

/**
 * The first season (end year) each player stat exists in a league's box
 * scores. Before it, the stats snapshot stores the stat as 0, which is not a
 * real 0: the profile imputes it instead. Player availability, not league
 * averages: the NBA page shows league turnovers from 1968-69, but players
 * aren't credited with them until later.
 */
export const PLAYER_STAT_FIRST_SEASON: Record<League, Record<TrackedStat, number>> = {
	// No minutes, rebounds, steals, blocks, turnovers or threes in any BAA season.
	BAA: { min: Infinity, fg3: Infinity, trb: Infinity, orbDrb: Infinity, stl: Infinity, blk: Infinity, tov: Infinity },
	// Rebounds from 1950-51, minutes 1951-52, the split, steals and blocks
	// 1973-74, turnovers 1977-78, the line 1979-80.
	NBA: { min: 1952, fg3: 1980, trb: 1951, orbDrb: 1974, stl: 1974, blk: 1974, tov: 1978 },
	// Player pages carry the split and turnovers from the first season (the
	// league page leaves 1967-68's ORB blank). Steals and blocks start in
	// 1973-74: 1972-73 has them for only some players, so a blank there would
	// read as a real 0.
	ABA: { min: 1968, fg3: 1968, trb: 1968, orbDrb: 1968, stl: 1974, blk: 1974, tov: 1968 },
};

/**
 * How each index turns into the player's rate against a baseline, in both
 * directions: building it here and applying it in the engine.
 */
export const INDEX_KIND: Record<IndexStat, IndexKind> = {
	// Probabilities, kept inside 0-1 in any era.
	fg2: "odds",
	fg3: "odds",
	ft: "odds",
	tov: "odds",
	// A share of shots too: a 1990s gunner at twice his league's rate lands
	// near 0.65 in today's game, not at an impossible 0.83.
	fg3Share: "odds",
	// Rates with no ceiling: a foul-drawing big can top one FTA per FGA, and
	// the rest are per minute.
	ftRate: "ratio",
	usage: "ratio",
	orb: "ratio",
	drb: "ratio",
	ast: "ratio",
	stl: "ratio",
	blk: "ratio",
	pf: "ratio",
	def: "ratio",
	off: "ratio",
};

export const isTracked = (league: League, year: number, stat: TrackedStat): boolean =>
	year >= PLAYER_STAT_FIRST_SEASON[league][stat];

const odds = (p: number) => p / (1 - p);
const fromOdds = (o: number) => o / (1 + o);

/** A player's rate as an index against the league's `base` rate. */
export const toIndex = (kind: IndexKind, value: number, base: number): number =>
	kind === "odds" ? odds(value) / odds(base) : value / base;

/** The rate an index gives against another season's `base` rate. */
export const applyIndex = (kind: IndexKind, index: number, base: number): number =>
	kind === "odds" ? fromOdds(index * odds(base)) : index * base;

// Possessions used: a field-goal attempt, a trip to the line (0.44 FTA) or a
// turnover.
const FT_TRIP = 0.44;

export const envKey = (league: League, year: number) => `${league}-${year}`;

type RateSource = (row: LeagueSeasonAverages) => number | null;

// The BAA is the NBA's first three seasons; the ABA was its own league.
const lineage = (league: League) => (league === "ABA" ? "ABA" : "NBA");

/**
 * The value `pick` gives for the nearest season that recorded it: the same
 * league first, then the same lineage, then any league, by distance in years
 * (earlier wins a tie).
 */
const nearest = (
	rows: LeagueSeasonAverages[],
	row: LeagueSeasonAverages,
	pick: RateSource,
): number => {
	const candidates = rows
		.map((r) => ({ r, value: pick(r) }))
		.filter((c): c is { r: LeagueSeasonAverages; value: number } => c.value !== null)
		.sort(
			(a, b) =>
				Number(a.r.league !== row.league) - Number(b.r.league !== row.league) ||
				Number(lineage(a.r.league) !== lineage(row.league)) - Number(lineage(b.r.league) !== lineage(row.league)) ||
				Math.abs(a.r.year - row.year) - Math.abs(b.r.year - row.year) ||
				a.r.year - b.r.year,
		);
	if (!candidates.length) throw new Error("No season records this rate");
	return candidates[0].value;
};

const uses = (row: LeagueSeasonAverages, tov: number) => row.fga + FT_TRIP * row.fta + tov;

const rebounds = (r: LeagueSeasonAverages) => r.trb ?? (r.orb !== null && r.drb !== null ? r.orb + r.drb : null);

const RATES: Record<
	"tovRate" | "orbPct" | "rebPerMiss" | "stlRate" | "blkRate" | "astRate" | "pfRate",
	RateSource
> = {
	tovRate: (r) => (r.tov === null ? null : r.tov / uses(r, r.tov)),
	orbPct: (r) => (r.orb === null || r.drb === null ? null : r.orb / (r.orb + r.drb)),
	rebPerMiss: (r) => {
		const reb = rebounds(r);
		return reb === null ? null : reb / (r.fga - r.fg);
	},
	stlRate: (r) => (r.stl === null || r.tov === null ? null : r.stl / uses(r, r.tov)),
	blkRate: (r) => (r.blk === null ? null : r.blk / (r.fga - (r.fg3a ?? 0))),
	astRate: (r) => (r.ast === null ? null : r.ast / r.fg),
	pfRate: (r) => (r.pf === null || r.tov === null ? null : r.pf / uses(r, r.tov)),
};

// Possessions per game: plays used less offensive rebounds, each of which
// continues a possession rather than starting one.
const possessions = (row: LeagueSeasonAverages, tovRate: number, orb: number) =>
	(row.fga + FT_TRIP * row.fta) / (1 - tovRate) - orb;

const teamMinutes = (row: LeagueSeasonAverages) => row.mp ?? 240;

const PROBABILITIES = ["fg2Pct", "ftPct", "tovRate", "orbPct", "fg3Share"] as const;
const POSITIVE_RATES = ["pace", "minutes", "fga", "ftRate", "rebPerMiss", "astRate", "stlRate", "blkRate", "pfRate"] as const;

// An odds index of NaN or Infinity would reach every profile of that season,
// so a baseline outside its range stops the build instead.
const assertUsableEnv = (env: SimEnv) => {
	const id = envKey(env.league, env.year);
	const probabilities: number[] = PROBABILITIES.map((field) => env[field]);
	if (env.fg3Pct !== null) probabilities.push(env.fg3Pct);
	if (probabilities.some((p) => !(p >= 0 && p < 1)) || env.fg2Pct <= 0 || env.ftPct <= 0) {
		throw new Error(`${id} has a probability outside 0-1`);
	}
	if (POSITIVE_RATES.some((field) => !(env[field] > 0 && Number.isFinite(env[field])))) {
		throw new Error(`${id} has a rate that isn't a positive number`);
	}
};

/**
 * Every season's SimEnv. A rate a season didn't record comes from the nearest
 * season that did, and so does pace: estimated from possessions, scaled by
 * the median ratio of Basketball-Reference's pace to that estimate over the
 * seasons that have both.
 *
 * `current`, the current season's row so far, gets an env too, measured
 * against the finished seasons only, so every finished env stays the same
 * from week to week.
 */
export const buildSimEnvs = (file: LeagueEnvFile, current: LeagueSeasonAverages | null = null): Map<string, SimEnv> => {
	const rows = file.seasons;
	const estimatedPace = (row: LeagueSeasonAverages, tovRate: number, orb: number) =>
		(possessions(row, tovRate, orb) * 48) / (teamMinutes(row) / 5);
	const ratios = rows
		.filter((r) => r.pace !== null && r.tov !== null && r.orb !== null)
		.map((r) => r.pace! / estimatedPace(r, RATES.tovRate(r)!, r.orb!))
		.sort((a, b) => a - b);
	const paceFactor = ratios.length ? ratios[Math.floor(ratios.length / 2)] : 1;

	const envs = new Map<string, SimEnv>();
	for (const row of current ? [...rows, current] : rows) {
		let imputed = false;
		const rate = (name: keyof typeof RATES) => {
			const own = RATES[name](row);
			if (own !== null) return own;
			imputed = true;
			return nearest(rows, row, RATES[name]);
		};
		const tovRate = rate("tovRate");
		// Steals and fouls are per play. A season that recorded them but not
		// turnovers keeps its own, over plays rebuilt from the imputed tovRate.
		const plays = (row.fga + FT_TRIP * row.fta) / (1 - tovRate);
		const perPlay = (count: number | null, name: "stlRate" | "pfRate") => {
			if (count !== null) return count / plays;
			imputed = true;
			return nearest(rows, row, RATES[name]);
		};
		const orbPct = rate("orbPct");
		const rebPerMiss = rate("rebPerMiss");
		const fg3a = row.fg3a ?? 0;
		const fg3 = row.fg3 ?? 0;
		let pace = row.pace;
		if (pace === null) {
			imputed = true;
			const orb = row.orb ?? orbPct * rebPerMiss * (row.fga - row.fg);
			pace = estimatedPace(row, tovRate, orb) * paceFactor;
		}
		const env: SimEnv = {
			league: row.league,
			year: row.year,
			pace,
			ppg: row.pts,
			minutes: teamMinutes(row),
			fga: row.fga,
			fg2Pct: (row.fg - fg3) / (row.fga - fg3a),
			fg3Pct: row.fg3a ? fg3 / fg3a : null,
			fg3Share: fg3a / row.fga,
			ftPct: row.ft / row.fta,
			ftRate: row.fta / row.fga,
			tovRate,
			orbPct,
			rebPerMiss,
			astRate: rate("astRate"),
			stlRate: perPlay(row.stl, "stlRate"),
			blkRate: rate("blkRate"),
			pfRate: perPlay(row.pf, "pfRate"),
			imputed,
		};
		assertUsableEnv(env);
		envs.set(envKey(row.league, row.year), env);
	}
	return envs;
};

/** One team-game's counts in an environment, imputed gaps included. */
export const teamGame = (env: SimEnv) => {
	const fga = env.fga;
	const fta = env.ftRate * fga;
	const fg3a = env.fg3Share * fga;
	const fg2a = fga - fg3a;
	const fg = env.fg2Pct * fg2a + (env.fg3Pct ?? 0) * fg3a;
	const plays = (fga + FT_TRIP * fta) / (1 - env.tovRate);
	const reb = env.rebPerMiss * (fga - fg);
	return {
		fga,
		fta,
		fg3a,
		fg2a,
		fg,
		plays,
		tov: env.tovRate * plays,
		orb: env.orbPct * reb,
		drb: (1 - env.orbPct) * reb,
		ast: env.astRate * fg,
		stl: env.stlRate * plays,
		blk: env.blkRate * fg2a,
		pf: env.pfRate * plays,
	};
};

/** One career row with the league and end year it belongs to. */
export interface CareerSeason {
	league: League;
	// End year, e.g. 1996 for the snapshot's `season: 1995`.
	year: number;
	stats: SeasonStats;
}

/**
 * The snapshot's rows with their league and end year. `abaSeasons` holds
 * "id:endYear" for every ABA team-season roster spot; the snapshot itself
 * doesn't say which league a season was in. A 1968-76 row with threes is ABA
 * too, since the NBA had no line yet, which catches a deep-bench ABA player
 * missing from those rosters. One with no threes reads as NBA, which only
 * shifts his baseline slightly.
 */
export const careerSeasons = (
	id: string,
	stats: SeasonStats[],
	abaSeasons: ReadonlySet<string>,
): CareerSeason[] =>
	stats.map((row) => {
		const year = row.season + 1;
		const abaEraThrees = year >= 1968 && year <= 1976 && row.fg3a > 0;
		const league: League =
			year <= 1949 ? "BAA" : abaSeasons.has(`${id}:${year}`) || abaEraThrees ? "ABA" : "NBA";
		return { league, year, stats: row };
	});

type Coarse = "G" | "F" | "C";
const coarsePosition = (position: string | null): Coarse | null => {
	const first = position?.trim().toUpperCase()[0];
	return first === "G" || first === "F" || first === "C" ? first : null;
};

// Rough priors for a stat a season didn't record, by players.json's coarse
// position; unknown positions read as average. Calibration tunes them.
const POSITION_PRIOR: Record<Coarse, Partial<Record<IndexStat, number>>> = {
	G: { orb: 0.55, drb: 0.7, stl: 1.25, blk: 0.4, fg3Share: 1.4 },
	F: { orb: 1.1, drb: 1.1, stl: 0.95, blk: 1.0, fg3Share: 0.8 },
	C: { orb: 1.7, drb: 1.5, stl: 0.7, blk: 2.2, fg3Share: 0.2 },
};
const prior = (stat: IndexStat, position: Coarse | null) =>
	(position && POSITION_PRIOR[position][stat]) ?? 1;

// Pseudo-counts that pull a small sample toward league average: attempts for
// percentages and shares, minutes for per-minute rates.
const SHRINK = { fg2: 150, fg3: 100, ft: 60, fg3Share: 100, ftRate: 150, tov: 150, perMinute: 250 };

/**
 * Minutes a game for a season with no minutes column: 20 plus 100 per share
 * of the team's shots, between 12 and 42. A rough prior; nothing before
 * 1951-52 has minutes to check it against.
 */
export const estimateMinutes = (stats: SeasonStats, env: SimEnv): number => {
	const game = teamGame(env);
	const share = (stats.fga + FT_TRIP * stats.fta) / (game.fga + FT_TRIP * game.fta);
	return Math.min(42, Math.max(12, 20 + 100 * share));
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A player's teams' ratings against the league's, 1 = average. */
export interface TeamRatings {
	off: number;
	def: number;
}

/** Looks a player-season up in sim/team-ratings.json. */
export const teamRatingsResolver =
	(file: TeamRatingsFile) =>
	(id: string, year: number): TeamRatings | null => {
		const entry = file.players[`${id}:${year}`];
		return entry ? { off: entry[0], def: entry[1] } : null;
	};

/**
 * The profile of one career season in its own environment, or null for a
 * season with no games or minutes.
 */
export const profileFromSeason = (
	id: string,
	season: CareerSeason,
	env: SimEnv,
	position: string | null,
	team: TeamRatings | null = null,
): SimProfile | null => {
	const { league, year, stats: s } = season;
	const pos = coarsePosition(position);
	const g = s.games_played;
	const mpg = isTracked(league, year, "min") ? s.min : estimateMinutes(s, env);
	if (!(g > 0) || !(mpg > 0)) return null;

	const lg = teamGame(env);
	const lgPerMinute = (count: number) => count / env.minutes;
	const index = (stat: IndexStat, value: number, base: number) => toIndex(INDEX_KIND[stat], value, base);
	// A rate over `n` season attempts, pulled toward `base` by `k` pseudo-attempts.
	const shrunk = (made: number, n: number, base: number, k: number) => (made + k * base) / (n + k);

	const lgTovPerPlay = env.tovRate;
	const tov = isTracked(league, year, "tov") ? s.turnover : (lgTovPerPlay / (1 - lgTovPerPlay)) * (s.fga + FT_TRIP * s.fta);
	const plays = s.fga + FT_TRIP * s.fta + tov;

	const hasThree = isTracked(league, year, "fg3");
	const fg3m = hasThree ? s.fg3m : 0;
	const fg3a = hasThree ? s.fg3a : 0;
	const fg2Base = env.fg2Pct;

	const indices = {} as Record<IndexStat, number>;
	indices.usage = index("usage", plays / mpg, lgPerMinute(lg.plays));
	indices.fg2 = index("fg2", shrunk((s.fgm - fg3m) * g, (s.fga - fg3a) * g, fg2Base, SHRINK.fg2), fg2Base);
	indices.ft = index("ft", shrunk(s.ftm * g, s.fta * g, env.ftPct, SHRINK.ft), env.ftPct);
	indices.ftRate = index("ftRate", shrunk(s.fta * g, s.fga * g, env.ftRate, SHRINK.ftRate), env.ftRate);
	indices.tov = index("tov", shrunk(tov * g, plays * g, lgTovPerPlay, SHRINK.tov), lgTovPerPlay);
	if (hasThree && env.fg3Pct !== null && env.fg3Share > 0) {
		indices.fg3 = index("fg3", shrunk(fg3m * g, fg3a * g, env.fg3Pct, SHRINK.fg3), env.fg3Pct);
		indices.fg3Share = index("fg3Share", shrunk(fg3a * g, s.fga * g, env.fg3Share, SHRINK.fg3Share), env.fg3Share);
	} else {
		// Before the line: free-throw touch stands in for his shooting, and
		// position for how often he'd take threes.
		indices.fg3 = indices.ft;
		indices.fg3Share = prior("fg3Share", pos) * clamp(indices.ft, 0.6, 1.5);
	}

	const perMinute = (stat: IndexStat, count: number, lgCount: number) =>
		index(stat, shrunk(count * g, mpg * g, lgPerMinute(lgCount), SHRINK.perMinute), lgPerMinute(lgCount));
	if (isTracked(league, year, "orbDrb")) {
		indices.orb = perMinute("orb", s.oreb, lg.orb);
		indices.drb = perMinute("drb", s.dreb, lg.drb);
	} else if (isTracked(league, year, "trb")) {
		indices.orb = indices.drb = perMinute("orb", s.reb, lg.orb + lg.drb);
	} else {
		indices.orb = prior("orb", pos);
		indices.drb = prior("drb", pos);
	}
	indices.ast = perMinute("ast", s.ast, lg.ast);
	indices.stl = isTracked(league, year, "stl") ? perMinute("stl", s.stl, lg.stl) : prior("stl", pos);
	indices.blk = isTracked(league, year, "blk") ? perMinute("blk", s.blk, lg.blk) : prior("blk", pos);
	indices.pf = perMinute("pf", s.pf, lg.pf);
	indices.off = team?.off ?? 1;
	indices.def = team?.def ?? 1;

	return { id, season: { league, year }, mpg, indices };
};

// Hollinger's Game Score.
const gameScore = (p: {
	pts: number;
	fg: number;
	fga: number;
	ft: number;
	fta: number;
	orb: number;
	drb: number;
	stl: number;
	ast: number;
	blk: number;
	pf: number;
	tov: number;
}) =>
	p.pts +
	0.4 * p.fg -
	0.7 * p.fga -
	0.4 * (p.fta - p.ft) +
	0.7 * p.orb +
	0.3 * p.drb +
	p.stl +
	0.7 * p.ast +
	0.7 * p.blk -
	0.4 * p.pf -
	p.tov;

export const PEAK_MIN_GAMES = 40;

/**
 * How far a season's Game Score a game sits above a league-average player's
 * in the same minutes. Per game, not per minute, so a big-minutes season
 * beats a short efficient one. A stat the season didn't record counts as
 * league average, so it neither helps nor hurts.
 */
export const peakScore = (season: CareerSeason, env: SimEnv): number => {
	const { league, year, stats: s } = season;
	const mpg = isTracked(league, year, "min") ? s.min : estimateMinutes(s, env);
	const lg = teamGame(env);
	const avg = (count: number) => (count / env.minutes) * mpg;
	const lgPts = env.ppg;
	const average = {
		pts: avg(lgPts),
		fg: avg(lg.fg),
		fga: avg(lg.fga),
		ft: avg(env.ftPct * lg.fta),
		fta: avg(lg.fta),
		orb: avg(lg.orb),
		drb: avg(lg.drb),
		stl: avg(lg.stl),
		ast: avg(lg.ast),
		blk: avg(lg.blk),
		pf: avg(lg.pf),
		tov: avg(lg.tov),
	};
	const rebounds = isTracked(league, year, "orbDrb")
		? { orb: s.oreb, drb: s.dreb }
		: isTracked(league, year, "trb")
			? { orb: s.reb * env.orbPct, drb: s.reb * (1 - env.orbPct) }
			: { orb: average.orb, drb: average.drb };
	const player = {
		pts: s.pts,
		fg: s.fgm,
		fga: s.fga,
		ft: s.ftm,
		fta: s.fta,
		...rebounds,
		stl: isTracked(league, year, "stl") ? s.stl : average.stl,
		ast: s.ast,
		blk: isTracked(league, year, "blk") ? s.blk : average.blk,
		pf: s.pf,
		tov: isTracked(league, year, "tov") ? s.turnover : average.tov,
	};
	return gameScore(player) - gameScore(average);
};

/**
 * The season to play a player at by default: the best peakScore among
 * finished seasons with PEAK_MIN_GAMES games. With none, his finished season
 * with the most games, then any season with the most games (a rookie's
 * current one).
 */
export const pickPeakSeason = (
	seasons: CareerSeason[],
	envFor: (season: CareerSeason) => SimEnv,
	currentEndYear: number,
): CareerSeason | null => {
	const played = seasons.filter((s) => s.stats.games_played > 0);
	const finished = played.filter((s) => s.year < currentEndYear);
	const qualifying = finished.filter((s) => s.stats.games_played >= PEAK_MIN_GAMES);
	if (qualifying.length) {
		return qualifying
			.map((s) => ({ s, score: peakScore(s, envFor(s)) }))
			.sort((a, b) => b.score - a.score || a.s.year - b.s.year)[0].s;
	}
	const pool = finished.length ? finished : played;
	return [...pool].sort((a, b) => b.stats.games_played - a.stats.games_played || b.year - a.year)[0] ?? null;
};

/**
 * League games (each counted once) the current season's row needs before it
 * hosts games: about ten a team, roughly three weeks after opening night.
 */
export const CURRENT_ENV_MIN_GAMES = 150;

/**
 * The current file's row once it has CURRENT_ENV_MIN_GAMES, unless the
 * finished file already holds that season (which wins). The file is optional
 * input, so one of any other shape is null rather than an error; its values
 * are left to buildSimEnvs's checks.
 */
export const qualifyingCurrentRow = (
	current: CurrentLeagueEnvFile | null,
	finished: LeagueEnvFile,
	minGames = CURRENT_ENV_MIN_GAMES,
): LeagueSeasonAverages | null => {
	const row = current?.season;
	if (current?.version !== 1 || !Number.isInteger(current.games) || typeof row !== "object" || row === null) return null;
	if (row.league !== "NBA" || !Number.isInteger(row.year) || current.games < minGames) return null;
	return finished.seasons.some((s) => s.league === row.league && s.year === row.year) ? null : row;
};

/**
 * The environment a season is measured in: its own, or for the current
 * season (not in the finished file until it ends), its own row so far once
 * that qualifies (see qualifyingCurrentRow), else the league's latest one.
 */
export const envResolver = (envs: Map<string, SimEnv>) => {
	const latest = new Map<League, SimEnv>();
	for (const env of envs.values()) {
		const seen = latest.get(env.league);
		if (!seen || env.year > seen.year) latest.set(env.league, env);
	}
	return (league: League, year: number): SimEnv => {
		const env = envs.get(envKey(league, year)) ?? latest.get(league) ?? latest.get("NBA");
		if (!env) throw new Error("No league environments loaded");
		return env;
	};
};

// A league-average ~10th man: what fills minutes nobody on the roster can
// play, and stands in for anyone without a usable season. Rough priors that
// calibration tunes.
export const REPLACEMENT_INDICES: Record<IndexStat, number> = {
	usage: 0.85,
	fg2: 0.9,
	fg3: 0.9,
	fg3Share: 0.9,
	ft: 0.95,
	ftRate: 0.9,
	tov: 1.1,
	orb: 0.95,
	drb: 0.95,
	ast: 0.85,
	stl: 0.9,
	blk: 0.9,
	pf: 1.15,
	def: 1,
	off: 1,
};
export const REPLACEMENT_MPG = 12;

export const replacementProfile = (id: string): SimProfile => ({
	id,
	season: null,
	mpg: REPLACEMENT_MPG,
	indices: { ...REPLACEMENT_INDICES },
});

export interface ProfileRequest {
	id: string;
	stats: SeasonStats[] | null;
	// An end year, or "peak".
	pick: number | "peak";
	// players.json's coarse position, e.g. "G-F".
	position: string | null;
	// For a year pick: pass over seasons with fewer games than this for an
	// earlier one, unless none has enough (a current season a few weeks old).
	minGames?: number;
}

/**
 * A player's profile for `pick`. A year he didn't play (a current player
 * with no games yet, or a season before his debut) falls back to his latest
 * earlier season, and a player with no usable season gets the replacement
 * profile under his own id.
 */
export const buildProfile = (
	request: ProfileRequest,
	envFor: (league: League, year: number) => SimEnv,
	abaSeasons: ReadonlySet<string>,
	currentEndYear: number,
	// His teams' offense and defense that season (the off and def indices),
	// when known.
	teamFor: (id: string, year: number) => TeamRatings | null = () => null,
): SimProfile => {
	const { id, stats, pick, position, minGames = 0 } = request;
	const seasons = careerSeasons(id, stats ?? [], abaSeasons).filter((s) => s.stats.games_played > 0);
	const own = (s: CareerSeason) => envFor(s.league, s.year);
	const upTo = pick === "peak" ? [] : seasons.filter((s) => s.year <= pick).sort((a, b) => b.year - a.year);
	const season =
		pick === "peak"
			? pickPeakSeason(seasons, own, currentEndYear)
			: (upTo.find((s) => s.stats.games_played >= minGames) ?? upTo[0] ?? null);
	const profile = season && profileFromSeason(id, season, own(season), position, teamFor(id, season.year));
	return profile ?? replacementProfile(id);
};
