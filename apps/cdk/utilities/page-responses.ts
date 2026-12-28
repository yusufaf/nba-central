import { APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { NO_STORE, TEAM_PAGE_CACHE_CONTROL } from "utilities/public-cache";

// What the page Lambdas (HTML behind CloudFront, not /api) answer. Never 403
// or 404: the distribution's error pages turn those into index.html.

export const htmlPage = (
	body: string,
	cacheControl = TEAM_PAGE_CACHE_CONTROL,
): APIGatewayProxyStructuredResultV2 => ({
	statusCode: 200,
	headers: {
		"content-type": "text/html; charset=utf-8",
		"cache-control": cacheControl,
	},
	body,
});

// No shell means the site itself is broken; say so instead of pretending the
// page is missing.
export const siteUnavailable = (): APIGatewayProxyStructuredResultV2 => ({
	statusCode: 500,
	headers: { "content-type": "text/plain; charset=utf-8", "cache-control": NO_STORE },
	body: "Site unavailable",
});

// Transient: a 503 asks crawlers to come back rather than index (or drop) the
// page, and the body still boots the SPA for a browser, which fetches the data
// itself. CloudFront's errorResponses only remap 403/404, so it passes this
// through. /game/*'s CachingDisabled policy caches no errors; on /t/*
// CloudFront ignores no-store for a 5xx and may repeat it for about 10 s.
export const tryAgainLater = (body: string): APIGatewayProxyStructuredResultV2 => ({
	statusCode: 503,
	headers: {
		"content-type": "text/html; charset=utf-8",
		"cache-control": NO_STORE,
		"retry-after": "60",
	},
	body,
});
