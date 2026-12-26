// The pure half of getSimProfiles' season mode: reading the query, the
// careers to read, and every team's profiles for a season in which the
// user's team takes one real team's place.

import type { SimSeasonProfilesResponse } from "../models/sim";
import type { TeamSeason, TeamSeasonFile } from "../models/team-seasons";
import { replacementProfile } from "./sim-profiles";
import {
	CUSTOM_TOKEN,
	parsePlayerTokens,
	parseTeamSeason,
	profileBuilders,
	type ExhibitionData,
} from "./sim-exhibition";

export interface SeasonRequest {
	// The team-season the user's team replaces.
	code: string;
	year: number;
	// BBRef ids or CUSTOM_TOKEN, in roster order.
	tokens: string[];
}

/** The request, or why it was refused. */
export const parseSeasonQuery = (
	query: Record<string, string | undefined> | null | undefined,
): SeasonRequest | { error: string } => {
	if (query?.opp !== undefined || query?.team !== undefined) return { error: "Give season or opp, not both" };
	const season = parseTeamSeason(query?.season);
	if (!season) return { error: "season must name a team-season, e.g. CHI-1996" };
	const tokens = parsePlayerTokens(query?.players);
	if ("error" in tokens) return tokens;
	return { code: season.code, year: season.year, tokens };
};

/**
 * Every career the season needs, once each: DynamoDB refuses a batch that
 * names a key twice, and a traded player is on more than one roster.
 */
export const seasonCareerIds = (request: SeasonRequest, file: TeamSeasonFile, replacedCode: string): string[] => {
	const ids = new Set(request.tokens.filter((t) => t !== CUSTOM_TOKEN));
	for (const team of file.teams) {
		if (team.code === replacedCode) continue;
		for (const id of team.roster) ids.add(id);
		for (const id of team.alternates) ids.add(id);
	}
	return [...ids];
};

/**
 * Every other team of the season in its own season, and the visitor's
 * players at their peaks, all measured against the season's env.
 */
export const buildSeason = (
	request: SeasonRequest,
	file: TeamSeasonFile,
	replaced: TeamSeason,
	data: ExhibitionData,
): SimSeasonProfilesResponse => {
	const { visitorPlayer, seasonSide } = profileBuilders(data);
	return {
		version: 1,
		env: data.envFor(file.league, file.year),
		replacement: replacementProfile("replacement"),
		players: request.tokens.map(visitorPlayer),
		replaced: { code: replaced.code, name: replaced.name, league: file.league, year: file.year, label: file.label },
		teams: file.teams.filter((team) => team.code !== replaced.code).map((team) => seasonSide({ file, team })),
	};
};
