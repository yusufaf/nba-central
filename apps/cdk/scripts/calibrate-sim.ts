/**
 * Checks the game sim against real standings. For each calibration season it
 * builds every team's profiles from that season, plays a home-and-away round
 * robin with apps/web's engine, and compares the sim's win shares with the
 * real records in sim/team-ratings.json.
 *
 * Local only: it reads league-env.json, team-ratings.json, the team-season
 * files, players.json and the stats snapshot with your AWS credentials,
 * writes nothing and prints a table. Pass bar: RMSE at most 6 wins per 82
 * games, a sim spread at least 70% of the real one, and points a game within
 * 3 of the season's. The rating fit column shows how closely the sim's team
 * offensive and defensive ratings follow the real ones (correlation, and sim
 * spread over real), which is what OFFENSE_WEIGHT and DEFENSE_WEIGHT are
 * tuned on.
 *
 * Traded players carry their whole season (TOT) on every roster they're
 * listed on, so a season with a big mid-season trade (NBA-1965's Wilt
 * Chamberlain) reads worse than the sim plays.
 *
 * It builds through esbuild because apps/web is an ES module package that
 * ts-node can't load from here.
 *
 *   bun run calibrate-sim
 *   bun run calibrate-sim --only NBA-1996,NBA-2016 --games 10
 */
import { config as dotEnvConfig } from "dotenv";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchGetCommand, DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { run, sleep } from "./lib/refresh";
import { LEAGUE_ENV_KEY } from "./lib/leagueEnv";
import { TEAM_RATINGS_KEY } from "./lib/teamRatings";
import {
	buildProfile,
	buildSimEnvs,
	envResolver,
	replacementProfile,
	teamRatingsResolver,
} from "../utilities/sim-profiles";
import { PLAYER_STATS_PK, servableStats, type PlayerStatsItem, type SeasonStats } from "../utilities/player-stats";
import { teamSeasonKey } from "../utilities/live-data";
import { currentSeasonEndYear } from "../utilities/season";
import type { League, LeagueEnvFile, TeamRatingsFile } from "../models/sim";
import type { TeamSeasonFile } from "../models/team-seasons";
import { playSeries } from "../../web/src/sim/series";
import type { SimTeam } from "../../web/src/sim/types";

dotEnvConfig();

const ABA_YEARS = Array.from({ length: 9 }, (_, i) => 1968 + i);
const GAMES_PER_PAIR = 30;

const SEASONS: { league: League; year: number }[] = [
	{ league: "NBA", year: 1965 },
	{ league: "ABA", year: 1975 },
	{ league: "NBA", year: 1986 },
	{ league: "NBA", year: 1996 },
	{ league: "NBA", year: 2016 },
	{ league: "NBA", year: currentSeasonEndYear() - 1 },
];

const argValue = (flag: string) => {
	const i = process.argv.indexOf(flag);
	return i >= 0 ? process.argv[i + 1] : undefined;
};

const readJson = async <T>(s3: S3Client, bucket: string, key: string): Promise<T> => {
	const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
	const body = await response.Body?.transformToString();
	if (!body) throw new Error(`s3://${bucket}/${key} is empty`);
	return JSON.parse(body) as T;
};

const readCareers = async (db: DynamoDBDocumentClient, table: string, ids: string[]) => {
	const careers = new Map<string, SeasonStats[] | null>();
	for (let i = 0; i < ids.length; i += 100) {
		let keys: Record<string, unknown>[] | undefined = ids.slice(i, i + 100).map((id) => ({ PK: PLAYER_STATS_PK, SK: id }));
		while (keys?.length) {
			const response = await db.send(new BatchGetCommand({ RequestItems: { [table]: { Keys: keys } } }));
			for (const item of (response.Responses?.[table] ?? []) as PlayerStatsItem[]) {
				careers.set(item.SK, servableStats(item));
			}
			keys = response.UnprocessedKeys?.[table]?.Keys;
			if (keys?.length) await sleep(500);
		}
	}
	return careers;
};

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

const sd = (values: number[]) => {
	const m = mean(values);
	return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
};

const pearson = (a: number[], b: number[]) => {
	const ma = mean(a);
	const mb = mean(b);
	return mean(a.map((v, i) => (v - ma) * (b[i] - mb))) / (sd(a) * sd(b));
};

/** Correlation and sim spread over real spread, for the teams with a real rating. */
const ratingFit = (sim: number[], real: (number | null)[]) => {
	const rated = real.map((_, i) => i).filter((i) => real[i] !== null);
	if (rated.length < 3) return "n/a";
	const s = rated.map((i) => sim[i]);
	const r = rated.map((i) => real[i]!);
	return `r ${pearson(s, r).toFixed(2)} spread ${((sd(s) / sd(r)) * 100).toFixed(0)}%`;
};

