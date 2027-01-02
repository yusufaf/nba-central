/**
 * Appends Bank Shot days to apps/web's bankShotPuzzles.json, the only writer
 * of that file. Day 1 is BANK_SHOT_FIRST_DATE, so existing days are never
 * changed or reordered.
 *
 *   bun run refresh-bank-shot --check      # build and validate, write nothing
 *   bun run refresh-bank-shot              # append 30 days
 *   bun run refresh-bank-shot --days 60
 *   bun run refresh-bank-shot --cache DIR  # keep fetched pages in DIR and reuse them
 *
 * Reads Basketball-Reference's season pages rather than our published
 * team-season files: those keep one coach a team and 18 players, which would
 * let a fired coach's season or a wrong "never played there" through. The
 * published files only add each franchise's history from the other seasons.
 * Each batch takes every other season since 1980, the next batch the rest:
 * 3 pages a season, 3.5 s apart, about 4 minutes. Needs no AWS access.
 *
 * Read every new question before committing: the checks can't see one that is
 * merely unfair.
 */
import * as fs from "fs";
import * as path from "path";
import { dataPath, fetchPage, isCheckOnly, parseOrThrow, run, sleep, writeIfClean } from "./lib/refresh";
import { buildDays, dayProblems, type BankShotDay, type PlayerBio, type SeasonInput } from "./lib/bankShotQuestions";
import { parseTeamRatings } from "./lib/teamRatings";
import {
	franchiseResolver,
	parseCoaches,
	parseLeagueTeams,
	parsePerGame,
	seasonPaths,
} from "../utilities/team-seasons";
import { currentSeasonEndYear } from "../utilities/season";
import type { TeamSeasonFile, TeamSeasonsIndex } from "../models/team-seasons";

const BBREF_BASE_URL = "https://www.basketball-reference.com";
const ASSETS_CDN_BASE_URL = "https://d2s6ea2hcvgd9x.cloudfront.net";
const PLAYERS_URL = "https://nba.yusufaf.dev/api/data/get-players";
const USER_AGENT = "team-builder-refresh-bank-shot/1.0 (https://github.com/; contact via repo)";
// Under BBRef's 20 requests a minute, like the other refresh scripts.
const PAGE_SPACING_MS = 3500;
const FIRST_SEASON = 1980;
const BATCH_DAYS = 30;
const OUTPUT_PATH = dataPath("bankShotPuzzles.json");

const argValue = (flag: string): string | null => {
	const index = process.argv.indexOf(flag);
	if (index === -1) return null;
	const value = process.argv[index + 1];
	if (!value) throw new Error(`${flag} needs a value`);
	return value;
};

const getJson = async <T>(url: string): Promise<T> => JSON.parse(await fetchPage(url, USER_AGENT)) as T;

const seasonPage = async (pagePath: string, cacheDir: string | null) => {
	const cached = cacheDir && path.join(cacheDir, path.basename(pagePath));
	if (cached && fs.existsSync(cached)) return fs.readFileSync(cached, "utf8");
	await sleep(PAGE_SPACING_MS);
	// Throws on a 429 too: retrying only extends BBRef's ban.
	const body = await fetchPage(`${BBREF_BASE_URL}${pagePath}`, USER_AGENT);
	if (cached) fs.writeFileSync(cached, body);
	return body;
};

interface ApiPlayer {
	id: string;
	first_name: string;
	last_name: string;
	position: string;
	height_feet?: number | null;
	height_inches?: number | null;
	active: boolean;
	// Empty strings for a player on no current roster.
	team?: { abbreviation?: string } | null;
	rating?: number;
}

