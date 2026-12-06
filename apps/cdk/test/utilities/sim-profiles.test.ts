import { describe, it, expect } from "vitest";
import {
	applyIndex,
	buildProfile,
	buildSimEnvs,
	CURRENT_ENV_MIN_GAMES,
	careerSeasons,
	envResolver,
	INDEX_KIND,
	isTracked,
	PLAYER_STAT_FIRST_SEASON,
	pickPeakSeason,
	profileFromSeason,
	qualifyingCurrentRow,
	REPLACEMENT_INDICES,
	teamGame,
	teamRatingsResolver,
	toIndex,
	type CareerSeason,
} from "../../utilities/sim-profiles";
import type { SeasonStats } from "../../utilities/player-stats";
import type {
	CurrentLeagueEnvFile,
	IndexStat,
	League,
	LeagueEnvFile,
	LeagueSeasonAverages,
	SimEnv,
} from "../../models/sim";

// Synthetic league seasons, roughly the shape of each era. Not copied from
// any source.
const season = (league: League, year: number, over: Partial<LeagueSeasonAverages> = {}): LeagueSeasonAverages => ({
	league,
	year,
	mp: 241.5,
	fg: 38,
	fga: 84,
	fg3: 9.5,
	fg3a: 27,
	ft: 17.5,
	fta: 23,
	orb: 10.5,
	drb: 33,
	trb: 43.5,
	ast: 22,
	stl: 7.8,
	blk: 5,
	tov: 14.5,
	pf: 20,
	pts: 103,
	pace: 96,
	...over,
});

const file: LeagueEnvFile = {
	version: 1,
	generatedAt: "2026-11-29T00:00:00.000Z",
	seasons: [
		season("NBA", 2016),
		season("NBA", 1996, { fg3: 5.9, fg3a: 16.5, pace: 91.8, pts: 99.5 }),
		season("NBA", 1975, {
			fg: 41.5,
			fga: 91,
			fg3: null,
			fg3a: null,
			orb: 14.5,
			drb: 32,
			trb: 46.5,
			stl: 8.8,
			blk: 4.5,
			tov: 19.5,
			pts: 102.5,
			pace: 106,
		}),
		season("ABA", 1975, { fg3: 2.5, fg3a: 8.5, pace: 104, pts: 106 }),
		season("NBA", 1961, {
			mp: null,
			fg: 45,
			fga: 109,
			fg3: null,
			fg3a: null,
			orb: null,
			drb: null,
			trb: 73,
			stl: null,
			blk: null,
			tov: null,
			pts: 118,
			pace: null,
		}),
		season("BAA", 1947, {
			mp: null,
			fg: 26,
			fga: 93,
			fg3: null,
			fg3a: null,
			orb: null,
			drb: null,
			trb: null,
			stl: null,
			blk: null,
			tov: null,
			pts: 68,
			pace: null,
		}),
	],
};

const envs = buildSimEnvs(file);
const env = (league: League, year: number) => envs.get(`${league}-${year}`)!;

// A per-game line that is exactly `env`'s league-average player in `mpg` minutes.
const averageLine = (e: SimEnv, mpg: number, start: number, over: Partial<SeasonStats> = {}): SeasonStats => {
	const lg = teamGame(e);
	const r = mpg / e.minutes;
	const fg3m = (e.fg3Pct ?? 0) * lg.fg3a * r;
	const fgm = lg.fg * r;
	const ftm = e.ftPct * lg.fta * r;
	return {
		season: start,
		games_played: 70,
		min: mpg,
		fgm,
		fga: lg.fga * r,
		fg_pct: lg.fg / lg.fga,
		fg3m,
		fg3a: lg.fg3a * r,
		fg3_pct: e.fg3Pct ?? 0,
		ftm,
		fta: lg.fta * r,
		ft_pct: e.ftPct,
		oreb: lg.orb * r,
		dreb: lg.drb * r,
		reb: (lg.orb + lg.drb) * r,
		ast: lg.ast * r,
		stl: lg.stl * r,
		blk: lg.blk * r,
		turnover: lg.tov * r,
		pf: lg.pf * r,
		pts: 2 * fgm + fg3m + ftm,
		...over,
	};
};

