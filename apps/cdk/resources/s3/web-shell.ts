import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";

// Crawlers don't run JavaScript, so a page's OG tags have to be in the HTML
// they fetch. The page Lambdas serve the deployed SPA shell (index.html,
// hashed asset URLs and all) with the tags injected; the browser then boots
// Vue exactly as it would from S3 and vue-router renders the route.
//
// `s3 sync --delete` in the deploy workflow removes the previous build's
// hashed /assets/*.js the moment a new one lands, so a shell cached by
// content (not revalidated) can outlive the assets it references and 404 a
// warm Lambda's callers. A conditional GET is cheap, so instead of a TTL we
// revalidate by ETag on every call and only pay for a fresh body on a real
// change (a 304 skips the download). CloudFront also holds a /t/* page for up
// to 5 minutes; the deploy's /* invalidation clears it.
let shellCache: { html: string; etag: string } | null = null;

export const __resetShellCache = () => {
	shellCache = null;
};

const isNotModifiedError = (err: unknown): boolean => {
	if (!err || typeof err !== "object") return false;
	const { name, $metadata } = err as { name?: string; $metadata?: { httpStatusCode?: number } };
	return $metadata?.httpStatusCode === 304 || name === "NotModified" || name === "304";
};

export const loadShell = async (s3Client: S3Client, bucket: string): Promise<string> => {
	try {
		const object = await s3Client.send(
			new GetObjectCommand({
				Bucket: bucket,
				Key: "index.html",
				...(shellCache ? { IfNoneMatch: shellCache.etag } : {}),
			}),
		);
		const shellHtml = (await object.Body?.transformToString()) ?? "";
		// An empty body means the object is missing or truncated - either way it
		// isn't a shell worth serving or caching.
		if (!shellHtml) throw new Error("index.html is empty");
		shellCache = { html: shellHtml, etag: object.ETag ?? "" };
		return shellCache.html;
	} catch (err) {
		// A 304 means our cached copy is still current - the SDK surfaces it as
		// a rejection rather than a normal response.
		if (shellCache && isNotModifiedError(err)) return shellCache.html;
		throw err;
	}
};
