import { describe, it, expect } from "vitest";
import { buildLeagueEnvFile, parseLeagueAverages } from "../../scripts/lib/leagueEnv";
import type { LeagueSeasonAverages } from "../../models/sim";

// Hand-written in the shape of basketball-reference.com's League Averages
// pages; no copy of a real page is kept in the repo.
const page = (rows: string) => `
<html><body>
<table class="stats_table sortable " id="stats-Regular-Season">
	<thead><tr><th data-stat="ranker">Rk</th><th data-stat="season">Season</th></tr></thead>
	<tbody>${rows}</tbody>
</table>
<table class="stats_table sortable " id="stats-Playoffs">
	<tbody>${seasonRow({ year: 1996, pts: "99.0" })}</tbody>
</table>
</body></html>
`;

const cells = {
	mp_per_g: "241.0",
	fg_per_g: "37.0",
	fga_per_g: "80.0",
	fg3_per_g: "5.0",
	fg3a_per_g: "14.0",
	ft_per_g: "18.0",
	fta_per_g: "24.0",
	orb_per_g: "12.0",
	drb_per_g: "29.0",
	trb_per_g: "41.0",
	ast_per_g: "22.0",
	stl_per_g: "8.0",
	blk_per_g: "5.0",
	tov_per_g: "15.0",
	pf_per_g: "21.0",
	pts_per_g: "97.0",
	pace: "91.0",
};

const seasonRow = ({
	year,
	league = "NBA",
	pts = "97.0",
	blank = [] as string[],
	values = {} as Record<string, string>,
}: {
	year: number;
	league?: string;
	pts?: string;
	blank?: string[];
	values?: Record<string, string>;
}) => {
	const all: Record<string, string> = { ...cells, pts_per_g: pts, ...values };
	for (const stat of blank) all[stat] = "";
	const label = `${year - 1}-${String(year % 100).padStart(2, "0")}`;
	return `
	<tr>
		<th data-stat="ranker">1</th>
		<td data-stat="season"><a href="/leagues/${league}_${year}.html">${label}</a></td>
		<td data-stat="lg_id"><a href="/leagues/${league}_${year}.html">${league}</a></td>
		${Object.entries(all)
			.map(([stat, value]) => `<td class="right ${value ? "" : "iz"}" data-stat="${stat}">${value}</td>`)
			.join("")}
	</tr>`;
};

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
