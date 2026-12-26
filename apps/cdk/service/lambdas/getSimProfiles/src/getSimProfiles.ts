import { Handler } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchGetCommand, DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { CurrentLeagueEnvFile, LeagueEnvFile, TeamRatingsFile } from "models/sim";
import type { TeamSeasonFile, TeamSeasonsIndex } from "models/team-seasons";
import { PLAYER_STATS_PK, PlayerStatsItem, SeasonStats, servableStats } from "utilities/player-stats";
import {
	buildSimEnvs,
	CURRENT_LEAGUE_ENV_KEY,
	envResolver,
	LEAGUE_ENV_KEY,
	qualifyingCurrentRow,
	teamRatingsResolver,
} from "utilities/sim-profiles";
import { buildSeason, parseSeasonQuery, seasonCareerIds } from "utilities/sim-season";
import {
	buildExhibition,
	CUSTOM_TOKEN,
	findTeamSeason,
	parseExhibitionQuery,
	type ExhibitionData,
	type SeasonPick,
} from "utilities/sim-exhibition";
import { CURRENT_TEAM_SEASON_KEY, TEAM_SEASONS_INDEX_KEY, teamSeasonKey } from "utilities/live-data";
import { currentSeasonEndYear } from "utilities/season";

// Both sides of an exhibition game as sim profiles: the visitor's players at
// their peaks, or a second real team-season's roster in its own season, and
// the opponent's roster in its season. The visitor's players are measured
// against the opponent's season; a real visitor's season env ships too, for
// its home games. With season= instead of opp=, every other team of that
// season in its own season, the visitor's players in the named team's place,
// all measured against that season. A current season is measured against its
// own averages so far once they have CURRENT_ENV_MIN_GAMES league games, and
// before that against the latest finished season. The sim files stay in the
// private bucket; only one season's baseline rates and each player's indices
// leave.
// Refusals are 400, never 403/404, which CloudFront turns into index.html.

const { MAIN_TABLE_NAME = "", staticDataBucket = "", assetsBucket = "" } = process.env;

const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const s3Client = new S3Client();

const CACHE_TTL_MS = 15 * 60 * 1000;
const ABA_YEARS = Array.from({ length: 9 }, (_, i) => 1968 + i);
const BATCH_GET_LIMIT = 100;
const BATCH_GET_RETRIES = 3;

const readJson = async <T>(bucket: string, key: string): Promise<T> => {
	const { Body } = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
	return JSON.parse(await Body!.transformToString()) as T;
};

const readJsonIfAny = <T>(bucket: string, key: string): Promise<T | null> =>
	readJson<T>(bucket, key).catch((err: { name?: string }) => {
		if (err?.name === "NoSuchKey") return null;
		throw err;
	});

// Optional input: anything wrong with it only costs the current season its own env.
const readCurrentEnv = (): Promise<CurrentLeagueEnvFile | null> =>
	readJsonIfAny<CurrentLeagueEnvFile>(staticDataBucket, CURRENT_LEAGUE_ENV_KEY).catch((err) => {
		console.error(`Ignoring ${CURRENT_LEAGUE_ENV_KEY}`, err);
		return null;
	});

// Both calls sit inside the try: a throw here would reject loadShared and fail
// every request until the file changed.
const simEnvs = (finished: LeagueEnvFile, current: CurrentLeagueEnvFile | null) => {
	try {
		const row = qualifyingCurrentRow(current, finished);
		if (row) return buildSimEnvs(finished, row);
	} catch (err) {
		console.error("Ignoring the current league env", err);
	}
	return buildSimEnvs(finished);
};

interface Shared {
	envFor: ExhibitionData["envFor"];
	teamFor: ExhibitionData["teamFor"];
	abaSeasons: Set<string>;
	people: Map<string, { name: string; position: string | null }>;
	index: TeamSeasonsIndex;
	current: TeamSeasonFile | null;
}

const loadShared = async (): Promise<Shared> => {
	const [leagueEnv, currentEnv, ratings, players, index, current, abaFiles] = await Promise.all([
		readJson<LeagueEnvFile>(staticDataBucket, LEAGUE_ENV_KEY),
		readCurrentEnv(),
		readJson<TeamRatingsFile>(staticDataBucket, "sim/team-ratings.json"),
		readJson<{ data: { id: string; first_name?: string; last_name?: string; position?: string }[] }>(
			staticDataBucket,
			"players.json",
		),
		readJson<TeamSeasonsIndex>(assetsBucket, TEAM_SEASONS_INDEX_KEY),
		readJsonIfAny<TeamSeasonFile>(assetsBucket, CURRENT_TEAM_SEASON_KEY),
		Promise.all(ABA_YEARS.map((year) => readJsonIfAny<TeamSeasonFile>(assetsBucket, teamSeasonKey("ABA", year)))),
	]);
	const abaSeasons = new Set<string>();
	for (const file of abaFiles) {
		for (const team of file?.teams ?? []) for (const id of team.roster) abaSeasons.add(`${id}:${file!.year}`);
	}
	const people = new Map(
		players.data.map((p) => [
			p.id,
			{ name: [p.first_name, p.last_name].filter(Boolean).join(" "), position: p.position ?? null },
		]),
	);
	return {
		envFor: envResolver(simEnvs(leagueEnv, currentEnv)),
		teamFor: teamRatingsResolver(ratings),
		abaSeasons,
		people,
		index,
		current,
	};
};

