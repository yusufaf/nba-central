import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
// The web core this mirrors: a drift between the two fails here.
import { gameTimeline } from "../../../web/src/whatIf/plays";
import { isEditable, ripple } from "../../../web/src/whatIf/ripple";
import { endPeriod, espnSummary, event, fg, ft, type PlaySpec } from "../../../web/tests/whatIf/espnBuilder";
import { flipShot, scoredPlays, whatIfPreview, type EspnSummary } from "../../utilities/what-if";

const readJson = (path: string) => JSON.parse(readFileSync(resolve(__dirname, "../../../web", path), "utf8"));
const FIXTURE = readJson("tests/fixtures/whatIf/game-401909296.json");
const { sentence, result } = readJson("src/i18n/locales/en/game.json").game.whatIf;

type WebSummary = Parameters<typeof gameTimeline>[0];

// Every shot the app lets you flip gives the app's own result, and no other play does.
const expectParity = (summary: unknown): number => {
	const timeline = gameTimeline(summary as WebSummary)!;
	const { plays } = scoredPlays(summary as EspnSummary)!;
	expect(plays.map((p) => p.id)).toEqual(timeline.plays.map((p) => p.id));
	const editable = timeline.plays.filter(isEditable);
	expect(plays.filter((p) => flipShot(plays, p.id)).map((p) => p.id)).toEqual(editable.map((p) => p.id));
	for (const { id } of editable) {
		const web = ripple(timeline, id)!;
		const flip = flipShot(plays, id)!;
		expect(
			{
				shot: flip.shot,
				andOne: flip.andOne,
				real: flip.real,
				edited: flip.edited,
			},
			id,
		).toEqual({
			shot: { kind: web.shot.kind, points: web.shot.points, made: web.shot.made },
			andOne: web.andOne !== null,
			real: { home: web.original.homeScore, away: web.original.awayScore },
			edited: { home: web.edited.homeScore, away: web.edited.awayScore, overtime: web.edited.tiedAtEnd },
		});
	}
	return editable.length;
};

// Gives a summary what the preview needs beyond plays: WP for every play, and
// names for the players the plays credit.
const complete = (summary: unknown, names: Record<string, string> = {}): EspnSummary => {
	const s = summary as EspnSummary;
	return {
		...s,
		winprobability: (s.plays ?? []).map((play) => ({ playId: play.id, homeWinPercentage: 0.5 })),
		boxscore: {
			players: [
				{
					statistics: [
						{
							athletes: Object.entries(names).map(([id, displayName]) => ({ athlete: { id, displayName } })),
						},
					],
				},
			],
		},
	};
};

const credit = (summary: EspnSummary, playId: string, athleteId: string): EspnSummary => ({
	...summary,
	plays: summary.plays!.map((play) =>
		play.id === playId ? { ...play, participants: [{ athlete: { id: athleteId } }] } : play,
	),
});

describe("the what-if core matches apps/web's", () => {
	it("on every editable shot of a real game", () => {
		expect(expectParity(FIXTURE)).toBe(220);
	});

	const games: Record<string, PlaySpec[]> = {
		"an overtime the edit makes unnecessary": [
			fg("home", "1:00", 2, true),
			fg("away", "0:30", 2, true),
			endPeriod(4),
			fg("home", "3:00", 3, true, 5),
			endPeriod(5),
		],
		"two overtimes": [
			fg("home", "1:00", 2, false),
			endPeriod(4),
			fg("away", "3:00", 3, true, 5),
			fg("home", "1:00", 3, true, 5),
			endPeriod(5),
			fg("away", "2:00", 2, true, 6),
			endPeriod(6),
		],
		"a made and-one": [
			fg("home", "1:00", 2, true),
			event("away", "1:00", "Shooting Foul"),
			ft("home", "1:00", "1 of 1", true),
			endPeriod(4),
		],
		"a missed and-one": [
			fg("home", "1:00", 3, true),
			event("away", "1:00", "Shooting Foul"),
			ft("home", "1:00", "1 of 1", false),
			event("away", "0:58", "Defensive Rebound"),
			endPeriod(4),
		],
		"a technical free throw labelled 1 of 1": [
			fg("home", "1:00", 2, true),
			event("away", "1:00", "Technical Foul"),
			ft("home", "1:00", "1 of 1", true),
			endPeriod(4),
		],
		"a technical between the and-one's foul and a 1 of 1": [
			fg("home", "1:00", 2, true),
			event("away", "1:00", "Shooting Foul"),
			event("away", "1:00", "Technical Foul"),
			ft("home", "1:00", "1 of 1", true),
			ft("home", "1:00", "1 of 1", true),
			endPeriod(4),
		],
		"a turnover before the free throw": [
			fg("home", "1:00", 2, true),
			event("away", "1:00", "Shooting Foul"),
			event("away", "0:55", "Bad Pass Turnover"),
			ft("home", "0:50", "1 of 1", true),
			endPeriod(4),
		],
	};
	for (const [name, specs] of Object.entries(games)) {
		it(`with ${name}`, () => {
			expect(expectParity(espnSummary(specs))).toBeGreaterThan(0);
		});
	}

	it("with a repeated play and one without a clock", () => {
		const summary = espnSummary([fg("home", "1:00", 2, true), fg("away", "0:30", 3, false), endPeriod(4)]);
		const [first, ...rest] = summary.plays!;
		const noClock = { ...first, id: "x", text: "other", clock: { displayValue: "" } };
		expect(expectParity({ ...summary, plays: [first, { ...first, id: "copy" }, noClock, ...rest] })).toBe(2);
	});

	it("is null without a home and an away team", () => {
		expect(scoredPlays({ plays: FIXTURE.plays })).toBeNull();
	});
});

