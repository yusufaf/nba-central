/**
 * Publishes every finished season's team records and offensive and defensive
 * ratings, from each league season page on Basketball-Reference, with each
 * listed player's teams' ratings against the league's, as
 * `sim/team-ratings.json` in the private static-data bucket, for the sim
 * profiles' off and def indices. calibrate-sim reads it today, and the sim
 * profiles endpoint will; nothing serves the file itself.
 *
 * One page a finished season (about 90, around five and a half minutes at
 * the usual spacing), plus that season's team-season file from the assets
 * bucket for its rosters, so publish those first (refresh-team-seasons).
 * Run it by hand once a season ends, after Oct 1: until then
 * currentSeasonEndYear() still counts the season that just ended as current.
 *
 *   bun run refresh-team-ratings
 *   bun run refresh-team-ratings --check  # everything but the upload
 */
import { config as dotEnvConfig } from "dotenv";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { fetchPage, isCheckOnly, parseOrThrow, run, sleep } from "./lib/refresh";
import { buildTeamRatingsFile, parseTeamRatings, TEAM_RATINGS_KEY, type SeasonInput } from "./lib/teamRatings";
import { finishedSeasons, seasonPaths } from "../utilities/team-seasons";
import { teamSeasonKey } from "../utilities/live-data";
import { currentSeasonEndYear } from "../utilities/season";
import type { TeamSeasonFile } from "../models/team-seasons";

dotEnvConfig();

const BBREF_BASE_URL = "https://www.basketball-reference.com";
const USER_AGENT = "team-builder-refresh-team-ratings/1.0 (https://github.com/; contact via repo)";
// Under BBRef's 20 requests a minute, like the other refresh scripts.
const PAGE_SPACING_MS = 3500;

const main = async () => {
	const checkOnly = isCheckOnly();
	const { region, appName, deploymentType } = process.env;
	if (!region || !appName || !deploymentType) {
		throw new Error("refresh-team-ratings reads the team-season files, so it needs apps/cdk's .env (region, appName, deploymentType).");
	}
	const s3 = new S3Client({ region });
	const assets = `${appName}-${deploymentType}-assets`;

	const lastFinishedYear = currentSeasonEndYear() - 1;
	const inputs: SeasonInput[] = [];
	for (const [i, { league, year }] of finishedSeasons(lastFinishedYear).entries()) {
		if (i > 0) await sleep(PAGE_SPACING_MS);
		const path = seasonPaths(league, year).league;
		const teams = parseOrThrow(await fetchPage(`${BBREF_BASE_URL}${path}`, USER_AGENT), parseTeamRatings, `${path} teams`);
		const key = teamSeasonKey(league, year);
		const body = await s3
			.send(new GetObjectCommand({ Bucket: assets, Key: key }))
			.then((response) => response.Body?.transformToString())
			.catch((err: { name?: string }) => {
				if (err.name === "NoSuchKey") return undefined;
				throw err;
			});
		if (!body) throw new Error(`No ${assets}/${key}: run refresh-team-seasons first`);
		const file = JSON.parse(body) as TeamSeasonFile;
		inputs.push({ league, year, teams, rosters: file.teams.map((t) => ({ code: t.code, roster: t.roster })) });
		console.log(`${league}-${year}: ${teams.length} teams`);
	}

	const { file, problems } = buildTeamRatingsFile(inputs, lastFinishedYear, new Date().toISOString());
	if (problems.length) {
		for (const problem of problems) console.error(`  ${problem}`);
		throw new Error(`Refusing to publish ${TEAM_RATINGS_KEY}`);
	}
	const rated = file.seasons.filter((s) => s.teams.every((t) => t.ortg !== null && t.drtg !== null)).length;
	console.log(
		`${file.seasons.length} seasons (${rated} rated), ${Object.keys(file.players).length} player-seasons`,
	);

	if (checkOnly) {
		console.log("--check passed, nothing uploaded");
		return;
	}
	const bucket = `${appName}-${deploymentType}-static-data`;
	await s3.send(
		new PutObjectCommand({
			Bucket: bucket,
			Key: TEAM_RATINGS_KEY,
			Body: `${JSON.stringify(file)}\n`,
			ContentType: "application/json",
		}),
	);
	console.log(`Wrote ${bucket}/${TEAM_RATINGS_KEY}`);
};

run(main);