const at = (league: League, year: number, stats: SeasonStats): CareerSeason => ({ league, year, stats });

describe("the stat tables", () => {
	it("give every stat a kind and every league a first season per stat", () => {
		const stats: IndexStat[] = ["usage", "fg2", "fg3", "fg3Share", "ft", "ftRate", "tov", "orb", "drb", "ast", "stl", "blk", "pf"];
		for (const stat of stats) expect(["odds", "ratio"]).toContain(INDEX_KIND[stat]);
		for (const league of ["BAA", "NBA", "ABA"] as League[]) {
			for (const stat of ["min", "fg3", "trb", "orbDrb", "stl", "blk", "tov"] as const) {
				// Infinity is fine for a stat a league never recorded.
				expect(typeof PLAYER_STAT_FIRST_SEASON[league][stat]).toBe("number");
				expect(PLAYER_STAT_FIRST_SEASON[league][stat]).not.toBeNaN();
			}
		}
	});

	it("know the NBA's late starts: minutes 1951-52, turnovers 1977-78, threes 1979-80", () => {
		expect([isTracked("NBA", 1951, "min"), isTracked("NBA", 1952, "min")]).toEqual([false, true]);
		expect([isTracked("NBA", 1977, "tov"), isTracked("NBA", 1978, "tov")]).toEqual([false, true]);
		expect([isTracked("NBA", 1979, "fg3"), isTracked("NBA", 1980, "fg3")]).toEqual([false, true]);
	});

	it("make percentages odds, so no index can push one past 1", () => {
		for (const stat of ["fg2", "fg3", "ft", "tov"] as IndexStat[]) expect(INDEX_KIND[stat]).toBe("odds");
	});
});

describe("toIndex and applyIndex", () => {
	it("are inverses for both kinds", () => {
		expect(applyIndex("odds", toIndex("odds", 0.55, 0.48), 0.48)).toBeCloseTo(0.55, 10);
		expect(applyIndex("ratio", toIndex("ratio", 3.1, 2.2), 2.2)).toBeCloseTo(3.1, 10);
	});

	it("carry an era-relative edge into another era", () => {
		// 5 points of 3P% above a .350 league is the same odds edge in a .330 one.
		const index = toIndex("odds", 0.4, 0.35);
		const host = applyIndex("odds", index, 0.33);
		expect(host).toBeGreaterThan(0.33);
		expect(host).toBeLessThan(0.4);
		expect(applyIndex("odds", 1, 0.33)).toBeCloseTo(0.33, 10);
	});

	it("keep an odds index inside 0-1 however big", () => {
		expect(applyIndex("odds", 50, 0.9)).toBeLessThan(1);
	});
});

describe("buildSimEnvs", () => {
	it("takes a fully recorded season's rates as they are", () => {
		const e = env("NBA", 2016);
		expect(e.imputed).toBe(false);
		expect(e.pace).toBe(96);
		expect(e.fg3Share).toBeCloseTo(27 / 84, 10);
		expect(e.fg2Pct).toBeCloseTo((38 - 9.5) / (84 - 27), 10);
		expect(e.orbPct).toBeCloseTo(10.5 / 43.5, 10);
	});

	it("rebuilds a recorded team-game exactly", () => {
		const lg = teamGame(env("NBA", 2016));
		expect(lg.fg).toBeCloseTo(38, 10);
		expect(lg.tov).toBeCloseTo(14.5, 10);
		expect(lg.orb).toBeCloseTo(10.5, 10);
		expect(lg.drb).toBeCloseTo(33, 10);
		expect(lg.stl).toBeCloseTo(7.8, 10);
		expect(lg.blk).toBeCloseTo(5, 10);
		expect(lg.ast).toBeCloseTo(22, 10);
	});

	it("has no 3-point line before one existed", () => {
		const e = env("NBA", 1975);
		expect(e.fg3Pct).toBeNull();
		expect(e.fg3Share).toBe(0);
		expect(e.fg2Pct).toBeCloseTo(41.5 / 91, 10);
	});

	it("fills a season's gaps from the nearest season that has them, same league first", () => {
		const e = env("NBA", 1961);
		expect(e.imputed).toBe(true);
		expect(e.minutes).toBe(240);
		// NBA-1975 is the nearest NBA season with turnovers and the split.
		expect(e.tovRate).toBeCloseTo(env("NBA", 1975).tovRate, 10);
		expect(e.orbPct).toBeCloseTo(env("NBA", 1975).orbPct, 10);
		// Its own rebounds, though: 1960-61 recorded the total.
		expect(e.rebPerMiss).toBeCloseTo(73 / (109 - 45), 10);
		expect(e.pace).toBeGreaterThan(env("NBA", 1975).pace);
	});

	it("estimates the BAA from the NBA when the BAA never recorded a stat", () => {
		const e = env("BAA", 1947);
		expect(e.imputed).toBe(true);
		expect(e.rebPerMiss).toBeCloseTo(env("NBA", 1961).rebPerMiss, 10);
		expect(e.pace).toBeGreaterThan(85);
	});
});

