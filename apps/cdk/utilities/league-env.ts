/**
 * Parser and checks for the league-env dataset: one row of per-team-game
 * averages per league season, from Basketball-Reference's League Averages
 * pages. Used by refresh-league-env.ts and setPlayersData.
 *
 * The NBA page also lists the BAA's three seasons. The ABA has its own page.
 */
import * as cheerio from "cheerio";
import type { League, LeagueEnvFile, LeagueSeasonAverages } from "../models/sim";

export const NBA_LEAGUE_AVERAGES_PATH = "/leagues/NBA_stats_per_game.html";

/** League Averages page paths, relative to the Basketball-Reference origin. */
export const LEAGUE_AVERAGES_PATHS = [NBA_LEAGUE_AVERAGES_PATH, "/leagues/ABA_stats_per_game.html"];

const LEAGUES: ReadonlySet<string> = new Set<League>(["NBA", "BAA", "ABA"]);

// A blank cell is a stat the league didn't record that season. Anything else
// that isn't a number is a layout change, so it reads as NaN for
// validateLeagueEnv to catch rather than passing as "not recorded".
const cellNumber = (text: string): number | null => {
	const trimmed = text.trim();
	return trimmed === "" ? null : Number(trimmed);
};

interface SeasonRow {
	league: League;
	year: number;
	cell: (stat: string) => string;
}

/**
 * The season rows of `table#stats-Regular-Season`. Repeated header rows and
 * any row without a league and a season link are skipped.
 */
const seasonRows = (body: string): SeasonRow[] => {
	const $ = cheerio.load(body);
	const rows: SeasonRow[] = [];
	for (const tr of $("table#stats-Regular-Season > tbody > tr")) {
		const row = $(tr);
		if (row.hasClass("thead")) continue;
		const cell = (stat: string) => row.find(`[data-stat="${stat}"]`).first().text();
		const league = cell("lg_id").trim();
		// The season cell reads "1995-96"; its link carries the end year.
		const href = row.find('[data-stat="season"] a').attr("href") ?? "";
		const year = Number(href.match(/_(\d{4})\.html$/)?.[1]);
		if (!LEAGUES.has(league) || !Number.isInteger(year)) continue;
		rows.push({ league: league as League, year, cell });
	}
	return rows;
};

export const parseLeagueAverages = (body: string): LeagueSeasonAverages[] =>
	seasonRows(body).map(({ league, year, cell }) => {
		const n = (stat: string) => cellNumber(cell(stat));
		return {
			league,
			year,
			mp: n("mp_per_g"),
			// Required columns stay null here when blank, and fail validation.
			fg: n("fg_per_g") as number,
			fga: n("fga_per_g") as number,
			fg3: n("fg3_per_g"),
			fg3a: n("fg3a_per_g"),
			ft: n("ft_per_g") as number,
			fta: n("fta_per_g") as number,
			orb: n("orb_per_g"),
			drb: n("drb_per_g"),
			trb: n("trb_per_g"),
			ast: n("ast_per_g"),
			stl: n("stl_per_g"),
			blk: n("blk_per_g"),
			tov: n("tov_per_g"),
			pf: n("pf_per_g"),
			pts: n("pts_per_g") as number,
			pace: n("pace"),
		};
	});

const REQUIRED = ["fg", "fga", "ft", "fta", "pts"] as const;
const OPTIONAL = [
	"mp",
	"fg3",
	"fg3a",
	"orb",
	"drb",
	"trb",
	"ast",
	"stl",
	"blk",
	"tov",
	"pf",
	"pace",
] as const;

// Wide enough for every season since 1946-47 (the BAA scored 67.8 a game,
// the 1961-62 NBA 118.8); a value outside is a shifted or renamed column.
const RANGES: Partial<Record<keyof LeagueSeasonAverages, [number, number]>> = {
	pts: [60, 135],
	fga: [60, 130],
	mp: [235, 250],
	pace: [85, 135],
};

