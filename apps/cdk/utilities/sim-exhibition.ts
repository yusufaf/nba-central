// The pure half of getSimProfiles: reading the query, finding a team-season
// (the opponent's, and the user's side's when it is a real one too), and
// building both sides' profiles for an exhibition game.

import type { League, SimEnv, SimPlayerProfile, SimProfilesResponse, SimSeasonSide } from "../models/sim";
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
const TEAM_SEASON_PATTERN = /^([A-Z]{3})-(\d{4})$/;

export interface TeamSeasonRef {
	code: string;
	year: number;
}

/** A team-season named in a link, e.g. CHI-1996, or null. */
export const parseTeamSeason = (value: string | undefined): TeamSeasonRef | null => {
	const match = TEAM_SEASON_PATTERN.exec(value ?? "");
	return match ? { code: match[1], year: Number(match[2]) } : null;
};

/** The visitor's player ids, or why they were refused. */
export const parsePlayerTokens = (value: string | undefined): string[] | { error: string } => {
	const tokens = (value ?? "").split(",").map((t) => t.trim());
	if (tokens.length < MIN_PLAYERS || tokens.length > MAX_PLAYERS) {
		return { error: `players takes ${MIN_PLAYERS} to ${MAX_PLAYERS} comma-separated ids` };
	}
	if (tokens.some((t) => t !== CUSTOM_TOKEN && !ID_PATTERN.test(t))) {
		return { error: "players holds an id that isn't a player id" };
	}
	return tokens;
};

export interface ExhibitionRequest {
	code: string;
	year: number;
	// BBRef ids or CUSTOM_TOKEN, in roster order; [] when team is set. A
	// player may appear twice: the builder lets a visitor add him to two slots.
	tokens: string[];
	// The user's side as a real team-season, instead of tokens.
	team: TeamSeasonRef | null;
}

/** The request, or why it was refused. */
export const parseExhibitionQuery = (
	query: Record<string, string | undefined> | null | undefined,
): ExhibitionRequest | { error: string } => {
	const opponent = parseTeamSeason(query?.opp);
	if (!opponent) return { error: "opp must name a team-season, e.g. CHI-1996" };
	const { code, year } = opponent;
	if (query?.team !== undefined) {
		if (query.players !== undefined) return { error: "Give players or team, not both" };
		const team = parseTeamSeason(query.team);
		if (!team) return { error: "team must name a team-season, e.g. CHI-1996" };
		return { code, year, tokens: [], team };
	}
	const tokens = parsePlayerTokens(query?.players);
	if ("error" in tokens) return tokens;
	return { code, year, tokens, team: null };
};

/**
 * Where a team-season's roster lives: a finished season's file, or the
 * current season's (path null). Around the rollover the index can already
 * hold the season current.json still describes, and the finished file wins,
 * as in apps/web's seasonChoices.
 */
export const findTeamSeason = (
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
 * A team-season's players in roster order, for either side. A roster id with
 * no career gives its spot to the next alternate that has one (apps/web's
 * rosterSlots rule); one with neither is left out and counted, and the
 * rotation fills its minutes with reserves.
 */
export const seasonRoster = (team: TeamSeason, known: (id: string) => boolean): { ids: string[]; missing: number } => {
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

/** A team-season and the file it was read from. */
export interface SeasonPick {
	file: TeamSeasonFile;
	team: TeamSeason;
}

/**
 * Profile builders over one snapshot: the visitor's players at their peaks,
 * and a real team-season's roster in its own season.
 */
export const profileBuilders = (data: ExhibitionData) => {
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

	const visitorPlayer = (token: string): SimPlayerProfile =>
		token === CUSTOM_TOKEN ? { id: token, name: null, profile: replacementProfile(token) } : player(token, "peak");

	const seasonSide = (pick: SeasonPick): SimSeasonSide => {
		const isCurrent = pick.file.year >= currentEndYear;
		const roster = seasonRoster(pick.team, (id) => playedBy(careers, id, pick.file.year));
		return {
			code: pick.team.code,
			name: pick.team.name,
			league: pick.file.league,
			year: pick.file.year,
			label: pick.file.label,
			players: roster.ids.map((id) => player(id, pick.file.year, isCurrent ? CURRENT_MIN_GAMES : 0)),
			missing: roster.missing,
		};
	};

	return { visitorPlayer, seasonSide };
};

/**
 * Both sides of the game, ready for the engine. `visitor` is the user's side
 * when it is a real team-season too; it plays its own season.
 */
export const buildExhibition = (
	request: ExhibitionRequest,
	file: TeamSeasonFile,
	team: TeamSeason,
	data: ExhibitionData,
	visitor: SeasonPick | null = null,
): SimProfilesResponse => {
	const { envFor } = data;
	const { visitorPlayer, seasonSide } = profileBuilders(data);
	return {
		version: 1,
		env: envFor(file.league, file.year),
		replacement: replacementProfile("replacement"),
		players: request.tokens.map(visitorPlayer),
		opponent: seasonSide({ file, team }),
		...(visitor ? { team: { ...seasonSide(visitor), env: envFor(visitor.file.league, visitor.file.year) } } : {}),
	};
};
