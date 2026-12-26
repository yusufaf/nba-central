import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const s3Send = vi.fn();
vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@aws-sdk/client-s3")>();
	// A plain function: vitest's mocks can't call an arrow with `new`.
	return { ...actual, S3Client: vi.fn(function () { return { send: s3Send }; }) };
});

process.env.webBucket = "team-builder-test-web";
process.env.siteUrl = "https://nba.example";
const { handler } = await import("lambdas/getGamePage/src/getGamePage");
const { __resetShellCache } = await import("resources/s3/web-shell");

const web = (path: string) => readFileSync(resolve(__dirname, "../../../web", path), "utf8");
const SHELL = web("index.html");
const FIXTURE = JSON.parse(web("tests/fixtures/whatIf/game-401909296.json"));
const GAME = "401909296";
const SHOT = "401909296718";
const SUMMARY = {
	...FIXTURE,
	plays: FIXTURE.plays.map((play: { id: string }) =>
		play.id === SHOT ? { ...play, participants: [{ athlete: { id: "1" } }] } : play,
	),
	winprobability: FIXTURE.plays.map((play: { id: string }) => ({ playId: play.id, homeWinPercentage: 0.5 })),
	boxscore: {
		players: [{ statistics: [{ athletes: [{ athlete: { id: "1", displayName: "Jalen Brunson" } }] }] }],
	},
};

const fetchMock = vi.fn();
const answer = (status: number, body: unknown) =>
	fetchMock.mockResolvedValueOnce(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));

const get = async (gameId: string | undefined, whatif?: string) => {
	const event = {
		pathParameters: gameId === undefined ? undefined : { gameId },
		queryStringParameters: whatif === undefined ? undefined : { whatif },
	};
	const result = await handler(event, {} as any, {} as any);
	// CloudFront's error pages would swap either for index.html.
	expect([403, 404]).not.toContain(result.statusCode);
	return result;
};

beforeEach(() => {
	__resetShellCache();
	s3Send.mockReset();
	s3Send.mockResolvedValue({ Body: { transformToString: async () => SHELL }, ETag: '"v1"' });
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("getGamePage", () => {
	it("unfurls a what-if link with the edit", async () => {
		answer(200, SUMMARY);
		const result = await get(GAME, SHOT);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0]).toBe(`https://nba.example/api/scores/game/${GAME}`);
		expect(result.statusCode).toBe(200);
		expect(result.headers["content-type"]).toBe("text/html; charset=utf-8");
		expect(result.body).toContain('<meta property="og:title" content="If Brunson&#39;s 3 goes in, NY win by 1">');
		expect(result.body).toContain("What-if final: NY 107 – 106 IND.");
		expect(result.body).toContain(
			`<meta property="og:url" content="https://nba.example/game/${GAME}?whatif=${SHOT}">`,
		);
	});

	it.each([
		["a plain game link", GAME, undefined],
		["an empty whatif", GAME, ""],
		["a junk whatif", GAME, "<script>"],
		["a repeated whatif, which the gateway joins", GAME, `${SHOT},${SHOT}`],
		["a junk game id", "abc", SHOT],
		["an empty game id", "", SHOT],
		["no path parameters", undefined, SHOT],
	])("serves the shell untouched, without a fetch, for %s", async (_name, gameId, whatif) => {
		const result = await get(gameId, whatif);
		expect(result.statusCode).toBe(200);
		expect(result.body).toBe(SHELL);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it.each([
		["the game doesn't exist", 410, { error: "Game not found" }, SHOT],
		["the play isn't a shot", 200, SUMMARY, "1"],
		["the summary isn't an object", 200, "null", SHOT],
		["a play is malformed", 200, { ...SUMMARY, plays: [{ id: SHOT }] }, SHOT],
	])("serves the shell untouched when %s", async (_name, status, body, whatif) => {
		answer(status, body);
		const result = await get(GAME, whatif);
		expect(result.statusCode).toBe(200);
		expect(result.body).toBe(SHELL);
	});

	it.each([
		["the scores route fails", () => answer(502, { error: "Box score unavailable" })],
		["the scores route answers HTML", () => answer(200, "<!DOCTYPE html>")],
		["the fetch times out", () => fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"))],
	])("503s with a bootable page, without the home page's tags, when %s", async (_name, arrange) => {
		arrange();
		const result = await get(GAME, SHOT);
		expect(result.statusCode).toBe(503);
		expect(result.headers).toMatchObject({ "cache-control": "no-store", "retry-after": "60" });
		expect(result.body).toContain('<div id="app">');
		expect(result.body).not.toContain('property="og:title"');
		expect(result.body).not.toContain('rel="canonical"');
	});

	it("500s when there is no shell to serve", async () => {
		s3Send.mockReset();
		s3Send.mockRejectedValueOnce(new Error("AccessDenied"));
		const result = await get(GAME, SHOT);
		expect(result.statusCode).toBe(500);
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
