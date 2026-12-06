import { describe, it, expect } from "vitest";
import {
	buildCurrentLeagueEnv,
	buildLeagueEnvFile,
	parseLeagueAverages,
	parseSeasonGames,
} from "../../utilities/league-env";
import type { LeagueSeasonAverages } from "../../models/sim";
import { leagueAveragesPage as page, leagueAveragesRow as seasonRow } from "../fixtures/league-averages";

describe("parseLeagueAverages", () => {
	it("reads the regular season table, end year from the season link", () => {
		const [row, ...rest] = parseLeagueAverages(page(seasonRow({ year: 1996 })));
		expect(rest).toEqual([]);
		expect(row).toEqual({
			league: "NBA",
			year: 1996,
			mp: 241,
			fg: 37,
			fga: 80,
			fg3: 5,
			fg3a: 14,
			ft: 18,
			fta: 24,
			orb: 12,
			drb: 29,
			trb: 41,
			ast: 22,
			stl: 8,
			blk: 5,
			tov: 15,
			pf: 21,
			pts: 97,
			pace: 91,
		});
	});

	it("reads a blank cell as not recorded", () => {
		const [row] = parseLeagueAverages(
			page(seasonRow({ year: 1961, blank: ["mp_per_g", "fg3_per_g", "fg3a_per_g", "orb_per_g", "tov_per_g", "pace"] })),
		);
		expect(row).toMatchObject({ mp: null, fg3: null, fg3a: null, orb: null, tov: null, pace: null, trb: 41 });
	});

	it("reads text in a number cell as NaN, not as not recorded", () => {
		const [row] = parseLeagueAverages(page(seasonRow({ year: 1996, values: { stl_per_g: "n/a" } })));
		expect(row.stl).toBeNaN();
	});

	it("keeps BAA and ABA rows and skips header rows and rows without a season link", () => {
		const rows = parseLeagueAverages(
			page(`
				${seasonRow({ year: 1947, league: "BAA" })}
				<tr class="thead"><th data-stat="season">Season</th><td data-stat="lg_id">Lg</td></tr>
				<tr><td data-stat="season">Totals</td><td data-stat="lg_id">NBA</td></tr>
				${seasonRow({ year: 1975, league: "ABA" })}
			`),
		);
		expect(rows.map((r) => `${r.league}-${r.year}`)).toEqual(["BAA-1947", "ABA-1975"]);
	});
});

const averages = (league: LeagueSeasonAverages["league"], year: number): LeagueSeasonAverages => ({
	league,
	year,
	mp: 241,
	fg: 37,
	fga: 80,
	fg3: 5,
	fg3a: 14,
	ft: 18,
	fta: 24,
	orb: 12,
	drb: 29,
	trb: 41,
	ast: 22,
	stl: 8,
	blk: 5,
	tov: 15,
	pf: 21,
	pts: 97,
	pace: 91,
});

// Every season a file through 1980 must hold.
const allSeasons = (): LeagueSeasonAverages[] => [
	...[1947, 1948, 1949].map((y) => averages("BAA", y)),
	...Array.from({ length: 31 }, (_, i) => averages("NBA", 1950 + i)),
	...Array.from({ length: 9 }, (_, i) => averages("ABA", 1968 + i)),
];

describe("buildLeagueEnvFile", () => {
	it("keeps finished seasons, newest first", () => {
		const { file, problems } = buildLeagueEnvFile(
			[...allSeasons(), averages("NBA", 1981)],
			1980,
			"2026-11-29T00:00:00.000Z",
		);
		expect(problems).toEqual([]);
		expect(file.version).toBe(1);
		expect(file.seasons).toHaveLength(43);
		expect(file.seasons[0]).toMatchObject({ league: "NBA", year: 1980 });
		expect(file.seasons.at(-1)).toMatchObject({ league: "BAA", year: 1947 });
	});

	it("reports a missing or doubled season", () => {
		const rows = allSeasons().filter((r) => !(r.league === "ABA" && r.year === 1970));
		rows.push(averages("NBA", 1975));
		const { problems } = buildLeagueEnvFile(rows, 1980, "");
		expect(problems).toEqual(["NBA-1975: listed 2 times", "ABA-1970: missing"]);
	});

	it("reports a blank required column, a NaN and a value out of range", () => {
		const rows = allSeasons();
		rows[0] = { ...rows[0], pts: null as unknown as number };
		rows[1] = { ...rows[1], stl: Number.NaN };
		rows[2] = { ...rows[2], pace: 160 };
		const { problems } = buildLeagueEnvFile(rows, 1980, "");
		expect(problems).toEqual(["BAA-1947: pts is null", "BAA-1948: stl is NaN", "BAA-1949: pace 160 is outside 85-135"]);
	});

	it("reports 3-point columns that disagree or don't fit", () => {
		const rows = allSeasons();
		rows[3] = { ...rows[3], fg3: null };
		rows[4] = { ...rows[4], fg3: 15, fg3a: 14 };
		const { problems } = buildLeagueEnvFile(rows, 1980, "");
		expect(problems).toEqual(["NBA-1950: 3P and 3PA disagree", "NBA-1951: 3-point columns don't fit inside the field goals"]);
	});
});

