import { describe, it, expect } from "vitest";
import {
	PUBLIC_ROUTES,
	PRIVATE_ROUTES,
	FILES_ROUTES,
	USERS_ROUTES,
	TEAMS_ROUTES,
	DATA_ROUTES,
	NEWS_ROUTES,
	CUSTOM_ENTITIES_ROUTES,
	FEEDBACK_ROUTES,
	PUBLIC_TEAM_ROUTES,
	PAGE_ROUTES,
	DAILY_ERA_ROUTES,
	CAP_FIVE_ROUTES,
	SCORES_ROUTES,
} from "../../service/team-builder-stack/team-builder-api-routes";

// Locks in the public/private route split team-builder-api.ts uses to
// decide which routes get the Logto authorizer attached. Tests the route
// list directly rather than instantiating TeamBuilderAPI: that construct's
// createLambdaHttpIntegration is async (dynamically imports each lambda's
// handler module) but the routing loop that calls it isn't awaited, so
// route registration doesn't complete synchronously during construction —
// a pre-existing gap unrelated to this split. Route-list correctness
// (which paths are public vs. authenticated) is fully decidable without
// touching that async path.
const PUBLIC_ROUTE_PATHS = [
	"/api/data/get-players",
	"/api/data/get-player-stats",
	"/api/data/get-sim-profiles",
	"/api/news/get",
	"/api/teams/public/{teamUUID}",
	"/t/{teamUUID}",
	"/game/{gameId}",
	"/api/daily/era/{date}",
	"/api/daily/era/guess",
	"/api/daily/cap-five/{date}",
	"/api/daily/cap-five/submit",
	"/api/scores/day/{date}",
	"/api/scores/month/{month}",
	"/api/scores/game/{gameId}",
];