// Held in the warm container: the files change once a season (players.json,
// current.json and league-env-current.json weekly).
let shared: { at: number; value: Promise<Shared> } | null = null;
const getShared = () => {
	if (!shared || Date.now() - shared.at > CACHE_TTL_MS) {
		const value = loadShared();
		shared = { at: Date.now(), value };
		value.catch(() => {
			if (shared?.value === value) shared = null;
		});
	}
	return shared.value;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const readCareers = async (ids: string[]): Promise<Map<string, SeasonStats[] | null>> => {
	const careers = new Map<string, SeasonStats[] | null>();
	for (let i = 0; i < ids.length; i += BATCH_GET_LIMIT) {
		let keys: Record<string, unknown>[] | undefined = ids
			.slice(i, i + BATCH_GET_LIMIT)
			.map((id) => ({ PK: PLAYER_STATS_PK, SK: id }));
		for (let attempt = 0; keys?.length; attempt += 1) {
			if (attempt > BATCH_GET_RETRIES) throw new Error(`${keys.length} careers left unread`);
			if (attempt > 0) await sleep(100 * 2 ** attempt);
			const response = await docClient.send(
				new BatchGetCommand({ RequestItems: { [MAIN_TABLE_NAME]: { Keys: keys } } }),
			);
			for (const item of (response.Responses?.[MAIN_TABLE_NAME] ?? []) as PlayerStatsItem[]) {
				careers.set(item.SK, servableStats(item));
			}
			keys = response.UnprocessedKeys?.[MAIN_TABLE_NAME]?.Keys;
		}
	}
	return careers;
};

const badRequest = (error: string) => ({ statusCode: 400, body: JSON.stringify({ error }) });

/**
 * A team-season and its file. `files` holds one read per file for the
 * request: a mirror match, or two teams of one season, share it.
 */
const readSeason = async (
	{ index, current }: Shared,
	files: Map<string, Promise<TeamSeasonFile>>,
	code: string,
	year: number,
): Promise<SeasonPick | null> => {
	const season = findTeamSeason(index, current, code, year);
	if (!season) return null;
	let file: TeamSeasonFile | null = current;
	if (season.path !== null) {
		if (!files.has(season.path)) files.set(season.path, readJson<TeamSeasonFile>(assetsBucket, season.path));
		file = await files.get(season.path)!;
	}
	const team = file?.teams.find((t) => t.code === code);
	return file && team ? { file, team } : null;
};

const exhibitionData = (
	{ envFor, teamFor, abaSeasons, people }: Shared,
	careers: ExhibitionData["careers"],
): ExhibitionData => ({ envFor, teamFor, abaSeasons, currentEndYear: currentSeasonEndYear(), people, careers });

const failed = (err: unknown) => {
	console.error(err);
	return { statusCode: 500, body: JSON.stringify({ error: "Failed to build the sim profiles" }) };
};

const handleSeason = async (query: Record<string, string | undefined>) => {
	const request = parseSeasonQuery(query);
	if ("error" in request) return badRequest(request.error);

	try {
		const data = await getShared();
		const replaced = await readSeason(data, new Map(), request.code, request.year);
		if (!replaced) return badRequest(`No team-season ${request.code}-${request.year}`);
		const careers = await readCareers(seasonCareerIds(request, replaced.file, replaced.team.code));
		const body = buildSeason(request, replaced.file, replaced.team, exhibitionData(data, careers));
		return { statusCode: 200, body: JSON.stringify(body) };
	} catch (err) {
		return failed(err);
	}
};

export const handler: Handler = async (event, context): Promise<any> => {
	console.log(JSON.stringify({ event, context }, null, 4));

	if (event?.queryStringParameters?.season !== undefined) return handleSeason(event.queryStringParameters);

	const request = parseExhibitionQuery(event?.queryStringParameters);
	if ("error" in request) return badRequest(request.error);

	try {
		const data = await getShared();
		const files = new Map<string, Promise<TeamSeasonFile>>();
		const [opp, visitor] = await Promise.all([
			readSeason(data, files, request.code, request.year),
			request.team ? readSeason(data, files, request.team.code, request.team.year) : null,
		]);
		if (!opp) return badRequest(`No team-season ${request.code}-${request.year}`);
		if (request.team && !visitor) return badRequest(`No team-season ${request.team.code}-${request.team.year}`);

		// One key per player: DynamoDB refuses a batch that names one twice, and
		// the two sides can share players.
		const ids = new Set([
			...request.tokens.filter((t) => t !== CUSTOM_TOKEN),
			...opp.team.roster,
			...opp.team.alternates,
			...(visitor?.team.roster ?? []),
			...(visitor?.team.alternates ?? []),
		]);
		const careers = await readCareers([...ids]);
		const body = buildExhibition(request, opp.file, opp.team, exhibitionData(data, careers), visitor);
		return { statusCode: 200, body: JSON.stringify(body) };
	} catch (err) {
		return failed(err);
	}
};
