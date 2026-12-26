import * as cheerio from "cheerio";
import { finishedSeasons, MIN_TEAMS_PER_SEASON } from "../../utilities/team-seasons";
import type { League, TeamRatingsFile, TeamRatingsSeason, TeamSeasonRatings } from "../../models/sim";

export const TEAM_RATINGS_KEY = "sim/team-ratings.json";

const RATING_RANGE = [70, 140] as const;

const cellNumber = (text: string) => {
	const trimmed = text.trim();
	return trimmed === "" ? null : Number(trimmed);
};

/**
 * Every team's record and offensive and defensive ratings from
 * `table#advanced-team` of /leagues/{L}_{Y}.html. A blank rating is null; text
 * where a number belongs is NaN, for the file checks to catch.
 */
export const parseTeamRatings = (body: string): TeamSeasonRatings[] => {
	const $ = cheerio.load(body);
	const teams: TeamSeasonRatings[] = [];
	for (const tr of $("table#advanced-team > tbody > tr")) {
		const row = $(tr);
		const code = row
			.find('[data-stat="team"] a')
			.attr("href")
			?.match(/\/teams\/([A-Z0-9]+)\/\d{4}\.html/)?.[1];
		if (!code) continue;
		const cell = (stat: string) => cellNumber(row.find(`[data-stat="${stat}"]`).text());
		teams.push({
			code,
			wins: cell("wins"),
			losses: cell("losses"),
			ortg: cell("off_rtg"),
			drtg: cell("def_rtg"),
		});
	}
	return teams;
};

export interface SeasonInput {
	league: League;
	year: number;
	teams: TeamSeasonRatings[];
	// The season's team-season file rosters.
	rosters: { code: string; roster: string[] }[];
}

const round = (n: number) => Math.round(n * 10000) / 10000;

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/**
 * The file for every finished season, with the problems that should stop it
 * being written: a season missing or listed twice, too few teams, a record
 * or rating that isn't a sane number, or teams that don't match the
 * season's rosters.
 */
export const buildTeamRatingsFile = (
	inputs: SeasonInput[],
	lastFinishedYear: number,
	generatedAt: string,
): { file: TeamRatingsFile; problems: string[] } => {
	const problems: string[] = [];
	const label = (s: { league: League; year: number }) => `${s.league}-${s.year}`;
	const seen = new Map<string, number>();
	for (const input of inputs) seen.set(label(input), (seen.get(label(input)) ?? 0) + 1);
	for (const [key, count] of seen) if (count > 1) problems.push(`${key}: listed ${count} times`);
	for (const expected of finishedSeasons(lastFinishedYear)) {
		if (!seen.has(label(expected))) problems.push(`${label(expected)}: missing`);
	}

	const seasons: TeamRatingsSeason[] = [];
	// Every rated team-season each player-season is listed on. Keyed without
	// the league, so a player on an NBA and an ABA roster the same year
	// (each rated against its own league) averages the two.
	const listed = new Map<string, [number, number][]>();
	for (const input of inputs) {
		const key = label(input);
		if (input.year > lastFinishedYear) continue;
		if (input.teams.length < MIN_TEAMS_PER_SEASON) problems.push(`${key}: only ${input.teams.length} teams`);
		for (const team of input.teams) {
			const where = `${key} ${team.code}`;
			const { wins, losses } = team;
			if (wins === null && losses === null) {
				// No record on the page; calibration can't use the team.
			} else if (!(Number.isInteger(wins) && Number.isInteger(losses) && wins! >= 0 && losses! >= 0)) {
				problems.push(`${where}: record ${wins}-${losses} is not a record`);
			} else if (wins! + losses! === 0) {
				problems.push(`${where}: played no games`);
			}
			for (const stat of ["ortg", "drtg"] as const) {
				const value = team[stat];
				if (value !== null && !(value >= RATING_RANGE[0] && value <= RATING_RANGE[1])) {
					problems.push(`${where}: ${stat} ${value} is outside ${RATING_RANGE.join("-")}`);
				}
			}
		}
		const codes = new Set(input.teams.map((t) => t.code));
		const rosterCodes = new Set(input.rosters.map((r) => r.code));
		const unmatched = [...codes].filter((c) => !rosterCodes.has(c)).concat([...rosterCodes].filter((c) => !codes.has(c)));
		if (unmatched.length) problems.push(`${key}: teams and rosters disagree on ${unmatched.sort().join(", ")}`);
		seasons.push({ league: input.league, year: input.year, teams: input.teams });

		// Only seasons where every team is rated: a partial season would
		// measure each team against the wrong league average. The league
		// average is the plain mean over teams, close enough to the
		// possession-weighted one for an index.
		const rated = input.teams.filter((t) => t.ortg !== null && t.drtg !== null);
		if (rated.length === 0 || rated.length < input.teams.length) continue;
		const lgOff = mean(rated.map((t) => t.ortg!));
		const lgDef = mean(rated.map((t) => t.drtg!));
		const byCode = new Map(rated.map((t) => [t.code, t]));
		for (const { code, roster } of input.rosters) {
			const team = byCode.get(code);
			if (!team) continue;
			for (const id of roster) {
				const key = `${id}:${input.year}`;
				listed.set(key, [...(listed.get(key) ?? []), [team.ortg! / lgOff, team.drtg! / lgDef]]);
			}
		}
	}
	const players: Record<string, [number, number]> = {};
	for (const [key, ratings] of listed) {
		players[key] = [round(mean(ratings.map((r) => r[0]))), round(mean(ratings.map((r) => r[1])))];
	}

	seasons.sort((a, b) => b.year - a.year || a.league.localeCompare(b.league));
	return { file: { version: 1, generatedAt, seasons, players }, problems };
};