describe("careerSeasons", () => {
	const line = (start: number) => averageLine(env("NBA", 2016), 30, start);

	it("turns the snapshot's start years into end years", () => {
		expect(careerSeasons("jordami01", [line(1995)], new Set()).map((s) => [s.league, s.year])).toEqual([["NBA", 1996]]);
	});

	it("reads BAA by year and ABA from the ABA rosters", () => {
		const seasons = careerSeasons("ervinju01", [line(1974), line(1946)], new Set(["ervinju01:1975"]));
		expect(seasons.map((s) => `${s.league}-${s.year}`)).toEqual(["ABA-1975", "BAA-1947"]);
	});
});

const near = (indices: Record<IndexStat, number>, stats: IndexStat[], digits = 6) => {
	for (const stat of stats) expect([stat, indices[stat]]).toEqual([stat, expect.closeTo(1, digits)]);
};

describe("profileFromSeason", () => {
	const ALL: IndexStat[] = [
		"usage",
		"fg2",
		"fg3",
		"fg3Share",
		"ft",
		"ftRate",
		"tov",
		"orb",
		"drb",
		"ast",
		"stl",
		"blk",
		"pf",
		"off",
		"def",
	];

	it("scores a league-average player 1 on every index", () => {
		const e = env("NBA", 2016);
		const profile = profileFromSeason("avg", at("NBA", 2016, averageLine(e, 30, 2015)), e, "F")!;
		expect(profile.season).toEqual({ league: "NBA", year: 2016 });
		expect(profile.mpg).toBe(30);
		near(profile.indices, ALL);
	});

	it("scores an ABA league-average player 1 against the ABA, not the NBA", () => {
		const e = env("ABA", 1975);
		const profile = profileFromSeason("avg", at("ABA", 1975, averageLine(e, 30, 1974)), e, "G")!;
		near(profile.indices, ALL);
	});

	it("treats the 1970s' stored 0 turnovers as unrecorded, not as none", () => {
		const e = env("NBA", 1975);
		const line = averageLine(e, 34, 1974, { turnover: 0 });
		const profile = profileFromSeason("havlijo01", at("NBA", 1975, line), e, "F")!;
		expect(profile.indices.tov).toBeCloseTo(1, 6);
		expect(profile.indices.usage).toBeCloseTo(1, 6);
	});

	it("rates a better shooter above 1 and shrinks a tiny sample toward 1", () => {
		const e = env("NBA", 2016);
		const shooter = averageLine(e, 30, 2015);
		shooter.fg3m = shooter.fg3a * 0.45;
		const big = profileFromSeason("s", at("NBA", 2016, shooter), e, "G")!;
		expect(big.indices.fg3).toBeGreaterThan(1.3);

		const cameo = { ...shooter, games_played: 2 };
		const small = profileFromSeason("s", at("NBA", 2016, cameo), e, "G")!;
		expect(small.indices.fg3).toBeGreaterThan(1);
		expect(small.indices.fg3).toBeLessThan(big.indices.fg3);
	});

	it("gives a player from before the line a 3-point profile from his free throws and position", () => {
		const e = env("NBA", 1975);
		const line = averageLine(e, 30, 1974);
		line.ftm = line.fta * 0.88;
		const guard = profileFromSeason("g", at("NBA", 1975, line), e, "G")!;
		const center = profileFromSeason("c", at("NBA", 1975, line), e, "C")!;
		expect(guard.indices.fg3).toBeCloseTo(guard.indices.ft, 10);
		expect(guard.indices.ft).toBeGreaterThan(1);
		expect(guard.indices.fg3Share).toBeGreaterThan(center.indices.fg3Share);
	});

	it("estimates minutes for a season that has none", () => {
		const e = env("BAA", 1947);
		const line = { ...averageLine(e, 30, 1946), min: 0 };
		const profile = profileFromSeason("p", at("BAA", 1947, line), e, "F")!;
		expect(profile.mpg).toBeGreaterThanOrEqual(12);
		expect(profile.mpg).toBeLessThanOrEqual(42);
	});

	it("returns null for a season without games", () => {
		const e = env("NBA", 2016);
		expect(profileFromSeason("p", at("NBA", 2016, { ...averageLine(e, 30, 2015), games_played: 0 }), e, null)).toBeNull();
	});
});

