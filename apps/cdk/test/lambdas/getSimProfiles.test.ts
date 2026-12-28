import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const send = vi.fn();
vi.mock("@aws-sdk/lib-dynamodb", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@aws-sdk/lib-dynamodb")>();
	return { ...actual, DynamoDBDocumentClient: { from: () => ({ send }) } };
});

vi.mock("@aws-sdk/client-dynamodb", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@aws-sdk/client-dynamodb")>();
	return { ...actual, DynamoDBClient: vi.fn() };
});

const s3Send = vi.fn();
vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@aws-sdk/client-s3")>();
	return { ...actual, S3Client: vi.fn(function () { return { send: s3Send }; }) };
});

process.env.MAIN_TABLE_NAME = "main-table";
process.env.staticDataBucket = "static";
process.env.assetsBucket = "assets";

const { handler } = await import("lambdas/getSimProfiles/src/getSimProfiles");
const { currentSeasonEndYear } = await import("utilities/season");

// Synthetic files in the shapes the Lambda reads.
const average = (year: number) => ({
	league: "NBA",
	year,
	mp: 241.5,
	fg: 38,
	fga: 84,
	fg3: 9.5,
	fg3a: 27,
	ft: 17.5,
	fta: 23,
	orb: 10.5,
	drb: 33,
	trb: 43.5,
	ast: 22,
	stl: 7.8,
	blk: 5,
	tov: 14.5,
	pf: 20,
	pts: 103,
	pace: 96,
});

const line = (season: number) => ({
	season,
	games_played: 70,
	min: 30,
	fgm: 5,
	fga: 11,
	fg_pct: 0.45,
	fg3m: 1.2,
	fg3a: 3.4,
	fg3_pct: 0.35,
	ftm: 2.2,
	fta: 2.9,
	ft_pct: 0.76,
	oreb: 1.3,
	dreb: 4.1,
	reb: 5.4,
	ast: 2.7,
	stl: 1,
	blk: 0.6,
	turnover: 1.8,
	pf: 2.5,
	pts: 13.4,
});

const roster = ["aa01", "bb01", "cc01", "dd01", "ee01", "ff01"];
// aa01 plays for both, so a real-vs-real batch must still name him once.
const warriors = ["gg01", "hh01", "ii01", "jj01", "kk01", "aa01"];
// A season for season mode: bb01 is on two teams, and CHI's own players
// (cc01, ll01) never play.
const season1997 = [
	{ code: "BOS", roster: ["bb01", "mm01", "nn01"], alternates: ["oo01"] },
	{ code: "CHI", roster: ["cc01", "ll01"], alternates: ["ll02"] },
	{ code: "LAL", roster: ["pp01", "bb01"], alternates: [] },
];
// 12 teams of 21 players: 252 careers, more than two BatchGets' worth.
const bigSeason = Array.from({ length: 12 }, (_, t) => ({
	code: `T${String.fromCharCode(65 + t)}A`,
	roster: Array.from({ length: 16 }, (_, p) => `big${t}x${p}`),
	alternates: Array.from({ length: 5 }, (_, p) => `alt${t}x${p}`),
}));
const seasonTeams = (teams: { code: string; roster: string[]; alternates: string[] }[]) =>
	teams.map((t) => ({ ...t, franchise: t.code, name: `Team ${t.code}`, coachId: null, arena: null, starters: 5 }));
