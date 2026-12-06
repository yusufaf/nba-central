/**
 * Publishes the game sim's league environment: every finished BAA, NBA and
 * ABA season's per-team-game averages, from Basketball-Reference's two League
 * Averages pages, as `sim/league-env.json` in the static-data bucket.
 *
 *   bun run refresh-league-env
 *   bun run refresh-league-env --check  # fetch + validate, upload nothing
 *
 * Run it once a season ends, like refresh-team-seasons. A season counts as
 * finished from the Oct 1 rollover (utilities/season.ts), so a run between
 * the Finals and October leaves the season just played out. Run it in
 * October, before opening night: until then the season just played is
 * still served from setPlayersData's sim/league-env-current.json, which the
 * new season's first games replace. The file stays in the
 * private bucket: Basketball-Reference's Data Use page asks that its data not
 * feed other sites, so the sim endpoint serves only numbers derived from it,
 * and nothing is written into the repo.
 *
 * A real run needs apps/cdk's .env and AWS credentials for the static-data
 * bucket; --check needs neither.
 */
import { config as dotEnvConfig } from "dotenv";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { fetchPage, isCheckOnly, parseOrThrow, run, sleep } from "./lib/refresh";
import { buildLeagueEnvFile, LEAGUE_AVERAGES_PATHS, parseLeagueAverages } from "../utilities/league-env";
import { LEAGUE_ENV_KEY } from "../utilities/sim-profiles";
import { currentSeasonEndYear } from "../utilities/season";
import type { LeagueSeasonAverages } from "../models/sim";

dotEnvConfig();

const BBREF_BASE_URL = "https://www.basketball-reference.com";
const USER_AGENT = "team-builder-refresh-league-env/1.0 (https://github.com/; contact via repo)";
// Under BBRef's 20 requests a minute, like the other refresh scripts.
const PAGE_SPACING_MS = 3500;

const main = async () => {
	const checkOnly = isCheckOnly();
	const { region, appName, deploymentType } = process.env;
	if (!checkOnly && (!region || !appName || !deploymentType)) {
		throw new Error(
			"Uploading requires apps/cdk's .env (region, appName, deploymentType). Pass --check to validate without uploading.",
		);
	}

	const rows: LeagueSeasonAverages[] = [];
	for (const [i, path] of LEAGUE_AVERAGES_PATHS.entries()) {
		if (i > 0) await sleep(PAGE_SPACING_MS);
		rows.push(...parseOrThrow(await fetchPage(`${BBREF_BASE_URL}${path}`, USER_AGENT), parseLeagueAverages, `${path} seasons`));
	}

	const { file, problems } = buildLeagueEnvFile(rows, currentSeasonEndYear() - 1, new Date().toISOString());
	if (problems.length) {
		for (const problem of problems) console.error(`  ${problem}`);
		throw new Error(`Refusing to publish ${LEAGUE_ENV_KEY}`);
	}
	const newest = file.seasons[0];
	console.log(`${file.seasons.length} seasons, newest ${newest.league}-${newest.year}`);

	if (checkOnly) {
		console.log("--check passed, nothing uploaded");
		return;
	}
	const bucket = `${appName}-${deploymentType}-static-data`;
	await new S3Client({ region }).send(
		new PutObjectCommand({
			Bucket: bucket,
			Key: LEAGUE_ENV_KEY,
			Body: `${JSON.stringify(file)}\n`,
			ContentType: "application/json",
		}),
	);
	console.log(`Wrote ${bucket}/${LEAGUE_ENV_KEY}`);
};

run(main);
