// Keys and cache settings for the live/ files in the assets bucket, shared by
// setSeasonContextData (which writes them), the assets CDN behavior and the
// bucket's lifecycle rule. No imports, so the constructs and the bundled
// Lambdas can both load it with a relative path.

export const LIVE_PREFIX = "live/";
export const STANDINGS_KEY = `${LIVE_PREFIX}standings.json`;
export const SCHEDULE_KEY = `${LIVE_PREFIX}schedule.json`;
export const HEADSHOTS_KEY = `${LIVE_PREFIX}headshots.json`;
export const INJURIES_KEY = `${LIVE_PREFIX}injuries.json`;

// setSeasonContextData rebuilds headshots.json's rosters daily; a week without
// a rebuild means it is broken. setPlayersData and getPlayers both read them.
export const MAX_ROSTERS_AGE_MS = 8 * 24 * 60 * 60 * 1000;

// Relative to live/, as headshots.json stores it.
export const headshotPath = (espnId: string): string => `headshots/${espnId}.png`;
export const headshotKey = (espnId: string): string =>
	`${LIVE_PREFIX}${headshotPath(espnId)}`;

export const LIVE_JSON_MAX_AGE_SECONDS = 300;
export const LIVE_STALE_IF_ERROR_SECONDS = 86_400;
export const LIVE_JSON_CACHE_CONTROL = `public, max-age=${LIVE_JSON_MAX_AGE_SECONDS}, stale-while-revalidate=60, stale-if-error=${LIVE_STALE_IF_ERROR_SECONDS}`;
export const HEADSHOT_CACHE_CONTROL = "public, max-age=86400";

// CloudFront serves stale content only up to the smaller of stale-if-error
// and the cache policy's max TTL, so this has to cover stale-if-error.
export const LIVE_CACHE_MAX_TTL_SECONDS = 86_400;

// The bucket is versioned and the JSON files are rewritten hourly (injuries
// every 15 minutes).
export const LIVE_NONCURRENT_VERSION_DAYS = 7;

// Team-season files. Finished seasons never change, so they sit outside live/
// under the default cache behavior; the index and the current season are
// rewritten, so they take live/'s short TTL.
export const TEAM_SEASONS_PREFIX = "team-seasons/";
export const TEAM_SEASONS_INDEX_KEY = `${LIVE_PREFIX}team-seasons/index.json`;
export const CURRENT_TEAM_SEASON_KEY = `${LIVE_PREFIX}team-seasons/current.json`;
export const teamSeasonKey = (league: string, year: number): string =>
	`${TEAM_SEASONS_PREFIX}${league}-${year}.json`;
// A day, so a corrected finished season reaches browsers without an invalidation.
export const TEAM_SEASON_CACHE_CONTROL = "public, max-age=86400";