const files: Record<string, unknown> = {
	"static/sim/league-env.json": { version: 1, generatedAt: "", seasons: [average(1996), average(1997), average(1998), average(2016)] },
	"static/sim/team-ratings.json": { version: 1, generatedAt: "", seasons: [], players: {} },
	"static/players.json": { data: roster.map((id) => ({ id, first_name: "First", last_name: id, position: "G" })) },
	"assets/live/team-seasons/index.json": {
		version: 1,
		generatedAt: "",
		seasons: [
			{ league: "NBA", year: 1996, label: "1995-96", path: "team-seasons/NBA-1996.json", teams: [{ code: "CHI", franchise: "CHI", name: "Chicago" }] },
			{ league: "NBA", year: 2016, label: "2015-16", path: "team-seasons/NBA-2016.json", teams: [{ code: "GSW", franchise: "GSW", name: "Golden State" }] },
			{ league: "NBA", year: 1997, label: "1996-97", path: "team-seasons/NBA-1997.json", teams: season1997.map(({ code }) => ({ code, franchise: code, name: `Team ${code}` })) },
			{ league: "NBA", year: 1998, label: "1997-98", path: "team-seasons/NBA-1998.json", teams: bigSeason.map(({ code }) => ({ code, franchise: code, name: `Team ${code}` })) },
		],
	},
	"assets/team-seasons/NBA-1996.json": {
		version: 1,
		league: "NBA",
		year: 1996,
		label: "1995-96",
		generatedAt: "",
		teams: [{ code: "CHI", franchise: "CHI", name: "Chicago", coachId: null, arena: null, roster: roster.slice(0, 5), starters: 5, alternates: ["ff01"] }],
	},
	"assets/team-seasons/NBA-2016.json": {
		version: 1,
		league: "NBA",
		year: 2016,
		label: "2015-16",
		generatedAt: "",
		teams: [{ code: "GSW", franchise: "GSW", name: "Golden State", coachId: null, arena: null, roster: warriors.slice(0, 5), starters: 5, alternates: ["aa01"] }],
	},
	"assets/team-seasons/NBA-1997.json": { version: 1, league: "NBA", year: 1997, label: "1996-97", generatedAt: "", teams: seasonTeams(season1997) },
	"assets/team-seasons/NBA-1998.json": { version: 1, league: "NBA", year: 1998, label: "1997-98", generatedAt: "", teams: seasonTeams(bigSeason) },
};

const noSuchKey = () => Object.assign(new Error("missing"), { name: "NoSuchKey" });

const call = async (queryStringParameters: Record<string, string> | undefined) => {
	const res = await handler({ queryStringParameters } as any, {} as any, () => {});
	return { status: res.statusCode, headers: res.headers, body: JSON.parse(res.body) };
};

const batchKeys = () => send.mock.calls.flatMap(([command]) => command.input.RequestItems["main-table"].Keys.map((k: { SK: string }) => k.SK));

beforeEach(() => {
	vi.spyOn(console, "log").mockImplementation(() => {});
	vi.spyOn(console, "error").mockImplementation(() => {});
	s3Send.mockImplementation(async (command) => {
		const file = files[`${command.input.Bucket}/${command.input.Key}`];
		if (!file) throw noSuchKey();
		// A string is served as is, so a test can serve a file that isn't JSON.
		return { Body: { transformToString: async () => (typeof file === "string" ? file : JSON.stringify(file)) } };
	});
	send.mockImplementation(async (command) => {
		const keys: { SK: string }[] = command.input.RequestItems["main-table"].Keys;
		return {
			Responses: {
				"main-table": keys
					.filter((k) => k.SK !== "cc01")
					.map((k) => ({ PK: "PLAYERSTATS", SK: k.SK, stats: [line(1995)], scrapedAt: 1, checkedAt: 1 })),
			},
		};
	});
});

afterEach(() => {
	vi.restoreAllMocks();
	send.mockReset();
	s3Send.mockReset();
});