describe("whatIfPreview", () => {
	const fixture = complete(FIXTURE, { "1": "Jalen Brunson" });

	it("names the shooter and gives both finals", () => {
		expect(whatIfPreview(credit(fixture, "401909296718", "1"), "401909296718")).toEqual({
			title: "If Brunson's 3 goes in, NY win by 1",
			description:
				"Real final: NY 104 – 106 IND. What-if final: NY 107 – 106 IND. Every later play is kept as it happened.",
		});
	});

	const preview = (specs: PlaySpec[], name?: string, start?: { home?: number; away?: number }) => {
		const summary = complete(espnSummary(specs, { start }), name ? { "7": name } : {});
		return whatIfPreview(credit(summary, "p0", "7"), "p0")?.title;
	};

	it("adds a bare apostrophe after an s", () => {
		expect(preview([ft("away", "0:10", "2 of 2", false), endPeriod(4)], "Karl-Anthony Towns", { home: 5, away: 3 })).toBe(
			"If Towns' free throw goes in, HOM win by 1",
		);
		expect(preview([fg("away", "0:10", 2, false), endPeriod(4)], "Karl-Anthony Towns", { home: 5, away: 3 })).toBe(
			"If Towns' 2 goes in, the game goes to overtime",
		);
	});

	it("says when the and-one goes too", () => {
		const specs = [
			fg("home", "0:10", 2, true),
			event("away", "0:10", "Shooting Foul"),
			ft("home", "0:10", "1 of 1", true),
			endPeriod(4),
		];
		expect(preview(specs, "Aaron Nesmith", { home: 1, away: 2 })).toBe(
			"If Nesmith's 2 misses (no and-one), AWY win by 1",
		);
	});

	it("keeps a suffix and a one-word name whole", () => {
		const specs = [fg("home", "0:10", 2, true), endPeriod(4)];
		expect(preview(specs, "Jaren Jackson Jr.", { away: 1 })).toBe("If Jackson Jr.'s 2 misses, AWY win by 1");
		expect(preview(specs, "Nene", { away: 1 })).toBe("If Nene's 2 misses, AWY win by 1");
	});

	it("names the shooter, not the blocker the text starts with", () => {
		const shot = { ...fg("home", "0:10", 2, false), text: "Ivica Zubac blocks Jalen Brunson 's layup" };
		expect(preview([shot, endPeriod(4)], "Jalen Brunson", { away: 1 })).toBe("If Brunson's 2 goes in, HOM win by 1");
	});

	it("words every shot and result as the app does when it has no name", () => {
		const andOne = [event("away", "0:10", "Shooting Foul"), ft("home", "0:10", "1 of 1", false)];
		const shots: Record<string, PlaySpec[]> = {
			threeIn: [fg("home", "0:10", 3, false)],
			threeOut: [fg("home", "0:10", 3, true)],
			threeOutAndOne: [fg("home", "0:10", 3, true), ...andOne],
			twoIn: [fg("home", "0:10", 2, false)],
			twoOut: [fg("home", "0:10", 2, true)],
			twoOutAndOne: [fg("home", "0:10", 2, true), ...andOne],
			freeThrowIn: [ft("home", "0:10", "2 of 2", false)],
			freeThrowOut: [ft("home", "0:10", "2 of 2", true)],
		};
		expect(Object.keys(shots).sort()).toEqual(Object.keys(sentence).sort());
		for (const [key, specs] of Object.entries(shots)) {
			const gain = specs[0].made ? 0 : specs[0].points!;
			const wording = (clause: string) => sentence[key].replace("{result}", clause).replace(/\.$/, "");
			const win = result.win.replace("{team}", "HOM").replace("{margin}", "4");
			expect(preview([...specs, endPeriod(4)], undefined, { home: 9, away: 5 + gain }), key).toBe(wording(win));
			expect(preview([...specs, endPeriod(4)], undefined, { home: 5, away: 5 + gain }), key).toBe(
				wording(result.overtime),
			);
		}
	});

	it("is null for an edit the app would ignore", () => {
		const shot = "401909296718";
		const nonShot = FIXTURE.plays.find((p: { shootingPlay?: boolean }) => !p.shootingPlay).id;
		const live = structuredClone(fixture);
		live.header!.competitions![0].status!.type!.state = "in";
		expect(whatIfPreview(fixture, shot)).not.toBeNull();
		expect(whatIfPreview(live, shot)).toBeNull();
		expect(whatIfPreview(fixture, nonShot)).toBeNull();
		expect(whatIfPreview(fixture, "999")).toBeNull();
		expect(whatIfPreview({ ...fixture, winprobability: undefined }, shot)).toBeNull();
		expect(whatIfPreview({ ...fixture, winprobability: fixture.winprobability!.slice(0, 1) }, shot)).toBeNull();
		const unmatched = fixture.winprobability!.map((entry) => ({ ...entry, playId: `x${entry.playId}` }));
		expect(whatIfPreview({ ...fixture, winprobability: unmatched }, shot)).toBeNull();
		const noTeams = structuredClone(fixture);
		noTeams.header!.competitions![0].competitors = [];
		expect(whatIfPreview(noTeams, shot)).toBeNull();
		expect(whatIfPreview({}, shot)).toBeNull();
	});
});