const loadPlayers = async (): Promise<PlayerBio[]> => {
	const players: PlayerBio[] = [];
	let cursor: string | null = null;
	do {
		const url: string = `${PLAYERS_URL}?limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
		const page: { data: ApiPlayer[]; nextCursor?: string | null } = await getJson(url);
		for (const p of page.data) {
			players.push({
				id: p.id,
				name: `${p.first_name} ${p.last_name}`.trim(),
				position: p.position ?? "",
				inches: p.height_feet ? p.height_feet * 12 + (p.height_inches ?? 0) : null,
				rating: p.rating ?? null,
				// The flag alone misses a player on a roster who hasn't played yet.
				active: p.active || Boolean(p.team?.abbreviation),
			});
		}
		cursor = page.nextCursor ?? null;
	} while (cursor);
	return players;
};

const main = async () => {
	const cacheDir = argValue("--cache");
	const count = Number(argValue("--days") ?? BATCH_DAYS);
	if (!Number.isInteger(count) || count < 1) throw new Error("--days needs a positive whole number");
	if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });
	const existing: BankShotDay[] = fs.existsSync(OUTPUT_PATH) ? JSON.parse(fs.readFileSync(OUTPUT_PATH, "utf8")) : [];

	const franchiseOf = franchiseResolver(JSON.parse(fs.readFileSync(dataPath("historicalLogos.json"), "utf8")));
	const careers: { href: string; w: number }[] = JSON.parse(fs.readFileSync(dataPath("coaches.json"), "utf8"));
	const coachWins = new Map(careers.map((c) => [path.basename(c.href, ".html"), c.w]));

	const franchisePlayers = new Map<string, Set<string>>();
	const franchiseCoaches = new Map<string, Set<string>>();
	const remember = (map: Map<string, Set<string>>, franchise: string, ids: string[]) => {
		const known = map.get(franchise) ?? new Set<string>();
		for (const id of ids) known.add(id);
		map.set(franchise, known);
	};
	const [players, index] = await Promise.all([
		loadPlayers(),
		getJson<TeamSeasonsIndex>(`${ASSETS_CDN_BASE_URL}/live/team-seasons/index.json`),
	]);
	const files = await Promise.all(
		index.seasons.map((s) => getJson<TeamSeasonFile>(`${ASSETS_CDN_BASE_URL}/${s.path}`)),
	);
	for (const team of files.flatMap((file) => file.teams)) {
		remember(franchisePlayers, team.franchise, [...team.roster, ...team.alternates]);
		if (team.coachId) remember(franchiseCoaches, team.franchise, [team.coachId]);
	}

	// The half of the seasons the last batch didn't use, whatever its length.
	const lastSeason = existing[existing.length - 1]?.questions.flatMap((q) => ("season" in q ? [q.season] : []))[0];
	const parity = lastSeason === undefined ? 0 : (lastSeason - FIRST_SEASON + 1) % 2;
	const seasons: SeasonInput[] = [];
	for (let year = FIRST_SEASON + parity; year < currentSeasonEndYear(); year += 2) {
		const paths = seasonPaths("NBA", year);
		const perGame = parseOrThrow(await seasonPage(paths.perGame, cacheDir), parsePerGame, `${year} player rows`);
		const coaches = parseOrThrow(
			await seasonPage(paths.coaches, cacheDir),
			(body) => parseCoaches(body, "NBA"),
			`${year} coaches`,
		);
		const league = await seasonPage(paths.league, cacheDir);
		const teams = parseOrThrow(league, parseLeagueTeams, `${year} teams`);
		const wins = new Map<string, number>();
		for (const row of parseTeamRatings(league)) if (row.wins !== null) wins.set(row.code, row.wins);
		for (const { code } of teams) {
			if (!wins.has(code) || !coaches.some((c) => c.team === code) || !perGame.some((p) => p.team === code)) {
				throw new Error(`${code}-${year} is missing its record, coach or players`);
			}
			const franchise = franchiseOf(code);
			remember(franchisePlayers, franchise, perGame.filter((p) => p.team === code).map((p) => p.id));
			remember(franchiseCoaches, franchise, coaches.filter((c) => c.team === code).map((c) => c.coachId));
		}
		seasons.push({ year, perGame, coaches, teams, wins });
	}

	const added = buildDays({ seasons, players, coachWins, franchiseOf, franchisePlayers, franchiseCoaches }, existing, count);
	added.forEach((day, i) => {
		console.log(`\nDay ${existing.length + i + 1}`);
		for (const q of day.questions) {
			const about = [q.kind, "team" in q && q.team, "season" in q && q.season].filter(Boolean).join(" ");
			const options = q.options.map((option, j) => {
				const value = "values" in q ? ` (${q.values[j]})` : "";
				return `${j === q.answer ? "*" : ""}${option}${value}`;
			});
			console.log(`  ${about}: ${options.join(", ")}`);
		}
	});

	const days = [...existing, ...added];
	writeIfClean(OUTPUT_PATH, days, dayProblems(days), isCheckOnly());
};

run(main);
