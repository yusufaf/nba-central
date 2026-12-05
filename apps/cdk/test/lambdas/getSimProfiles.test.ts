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
const files: Record<string, unknown> = {
	"static/sim/league-env.json": { version: 1, generatedAt: "", seasons: [average(1996), average(2016)] },
	"static/sim/team-ratings.json": { version: 1, generatedAt: "", seasons: [], players: {} },
	"static/players.json": { data: roster.map((id) => ({ id, first_name: "First", last_name: id, position: "G" })) },
	"assets/live/team-seasons/index.json": {
		version: 1,
		generatedAt: "",
		seasons: [
			{ league: "NBA", year: 1996, label: "1995-96", path: "team-seasons/NBA-1996.json", teams: [{ code: "CHI", franchise: "CHI", name: "Chicago" }] },
			{ league: "NBA", year: 2016, label: "2015-16", path: "team-seasons/NBA-2016.json", teams: [{ code: "GSW", franchise: "GSW", name: "Golden State" }] },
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
};

const noSuchKey = () => Object.assign(new Error("missing"), { name: "NoSuchKey" });

const call = async (queryStringParameters: Record<string, string> | undefined) => {
	const res = await handler({ queryStringParameters } as any, {} as any, () => {});
	return { status: res.statusCode, body: JSON.parse(res.body) };
};

const batchKeys = () => send.mock.calls.flatMap(([command]) => command.input.RequestItems["main-table"].Keys.map((k: { SK: string }) => k.SK));

beforeEach(() => {
	vi.spyOn(console, "log").mockImplementation(() => {});
	vi.spyOn(console, "error").mockImplementation(() => {});
	s3Send.mockImplementation(async (command) => {
		const file = files[`${command.input.Bucket}/${command.input.Key}`];
		if (!file) throw noSuchKey();
		return { Body: { transformToString: async () => JSON.stringify(file) } };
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
