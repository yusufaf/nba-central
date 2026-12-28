// Cache lifetimes for the public data Lambdas (/api/data/*) and team pages
// (/t/*), shared with the CloudFront behaviors that honour them. No imports, so
// the constructs and the bundled Lambdas can both load it.

// The data changes daily at most.
export const DATA_BROWSER_MAX_AGE_SECONDS = 300;
export const DATA_EDGE_MAX_AGE_SECONDS = 3_600;
export const DATA_PARTIAL_MAX_AGE_SECONDS = 60;
// How long an unpublished or edited team's old link preview can last.
export const TEAM_PAGE_BROWSER_MAX_AGE_SECONDS = 60;
export const TEAM_PAGE_EDGE_MAX_AGE_SECONDS = 300;

export const NO_STORE = "no-store";
export const DATA_CACHE_CONTROL = `public, max-age=${DATA_BROWSER_MAX_AGE_SECONDS}, s-maxage=${DATA_EDGE_MAX_AGE_SECONDS}`;
// For an answer missing something a later request may have.
export const DATA_PARTIAL_CACHE_CONTROL = `public, max-age=${DATA_PARTIAL_MAX_AGE_SECONDS}`;
export const TEAM_PAGE_CACHE_CONTROL = `public, max-age=${TEAM_PAGE_BROWSER_MAX_AGE_SECONDS}, s-maxage=${TEAM_PAGE_EDGE_MAX_AGE_SECONDS}`;

export const dataResponse = (statusCode: number, body: unknown, cacheControl = NO_STORE) => ({
	statusCode,
	headers: { "content-type": "application/json", "cache-control": cacheControl },
	body: JSON.stringify(body),
});