describe("pickPeakSeason", () => {
	const e = env("NBA", 2016);
	const own = () => e;
	const career = (lines: SeasonStats[]) => careerSeasons("p", lines, new Set());
	const star = (start: number, mpg: number, games = 70) => {
		const line = averageLine(e, mpg, start, { games_played: games });
		line.pts += 8;
		line.fgm += 4;
		return line;
	};

	it("takes the best season by Game Score over average", () => {
		const seasons = career([averageLine(e, 30, 2012), star(2013, 36), averageLine(e, 30, 2014)]);
		expect(pickPeakSeason(seasons, own, 2030)?.year).toBe(2014);
	});

	it("skips a short season and the current one", () => {
		const seasons = career([star(2013, 36, 20), star(2025, 38), averageLine(e, 30, 2012)]);
		expect(pickPeakSeason(seasons, own, 2026)?.year).toBe(2013);
	});

	it("falls back to the most games when nothing qualifies", () => {
		const seasons = career([averageLine(e, 20, 2025, { games_played: 18 })]);
		expect(pickPeakSeason(seasons, own, 2026)?.year).toBe(2026);
	});
});

describe("buildProfile", () => {
	const resolve = envResolver(envs);
	const e = env("NBA", 2016);

	it("plays a requested year he missed at his latest earlier season", () => {
		const stats = [averageLine(e, 30, 2014), averageLine(e, 30, 2012)];
		const profile = buildProfile({ id: "p", stats, pick: 2017, position: "G" }, resolve, new Set(), 2027);
		expect(profile.season).toEqual({ league: "NBA", year: 2015 });
	});

	it("measures a current season against the latest finished one", () => {
		const stats = [averageLine(e, 30, 2026)];
		const profile = buildProfile({ id: "p", stats, pick: 2027, position: "G" }, resolve, new Set(), 2027);
		expect(profile.season).toEqual({ league: "NBA", year: 2027 });
		expect(profile.indices.usage).toBeCloseTo(1, 6);
	});

	it("carries his teams' ratings for the season it picks, and average ones where none are known", () => {
		const stats = [averageLine(e, 30, 2014), averageLine(e, 30, 2012)];
		const teamFor = teamRatingsResolver({
			version: 1,
			generatedAt: "",
			seasons: [],
			players: { "p:2015": [1.04, 0.97], "p:2013": [0.9, 1.1] },
		});
		const picked = buildProfile({ id: "p", stats, pick: 2015, position: "G" }, resolve, new Set(), 2027, teamFor);
		expect(picked.indices).toMatchObject({ off: 1.04, def: 0.97 });
		const unknown = buildProfile({ id: "q", stats, pick: 2015, position: "G" }, resolve, new Set(), 2027, teamFor);
		expect(unknown.indices).toMatchObject({ off: 1, def: 1 });
	});

	it("gives a player with no career the replacement profile under his id", () => {
		const profile = buildProfile({ id: "custom", stats: null, pick: "peak", position: null }, resolve, new Set(), 2027);
		expect(profile).toEqual({ id: "custom", season: null, mpg: 12, indices: REPLACEMENT_INDICES });
	});
});

