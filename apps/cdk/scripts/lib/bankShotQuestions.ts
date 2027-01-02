/**
 * Builds Bank Shot days: five questions each, drawn from finished NBA seasons.
 * Pure and seeded, so the same inputs always give the same days.
 * Spec: docs/superpowers/specs/2027-01-01-bank-shot-design.md
 *
 * A question is stored as data, never as a sentence: the web words it in the
 * visitor's language.
 */
import type { CoachRow, LeagueTeam, PerGameRow } from "../../utilities/team-seasons";
import { mulberry32, seedFromString } from "../../utilities/seeded-random";

export type BankShotQuestion =
	| { kind: "coach" | "player"; team: string; season: number; options: string[]; answer: number }
	// values: each option's wins.
	| { kind: "wins"; season: number; options: string[]; answer: number; values: number[] }
	// values: each option's height in inches.
	| { kind: "height"; options: string[]; answer: number; values: number[] };

export interface BankShotDay {
	questions: BankShotQuestion[];
}

/** Each day's questions, in order, with how many answers each offers. */
export const DAY_SHAPE = [
	{ kind: "coach", options: 4 },
	{ kind: "player", options: 4 },
	{ kind: "wins", options: 3 },
	{ kind: "player", options: 3 },
	{ kind: "height", options: 2 },
] as const;

export const TOP_MINUTES = 8;
export const MIN_WIN_GAP = 3;
// Further behind than this and the answer gives itself away.
const MAX_WIN_GAP = 15;
export const HEIGHT_GAP = [2, 3] as const;
export const MAX_ANSWER_USES = 2;
const MAX_DISTRACTOR_USES = 3;
const EASY_DAYS = 7;
const MAX_TRIES = 20000;

// How well known a name has to be. The first week asks for bigger names.
const FLOORS = {
	normal: { rating: 78, coachWins: 200 },
	easy: { rating: 86, coachWins: 500 },
};

/**
 * Team-seasons whose listed coach missed a long stretch while an assistant ran
 * the team. Basketball-Reference credits every game to the listed coach, so
 * its page can't show these. Leaving out one too many costs nothing.
 */
export const ACTING_COACH_SEASONS: ReadonlySet<string> = new Set([
	"HOU-2003",
	"DET-2005",
	"MIA-2007",
	"DEN-2010",
	"GSW-2016",
	"CHO-2018",
	"CLE-2018",
]);

export interface PlayerBio {
	id: string;
	name: string;
	position: string;
	inches: number | null;
	rating: number | null;
	active: boolean;
}

export interface SeasonInput {
	year: number;
	perGame: PerGameRow[];
	coaches: CoachRow[];
	teams: LeagueTeam[];
	wins: Map<string, number>;
}

export interface QuestionSources {
	seasons: SeasonInput[];
	players: PlayerBio[];
	/** Career wins by Basketball-Reference coach id. */
	coachWins: Map<string, number>;
	franchiseOf: (code: string) => string;
	/** Everyone known to have played for or coached a franchise, in any season. */
	franchisePlayers: Map<string, Set<string>>;
	franchiseCoaches: Map<string, Set<string>>;
}

interface Named {
	id: string;
	name: string;
}

// Suffixes go too, so a father and son count as one name.
const nameKey = (name: string) =>
	name
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "")
		.replace(/[^a-z]/g, "");

/**
 * Name keys too close to another player's to use: the same name, or the same
 * surname with a longer form of the first name (Cliff and Clifford Robinson).
 */
export const sharedNames = (players: PlayerBio[]): Set<string> => {
	const shared = new Set<string>();
	const bySurname = new Map<string, { key: string; first: string }[]>();
	for (const { name } of players) {
		const key = nameKey(name);
		const first = nameKey(name.split(" ")[0]);
		const surname = key.slice(first.length);
		const others = bySurname.get(surname) ?? [];
		for (const other of others) {
			const [short, long] = [first, other.first].sort((a, b) => a.length - b.length);
			if (short === long || (short.length >= 3 && long.startsWith(short))) shared.add(key).add(other.key);
		}
		bySurname.set(surname, [...others, { key, first }]);
	}
	return shared;
};

const positionGroup = (position: string) => position.trim().charAt(0).toUpperCase();

interface TeamCoach {
	team: LeagueTeam;
	coach: Named;
}

/** Teams that list exactly one coach that season, acting-coach seasons left out. */
export const soleCoaches = (season: SeasonInput): TeamCoach[] =>
	season.teams.flatMap((team) => {
		const rows = season.coaches.filter((row) => row.team === team.code);
		if (rows.length !== 1 || ACTING_COACH_SEASONS.has(`${team.code}-${season.year}`)) return [];
		return [{ team, coach: { id: rows[0].coachId, name: rows[0].name.replace(/\*$/, "") } }];
	});

interface TopPlayer {
	team: LeagueTeam;
	player: PlayerBio;
}

