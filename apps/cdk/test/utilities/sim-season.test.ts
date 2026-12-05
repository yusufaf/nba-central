import { describe, it, expect } from "vitest";
import { buildSeason, parseSeasonQuery, seasonCareerIds } from "../../utilities/sim-season";
import { CURRENT_MIN_GAMES, type ExhibitionData } from "../../utilities/sim-exhibition";
import { buildSimEnvs, envResolver, teamRatingsResolver } from "../../utilities/sim-profiles";
import type { SeasonStats } from "../../utilities/player-stats";
import type { LeagueSeasonAverages } from "../../models/sim";
import type { TeamSeason, TeamSeasonFile } from "../../models/team-seasons";

// Synthetic leagues, rosters and careers; nothing here is copied from a source.
const average = (year: number): LeagueSeasonAverages => ({
	league: "NBA",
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
});

const line = (start: number, games = 70, over: Partial<SeasonStats> = {}): SeasonStats => ({
	season: start,
	games_played: games,
	min: 30,
	fgm: 5,
	fga: 11,
	fg_pct: 0.45,
	fg3m: 1.2,
	fg3a: 3.4,
	fg3_pct: 0.35,
	ftm: 2.2,
	fta: 2.9,
	ft_pct: 0.76,
	oreb: 1.3,
	dreb: 4.1,
	reb: 5.4,
	ast: 2.7,
	stl: 1,
	blk: 0.6,
	turnover: 1.8,
	pf: 2.5,
	pts: 13.4,
	...over,
});

const team = (code: string, roster: string[], alternates: string[] = []): TeamSeason => ({
	code,
	franchise: code,
	name: `Team ${code}`,
	coachId: null,
	arena: null,
	roster,
	starters: 5,
	alternates,
});

const seasonFile = (year: number, teams: TeamSeason[]): TeamSeasonFile => ({
	version: 1,
	league: "NBA",
	year,
	label: `${year - 1}-${String(year).slice(2)}`,
	generatedAt: "",
	teams,
});

const players = "star,custom,vet,kid,rook";

describe("parseSeasonQuery", () => {
	it("reads the team-season to replace and the players in order", () => {
		expect(parseSeasonQuery({ season: "CHI-1996", players })).toEqual({
			code: "CHI",
			year: 1996,
			tokens: ["star", "custom", "vet", "kid", "rook"],
		});
	});

	it.each([
		[{ season: "CHI96", players }, "season must name a team-season"],
		[{ season: "chi-1996", players }, "season must name a team-season"],
		[{ season: "CHI-1996", opp: "CHI-1996", players }, "Give season or opp, not both"],
		[{ season: "CHI-1996", team: "GSW-2016" }, "Give season or opp, not both"],
		[{ season: "CHI-1996", players: "a,b,c,d" }, "players takes 5 to 15"],
		[{ season: "CHI-1996", players: "a,b,c,d,<script>" }, "isn't a player id"],
	])("refuses %j", (query, error) => {
		const result = parseSeasonQuery(query);
		expect(result).toHaveProperty("error");
		expect((result as { error: string }).error).toContain(error);
	});
});

describe("seasonCareerIds", () => {
	const file = seasonFile(1996, [
		team("CHI", ["only-chi", "both"], ["chi-alt"]),
		team("BOS", ["both", "bos"], ["bos-alt"]),
		team("LAL", ["lal", "bos"]),
	]);

	it("names every other team's players once, the replaced team's not at all, and no custom players", () => {
		const ids = seasonCareerIds({ code: "CHI", year: 1996, tokens: ["mine", "custom", "lal", "mine"] }, file, "CHI");
		expect(ids).toEqual(["mine", "lal", "both", "bos", "bos-alt"]);
	});

	it("still reads a replaced team's player the visitor picked", () => {
		const ids = seasonCareerIds({ code: "CHI", year: 1996, tokens: ["only-chi"] }, file, "CHI");
		expect(ids).toContain("only-chi");
		expect(ids).not.toContain("chi-alt");
	});
});

describe("buildSeason", () => {
	const envs = buildSimEnvs({ version: 1, generatedAt: "", seasons: [average(2026), average(1996), average(1997)] });
	const careers = new Map<string, SeasonStats[] | null>([
		["star", [line(1990, 80, { pts: 30, fga: 22, fgm: 11, min: 38 }), line(1995, 60)]],
		["vet", [line(2026, 5, { min: 36 }), line(2025, 75, { min: 24 })]],
		["kid", [line(2026, 4, { min: 20 })]],
		["rook", null],
		["bos", [line(1995)]],
		["lal", [line(1994), line(1995)]],
	]);
	const data: ExhibitionData = {
		envFor: envResolver(envs),
		teamFor: teamRatingsResolver({ version: 1, generatedAt: "", seasons: [], players: {} }),
		abaSeasons: new Set(),
		currentEndYear: 2027,
		people: new Map([["star", { name: "Star Player", position: "G" }]]),
		careers,
	};

	it("puts the visitor in the replaced team's place and every other team in its own season", () => {
		const file = seasonFile(1996, [team("BOS", ["bos"]), team("CHI", ["star"]), team("LAL", ["lal"])]);
		const body = buildSeason({ code: "CHI", year: 1996, tokens: ["star", "custom"] }, file, file.teams[1], data);
		expect(body.version).toBe(1);
		expect(body.env).toMatchObject({ league: "NBA", year: 1996 });
		expect(body.replaced).toEqual({ code: "CHI", name: "Team CHI", league: "NBA", year: 1996, label: "1995-96" });
		expect(body.teams.map((t) => t.code)).toEqual(["BOS", "LAL"]);
		for (const side of body.teams) {
			for (const p of side.players) expect(p.profile.season).toEqual({ league: "NBA", year: 1996 });
		}
		// The visitor's star plays his peak, not the season he was on CHI.
		expect(body.players.map((p) => [p.id, p.name, p.profile.season?.year ?? null])).toEqual([
			["star", "Star Player", 1991],
			["custom", null, null],
		]);
		expect(body.replacement).toBeDefined();
	});

	it("gives a current season's players last season's numbers until they have enough games", () => {
		const file = seasonFile(2027, [team("CHI", ["star"]), team("SAS", ["vet", "kid", "rook"])]);
		const body = buildSeason({ code: "CHI", year: 2027, tokens: ["star"] }, file, file.teams[0], data);
		expect(body.env).toMatchObject({ league: "NBA", year: 2026 });
		const [sas] = body.teams;
		expect(5).toBeLessThan(CURRENT_MIN_GAMES);
		expect(sas.players.map((p) => [p.id, p.profile.season?.year])).toEqual([
			["vet", 2026],
			["kid", 2027],
		]);
		expect(sas.missing).toBe(1);
	});
});
