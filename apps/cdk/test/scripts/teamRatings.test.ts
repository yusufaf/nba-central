import { describe, it, expect } from "vitest";
import { buildTeamRatingsFile, parseTeamRatings, type SeasonInput } from "../../scripts/lib/teamRatings";
import { finishedSeasons } from "../../utilities/team-seasons";
import type { TeamSeasonRatings } from "../../models/sim";

// Hand-written in the shape of a league season page's advanced team table;
// no copy of a real page is kept in the repo.
const row = (code: string, cells: Record<string, string>) => `
	<tr>
		<th data-stat="ranker">1</th>
		<td data-stat="team"><a href="/teams/${code}/1996.html">Team ${code}</a>*</td>
		${Object.entries(cells)
			.map(([stat, value]) => `<td data-stat="${stat}">${value}</td>`)
			.join("")}
	</tr>`;

const page = (rows: string) => `<table id="advanced-team"><tbody>${rows}</tbody></table>`;

describe("parseTeamRatings", () => {
	it("reads each team's record and ratings, skipping the league average row", () => {
		const teams = parseTeamRatings(
			page(`
				${row("CHI", { wins: "72", losses: "10", off_rtg: "115.2", def_rtg: "101.8" })}
				${row("PIT", { wins: "", losses: "", off_rtg: "", def_rtg: "" })}
				<tr><th data-stat="ranker"></th><td data-stat="team">League Average</td><td data-stat="off_rtg">107.6</td></tr>
			`),
		);
		expect(teams).toEqual([
			{ code: "CHI", wins: 72, losses: 10, ortg: 115.2, drtg: 101.8 },
			{ code: "PIT", wins: null, losses: null, ortg: null, drtg: null },
		]);
	});

	it("reads text in a number cell as NaN", () => {
		const [team] = parseTeamRatings(page(row("CHI", { wins: "72", losses: "10", off_rtg: "n/a", def_rtg: "101.8" })));
		expect(team.ortg).toBeNaN();
	});
});

const team = (
	code: string,
	ortg: number | null,
	drtg: number | null,
	wins: number | null = 41,
	losses: number | null = 41,
): TeamSeasonRatings => ({
	code,
	wins,
	losses,
	ortg,
	drtg,
});

// Five teams a season, the fewest a season may have.
const season = (league: SeasonInput["league"], year: number, teams?: TeamSeasonRatings[]): SeasonInput => {
	const rows = teams ?? ["A", "B", "C", "D", "E"].map((code) => team(code, null, null));
	return {
		league,
		year,
		teams: rows,
		rosters: rows.map((t) => ({ code: t.code, roster: [`${t.code.toLowerCase()}1`, `${t.code.toLowerCase()}2`] })),
	};
};

const allSeasons = (lastFinishedYear: number) => finishedSeasons(lastFinishedYear).map((s) => season(s.league, s.year));

describe("buildTeamRatingsFile", () => {
	it("rates each listed player by his teams against the league, averaging a traded player's", () => {
		const rated = season("NBA", 1980, [
			team("A", 110, 100),
			team("B", 100, 110),
			team("C", 105, 105),
			team("D", 105, 105),
			team("E", 105, 105),
		]);
		rated.rosters[0].roster.push("moved1");
		rated.rosters[1].roster.push("moved1");
		const inputs = allSeasons(1980).map((s) => (s.league === "NBA" && s.year === 1980 ? rated : s));
		const { file, problems } = buildTeamRatingsFile(inputs, 1980, "2026-12-01T00:00:00.000Z");
		expect(problems).toEqual([]);
		expect(file.seasons[0]).toMatchObject({ league: "NBA", year: 1980 });
		expect(file.players["a1:1980"]).toEqual([1.0476, 0.9524]);
		expect(file.players["b1:1980"]).toEqual([0.9524, 1.0476]);
		expect(file.players["moved1:1980"]).toEqual([1, 1]);
		// Seasons without ratings keep their records but rate no players.
		expect(file.players["a1:1979"]).toBeUndefined();
	});

	it("averages a player listed on an NBA and an ABA roster the same year", () => {
		const rated = (league: SeasonInput["league"], first: number) =>
			season(league, 1975, [
				team("A", first, 100),
				team("B", 200 - first, 100),
				team("C", 100, 100),
				team("D", 100, 100),
				team("E", 100, 100),
			]);
		const nba = rated("NBA", 110);
		const aba = rated("ABA", 90);
		nba.rosters[0].roster.push("both1");
		aba.rosters[0].roster.push("both1");
		const inputs = allSeasons(1980).map((s) => (s.year === 1975 ? (s.league === "NBA" ? nba : aba) : s));
		const { file, problems } = buildTeamRatingsFile(inputs, 1980, "");
		expect(problems).toEqual([]);
		expect(file.players["both1:1975"]).toEqual([1, 1]);
	});

	it("rates nobody in a season where only some teams have ratings", () => {
		const partial = season("NBA", 1980, [
			team("A", 110, 100),
			team("B", null, null),
			team("C", 105, 105),
			team("D", 105, 105),
			team("E", 105, 105),
		]);
		const inputs = allSeasons(1980).map((s) => (s.league === "NBA" && s.year === 1980 ? partial : s));
		const { file, problems } = buildTeamRatingsFile(inputs, 1980, "");
		expect(problems).toEqual([]);
		expect(file.players).toEqual({});
	});

	it("reports a missing or doubled season, a bad record or rating, and rosters that disagree", () => {
		const inputs = allSeasons(1980).filter((s) => !(s.league === "ABA" && s.year === 1970));
		inputs.push(season("NBA", 1975));
		const bad = inputs.findIndex((s) => s.league === "NBA" && s.year === 1980);
		inputs[bad] = {
			...season("NBA", 1980, [
				team("A", 160, 100),
				team("B", Number.NaN, 100),
				team("C", 105, 105, 0, 0),
				team("D", 105, 105, 40.5, 41),
				team("E", 105, 105, null, null),
			]),
			rosters: ["A", "B", "C", "D", "X"].map((code) => ({ code, roster: [] })),
		};
		const { problems } = buildTeamRatingsFile(inputs, 1980, "");
		expect(problems).toEqual([
			"NBA-1975: listed 2 times",
			"ABA-1970: missing",
			"NBA-1980 A: ortg 160 is outside 70-140",
			"NBA-1980 B: ortg NaN is outside 70-140",
			"NBA-1980 C: played no games",
			"NBA-1980 D: record 40.5-41 is not a record",
			"NBA-1980: teams and rosters disagree on E, X",
		]);
	});

	it("reports a season with too few teams", () => {
		const inputs = allSeasons(1980).map((s) =>
			s.league === "BAA" && s.year === 1947 ? season("BAA", 1947, [team("A", null, null)]) : s,
		);
		expect(buildTeamRatingsFile(inputs, 1980, "").problems).toEqual(["BAA-1947: only 1 teams"]);
	});
});