/** Each team's top players by total minutes, one-team players with an unshared name only. */
export const topPlayers = (
	season: SeasonInput,
	players: Map<string, PlayerBio>,
	shared: Set<string>,
): TopPlayer[] => {
	const teamsOf = new Map<string, Set<string>>();
	for (const row of season.perGame) teamsOf.set(row.id, (teamsOf.get(row.id) ?? new Set()).add(row.team));
	return season.teams.flatMap((team) =>
		season.perGame
			.filter((row) => row.team === team.code)
			.sort((a, b) => b.g * (b.mpg ?? 0) - a.g * (a.mpg ?? 0) || (a.id < b.id ? -1 : 1))
			.slice(0, TOP_MINUTES)
			.flatMap(({ id }) => {
				const player = players.get(id);
				if (!player) throw new Error(`${id} (${team.code}-${season.year}) is not in the players API`);
				return teamsOf.get(id)!.size === 1 && !shared.has(nameKey(player.name)) ? [{ team, player }] : [];
			}),
	);
};

/** What the days so far have used, so a batch doesn't repeat itself. */
interface Usage {
	answers: Map<string, number>;
	distractors: Map<string, number>;
	lastAnswers: Set<string>;
	questions: Set<string>;
	seasons: Map<number, number>;
}

const bump = <K>(map: Map<K, number>, key: K) => map.set(key, (map.get(key) ?? 0) + 1);

// Two days never ask the same thing, whatever the wrong answers are. A "most
// wins" or height question is its set of options.
const questionKey = (q: BankShotQuestion) =>
	q.kind === "coach" || q.kind === "player"
		? `${q.kind}:${q.team}:${q.season}:${q.options[q.answer]}`
		: `${q.kind}:${"season" in q ? q.season : ""}:${[...q.options].sort().join("|")}`;

// A team's name can be the answer every year, so a wins answer is the team in
// its season.
const answerKey = (q: BankShotQuestion) =>
	q.kind === "wins" ? `${q.options[q.answer]} ${q.season}` : q.options[q.answer];

const recordDay = (usage: Usage, day: BankShotDay) => {
	usage.lastAnswers = new Set();
	for (const q of day.questions) {
		usage.questions.add(questionKey(q));
		usage.lastAnswers.add(q.options[q.answer]);
		bump(usage.answers, answerKey(q));
		if (q.kind !== "wins") {
			q.options.forEach((name, i) => i !== q.answer && bump(usage.distractors, name));
		}
		if ("season" in q) bump(usage.seasons, q.season);
	}
};

/** Names and team-seasons in a question. None may appear twice in a day. */
const mentions = (q: BankShotQuestion): string[] => [
	...(q.kind === "wins" ? q.options.map((team) => `${team} ${q.season}`) : q.options),
	...(q.kind === "coach" || q.kind === "player" ? [`${q.team} ${q.season}`] : []),
];

const fitsDay = (day: BankShotQuestion[], q: BankShotQuestion, usage: Usage): boolean => {
	const today = new Set(day.flatMap(mentions));
	if (mentions(q).some((name) => today.has(name))) return false;
	// The next question can't answer this one: no season twice in a day either.
	if ("season" in q && day.some((other) => "season" in other && other.season === q.season)) return false;
	const answer = answerKey(q);
	if (usage.questions.has(questionKey(q)) || usage.lastAnswers.has(q.options[q.answer])) return false;
	if ((usage.answers.get(answer) ?? 0) >= MAX_ANSWER_USES) return false;
	return (
		q.kind === "wins" ||
		q.options.every((name, i) => i === q.answer || (usage.distractors.get(name) ?? 0) < MAX_DISTRACTOR_USES)
	);
};