describe("getSimProfiles", () => {
	it("refuses a bad query with a 400 before reading anything", async () => {
		const { status } = await call({ opp: "CHI-1996", players: "aa01,bb01" });
		expect(status).toBe(400);
		expect(s3Send).not.toHaveBeenCalled();
	});

	it("refuses a team-season it has no file for with a 400", async () => {
		const { status, body } = await call({ opp: "BOS-1996", players: "aa01,bb01,custom,dd01,ee01" });
		expect(status).toBe(400);
		expect(body.error).toContain("BOS-1996");
	});

	it("builds both sides, asking DynamoDB once for each player both teams share", async () => {
		const { status, body } = await call({ opp: "CHI-1996", players: "aa01,bb01,custom,aa01,zz01" });
		expect(status).toBe(200);
		const keys = batchKeys();
		expect(keys).toHaveLength(new Set(keys).size);
		expect(new Set(keys)).toEqual(new Set(["aa01", "bb01", "zz01", "cc01", "dd01", "ee01", "ff01"]));
		expect(body.players.map((p: { id: string }) => p.id)).toEqual(["aa01", "bb01", "custom", "aa01", "zz01"]);
		expect(body.players[0]).toMatchObject({ name: "First aa01", profile: { season: { league: "NBA", year: 1996 } } });
		// cc01 has no career, so the alternate takes his spot.
		expect(body.opponent).toMatchObject({ code: "CHI", league: "NBA", year: 1996, missing: 0 });
		expect(body.opponent.players.map((p: { id: string }) => p.id)).toEqual(["aa01", "bb01", "ff01", "dd01", "ee01"]);
	});

	it("plays a real team-season against another", async () => {
		const { status, body } = await call({ opp: "GSW-2016", team: "CHI-1996" });
		expect(status).toBe(200);
		const keys = batchKeys();
		expect(keys).toHaveLength(new Set(keys).size);
		expect(new Set(keys)).toEqual(new Set([...roster, ...warriors]));
		expect(body.players).toEqual([]);
		expect(body.env).toMatchObject({ year: 2016 });
		expect(body.team).toMatchObject({ code: "CHI", year: 1996, env: { year: 1996 } });
		expect(body.team.players.map((p: { id: string }) => p.id)).toEqual(["aa01", "bb01", "ff01", "dd01", "ee01"]);
		expect(body.opponent).toMatchObject({ code: "GSW", year: 2016 });
	});

	it("plays a mirror match, reading the season once", async () => {
		const { status, body } = await call({ opp: "CHI-1996", team: "CHI-1996" });
		expect(status).toBe(200);
		const reads = s3Send.mock.calls.filter(([command]) => command.input.Key === "team-seasons/NBA-1996.json");
		expect(reads).toHaveLength(1);
		expect(body.team.players.map((p: { id: string }) => p.id)).toEqual(body.opponent.players.map((p: { id: string }) => p.id));
	});

	it("refuses an unknown team side with a 400", async () => {
		const { status, body } = await call({ opp: "CHI-1996", team: "BOS-1996" });
		expect(status).toBe(400);
		expect(body.error).toContain("BOS-1996");
	});

	it("refuses players and team together before reading anything", async () => {
		const { status } = await call({ opp: "CHI-1996", team: "CHI-1996", players: "aa01,bb01,cc01,dd01,ee01" });
		expect(status).toBe(400);
		expect(s3Send).not.toHaveBeenCalled();
	});

	it("retries the keys DynamoDB leaves unprocessed", async () => {
		send.mockImplementationOnce(async (command) => ({
			Responses: { "main-table": [] },
			UnprocessedKeys: { "main-table": { Keys: command.input.RequestItems["main-table"].Keys } },
		}));
		const { status } = await call({ opp: "CHI-1996", players: "aa01,bb01,custom,dd01,ee01" });
		expect(status).toBe(200);
		expect(send).toHaveBeenCalledTimes(2);
	});
});