describe("team-builder-api-routes", () => {
	it("PUBLIC_ROUTES is exactly DATA + NEWS + PUBLIC_TEAM + PAGE + DAILY_ERA + CAP_FIVE + SCORES routes", () => {
		const publicPaths = PUBLIC_ROUTES.map((r) => r.route).sort();
		expect(publicPaths).toEqual(PUBLIC_ROUTE_PATHS.sort());
		expect(PUBLIC_ROUTES).toHaveLength(
			DATA_ROUTES.length + NEWS_ROUTES.length + PUBLIC_TEAM_ROUTES.length + PAGE_ROUTES.length +
				DAILY_ERA_ROUTES.length + CAP_FIVE_ROUTES.length + SCORES_ROUTES.length,
		);
	});

	it("PRIVATE_ROUTES covers files, users, teams, custom-entities, and feedback — nothing else", () => {
		const expectedCount =
			FILES_ROUTES.length +
			USERS_ROUTES.length +
			TEAMS_ROUTES.length +
			CUSTOM_ENTITIES_ROUTES.length +
			FEEDBACK_ROUTES.length;
		expect(PRIVATE_ROUTES).toHaveLength(expectedCount);

		for (const publicPath of PUBLIC_ROUTE_PATHS) {
			expect(PRIVATE_ROUTES.some((r) => r.route === publicPath)).toBe(
				false,
			);
		}
	});

	it("every route appears in exactly one of PUBLIC_ROUTES or PRIVATE_ROUTES", () => {
		const publicPaths = new Set(PUBLIC_ROUTES.map((r) => r.route));
		const privatePaths = new Set(PRIVATE_ROUTES.map((r) => r.route));

		for (const path of publicPaths) {
			expect(privatePaths.has(path)).toBe(false);
		}
		// 30 routes total: 27 confirmed as of the createTeam/feedback routes
		// (22 via cdk synth when the authorizer was first wired to every
		// route in commit c1e8738, plus the 4 team list/get/update/delete
		// routes added alongside createTeam, plus /api/feedback/send), plus
		// the 3 share-loop routes: /api/teams/publish, the public team
		// reader, and the OG page. The Clerk-era /api/users/save-data then
		// gave way to the two settings routes (get, update): 31. The profile
		// card's stats and avatar upload routes make 33, and the data export
		// and delete routes 35. Custom arenas (#116) add CRUD plus the image
		// upload and delete routes: 41. Removing the unused get-team-logos
		// route (#165) leaves 40. Daily Era's puzzle and guess routes (#173)
		// make 42, and Cap Five's puzzle and submit routes (#183) 44. The
		// scores routes (#263) make 47, and the game sim's profiles route 48.
		// The game page (#394) makes 49.
		expect(publicPaths.size + privatePaths.size).toBe(49);
	});

	it("the user routes are private, with GET for reads, PUT for writes and DELETE for the delete", () => {
		for (const route of USERS_ROUTES) {
			expect(PRIVATE_ROUTES).toContainEqual(route);
		}
		const byLambda = Object.fromEntries(
			USERS_ROUTES.map((r) => [r.lambdaName, r]),
		);
		expect(byLambda.getUserSettings).toMatchObject({
			route: "/api/users/settings/get",
			methods: ["GET"],
		});
		expect(byLambda.updateUserSettings).toMatchObject({
			route: "/api/users/settings/update",
			methods: ["PUT"],
		});
		expect(byLambda.getUserStats).toMatchObject({
			route: "/api/users/stats/get",
			methods: ["GET"],
		});
		expect(byLambda.uploadAvatar).toMatchObject({
			route: "/api/users/avatar/upload",
			methods: ["PUT"],
		});
		expect(byLambda.exportUserData).toMatchObject({
			route: "/api/users/data/export",
			methods: ["GET"],
		});
		// No path parameter: the delete only ever acts on the caller.
		expect(byLambda.deleteUserData).toMatchObject({
			route: "/api/users/data",
			methods: ["DELETE"],
		});
		expect(USERS_ROUTES.map((r) => r.lambdaName)).not.toContain("saveUserData");
	});

	it("the feedback route is private", () => {
		expect(
			PRIVATE_ROUTES.some((r) => r.route === "/api/feedback/send"),
		).toBe(true);
	});

	it("a representative write route (createTeam) is private", () => {
		expect(
			PRIVATE_ROUTES.some((r) => r.route === "/api/teams/create"),
		).toBe(true);
	});

	it("every custom-entities route is private", () => {
		for (const route of CUSTOM_ENTITIES_ROUTES) {
			expect(PRIVATE_ROUTES).toContainEqual(route);
		}
	});

	it("CUSTOM_ENTITIES_ROUTES has the arena CRUD and image routes with the right methods", () => {
		const byLambda = Object.fromEntries(
			CUSTOM_ENTITIES_ROUTES.map((r) => [r.lambdaName, r]),
		);
		expect(byLambda.createCustomArena).toMatchObject({
			route: "/api/custom-entities/arena/create",
			methods: ["POST"],
		});
		expect(byLambda.listCustomArenas).toMatchObject({
			route: "/api/custom-entities/arena/list",
			methods: ["GET"],
		});
		expect(byLambda.updateCustomArena).toMatchObject({
			route: "/api/custom-entities/arena/update",
			methods: ["PUT"],
		});
		expect(byLambda.deleteCustomArena).toMatchObject({
			route: "/api/custom-entities/arena/delete/{arenaUUID}",
			methods: ["DELETE"],
		});
		expect(byLambda.uploadArenaImage).toMatchObject({
			route: "/api/custom-entities/arena/{arenaUUID}/image",
			methods: ["PUT"],
		});
		expect(byLambda.deleteArenaImage).toMatchObject({
			route: "/api/custom-entities/arena/{arenaUUID}/image/{slot}",
			methods: ["DELETE"],
		});
	});

	it("every team route is private", () => {
		for (const route of TEAMS_ROUTES) {
			expect(PRIVATE_ROUTES).toContainEqual(route);
		}
	});

	it("TEAMS_ROUTES has the full CRUD set with the right methods", () => {
		const byLambda = Object.fromEntries(
			TEAMS_ROUTES.map((r) => [r.lambdaName, r]),
		);
		expect(byLambda.createTeam.route).toBe("/api/teams/create");
		expect(byLambda.listTeams).toMatchObject({
			route: "/api/teams/list",
			methods: ["GET"],
		});
		expect(byLambda.getTeam).toMatchObject({
			route: "/api/teams/get/{teamUUID}",
			methods: ["GET"],
		});
		expect(byLambda.updateTeam).toMatchObject({
			route: "/api/teams/update",
			methods: ["PUT"],
		});
		expect(byLambda.deleteTeam).toMatchObject({
			route: "/api/teams/delete/{teamUUID}",
			methods: ["DELETE"],
		});
	});

	it("exposes the public team reader and the OG pages without an authorizer", () => {
		const publicPaths = PUBLIC_ROUTES.map((r) => r.route);
		expect(publicPaths).toContain("/api/teams/public/{teamUUID}");
		expect(publicPaths).toContain("/t/{teamUUID}");
		expect(publicPaths).toContain("/game/{gameId}");
		expect(PAGE_ROUTES.map((r) => r.route)).toEqual(["/t/{teamUUID}", "/game/{gameId}"]);
	});

	it("the /t/{teamUUID} page route accepts GET and HEAD", () => {
		const pageRoute = PAGE_ROUTES.find((r) => r.route === "/t/{teamUUID}");
		expect(pageRoute?.methods).toEqual(["GET", "HEAD"]);
	});

	it("the /game/{gameId} page route goes to getGamePage for GET and HEAD", () => {
		const pageRoute = PAGE_ROUTES.find((r) => r.route === "/game/{gameId}");
		expect(pageRoute?.lambdaName).toBe("getGamePage");
		expect(pageRoute?.methods).toEqual(["GET", "HEAD"]);
	});

	it("serves the data routes for GET and HEAD, so CloudFront never caches an unrouted HEAD", () => {
		expect(DATA_ROUTES.map((r) => [r.route, r.lambdaName, r.methods])).toEqual([
			["/api/data/get-players", "getPlayers", ["GET", "HEAD"]],
			["/api/data/get-player-stats", "getPlayerStats", ["GET", "HEAD"]],
			["/api/data/get-sim-profiles", "getSimProfiles", ["GET", "HEAD"]],
		]);
	});

	it("serves the scores routes (GET, HEAD) without an authorizer", () => {
		expect(SCORES_ROUTES.map((r) => [r.route, r.lambdaName, r.methods])).toEqual([
			["/api/scores/day/{date}", "getScoreboardDay", ["GET", "HEAD"]],
			["/api/scores/month/{month}", "getScoreboardMonth", ["GET", "HEAD"]],
			["/api/scores/game/{gameId}", "getGameSummary", ["GET", "HEAD"]],
		]);
		for (const route of SCORES_ROUTES) expect(PUBLIC_ROUTES).toContain(route);
	});

	it("serves the Daily Era puzzle (GET, HEAD) and guess (POST) without an authorizer", () => {
		expect(DAILY_ERA_ROUTES.map((r) => [r.route, r.lambdaName, r.methods])).toEqual([
			["/api/daily/era/{date}", "getDailyEra", ["GET", "HEAD"]],
			["/api/daily/era/guess", "guessDailyEra", ["POST"]],
		]);
		for (const route of DAILY_ERA_ROUTES) expect(PUBLIC_ROUTES).toContain(route);
	});

	it("keeps publishTeam behind the authorizer", () => {
		const privatePaths = PRIVATE_ROUTES.map((r) => r.route);
		expect(privatePaths).toContain("/api/teams/publish");
		expect(PUBLIC_ROUTES.map((r) => r.route)).not.toContain("/api/teams/publish");
	});
});
