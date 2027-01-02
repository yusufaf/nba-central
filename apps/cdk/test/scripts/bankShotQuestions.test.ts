import * as fs from "fs";
import { describe, it, expect } from "vitest";
import {
	buildDays,
	dayProblems,
	DAY_SHAPE,
	HEIGHT_GAP,
	MAX_ANSWER_USES,
	MIN_WIN_GAP,
	sharedNames,
	soleCoaches,
	topPlayers,
	type BankShotDay,
	type PlayerBio,
	type QuestionSources,
	type SeasonInput,
} from "../../scripts/lib/bankShotQuestions";
import { dataPath } from "../../scripts/lib/refresh";

const bio = (id: string, name: string, extra: Partial<PlayerBio> = {}): PlayerBio => ({
	id,
	name,
	position: "G",
	inches: 75,
	rating: 90,
	active: false,
	...extra,
});
const perGame = (id: string, team: string, mpg = 30) => ({ id, team, pos: "G", g: 82, gs: 82, mpg, ppg: 10 });
const coach = (coachId: string, name: string, team: string, g = 82) => ({ coachId, name, team, g });
const team = (code: string) => ({ code, name: `Team ${code}`, arena: null });
const season = (year: number, extra: Partial<SeasonInput> = {}): SeasonInput => ({
	year,
	perGame: [],
	coaches: [],
	teams: [],
	wins: new Map(),
	...extra,
});

describe("soleCoaches", () => {
	it("leaves out a team that changed coach mid-season", () => {
		const teams = soleCoaches(
			season(2016, {
				teams: [team("CLE"), team("SAS")],
				coaches: [
					coach("blattda99c", "David Blatt", "CLE", 41),
					coach("luety01c", "Tyronn Lue", "CLE", 41),
					coach("popovgr99c", "Gregg Popovich*", "SAS"),
				],
			}),
		);
		expect(teams.map((t) => [t.team.code, t.coach.name])).toEqual([["SAS", "Gregg Popovich"]]);
	});

	it("leaves out the 2015-16 Warriors, credited to Kerr but run by Walton", () => {
		const input = { teams: [team("GSW")], coaches: [coach("kerrst01c", "Steve Kerr", "GSW")] };
		expect(soleCoaches(season(2016, input))).toEqual([]);
		expect(soleCoaches(season(2018, input))).toHaveLength(1);
	});
});

describe("sharedNames", () => {
	it("catches the same name, a suffix, an accent and a longer first name", () => {
		const shared = sharedNames([
			bio("a", "Eddie Johnson"),
			bio("b", "Eddie Johnson"),
			bio("c", "Tim Hardaway"),
			bio("d", "Tim Hardaway Jr."),
			bio("e", "Cliff Robinson"),
			bio("f", "Clifford Robinson"),
			bio("g", "Magic Johnson"),
		]);
		expect(shared).toEqual(new Set(["eddiejohnson", "timhardaway", "cliffrobinson", "cliffordrobinson"]));
	});
});

describe("topPlayers", () => {
	const nine = Array.from({ length: 9 }, (_, i) => bio(`p${i}`, `Player ${"abcdefghi"[i]}`));
	const byId = new Map(nine.map((p) => [p.id, p]));
	const rows = nine.map((p, i) => perGame(p.id, "CHI", 40 - i));

	it("keeps a team's eight biggest minutes", () => {
		const top = topPlayers(season(1996, { teams: [team("CHI")], perGame: rows }), byId, new Set());
		expect(top.map((t) => t.player.id)).toEqual(nine.slice(0, 8).map((p) => p.id));
	});

	it("leaves out a traded player and a shared name", () => {
		const input = season(1996, { teams: [team("CHI")], perGame: [...rows, perGame("p0", "LAL")] });
		const ids = topPlayers(input, byId, new Set(["playerb"])).map((t) => t.player.id);
		expect(ids).toEqual(nine.slice(2, 8).map((p) => p.id));
	});

	it("stops on a player the players API lacks", () => {
		const input = season(1996, { teams: [team("CHI")], perGame: [perGame("ghost", "CHI")] });
		expect(() => topPlayers(input, byId, new Set())).toThrow("ghost (CHI-1996)");
	});
});