describe("buildLeagueEnvFile partial columns", () => {
	it("drops a stat only some teams kept, and keeps a full one", () => {
		const rows = allSeasons().map((r) =>
			r.league === "NBA" && r.year === 1971 ? { ...r, stl: 0.7, blk: 0.3, tov: 19.5 } : r,
		);
		const { file, problems } = buildLeagueEnvFile(rows, 1980, "");
		expect(problems).toEqual([]);
		expect(file.seasons.find((s) => s.league === "NBA" && s.year === 1971)).toMatchObject({
			stl: null,
			blk: null,
			tov: 19.5,
		});
	});
});

// A finished season next to the current one; each passes its G explicitly,
// since fixture rows carry no G cell unless asked.
const finished2026 = seasonRow({ year: 2026, values: { g: "1230" } });

describe("parseSeasonGames", () => {
	it("reads the G column of every season", () => {
		const games = parseSeasonGames(page(`${seasonRow({ year: 2027, values: { g: "327" } })}${finished2026}`), "NBA");
		expect([...games]).toEqual([
			[2027, 327],
			[2026, 1230],
		]);
	});

	it("leaves out a row with no G cell", () => {
		const games = parseSeasonGames(page(`${seasonRow({ year: 2027 })}${finished2026}`), "NBA");
		expect(games.has(2027)).toBe(false);
		expect(games.get(2026)).toBe(1230);
	});

	it("reads a blank G cell as null", () => {
		const games = parseSeasonGames(page(seasonRow({ year: 2027, values: { g: "" } })), "NBA");
		expect(games.get(2027)).toBeNull();
	});

	it("ignores another league's rows", () => {
		const games = parseSeasonGames(page(seasonRow({ year: 1975, league: "ABA", values: { g: "378" } })), "NBA");
		expect(games.size).toBe(0);
	});
});

describe("buildCurrentLeagueEnv", () => {
	const current = (opts: { values?: Record<string, string>; blank?: string[]; pts?: string } = {}) =>
		seasonRow({ year: 2027, ...opts, values: { g: "327", ...opts.values } });

	it("builds the current season's row with its games so far", () => {
		const result = buildCurrentLeagueEnv(page(`${current()}${finished2026}`), 2027, "2026-12-07T10:14:00.000Z");
		expect(result).toEqual({
			file: {
				version: 1,
				generatedAt: "2026-12-07T10:14:00.000Z",
				games: 327,
				season: expect.objectContaining({ league: "NBA", year: 2027, pts: 97, pace: 91 }),
			},
		});
	});

	it("skips a season the page doesn't list yet", () => {
		expect(buildCurrentLeagueEnv(page(finished2026), 2027, "")).toEqual({ skip: "no 2027 row yet" });
	});

	it.each([["0"], [""]])("skips a season with no games yet (G %j)", (g) => {
		expect(buildCurrentLeagueEnv(page(`${current({ values: { g } })}${finished2026}`), 2027, "")).toEqual({
			skip: "no 2027 games yet",
		});
	});

	it("refuses a block page with no table", () => {
		expect(buildCurrentLeagueEnv("<html><body>Rate limited</body></html>", 2027, "")).toEqual({
			problems: ["no League Averages table"],
		});
	});

	it.each([
		["an empty table", ""],
		["an ABA-only table", seasonRow({ year: 1975, league: "ABA", values: { g: "378" } })],
	])("refuses %s rather than skipping", (_, rows) => {
		expect(buildCurrentLeagueEnv(page(rows), 2027, "")).toEqual({
			problems: ["no NBA rows in the League Averages table"],
		});
	});

	it("refuses a current row with no G cell", () => {
		const result = buildCurrentLeagueEnv(page(`${seasonRow({ year: 2027 })}${finished2026}`), 2027, "");
		expect(result).toEqual({ problems: ["NBA-2027: no G column"] });
	});

	it("refuses a page whose last finished season has no game count", () => {
		const result = buildCurrentLeagueEnv(
			page(`${current({ values: { g: "0" } })}${seasonRow({ year: 2026, blank: ["g"], values: { g: "1230" } })}`),
			2027,
			"",
		);
		expect(result).toEqual({ problems: ["NBA-2026: G is not a game count"] });
	});

	it("refuses a blank column", () => {
		const result = buildCurrentLeagueEnv(page(`${current({ blank: ["tov_per_g"] })}${finished2026}`), 2027, "");
		expect(result).toEqual({ problems: ["NBA-2027: tov is blank"] });
	});

	it("refuses a value outside the ranges", () => {
		const result = buildCurrentLeagueEnv(page(`${current({ pts: "150" })}${finished2026}`), 2027, "");
		expect(result).toEqual({ problems: ["NBA-2027: pts 150 is outside 60-135"] });
	});

	it("refuses a game count that isn't a whole number", () => {
		const result = buildCurrentLeagueEnv(page(`${current({ values: { g: "abc" } })}${finished2026}`), 2027, "");
		expect(result).toEqual({ problems: ["NBA-2027: G is NaN"] });
	});

	it("refuses the season listed twice", () => {
		const result = buildCurrentLeagueEnv(page(`${current()}${current()}${finished2026}`), 2027, "");
		expect(result).toEqual({ problems: ["NBA-2027: listed 2 times"] });
	});
});