describe("getSimProfiles season mode", () => {
	it("builds every other team of the season, with the visitor in the named team's place", async () => {
		const { status, body } = await call({ season: "CHI-1997", players: "aa01,bb01,custom,dd01,ee01" });
		expect(status).toBe(200);
		expect(body.replaced).toEqual({ code: "CHI", name: "Team CHI", league: "NBA", year: 1997, label: "1996-97" });
		expect(body.env).toMatchObject({ league: "NBA", year: 1997 });
		expect(body.teams.map((t: { code: string }) => t.code)).toEqual(["BOS", "LAL"]);
		expect(body.teams[0].players.map((p: { id: string }) => p.id)).toEqual(["bb01", "mm01", "nn01"]);
		expect(body.players.map((p: { id: string }) => p.id)).toEqual(["aa01", "bb01", "custom", "dd01", "ee01"]);
		const keys = batchKeys();
		expect(keys).toHaveLength(new Set(keys).size);
		expect(keys).not.toContain("cc01");
		expect(keys).not.toContain("ll01");
		expect(keys).not.toContain("ll02");
		expect(new Set(keys)).toEqual(new Set(["aa01", "bb01", "dd01", "ee01", "mm01", "nn01", "oo01", "pp01"]));
	});

	it("reads a big season's careers in BatchGets of at most 100 keys", async () => {
		const { status, body } = await call({ season: "TAA-1998", players: "aa01,bb01,custom,dd01,ee01" });
		expect(status).toBe(200);
		expect(body.teams).toHaveLength(11);
		const sizes = send.mock.calls.map(([command]) => command.input.RequestItems["main-table"].Keys.length);
		// 4 visitor ids + 11 teams of 21.
		expect(sizes).toEqual([100, 100, 35]);
		expect(batchKeys()).toHaveLength(new Set(batchKeys()).size);
	});

	it.each([
		[{ season: "XXX-1997", players: "aa01,bb01,custom,dd01,ee01" }, "XXX-1997"],
		[{ season: "CHI97", players: "aa01,bb01,custom,dd01,ee01" }, "season must name"],
		[{ season: "CHI-1997", opp: "CHI-1996", players: "aa01,bb01,custom,dd01,ee01" }, "not both"],
	])("refuses %j with a 400", async (query, error) => {
		const { status, body } = await call(query);
		expect(status).toBe(400);
		expect(body.error).toContain(error);
	});
});

describe("getSimProfiles Cache-Control", () => {
	const FULL = "public, max-age=300, s-maxage=3600";
	const players = "aa01,bb01,custom,dd01,ee01";

	it.each([[{ opp: "GSW-2016", players }], [{ season: "CHI-1997", players }]])(
		"lets the edge hold %j for an hour",
		async (query) => {
			const { status, headers } = await call(query);
			expect(status).toBe(200);
			expect(headers).toEqual({ "content-type": "application/json", "cache-control": FULL });
		},
	);

	it("holds an answer missing a career for a minute", async () => {
		// CHI-1996's roster has cc01, whom the snapshot hasn't reached.
		const { status, headers } = await call({ opp: "CHI-1996", players });
		expect(status).toBe(200);
		expect(headers["cache-control"]).toBe("public, max-age=60");
	});

	it("never caches a refusal or a failure", async () => {
		const refused = await call({ opp: "BOS-1996", players });
		expect(refused.status).toBe(400);
		expect(refused.headers["cache-control"]).toBe("no-store");

		send.mockRejectedValue(new Error("throttled"));
		const failure = await call({ opp: "GSW-2016", players });
		expect(failure.status).toBe(500);
		expect(failure.headers["cache-control"]).toBe("no-store");
	});

	it("answers HEAD uncached without reading anything", async () => {
		const res = await handler({ requestContext: { http: { method: "HEAD" } } } as any, {} as any, () => {});
		expect(res).toEqual({ statusCode: 200, headers: { "cache-control": "no-store" } });
		expect(send).not.toHaveBeenCalled();
		expect(s3Send).not.toHaveBeenCalled();
	});
});

