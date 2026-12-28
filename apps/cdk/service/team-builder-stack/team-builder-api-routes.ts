import { HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";

export type ApiRoute = {
	route: string;
	lambdaName: string;
	methods?: HttpMethod[] | undefined;
};

const FILES_PREFIX = `/api/files`;
const USERS_PREFIX = `/api/users`;
const TEAMS_PREFIX = `/api/teams`;
const DATA_PREFIX = `/api/data`;
const CUSTOM_ENTITIES_PREFIX = `/api/custom-entities`;
const FEEDBACK_PREFIX = `/api/feedback`;
const DAILY_ERA_PREFIX = `/api/daily/era`;
const CAP_FIVE_PREFIX = `/api/daily/cap-five`;
const SCORES_PREFIX = `/api/scores`;

export const FILES_ROUTES: ApiRoute[] = [
	{
		route: `${FILES_PREFIX}/initiate-multipart-upload`,
		lambdaName: "initiateMultipartUpload",
	},
	{
		route: `${FILES_PREFIX}/complete-multipart-upload`,
		lambdaName: "completeMultipartUpload",
	},
	{
		route: `${FILES_PREFIX}/get-multipart-signed-upload-urls`,
		lambdaName: "getMultipartSignedUploadUrls",
	},
	{
		route: `${FILES_PREFIX}/delete-file`,
		lambdaName: "deleteFile",
	},
];

// The signed-in user's own settings, stats, avatar and data export/delete. Every handler keys
// off the authorizer's sub, so these must stay in PRIVATE_ROUTES.
export const USERS_ROUTES: ApiRoute[] = [
	{
		route: `${USERS_PREFIX}/settings/get`,
		lambdaName: "getUserSettings",
		methods: [HttpMethod.GET],
	},
	{
		route: `${USERS_PREFIX}/settings/update`,
		lambdaName: "updateUserSettings",
		methods: [HttpMethod.PUT],
	},
	{
		route: `${USERS_PREFIX}/stats/get`,
		lambdaName: "getUserStats",
		methods: [HttpMethod.GET],
	},
	{
		route: `${USERS_PREFIX}/avatar/upload`,
		lambdaName: "uploadAvatar",
		methods: [HttpMethod.PUT],
	},
	{
		route: `${USERS_PREFIX}/data/export`,
		lambdaName: "exportUserData",
		methods: [HttpMethod.GET],
	},
	{
		route: `${USERS_PREFIX}/data`,
		lambdaName: "deleteUserData",
		methods: [HttpMethod.DELETE],
	},
];

export const TEAMS_ROUTES: ApiRoute[] = [
	{
		route: `${TEAMS_PREFIX}/create`,
		lambdaName: "createTeam",
	},
	{
		route: `${TEAMS_PREFIX}/list`,
		lambdaName: "listTeams",
		methods: [HttpMethod.GET],
	},
	{
		route: `${TEAMS_PREFIX}/get/{teamUUID}`,
		lambdaName: "getTeam",
		methods: [HttpMethod.GET],
	},
	{
		route: `${TEAMS_PREFIX}/update`,
		lambdaName: "updateTeam",
		methods: [HttpMethod.PUT],
	},
	{
		route: `${TEAMS_PREFIX}/delete/{teamUUID}`,
		lambdaName: "deleteTeam",
		methods: [HttpMethod.DELETE],
	},
	{
		route: `${TEAMS_PREFIX}/publish`,
		lambdaName: "publishTeam",
		methods: [HttpMethod.PUT],
	},
];

// Anonymous reader for published teams. Lives outside TEAMS_ROUTES so the
// "everything under /api/teams is authenticated" reading of that list stays
// true — this is the one exception, and it is opt-in per team.
export const PUBLIC_TEAM_ROUTES: ApiRoute[] = [
	{
		route: `${TEAMS_PREFIX}/public/{teamUUID}`,
		lambdaName: "getPublicTeam",
		methods: [HttpMethod.GET],
	},
];

// HTML, not JSON: CloudFront routes /t/*, and /game/* when it has ?whatif=,
// here so crawlers get OG tags for a published team or a what-if link before
// the SPA boots. A deeper path matches no route, and the 404 becomes
// index.html at the edge. HEAD is included alongside GET because some crawlers
// probe with HEAD first; CloudFront already allows both on these behaviors.
export const PAGE_ROUTES: ApiRoute[] = [
	{
		route: `/t/{teamUUID}`,
		lambdaName: "getPublicTeamPage",
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
	{
		route: `/game/{gameId}`,
		lambdaName: "getGamePage",
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
];

// CloudFront caches these (see team-builder-web.ts), so refusals are 400/500,
// never 403/404. HEAD for the same reason as DAILY_ERA_ROUTES.
export const DATA_ROUTES: ApiRoute[] = [
	{
		route: `${DATA_PREFIX}/get-players`,
		lambdaName: "getPlayers",
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
	{
		route: `${DATA_PREFIX}/get-player-stats`,
		lambdaName: "getPlayerStats",
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
	{
		route: `${DATA_PREFIX}/get-sim-profiles`,
		lambdaName: "getSimProfiles",
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
];

export const NEWS_ROUTES: ApiRoute[] = [
	{
		route: `/api/news/get`,
		lambdaName: "getNews",
		methods: [HttpMethod.GET],
	},
];

// Public by design: the guess is checked server-side, and the answer only
// leaves on a hit or the last attempt. CloudFront caches the GET (see
// team-builder-web.ts), so refusals are 400/410, never 403/404.
export const DAILY_ERA_ROUTES: ApiRoute[] = [
	{
		route: `${DAILY_ERA_PREFIX}/{date}`,
		lambdaName: "getDailyEra",
		// HEAD too: an unrouted HEAD would 404, and CloudFront would cache
		// index.html under the key the GET uses.
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
	{
		route: `${DAILY_ERA_PREFIX}/guess`,
		lambdaName: "guessDailyEra",
		methods: [HttpMethod.POST],
	},
];

// Public like DAILY_ERA_ROUTES: the GET carries no rating, and only the
// submit reveals them. CloudFront caches the GET too.
export const CAP_FIVE_ROUTES: ApiRoute[] = [
	{
		route: `${CAP_FIVE_PREFIX}/{date}`,
		lambdaName: "getCapFive",
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
	{
		route: `${CAP_FIVE_PREFIX}/submit`,
		lambdaName: "submitCapFive",
		methods: [HttpMethod.POST],
	},
];

// ESPN's scoreboards and box scores, fetched server-side so no visitor's
// browser calls ESPN. CloudFront caches them by game state (see
// team-builder-web.ts), so refusals are 400/410/502, never 403/404. HEAD for
// the same reason as DAILY_ERA_ROUTES.
export const SCORES_ROUTES: ApiRoute[] = [
	{
		route: `${SCORES_PREFIX}/day/{date}`,
		lambdaName: "getScoreboardDay",
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
	{
		route: `${SCORES_PREFIX}/month/{month}`,
		lambdaName: "getScoreboardMonth",
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
	{
		route: `${SCORES_PREFIX}/game/{gameId}`,
		lambdaName: "getGameSummary",
		methods: [HttpMethod.GET, HttpMethod.HEAD],
	},
];

export const CUSTOM_ENTITIES_ROUTES: ApiRoute[] = [
	// GM routes
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/gm/create`,
		lambdaName: "createCustomGM",
		methods: [HttpMethod.POST],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/gm/list`,
		lambdaName: "listCustomGMs",
		methods: [HttpMethod.GET],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/gm/update`,
		lambdaName: "updateCustomGM",
		methods: [HttpMethod.PUT],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/gm/delete/{gmUUID}`,
		lambdaName: "deleteCustomGM",
		methods: [HttpMethod.DELETE],
	},
	// Coach routes
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/coach/create`,
		lambdaName: "createCustomCoach",
		methods: [HttpMethod.POST],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/coach/list`,
		lambdaName: "listCustomCoaches",
		methods: [HttpMethod.GET],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/coach/update`,
		lambdaName: "updateCustomCoach",
		methods: [HttpMethod.PUT],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/coach/delete/{coachUUID}`,
		lambdaName: "deleteCustomCoach",
		methods: [HttpMethod.DELETE],
	},
	// Arena routes. The image routes sit under the arena's own path so the
	// handler can check ownership from it before touching S3.
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/arena/create`,
		lambdaName: "createCustomArena",
		methods: [HttpMethod.POST],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/arena/list`,
		lambdaName: "listCustomArenas",
		methods: [HttpMethod.GET],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/arena/update`,
		lambdaName: "updateCustomArena",
		methods: [HttpMethod.PUT],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/arena/delete/{arenaUUID}`,
		lambdaName: "deleteCustomArena",
		methods: [HttpMethod.DELETE],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/arena/{arenaUUID}/image`,
		lambdaName: "uploadArenaImage",
		methods: [HttpMethod.PUT],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/arena/{arenaUUID}/image/{slot}`,
		lambdaName: "deleteArenaImage",
		methods: [HttpMethod.DELETE],
	},
	// Player routes
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/player/create`,
		lambdaName: "createCustomPlayer",
		methods: [HttpMethod.POST],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/player/list`,
		lambdaName: "listCustomPlayers",
		methods: [HttpMethod.GET],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/player/update`,
		lambdaName: "updateCustomPlayer",
		methods: [HttpMethod.PUT],
	},
	{
		route: `${CUSTOM_ENTITIES_PREFIX}/player/delete/{playerUUID}`,
		lambdaName: "deleteCustomPlayer",
		methods: [HttpMethod.DELETE],
	},
];

export const FEEDBACK_ROUTES: ApiRoute[] = [
	{
		route: `${FEEDBACK_PREFIX}/send`,
		lambdaName: "sendFeedback",
		methods: [HttpMethod.POST],
	},
];

// DATA_ROUTES, NEWS_ROUTES, PUBLIC_TEAM_ROUTES and PAGE_ROUTES are read-only
// and reachable signed out — the first two are fetched on every page load,
// the last two are how a published team is viewed and unfurled, and how
// a what-if link is. DAILY_ERA_ROUTES and CAP_FIVE_ROUTES are the daily games,
// which need no account. SCORES_ROUTES back /scores and /game/:id. Everything
// that reads or writes user-owned data stays authenticated.
export const PUBLIC_ROUTES: ApiRoute[] = [
	...DATA_ROUTES,
	...NEWS_ROUTES,
	...PUBLIC_TEAM_ROUTES,
	...PAGE_ROUTES,
	...DAILY_ERA_ROUTES,
	...CAP_FIVE_ROUTES,
	...SCORES_ROUTES,
];
export const PRIVATE_ROUTES: ApiRoute[] = [
	...FILES_ROUTES,
	...USERS_ROUTES,
	...TEAMS_ROUTES,
	...CUSTOM_ENTITIES_ROUTES,
	...FEEDBACK_ROUTES,
];
