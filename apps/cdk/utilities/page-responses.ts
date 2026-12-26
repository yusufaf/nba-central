import { APIGatewayProxyStructuredResultV2 } from "aws-lambda";

// What the page Lambdas (HTML behind CloudFront, not /api) answer. Never 403
// or 404: the distribution's error pages turn those into index.html.

export const htmlPage = (body: string): APIGatewayProxyStructuredResultV2 => ({
	statusCode: 200,
	headers: {
		"content-type": "text/html; charset=utf-8",
		"cache-control": "public, max-age=60, s-maxage=300",
	},
	body,
});

// No shell means the site itself is broken; say so instead of pretending the
// page is missing.
export const siteUnavailable = (): APIGatewayProxyStructuredResultV2 => ({
	statusCode: 500,
	headers: { "content-type": "text/plain; charset=utf-8" },
	body: "Site unavailable",
});

// Transient: a 503 asks crawlers to come back rather than index (or drop) the
// page, and the body still boots the SPA for a browser, which fetches the data
// itself. CloudFront passes it through as-is: its errorResponses only remap
// 403/404, and the page behaviors' CachingDisabled policy caches no error
// responses.
export const tryAgainLater = (body: string): APIGatewayProxyStructuredResultV2 => ({
	statusCode: 503,
	headers: {
		"content-type": "text/html; charset=utf-8",
		"cache-control": "no-store",
		"retry-after": "60",
	},
	body,
});