/** Appends `count` days after `existing`, which are only read. */
export const buildDays = (sources: QuestionSources, existing: BankShotDay[], count: number): BankShotDay[] => {
	const byId = new Map(sources.players.map((p) => [p.id, p]));
	const shared = sharedNames(sources.players);
	const seasons = sources.seasons.map((season) => ({
		year: season.year,
		coaches: soleCoaches(season),
		players: topPlayers(season, byId, shared),
		teams: season.teams.flatMap((team) => {
			const wins = season.wins.get(team.code);
			return wins === undefined ? [] : [{ name: team.name, wins }];
		}),
	}));
	const tall = sources.players.filter(
		(p) => !p.active && p.inches !== null && p.rating !== null && !shared.has(nameKey(p.name)),
	);

	const usage: Usage = {
		answers: new Map(),
		distractors: new Map(),
		lastAnswers: new Set(),
		questions: new Set(),
		seasons: new Map(),
	};
	for (const day of existing) recordDay(usage, day);

	const buildDay = (index: number): BankShotDay => {
		const random = mulberry32(seedFromString(`bank-shot:${index}`));
		const floor = index < EASY_DAYS ? FLOORS.easy : FLOORS.normal;
		const pick = <T>(items: readonly T[]): T | undefined => items[Math.floor(random() * items.length)];
		const sample = <T>(items: readonly T[], n: number): T[] | null => {
			const left = [...items];
			const out: T[] = [];
			while (out.length < n && left.length) out.push(left.splice(Math.floor(random() * left.length), 1)[0]);
			return out.length === n ? out : null;
		};
		// The least used of three at random, so a batch spreads over the
		// decades but a season with few questions left can't block it.
		const pickSeason = () => {
			const used = (s: (typeof seasons)[number]) => usage.seasons.get(s.year) ?? 0;
			return [pick(seasons)!, pick(seasons)!, pick(seasons)!].reduce((a, b) => (used(b) < used(a) ? b : a));
		};
		const shuffled = <T>(answer: T, distractors: T[]) => {
			const options = sample([answer, ...distractors], distractors.length + 1)!;
			return { options, answer: options.indexOf(answer) };
		};

		const coachQuestion = (size: number): BankShotQuestion | null => {
			const season = pickSeason();
			const known = season.coaches.filter((c) => (sources.coachWins.get(c.coach.id) ?? 0) >= floor.coachWins);
			const target = pick(known);
			if (!target) return null;
			const past = sources.franchiseCoaches.get(sources.franchiseOf(target.team.code));
			const others = sample(
				known.filter((c) => c.coach.id !== target.coach.id && !past?.has(c.coach.id)).map((c) => c.coach.name),
				size - 1,
			);
			if (!others) return null;
			return { kind: "coach", team: target.team.name, season: season.year, ...shuffled(target.coach.name, others) };
		};

		const playerQuestion = (size: number): BankShotQuestion | null => {
			const season = pickSeason();
			const known = season.players.filter((p) => (p.player.rating ?? 0) >= floor.rating);
			const target = pick(known);
			if (!target) return null;
			const past = sources.franchisePlayers.get(sources.franchiseOf(target.team.code));
			const others = sample(
				known.filter((p) => p.team.code !== target.team.code && !past?.has(p.player.id)).map((p) => p.player.name),
				size - 1,
			);
			if (!others) return null;
			return { kind: "player", team: target.team.name, season: season.year, ...shuffled(target.player.name, others) };
		};

		const winsQuestion = (size: number): BankShotQuestion | null => {
			const season = pickSeason();
			const teams = sample(season.teams, size);
			if (!teams) return null;
			const [first, second, ...rest] = [...teams].sort((a, b) => b.wins - a.wins);
			const last = rest[rest.length - 1] ?? second;
			if (first.wins - second.wins < MIN_WIN_GAP || first.wins - last.wins > MAX_WIN_GAP) return null;
			return {
				kind: "wins",
				season: season.year,
				options: teams.map((t) => t.name),
				answer: teams.indexOf(first),
				values: teams.map((t) => t.wins),
			};
		};

		const heightQuestion = (): BankShotQuestion | null => {
			const pair = sample(tall.filter((p) => p.rating! >= floor.rating), 2);
			if (!pair || positionGroup(pair[0].position) !== positionGroup(pair[1].position)) return null;
			const gap = Math.abs(pair[0].inches! - pair[1].inches!);
			if (gap < HEIGHT_GAP[0] || gap > HEIGHT_GAP[1]) return null;
			return {
				kind: "height",
				options: pair.map((p) => p.name),
				answer: pair[0].inches! > pair[1].inches! ? 0 : 1,
				values: pair.map((p) => p.inches!),
			};
		};

		const questions: BankShotQuestion[] = [];
		for (const { kind, options } of DAY_SHAPE) {
			let question: BankShotQuestion | null = null;
			for (let tries = 0; !question; tries++) {
				if (tries === MAX_TRIES) throw new Error(`Day ${index + 1}: no ${kind} question left that fits`);
				const made =
					kind === "coach"
						? coachQuestion(options)
						: kind === "player"
							? playerQuestion(options)
							: kind === "wins"
								? winsQuestion(options)
								: heightQuestion();
				if (made && fitsDay(questions, made, usage)) question = made;
			}
			questions.push(question);
		}
		return { questions };
	};

	const added: BankShotDay[] = [];
	for (let i = 0; i < count; i++) {
		const day = buildDay(existing.length + i);
		recordDay(usage, day);
		added.push(day);
	}
	return added;
};

/** Everything wrong with a list of days; empty when it can be published. */
export const dayProblems = (days: BankShotDay[]): string[] =>
	days.flatMap((day, d) => {
		const problems: string[] = [];
		const names = day.questions.flatMap(mentions);
		if (new Set(names).size !== names.length) problems.push(`day ${d + 1}: a name or team-season appears twice`);
		if (day.questions.length !== DAY_SHAPE.length) problems.push(`day ${d + 1}: ${day.questions.length} questions`);
		day.questions.forEach((q, i) => {
			const where = `day ${d + 1} question ${i + 1}`;
			const shape = DAY_SHAPE[i];
			if (!shape || q.kind !== shape.kind || q.options.length !== shape.options) {
				problems.push(`${where}: ${q.kind} with ${q.options.length} options`);
			}
			if (q.options.some((option) => !option.trim())) problems.push(`${where}: an empty option`);
			if (!Number.isInteger(q.answer) || !q.options[q.answer]) problems.push(`${where}: no answer`);
			if ("values" in q) {
				const best = Math.max(...q.values);
				if (q.values.length !== q.options.length || q.values.indexOf(best) !== q.answer || q.values.lastIndexOf(best) !== q.answer) {
					problems.push(`${where}: the answer isn't the only highest value`);
				}
			}
		});
		return problems;
	});