describe("review fixes", () => {
	it("keeps a season's own foul and steal rates when only its turnovers are missing", () => {
		const e = env("BAA", 1947);
		const plays = (93 + 0.44 * 23) / (1 - e.tovRate);
		expect(e.pfRate).toBeCloseTo(20 / plays, 10);
		expect(e.pfRate).not.toBeCloseTo(env("NBA", 1975).pfRate, 4);
	});

	it("reads a 1968-76 season with threes as ABA even off the rosters", () => {
		const line = { ...averageLine(env("ABA", 1975), 30, 1969), fg3a: 1.2, fg3m: 0.4 };
		const noThrees = { ...averageLine(env("NBA", 1975), 30, 1970), fg3a: 0, fg3m: 0 };
		expect(careerSeasons("p", [noThrees, line], new Set()).map((s) => `${s.league}-${s.year}`)).toEqual([
			"NBA-1971",
			"ABA-1970",
		]);
	});

	it("refuses a season whose baselines can't be odds", () => {
		const broken: LeagueEnvFile = { ...file, seasons: [season("NBA", 2016, { fg3a: 84, fg3: 38 })] };
		expect(() => buildSimEnvs(broken)).toThrow("NBA-2016 has a probability outside 0-1");
	});
});

describe("the current season's env", () => {
	const row2027 = season("NBA", 2027, { pace: 99.5, fg3a: 38, fg3: 13.6 });
	const currentFile = (over: Partial<CurrentLeagueEnvFile> = {}): CurrentLeagueEnvFile => ({
		version: 1,
		generatedAt: "2026-12-07T10:14:00.000Z",
		games: CURRENT_ENV_MIN_GAMES,
		season: row2027,
		...over,
	});

	describe("qualifyingCurrentRow", () => {
		it("is null without a file", () => {
			expect(qualifyingCurrentRow(null, file)).toBeNull();
		});

		it.each([
			["a null season", { season: null }],
			["no season", { season: undefined }],
			["a games count that isn't a number", { games: "300" }],
			["another version", { version: 2 }],
			["another league", { season: { ...row2027, league: "ABA" } }],
			["a season with no year", { season: { ...row2027, year: undefined } }],
		])("is null for a file with %s", (_, over) => {
			expect(qualifyingCurrentRow({ ...currentFile(), ...over } as unknown as CurrentLeagueEnvFile, file)).toBeNull();
		});

		it("is null below CURRENT_ENV_MIN_GAMES", () => {
			expect(qualifyingCurrentRow(currentFile({ games: CURRENT_ENV_MIN_GAMES - 1 }), file)).toBeNull();
		});

		it("is the row at CURRENT_ENV_MIN_GAMES", () => {
			expect(qualifyingCurrentRow(currentFile(), file)).toBe(row2027);
		});

		it("is null once the finished file holds that season", () => {
			expect(qualifyingCurrentRow(currentFile({ season: season("NBA", 2016) }), file)).toBeNull();
		});
	});

	describe("buildSimEnvs with a current row", () => {
		const withCurrent = buildSimEnvs(file, row2027);

		it("adds the current season's env", () => {
			expect(withCurrent.get("NBA-2027")).toMatchObject({ league: "NBA", year: 2027, pace: 99.5, imputed: false });
		});

		it("leaves every finished env as it was", () => {
			for (const [key, finished] of envs) expect(withCurrent.get(key)).toEqual(finished);
			expect(withCurrent.size).toBe(envs.size + 1);
		});

		it("still throws on an unusable current row", () => {
			expect(() => buildSimEnvs(file, { ...row2027, ft: 30, fta: 23 })).toThrow("NBA-2027");
		});

		it("resolves the current season to its own env, and a later one to it as the latest", () => {
			const resolve = envResolver(withCurrent);
			expect(resolve("NBA", 2027).year).toBe(2027);
			expect(resolve("NBA", 2028).year).toBe(2027);
			expect(envResolver(envs)("NBA", 2027).year).toBe(2016);
		});
	});
});