describe("getSimProfiles current season", () => {
	const Y = currentSeasonEndYear();
	const CURRENT_TEAMS = "assets/live/team-seasons/current.json";
	const CURRENT_ENV = "static/sim/league-env-current.json";
	const players = "aa01,bb01,custom,dd01,ee01";
	const currentEnv = (games: number, over: Record<string, unknown> = {}) => ({
		version: 1,
		generatedAt: "",
		games,
		season: { ...average(Y), pace: 101, ...over },
	});

	// The shared files are cached in the warm module, so each test loads a fresh one.
	let fresh: typeof handler;
	const callFresh = async (queryStringParameters: Record<string, string>) => {
		const res = await fresh({ queryStringParameters } as any, {} as any, () => {});
		return { status: res.statusCode, headers: res.headers, body: JSON.parse(res.body) };
	};

	beforeEach(async () => {
		files[CURRENT_TEAMS] = {
			version: 1,
			league: "NBA",
			year: Y,
			label: "current",
			generatedAt: "",
			teams: [{ code: "SAS", franchise: "SAS", name: "San Antonio", coachId: null, arena: null, roster: roster.slice(0, 5), starters: 5, alternates: ["ff01"] }],
		};
		vi.resetModules();
		({ handler: fresh } = await import("lambdas/getSimProfiles/src/getSimProfiles"));
	});

	afterEach(() => {
		delete files[CURRENT_TEAMS];
		delete files[CURRENT_ENV];
	});

	it("plays a current-season opponent in this season's env once it qualifies", async () => {
		files[CURRENT_ENV] = currentEnv(300);
		const { status, body } = await callFresh({ opp: `SAS-${Y}`, players });
		expect(status).toBe(200);
		expect(body.env).toMatchObject({ league: "NBA", year: Y, pace: 101 });
	});

	it("plays a current-season real visitor in this season's env", async () => {
		files[CURRENT_ENV] = currentEnv(300);
		const { status, body } = await callFresh({ opp: "GSW-2016", team: `SAS-${Y}` });
		expect(status).toBe(200);
		expect(body.env).toMatchObject({ year: 2016 });
		expect(body.team.env).toMatchObject({ year: Y });
	});

	it("plays a current season in this season's env", async () => {
		files[CURRENT_ENV] = currentEnv(300);
		const { status, body } = await callFresh({ season: `SAS-${Y}`, players });
		expect(status).toBe(200);
		expect(body.env).toMatchObject({ year: Y });
	});

	it("falls back to the latest finished season before then", async () => {
		files[CURRENT_ENV] = currentEnv(100);
		const { status, body } = await callFresh({ opp: `SAS-${Y}`, players });
		expect(status).toBe(200);
		expect(body.env).toMatchObject({ year: 2016 });
	});

	it("falls back without a current file", async () => {
		const { status, body } = await callFresh({ opp: `SAS-${Y}`, players });
		expect(status).toBe(200);
		expect(body.env).toMatchObject({ year: 2016 });
	});

	it("holds an answer for a minute when the current file can't be read, not when there is none", async () => {
		const absent = await callFresh({ opp: "GSW-2016", players });
		expect(absent.headers["cache-control"]).toBe("public, max-age=300, s-maxage=3600");

		vi.resetModules();
		({ handler: fresh } = await import("lambdas/getSimProfiles/src/getSimProfiles"));
		files[CURRENT_ENV] = "{not json";
		const unreadable = await callFresh({ opp: "GSW-2016", players });
		expect(unreadable.status).toBe(200);
		expect(unreadable.headers["cache-control"]).toBe("public, max-age=60");
	});

	it("falls back when the current row builds an unusable env", async () => {
		files[CURRENT_ENV] = currentEnv(300, { ft: 30, fta: 23 });
		const { status, body } = await callFresh({ opp: `SAS-${Y}`, players });
		expect(status).toBe(200);
		expect(body.env).toMatchObject({ year: 2016 });
		expect(console.error).toHaveBeenCalledWith("Ignoring the current league env", expect.anything());
	});

	it("falls back when the current file has the wrong shape", async () => {
		files[CURRENT_ENV] = { version: 1, games: 300, season: null };
		const { status, body } = await callFresh({ opp: `SAS-${Y}`, players });
		expect(status).toBe(200);
		expect(body.env).toMatchObject({ year: 2016 });
	});

	it("falls back when the current file isn't JSON", async () => {
		files[CURRENT_ENV] = "{not json";
		const { status, body } = await callFresh({ opp: `SAS-${Y}`, players });
		expect(status).toBe(200);
		expect(body.env).toMatchObject({ year: 2016 });
		expect(console.error).toHaveBeenCalledWith("Ignoring sim/league-env-current.json", expect.anything());
	});
});
