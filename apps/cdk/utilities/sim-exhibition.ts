// The pure half of getSimProfiles: reading the query, finding the opponent's
// team-season, and building both sides' profiles for an exhibition game.

import type { League, SimEnv, SimPlayerProfile, SimProfilesResponse } from "../models/sim";
import type { TeamSeason, TeamSeasonFile, TeamSeasonsIndex } from "../models/team-seasons";
import type { SeasonStats } from "./player-stats";
import { buildProfile, replacementProfile, type TeamRatings } from "./sim-profiles";

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 15;
// A custom player has no career, so the visitor's link names it only by this.
export const CUSTOM_TOKEN = "custom";
// A current-season opponent plays a player's previous season until he has
// this many games, rather than a few weeks' noise.
export const CURRENT_MIN_GAMES = 15;

// getPlayerStats' id rule.
const ID_PATTERN = /^[a-z0-9.'-]+$/i;
const OPPONENT_PATTERN = /^([A-Z]{3})-(\d{4})$/;

export interface ExhibitionRequest {
	code: string;
	year: number;
	// BBRef ids or CUSTOM_TOKEN, in roster order. A player may appear twice:
	// the builder lets a visitor add him to two slots.
	tokens: string[];
}

/** The request, or why it was refused. */
export const parseExhibitionQuery = (
	query: Record<string, string | undefined> | null | undefined,
): ExhibitionRequest | { error: string } => {
	const opponent = OPPONENT_PATTERN.exec(query?.opp ?? "");
	if (!opponent) return { error: "opp must name a team-season, e.g. CHI-1996" };
	const tokens = (query?.players ?? "").split(",").map((t) => t.trim());
	if (tokens.length < MIN_PLAYERS || tokens.length > MAX_PLAYERS) {
		return { error: `players takes ${MIN_PLAYERS} to ${MAX_PLAYERS} comma-separated ids` };
	}
	if (tokens.some((t) => t !== CUSTOM_TOKEN && !ID_PATTERN.test(t))) {
		return { error: "players holds an id that isn't a player id" };
	}
	return { code: opponent[1], year: Number(opponent[2]), tokens };
};

/**
 * Where a team-season's roster lives: a finished season's file, or the
 * current season's (path null). Around the rollover the index can already
 * hold the season current.json still describes, and the finished file wins,
 * as in apps/web's seasonChoices.
 */
export const findOpponentSeason = (
	index: TeamSeasonsIndex,
	current: TeamSeasonFile | null,
	code: string,
	year: number,
): { path: string | null } | null => {
	const finished = index.seasons.find((s) => s.year === year && s.teams.some((t) => t.code === code));
	if (finished) return { path: finished.path };
	if (current?.year === year && current.teams.some((t) => t.code === code)) return { path: null };
	return null;
};

/**
 * The opponent's players in roster order. A roster id with no career gives
 * its spot to the next alternate that has one (apps/web's rosterSlots rule);
 * one with neither is left out and counted, and the rotation fills its
 * minutes with reserves.
 */
export const opponentRoster = (team: TeamSeason, known: (id: string) => boolean): { ids: string[]; missing: number } => {
	const alternates = team.alternates.filter((id) => known(id) && !team.roster.includes(id));
	const ids: string[] = [];
	let missing = 0;
	for (const id of team.roster) {
		const pick = known(id) ? id : alternates.shift();
		if (pick && !ids.includes(pick)) ids.push(pick);
		else if (!pick) missing += 1;
	}
	return { ids, missing };
};

export interface ExhibitionData {
	envFor: (league: League, year: number) => SimEnv;
	teamFor: (id: string, year: number) => TeamRatings | null;
	abaSeasons: ReadonlySet<string>;
	currentEndYear: number;
	// players.json, by id.
	people: ReadonlyMap<string, { name: string; position: string | null }>;
	// The snapshot's careers; a missing id or null has none.
	careers: ReadonlyMap<string, SeasonStats[] | null>;
}

/**
 * Whether the snapshot has a season with games for him up to `year` (an end
 * year), the season his profile would be built from.
 */
export const playedBy = (careers: ExhibitionData["careers"], id: string, year: number) =>
	careers.get(id)?.some((s) => s.games_played > 0 && s.season + 1 <= year) ?? false;

/** Both sides of the game, ready for the engine. */
export const buildExhibition = (
	request: ExhibitionRequest,
	file: TeamSeasonFile,
	team: TeamSeason,
	data: ExhibitionData,
): SimProfilesResponse => {
	const { envFor, abaSeasons, currentEndYear, people, careers } = data;
	// team-ratings.json holds finished seasons only, so a current season
	// borrows his teams' ratings from the season before.
	const teamFor = (id: string, year: number) =>
		data.teamFor(id, year) ?? (year >= currentEndYear ? data.teamFor(id, year - 1) : null);
	const player = (id: string, pick: number | "peak", minGames = 0): SimPlayerProfile => ({
		id,
		name: people.get(id)?.name ?? null,
		profile: buildProfile(
			{ id, stats: careers.get(id) ?? null, pick, position: people.get(id)?.position ?? null, minGames },
			envFor,
			abaSeasons,
			currentEndYear,
			teamFor,
		),
	});

	const isCurrent = file.year >= currentEndYear;
	const roster = opponentRoster(team, (id) => playedBy(careers, id, file.year));
	return {
		version: 1,
		env: envFor(file.league, file.year),
		replacement: replacementProfile("replacement"),
		players: request.tokens.map((token) =>
			token === CUSTOM_TOKEN
				? { id: token, name: null, profile: replacementProfile(token) }
				: player(token, "peak"),
		),
		opponent: {
			code: team.code,
			name: team.name,
			league: file.league,
			year: file.year,
			label: file.label,
			players: roster.ids.map((id) => player(id, file.year, isCurrent ? CURRENT_MIN_GAMES : 0)),
			missing: roster.missing,
		},
	};
};
