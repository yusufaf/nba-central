import { describe, it, expect } from "vitest";
import {
	buildExhibition,
	CURRENT_MIN_GAMES,
	findTeamSeason,
	seasonRoster,
	parseExhibitionQuery,
	type ExhibitionData,
} from "../../utilities/sim-exhibition";
import { buildSimEnvs, envResolver, teamRatingsResolver } from "../../utilities/sim-profiles";
import type { SeasonStats } from "../../utilities/player-stats";
import type { LeagueSeasonAverages } from "../../models/sim";
import type { TeamSeason, TeamSeasonFile, TeamSeasonsIndex } from "../../models/team-seasons";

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

describe("parseExhibitionQuery", () => {
	const five = "a01,b01,c01,d01,e01";

	it("reads the opponent and the players in order", () => {
		expect(parseExhibitionQuery({ opp: "CHI-1996", players: `${five},custom,a01` })).toEqual({
			code: "CHI",
			year: 1996,
			tokens: ["a01", "b01", "c01", "d01", "e01", "custom", "a01"],
			team: null,
		});
	});

	it("reads a team-season for the user's side instead of players", () => {
		expect(parseExhibitionQuery({ opp: "GSW-2016", team: "CHI-1996" })).toEqual({
			code: "GSW",
			year: 2016,
			tokens: [],
			team: { code: "CHI", year: 1996 },
		});
	});

	it.each([
		[{ players: five }],
		[{ opp: "chi-1996", players: five }],
		[{ opp: "CHI-96", players: five }],
		[{ opp: "CHI-1996", players: "a01,b01,c01,d01" }],
		[{ opp: "CHI-1996", players: Array.from({ length: 16 }, (_, i) => `p${i}`).join(",") }],
		[{ opp: "CHI-1996", players: "a01,b01,c01,d01,<script>" }],
		[{ opp: "CHI-1996", players: "a01,b01,c01,d01," }],
		[{ opp: "CHI-1996", team: "chi-1996" }],
		[{ opp: "CHI-1996", team: "CHI-96" }],
		[{ opp: "CHI-1996", team: "CHI-1996", players: five }],
	])("refuses %j", (query) => {
		expect(parseExhibitionQuery(query)).toHaveProperty("error");
	});

	it("refuses a missing query", () => {
		expect(parseExhibitionQuery(null)).toHaveProperty("error");
	});
});

describe("findTeamSeason", () => {
	const index: TeamSeasonsIndex = {
		version: 1,
		generatedAt: "",
		seasons: [
			{ league: "NBA", year: 2026, label: "2025-26", path: "team-seasons/NBA-2026.json", teams: [{ code: "SAS", franchise: "SAS", name: "" }] },
			{ league: "ABA", year: 1975, label: "1974-75", path: "team-seasons/ABA-1975.json", teams: [{ code: "INA", franchise: "IND", name: "" }] },
			{ league: "NBA", year: 1975, label: "1974-75", path: "team-seasons/NBA-1975.json", teams: [{ code: "BOS", franchise: "BOS", name: "" }] },
		],
	};

	it("finds a finished season in whichever league has the code", () => {
		expect(findTeamSeason(index, null, "INA", 1975)).toEqual({ path: "team-seasons/ABA-1975.json" });
		expect(findTeamSeason(index, null, "BOS", 1975)).toEqual({ path: "team-seasons/NBA-1975.json" });
	});

	it("falls back to the current season's file", () => {
		const current = seasonFile(2027, [team("SAS", [])]);
		expect(findTeamSeason(index, current, "SAS", 2027)).toEqual({ path: null });
	});

	it("prefers the finished file when current.json still holds that season", () => {
		const current = seasonFile(2026, [team("SAS", [])]);
		expect(findTeamSeason(index, current, "SAS", 2026)).toEqual({ path: "team-seasons/NBA-2026.json" });
	});

	it("finds nothing for an unknown team-season", () => {
		expect(findTeamSeason(index, null, "XYZ", 1996)).toBeNull();
		expect(findTeamSeason(index, seasonFile(2027, [team("SAS", [])]), "SAS", 2028)).toBeNull();
	});
});

describe("seasonRoster", () => {
	it("swaps the next alternate in for a player with no career, and counts a spot nobody fills", () => {
		const known = new Set(["a", "c", "x"]);
		const roster = seasonRoster(team("T", ["a", "b", "c", "d"], ["a", "y", "x"]), (id) => known.has(id));
		expect(roster).toEqual({ ids: ["a", "x", "c"], missing: 1 });
	});
});