describe("buildDays", () => {
	// 12 seasons of 8 teams, every name unique, and one Eddie Johnson pair.
	const letters = "abcdefghijklmnopqrstuvwxyz";
	const word = (n: number) => letters[Math.floor(n / 676) % 26] + letters[Math.floor(n / 26) % 26] + letters[n % 26];
	const codes = ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "GGG", "HHH"];
	const players: PlayerBio[] = [];
	const franchisePlayers = new Map(codes.map((c) => [c, new Set<string>()]));
	const franchiseCoaches = new Map(codes.map((c) => [c, new Set<string>()]));
	const coachWins = new Map<string, number>();
	const seasons = Array.from({ length: 12 }, (_, s) => {
		const input = season(1980 + s * 2, { teams: codes.map(team) });
		codes.forEach((code, c) => {
			const n = s * 8 + c;
			input.wins.set(code, 30 + ((c * 4 + s) % 32));
			input.coaches.push(coach(`c${n}`, `Coach ${word(n)}`, code));
			coachWins.set(`c${n}`, 700);
			franchiseCoaches.get(code)!.add(`c${n}`);
			for (let p = 0; p < 4; p++) {
				const id = `p${n}-${p}`;
				const shared = s === 0 && c < 2 && p === 0;
				players.push(bio(id, shared ? "Eddie Johnson" : `${word(n * 4 + p)} ${word(900 + n * 4 + p)}`, { inches: 72 + (p % 4) }));
				input.perGame.push(perGame(id, code));
				franchisePlayers.get(code)!.add(id);
			}
		});
		return input;
	});
	const sources: QuestionSources = {
		seasons,
		players,
		coachWins,
		franchiseOf: (code) => code,
		franchisePlayers,
		franchiseCoaches,
	};
	const days = buildDays(sources, [], 20);

	it("gives the same days for the same inputs, and only appends", () => {
		expect(buildDays(sources, [], 20)).toEqual(days);
		const before = JSON.stringify(days.slice(0, 10));
		const existing = JSON.parse(before) as BankShotDay[];
		expect(buildDays(sources, existing, 10)).toEqual(days.slice(10));
		expect(JSON.stringify(existing)).toBe(before);
	});

	it("builds valid days that never use a shared name", () => {
		expect(dayProblems(days)).toEqual([]);
		expect(JSON.stringify(days)).not.toContain("Eddie Johnson");
	});

	it("never offers a wrong answer from that franchise's history", () => {
		const idOf = new Map(players.map((p) => [p.name, p.id]));
		for (const q of days.flatMap((d) => d.questions)) {
			if (q.kind !== "player") continue;
			const history = franchisePlayers.get(q.team.replace("Team ", ""))!;
			expect(q.options.map((name) => history.has(idOf.get(name)!))).toEqual(q.options.map((_, i) => i === q.answer));
		}
	});

	it("doesn't repeat an answer the next day, or use one over the cap", () => {
		const answers = days.map((d) => d.questions.map((q) => q.options[q.answer]));
		answers.slice(1).forEach((today, i) => expect(today.filter((a) => answers[i].includes(a))).toEqual([]));
		const counts = new Map<string, number>();
		for (const q of days.flatMap((d) => d.questions)) {
			if (q.kind === "wins") continue;
			counts.set(q.options[q.answer], (counts.get(q.options[q.answer]) ?? 0) + 1);
		}
		expect(Math.max(...counts.values())).toBeLessThanOrEqual(MAX_ANSWER_USES);
	});
});

describe("the committed puzzles", () => {
	const days: BankShotDay[] = JSON.parse(fs.readFileSync(dataPath("bankShotPuzzles.json"), "utf8"));
	const questions = days.flatMap((d) => d.questions);

	it("are all valid", () => {
		expect(dayProblems(days)).toEqual([]);
		expect(questions).toHaveLength(days.length * DAY_SHAPE.length);
	});

	it("keep the win and height gaps", () => {
		for (const q of questions) {
			if (!("values" in q)) continue;
			const [best, second] = [...q.values].sort((a, b) => b - a);
			expect(best - second).toBeGreaterThanOrEqual(q.kind === "wins" ? MIN_WIN_GAP : HEIGHT_GAP[0]);
			if (q.kind === "height") expect(best - second).toBeLessThanOrEqual(HEIGHT_GAP[1]);
		}
	});

	it("never ask who coached the 2015-16 Cavaliers or Warriors, or use an Eddie Johnson", () => {
		const asked = questions.flatMap((q) => (q.kind === "coach" ? [`${q.team} ${q.season}`] : []));
		expect(asked).not.toContain("Cleveland Cavaliers 2016");
		expect(asked).not.toContain("Golden State Warriors 2016");
		expect(questions.flatMap((q) => q.options)).not.toContain("Eddie Johnson");
	});
});

describe("dayProblems", () => {
	it("reports a repeated name, a wrong shape and a tied answer", () => {
		const problems = dayProblems([
			{
				questions: [
					{ kind: "wins", season: 1996, options: ["A", "B", "C"], answer: 0, values: [50, 50, 40] },
					{ kind: "height", options: ["X", "X"], answer: 0, values: [80, 78] },
				],
			},
		]);
		expect(problems.join("\n")).toMatch(/appears twice[\s\S]*2 questions[\s\S]*wins with 3 options[\s\S]*only highest/);
	});
});