const main = async () => {
	const { region, appName, deploymentType } = process.env;
	if (!region || !appName || !deploymentType) {
		throw new Error("calibrate-sim needs apps/cdk's .env (region, appName, deploymentType).");
	}
	const games = Number(argValue("--games") ?? GAMES_PER_PAIR);
	if (!Number.isInteger(games) || games < 1) throw new Error("--games takes a whole number of games per pairing");
	const only = argValue("--only")?.split(",");
	const seasons = only ? SEASONS.filter((s) => only.includes(`${s.league}-${s.year}`)) : SEASONS;

	const s3 = new S3Client({ region });
	const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
	const staticData = `${appName}-${deploymentType}-static-data`;
	const assets = `${appName}-${deploymentType}-assets`;
	const table = `${appName}-${deploymentType}-main`;

	const envFor = envResolver(buildSimEnvs(await readJson<LeagueEnvFile>(s3, staticData, LEAGUE_ENV_KEY)));
	const ratings = await readJson<TeamRatingsFile>(s3, staticData, TEAM_RATINGS_KEY);
	const teamFor = teamRatingsResolver(ratings);
	const players = await readJson<{ data: { id: string; position: string }[] }>(s3, staticData, "players.json");
	const positions = new Map(players.data.map((p) => [p.id, p.position]));
	const abaSeasons = new Set<string>();
	for (const year of ABA_YEARS) {
		const file = await readJson<TeamSeasonFile>(s3, assets, teamSeasonKey("ABA", year));
		for (const team of file.teams) for (const id of team.roster) abaSeasons.add(`${id}:${year}`);
	}
	const replacement = replacementProfile("replacement");
	const currentEndYear = currentSeasonEndYear();

	const rows: string[] = [];
	for (const { league, year } of seasons) {
		const label = `${league}-${year}`;
		const records = ratings.seasons.find((s) => s.league === league && s.year === year);
		if (!records) throw new Error(`${TEAM_RATINGS_KEY} has no ${label}`);
		const file = await readJson<TeamSeasonFile>(s3, assets, teamSeasonKey(league, year));
		const env = envFor(league, year);
		const careers = await readCareers(db, table, [...new Set(file.teams.flatMap((t) => t.roster))]);

		const teams = file.teams.map((t) => {
			const record = records.teams.find((r) => r.code === t.code);
			if (record?.wins == null || record.losses == null) throw new Error(`${label}: no record for ${t.code}`);
			const team: SimTeam = {
				name: t.code,
				replacement,
				players: t.roster.map((id) => ({
					name: id,
					profile: buildProfile(
						{ id, stats: careers.get(id) ?? null, pick: year, position: positions.get(id) ?? null },
						envFor,
						abaSeasons,
						currentEndYear,
						teamFor,
					),
				})),
			};
			return { team, record };
		});

		const wins = teams.map(() => 0);
		const scored = teams.map(() => 0);
		const allowed = teams.map(() => 0);
		const used = teams.map(() => 0);
		const faced = teams.map(() => 0);
		teams.forEach((home, i) =>
			teams.forEach((away, j) => {
				if (i === j) return;
				const result = playSeries({ home: home.team, away: away.team, env }, games, (i * 1000 + j) * games);
				wins[i] += result.homeWinShare;
				wins[j] += 1 - result.homeWinShare;
				scored[i] += result.homePoints;
				scored[j] += result.awayPoints;
				allowed[i] += result.awayPoints;
				allowed[j] += result.homePoints;
				used[i] += result.homePossessions;
				used[j] += result.awayPossessions;
				faced[i] += result.awayPossessions;
				faced[j] += result.homePossessions;
			}),
		);
		const share = wins.map((w) => w / (2 * (teams.length - 1)));
		const real = teams.map(({ record }) => record.wins! / (record.wins! + record.losses!));
		const rmse = Math.sqrt(mean(share.map((s, i) => (s - real[i]) ** 2))) * 82;
		const spread = sd(share) / sd(real);
		const ppg = mean(scored) / (2 * (teams.length - 1));
		const pass = rmse <= 6 && spread >= 0.7 && Math.abs(ppg - env.ppg) <= 3;
		const misses = teams
			.map((t, i) => ({ code: t.team.name, diff: (share[i] - real[i]) * 82 }))
			.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
			.slice(0, 3)
			.map((m) => `${m.code} ${m.diff > 0 ? "+" : ""}${m.diff.toFixed(1)}`)
			.join(", ");
		const ortg = ratingFit(
			scored.map((p, i) => (100 * p) / used[i]),
			teams.map((t) => t.record.ortg),
		);
		const drtg = ratingFit(
			allowed.map((p, i) => (100 * p) / faced[i]),
			teams.map((t) => t.record.drtg),
		);
		rows.push(
			[
				label.padEnd(9),
				String(teams.length).padStart(5),
				rmse.toFixed(1).padStart(6),
				`${(spread * 100).toFixed(0)}%`.padStart(7),
				ppg.toFixed(1).padStart(7),
				env.ppg.toFixed(1).padStart(7),
				(pass ? "pass" : "FAIL").padStart(5),
				`  ${misses}  |  ORtg ${ortg}; DRtg ${drtg}`,
			].join(" "),
		);
		console.log(rows[rows.length - 1]);
	}

	console.log(
		`\n${"season".padEnd(9)} teams   RMSE  spread sim ppg  env ppg  pass  biggest misses (wins per 82)  |  rating fit`,
	);
	for (const row of rows) console.log(row);
};

run(main);