describe("buildExhibition", () => {
	const envs = buildSimEnvs({ version: 1, generatedAt: "", seasons: [average(2026), average(1996)] });
	const careers = new Map<string, SeasonStats[] | null>([
		["star", [line(1990, 80, { pts: 30, fga: 22, fgm: 11, min: 38 }), line(1995, 60)]],
		["vet", [line(2026, 5, { min: 36 }), line(2025, 75, { min: 24 })]],
		["kid", [line(2026, 4, { min: 20 })]],
		["rook", null],
	]);
	const data: ExhibitionData = {
		envFor: envResolver(envs),
		teamFor: teamRatingsResolver({
			version: 1,
			generatedAt: "",
			seasons: [],
			players: { "vet:2026": [1.05, 0.95], "star:1991": [1.1, 0.9] },
		}),
		abaSeasons: new Set(),
		currentEndYear: 2027,
		people: new Map([
			["star", { name: "Star Player", position: "G" }],
			["vet", { name: "Vet Player", position: "F" }],
		]),
		careers,
	};

	it("plays the visitor's players at their peaks and custom ones at replacement level", () => {
		const file = seasonFile(1996, [team("CHI", ["star"])]);
		const body = buildExhibition(
			{ code: "CHI", year: 1996, tokens: ["star", "custom", "star", "rook", "nobody"] },
			file,
			file.teams[0],
			data,
		);
		expect(body.env).toMatchObject({ league: "NBA", year: 1996 });
		expect(body.players.map((p) => [p.id, p.name, p.profile.season?.year ?? null])).toEqual([
			["star", "Star Player", 1991],
			["custom", null, null],
			["star", "Star Player", 1991],
			["rook", null, null],
			["nobody", null, null],
		]);
		expect(body.players[0].profile.indices).toMatchObject({ off: 1.1, def: 0.9 });
		// The opponent plays that season, not his peak.
		expect(body.opponent.players[0].profile.season).toEqual({ league: "NBA", year: 1996 });
	});

	it("gives a current-season opponent last season's numbers until a player has enough games", () => {
		const file = seasonFile(2027, [team("SAS", ["vet", "kid", "rook"])]);
		const body = buildExhibition({ code: "SAS", year: 2027, tokens: ["star"] }, file, file.teams[0], data);
		expect(body.env).toMatchObject({ league: "NBA", year: 2026 });
		const [vet, kid] = body.opponent.players;
		expect(5).toBeLessThan(CURRENT_MIN_GAMES);
		expect(vet.profile.season).toEqual({ league: "NBA", year: 2026 });
		expect(vet.profile.indices).toMatchObject({ off: 1.05, def: 0.95 });
		// Nothing older to fall back to, so his few games it is.
		expect(kid.profile.season).toEqual({ league: "NBA", year: 2027 });
		expect(body.opponent).toMatchObject({ code: "SAS", missing: 1, label: "2026-27" });
	});

	it("borrows a current season's team ratings from the season before", () => {
		const file = seasonFile(2027, [team("SAS", ["vet"])]);
		const veteran = new Map(careers).set("vet", [line(2026, 40, { min: 36 })]);
		const body = buildExhibition({ code: "SAS", year: 2027, tokens: ["star"] }, file, file.teams[0], {
			...data,
			careers: veteran,
		});
		expect(body.opponent.players[0].profile.season).toEqual({ league: "NBA", year: 2027 });
		expect(body.opponent.players[0].profile.indices).toMatchObject({ off: 1.05, def: 0.95 });
	});

	it("counts a roster player whose only seasons come later as missing", () => {
		const file = seasonFile(1996, [team("CHI", ["star", "vet"])]);
		const body = buildExhibition({ code: "CHI", year: 1996, tokens: ["star"] }, file, file.teams[0], data);
		expect(body.opponent.players.map((p) => p.id)).toEqual(["star"]);
		expect(body.opponent.missing).toBe(1);
	});

	it("sends one season's environment and the asked-for players' indices, nothing else", () => {
		const file = seasonFile(1996, [team("CHI", ["star"])]);
		const body = buildExhibition({ code: "CHI", year: 1996, tokens: ["star"] }, file, file.teams[0], data);
		expect(Object.keys(body).sort()).toEqual(["env", "opponent", "players", "replacement", "version"]);
		expect(body.env).toEqual(data.envFor("NBA", 1996));
		const text = JSON.stringify(body);
		expect(text).not.toContain("vet");
		// No career line leaves, only indices.
		expect(text).not.toMatch(/"(games_played|fgm|turnover)":/);
	});

	it("plays two real team-seasons, each in its own season", () => {
		const home = seasonFile(1996, [team("CHI", ["star"])]);
		const away = seasonFile(2026, [team("SAS", ["vet"])]);
		const body = buildExhibition(
			{ code: "SAS", year: 2026, tokens: [], team: { code: "CHI", year: 1996 } },
			away,
			away.teams[0],
			data,
			{ file: home, team: home.teams[0] },
		);
		expect(body.players).toEqual([]);
		expect(body.env).toMatchObject({ league: "NBA", year: 2026 });
		expect(body.team).toMatchObject({ code: "CHI", year: 1996, label: "1995-96", missing: 0 });
		expect(body.team?.env).toEqual(data.envFor("NBA", 1996));
		expect(body.team?.players[0].profile.season).toEqual({ league: "NBA", year: 1996 });
		expect(body.opponent.players[0].profile.season).toEqual({ league: "NBA", year: 2026 });
		expect(Object.keys(body).sort()).toEqual(["env", "opponent", "players", "replacement", "team", "version"]);
	});

	it("plays a mirror match", () => {
		const file = seasonFile(1996, [team("CHI", ["star"])]);
		const body = buildExhibition(
			{ code: "CHI", year: 1996, tokens: [], team: { code: "CHI", year: 1996 } },
			file,
			file.teams[0],
			data,
			{ file, team: file.teams[0] },
		);
		expect(body.team?.players.map((p) => p.id)).toEqual(body.opponent.players.map((p) => p.id));
		expect(body.team?.env).toEqual(body.env);
	});

	it("measures a current-season team side against the latest finished season", () => {
		const home = seasonFile(2027, [team("SAS", ["vet"])]);
		const away = seasonFile(1996, [team("CHI", ["star"])]);
		const body = buildExhibition(
			{ code: "CHI", year: 1996, tokens: [], team: { code: "SAS", year: 2027 } },
			away,
			away.teams[0],
			data,
			{ file: home, team: home.teams[0] },
		);
		expect(body.team?.env).toMatchObject({ league: "NBA", year: 2026 });
		expect(body.team?.players[0].profile.season).toEqual({ league: "NBA", year: 2026 });
	});
});