// A few seasons list a stat only some teams kept: the NBA's steals and blocks
// in 1970-73 and turnovers in 1968-70, the ABA's steals and blocks in
// 1972-73. Those read 0.3-1.9 a game, where a full league never falls below
// these floors, so a value under one is dropped as not recorded.
export const PARTIAL_FLOORS = { stl: 4, blk: 2, tov: 8 } as const;

const dropPartial = (row: LeagueSeasonAverages): LeagueSeasonAverages => {
	const out = { ...row };
	for (const [field, floor] of Object.entries(PARTIAL_FLOORS) as [keyof typeof PARTIAL_FLOORS, number][]) {
		const value = out[field];
		if (value !== null && value < floor) out[field] = null;
	}
	return out;
};

/** Every value check on one season's row; each message starts `League-year:`. */
export const rowProblems = (row: LeagueSeasonAverages): string[] => {
	const id = `${row.league}-${row.year}`;
	const problems: string[] = [];
	for (const field of REQUIRED) {
		if (typeof row[field] !== "number" || !Number.isFinite(row[field])) {
			problems.push(`${id}: ${field} is ${row[field]}`);
		}
	}
	for (const field of OPTIONAL) {
		const value = row[field];
		if (value !== null && (!Number.isFinite(value) || value < 0)) {
			problems.push(`${id}: ${field} is ${value}`);
		}
	}
	for (const [field, [min, max]] of Object.entries(RANGES)) {
		const value = row[field as keyof LeagueSeasonAverages];
		if (typeof value === "number" && (value < min || value > max)) {
			problems.push(`${id}: ${field} ${value} is outside ${min}-${max}`);
		}
	}
	if (row.fg > row.fga || row.ft > row.fta) problems.push(`${id}: more makes than attempts`);
	if ((row.fg3 === null) !== (row.fg3a === null)) problems.push(`${id}: 3P and 3PA disagree`);
	if (row.fg3 !== null && row.fg3a !== null && (row.fg3 > row.fg3a || row.fg3a > row.fga)) {
		problems.push(`${id}: 3-point columns don't fit inside the field goals`);
	}
	return problems;
};

/** Every season the file must hold once: BAA 1947-49, NBA since, ABA 1968-76. */
const expectedSeasons = (lastFinishedYear: number): string[] => {
	const ids: string[] = [];
	for (let year = 1947; year <= 1949; year++) ids.push(`BAA-${year}`);
	for (let year = 1950; year <= lastFinishedYear; year++) ids.push(`NBA-${year}`);
	for (let year = 1968; year <= 1976; year++) ids.push(`ABA-${year}`);
	return ids;
};

/**
 * Builds the file from the parsed pages, keeping finished seasons only (the
 * current season's averages move all year) and dropping partial columns (see
 * PARTIAL_FLOORS). `problems` lists every row that
 * looks wrong and every season that's missing or doubled; publish nothing
 * unless it's empty.
 */
export const buildLeagueEnvFile = (
	rows: LeagueSeasonAverages[],
	lastFinishedYear: number,
	generatedAt: string,
): { file: LeagueEnvFile; problems: string[] } => {
	const problems: string[] = [];
	const finished = rows.filter((row) => row.year <= lastFinishedYear).map(dropPartial);
	const seen = new Map<string, number>();

	for (const row of finished) {
		const id = `${row.league}-${row.year}`;
		seen.set(id, (seen.get(id) ?? 0) + 1);
		problems.push(...rowProblems(row));
	}
	const expected = new Set(expectedSeasons(lastFinishedYear));
	for (const id of expected) {
		const count = seen.get(id) ?? 0;
		if (count !== 1) problems.push(`${id}: ${count === 0 ? "missing" : `listed ${count} times`}`);
	}
	for (const id of seen.keys()) {
		if (!expected.has(id)) problems.push(`${id}: not a known season`);
	}

	const seasons = [...finished].sort((a, b) => b.year - a.year || a.league.localeCompare(b.league));
	return { file: { version: 1, generatedAt, seasons }, problems };
};
