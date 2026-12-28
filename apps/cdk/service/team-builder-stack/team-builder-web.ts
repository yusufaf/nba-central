import { Duration, RemovalPolicy } from "aws-cdk-lib";
import { Bucket, BlockPublicAccess } from "aws-cdk-lib/aws-s3";
import {
	AllowedMethods,
	BehaviorOptions,
	CacheCookieBehavior,
	CacheHeaderBehavior,
	CachePolicy,
	CachePolicyProps,
	CacheQueryStringBehavior,
	Distribution,
	Function as CloudFrontFunction,
	FunctionCode,
	FunctionEventType,
	FunctionRuntime,
	OriginRequestPolicy,
	OriginRequestQueryStringBehavior,
	PriceClass,
	ViewerProtocolPolicy,
} from "aws-cdk-lib/aws-cloudfront";
import { HttpOrigin, S3BucketOrigin } from "aws-cdk-lib/aws-cloudfront-origins";
import { Certificate } from "aws-cdk-lib/aws-certificatemanager";
import { AaaaRecord, ARecord, HostedZone, RecordTarget } from "aws-cdk-lib/aws-route53";
import { CloudFrontTarget } from "aws-cdk-lib/aws-route53-targets";
import { Construct } from "constructs";
import { ExtendedStackProps } from "models/stack";
import { WEB_DOMAIN_NAME } from "../../constants";
import { DATA_EDGE_MAX_AGE_SECONDS, TEAM_PAGE_EDGE_MAX_AGE_SECONDS } from "../../utilities/public-cache";
import { SCORES_CACHE_MAX_TTL_SECONDS } from "../../utilities/scores-cache";

// Each daily game's path and the page it's served from: its own copy of the
// SPA shell (apps/web's build/gamePageHtml.ts), so a pasted link unfurls as
// the game. Each path gets an exact-path behavior below, and the function
// rewrites it; any other request passes through untouched. Exported for the
// test.
export const GAME_PAGES: Readonly<Record<string, string>> = {
	"/daily": "/daily.html",
	"/cap-five": "/cap-five.html",
};
export const GAME_PAGES_FUNCTION_CODE =
	`var PAGES = ${JSON.stringify(GAME_PAGES)}; ` +
	"function handler(event) { var request = event.request; request.uri = PAGES[request.uri] || request.uri; return request; }";

// Fixed, because a function can only name an origin by its id.
export const API_ORIGIN_ID = "api";

// /game/* defaults to S3. Only a ?whatif= link goes to getGamePage, so a plain
// game page never depends on API Gateway or the Lambda. A switch that throws
// falls back to S3 too: errorResponses don't cover a function error. The import
// has to be the first line. Exported for the test.
export const GAME_ORIGIN_FUNCTION_CODE = `import cf from 'cloudfront';
function handler(event) {
	var request = event.request;
	if (request.querystring.whatif) {
		try {
			cf.selectRequestOriginById(${JSON.stringify(API_ORIGIN_ID)});
			return request;
		} catch (err) {
			console.log(String(err));
		}
	}
	request.uri = '/index.html';
	return request;
}`;

// Shared by the policies that honour an origin's Cache-Control. defaultTtl must
// be 0 (CDK's default is a day) so a response without one is never cached.
const HONOUR_ORIGIN: CachePolicyProps = {
	defaultTtl: Duration.seconds(0),
	minTtl: Duration.seconds(0),
	cookieBehavior: CacheCookieBehavior.none(),
	headerBehavior: CacheHeaderBehavior.none(),
	enableAcceptEncodingGzip: true,
	enableAcceptEncodingBrotli: true,
};

export interface TeamBuilderWebProps extends ExtendedStackProps {
	// Regional domain name of the production HttpApi (no scheme, no path),
	// e.g. "abc123.execute-api.us-west-2.amazonaws.com". The HttpApi's
	// auto-created $default stage has no path prefix (confirmed reading
	// aws-cdk-lib's createDefaultStage — autoDeploy defaults true), so the
	// CloudFront API origin below is given an empty origin path: /api/foo
	// hits the origin at /api/foo, matching routes exactly as registered.
	apiDomainName: string;
}

// S3 (private, OAC-fronted) + CloudFront for the production nba.yusufaf.dev
// site. Sibling pattern to team-builder-s3.ts. Deploy-gated to production
// only by the caller (team-builder.ts) — this construct assumes
// hostedZoneId/hostedZoneName/webCertificateArn are present and throws if
// they're not, since it should never be instantiated without them.
//
// Deliberately no BucketDeployment here — infra and frontend content deploys
// stay decoupled; syncing dist/ to the bucket and invalidating CloudFront is
// a separate deploy step (see the plan's Phase 8 runbook), not part of
// `cdk deploy`.
export class TeamBuilderWeb extends Construct {
	// Exposed for TeamBuilderDeployRole (CI's push-to-deploy IAM role), which
	// needs to scope its S3/CloudFront permissions to exactly this bucket
	// and distribution.
	readonly bucket: Bucket;
	readonly distribution: Distribution;

	constructor(scope: Construct, id: string, props: TeamBuilderWebProps) {
		super(scope, id);

		const {
			appName = "team-builder",
			deploymentType = "production",
			hostedZoneId,
			hostedZoneName,
			webCertificateArn,
			apiDomainName,
		} = props;

		if (!hostedZoneId || !hostedZoneName || !webCertificateArn) {
			throw new Error(
				"TeamBuilderWeb requires hostedZoneId, hostedZoneName, and webCertificateArn — it should only be instantiated for deploymentType === 'production'.",
			);
		}

		const webBucketNameAndId = `${appName}-${deploymentType}-web`;
		const webBucket = new Bucket(this, webBucketNameAndId, {
			bucketName: webBucketNameAndId,
			blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
			removalPolicy: RemovalPolicy.RETAIN,
		});
		this.bucket = webBucket;

		// Modern OAC helper (not legacy OAI) — CDK attaches the bucket policy
		// granting CloudFront read access automatically.
		const s3Origin = S3BucketOrigin.withOriginAccessControl(webBucket);

		// Origin path intentionally left empty — see apiDomainName doc above.
		const apiOrigin = new HttpOrigin(apiDomainName, { originId: API_ORIGIN_ID });

		// Honours the daily games' Cache-Control (Daily Era and Cap Five share
		// it; its name and comment stay Daily Era's so CloudFront keeps the
		// existing policy rather than replacing it). maxTtl backs up the
		// Lambda's own 1-hour cap. The date is in the path, so nothing else goes
		// in the cache key.
		const dailyEraCachePolicy = new CachePolicy(this, `${appName}-${deploymentType}-daily-era-cache`, {
			cachePolicyName: `${appName}-${deploymentType}-daily-era`,
			comment: "Honours the Daily Era Lambda's Cache-Control (max-age <= 1h); nothing cached without one",
			...HONOUR_ORIGIN,
			maxTtl: Duration.hours(1),
			queryStringBehavior: CacheQueryStringBehavior.none(),
		});

		// Honours the scores Lambdas' Cache-Control, which follows game state
		// (10 s while a game is on, a day once a past day is final). Its own
		// policy because the daily games' 1-hour max TTL would cap both that
		// and stale-if-error. Like the daily games, nothing but the path in the
		// cache key.
		const scoresCachePolicy = new CachePolicy(this, `${appName}-${deploymentType}-scores-cache`, {
			cachePolicyName: `${appName}-${deploymentType}-scores`,
			comment: "Honours the scores Lambdas' Cache-Control (10 s live to 1 day settled); nothing cached without one",
			...HONOUR_ORIGIN,
			maxTtl: Duration.seconds(SCORES_CACHE_MAX_TTL_SECONDS),
			queryStringBehavior: CacheQueryStringBehavior.none(),
		});

		// The whole query string is the key: the data Lambdas read 13 params
		// between them, over CloudFront's quota of 10 names per policy, and one
		// forwarded but left out of the key would serve one search's answer to
		// another.
		const dataCachePolicy = new CachePolicy(this, `${appName}-${deploymentType}-data-cache`, {
			cachePolicyName: `${appName}-${deploymentType}-data`,
			comment: "Honours the data Lambdas' Cache-Control (s-maxage <= 1h); nothing cached without one",
			...HONOUR_ORIGIN,
			maxTtl: Duration.seconds(DATA_EDGE_MAX_AGE_SECONDS),
			queryStringBehavior: CacheQueryStringBehavior.all(),
		});

		// Its own policy so maxTtl caps how long an unpublished team's page can
		// last. The team is in the path and the Lambda reads no query, so
		// ?utm_... links share one copy.
		const teamPageCachePolicy = new CachePolicy(this, `${appName}-${deploymentType}-team-page-cache`, {
			cachePolicyName: `${appName}-${deploymentType}-team-page`,
			comment: "Honours getPublicTeamPage's Cache-Control (s-maxage <= 5 min); nothing cached without one",
			...HONOUR_ORIGIN,
			maxTtl: Duration.seconds(TEAM_PAGE_EDGE_MAX_AGE_SECONDS),
			queryStringBehavior: CacheQueryStringBehavior.none(),
		});

		// Still named daily-page from when it served /daily alone: renaming it
		// would replace the Function the live distribution uses.
		const gamePagesNameAndId = `${appName}-${deploymentType}-daily-page`;
		const gamePagesFunction = new CloudFrontFunction(this, gamePagesNameAndId, {
			functionName: gamePagesNameAndId,
			code: FunctionCode.fromInline(GAME_PAGES_FUNCTION_CODE),
			runtime: FunctionRuntime.JS_2_0,
			comment: "Serves /daily and /cap-five from their own HTML so link previews get their OG tags",
		});
		const gamePageBehavior: BehaviorOptions = {
			origin: s3Origin,
			viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
			cachePolicy: CachePolicy.CACHING_OPTIMIZED,
			functionAssociations: [
				{ function: gamePagesFunction, eventType: FunctionEventType.VIEWER_REQUEST },
			],
		};

		const gameOriginNameAndId = `${appName}-${deploymentType}-game-origin`;
		const gameOriginFunction = new CloudFrontFunction(this, gameOriginNameAndId, {
			functionName: gameOriginNameAndId,
			code: FunctionCode.fromInline(GAME_ORIGIN_FUNCTION_CODE),
			runtime: FunctionRuntime.JS_2_0,
			comment: "Sends /game/:id?whatif= to getGamePage for its OG tags, and any other game page to index.html",
		});
		// Covers both origins the function picks from: getGamePage reads only
		// this, and S3 must not get the viewer's headers, cookies or query.
		const gamePageRequestNameAndId = `${appName}-${deploymentType}-game-page`;
		const gamePageRequestPolicy = new OriginRequestPolicy(this, gamePageRequestNameAndId, {
			originRequestPolicyName: gamePageRequestNameAndId,
			comment: "Forwards only ?whatif=",
			queryStringBehavior: OriginRequestQueryStringBehavior.allowList("whatif"),
		});

		const certificateNameAndId = `${appName}-${deploymentType}-web-cert`;
		const certificate = Certificate.fromCertificateArn(
			this,
			certificateNameAndId,
			webCertificateArn,
		);

		const distributionNameAndId = `${appName}-${deploymentType}-distribution`;
		const distribution = new Distribution(this, distributionNameAndId, {
			defaultBehavior: {
				origin: s3Origin,
				viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
				cachePolicy: CachePolicy.CACHING_OPTIMIZED,
			},
			additionalBehaviors: {
				// Must stay ahead of /api/*: CloudFront matches behaviors in
				// order. Keeps ALLOW_ALL for the POST guess (CloudFront never
				// caches a POST) and /api/*'s origin request policy. The
				// Lambdas refuse with 400/410, never 403/404: errorResponses
				// below would swap those for index.html and cache it for 300 s.
				"/api/daily/era/*": {
					origin: apiOrigin,
					viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
					allowedMethods: AllowedMethods.ALLOW_ALL,
					cachePolicy: dailyEraCachePolicy,
					originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
				},
				// The same as /api/daily/era/*, and for the same reasons.
				"/api/daily/cap-five/*": {
					origin: apiOrigin,
					viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
					allowedMethods: AllowedMethods.ALLOW_ALL,
					cachePolicy: dailyEraCachePolicy,
					originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
				},
				// Also ahead of /api/*. Every viewer of a day or game shares one
				// ESPN request per cache window and regional edge cache. GET and
				// HEAD only; refusals are 400/410/502, never 403/404.
				"/api/scores/*": {
					origin: apiOrigin,
					viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
					allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
					cachePolicy: scoresCachePolicy,
					originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
				},
				// Also ahead of /api/*. The answer never depends on who asks, so
				// a signed-in viewer shares the copy. Refusals are 400/500.
				"/api/data/*": {
					origin: apiOrigin,
					viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
					allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
					cachePolicy: dataCachePolicy,
					originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
				},
				"/api/*": {
					origin: apiOrigin,
					viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
					allowedMethods: AllowedMethods.ALLOW_ALL,
					cachePolicy: CachePolicy.CACHING_DISABLED,
					// Forwards Authorization, cookies, and query strings, but
					// NOT the viewer's Host header — API Gateway rejects a
					// request whose Host isn't its own execute-api hostname,
					// so ALL_VIEWER here would 403 every /api/* call while
					// the site itself loaded fine.
					originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
				},
				// One per game page, exact path: /daily?date=... matches too,
				// since the query isn't part of the match. The browser's URL
				// stays /daily, so the SPA boots on its route. Before the first
				// web deploy with a game's page (daily.html, cap-five.html), S3
				// answers 403 and errorResponses serve index.html, so either
				// deploy can go first.
				...Object.fromEntries(Object.keys(GAME_PAGES).map((path) => [path, gamePageBehavior])),
				// Public team pages. The Lambda returns index.html with OG tags
				// injected, so crawlers unfurl a published team; the browser
				// then boots the SPA from that same shell.
				"/t/*": {
					origin: apiOrigin,
					viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
					allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
					cachePolicy: teamPageCachePolicy,
					originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
				},
				// Game pages: index.html, or getGamePage's copy of it with the
				// edit's OG tags for a ?whatif= link. S3 is the default, so a
				// failed switch costs a preview, not the page. Uncached because
				// CACHING_OPTIMIZED ignores the query, and two edits of one
				// game would share a page.
				"/game/*": {
					origin: s3Origin,
					viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
					allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
					cachePolicy: CachePolicy.CACHING_DISABLED,
					originRequestPolicy: gamePageRequestPolicy,
					functionAssociations: [
						{ function: gameOriginFunction, eventType: FunctionEventType.VIEWER_REQUEST },
					],
				},
			},
			domainNames: [WEB_DOMAIN_NAME],
			certificate,
			defaultRootObject: "index.html",
			// A fully private OAC bucket returns 403 for missing keys too,
			// not just truly-forbidden objects — mapping both 403 and 404 to
			// index.html covers it. Needed for vue-router's
			// createWebHistory since there's no server-side rewrite.
			errorResponses: [
				{
					httpStatus: 403,
					responseHttpStatus: 200,
					responsePagePath: "/index.html",
				},
				{
					httpStatus: 404,
					responseHttpStatus: 200,
					responsePagePath: "/index.html",
				},
			],
			// Cost-appropriate for a personal-project audience — easy to
			// change later.
			priceClass: PriceClass.PRICE_CLASS_100,
		});
		this.distribution = distribution;

		const hostedZoneNameAndId = `${appName}-${deploymentType}-web-hosted-zone`;
		const hostedZone = HostedZone.fromHostedZoneAttributes(
			this,
			hostedZoneNameAndId,
			{
				hostedZoneId,
				zoneName: hostedZoneName,
			},
		);

		const aliasTarget = RecordTarget.fromAlias(
			new CloudFrontTarget(distribution),
		);

		// If the hosted zone IS nba.yusufaf.dev (a delegated subzone), the
		// record is the zone apex and recordName must be left undefined —
		// passing "nba" here would create nba.nba.yusufaf.dev. If the zone
		// is a parent (e.g. the full yusufaf.dev zone), recordName is the
		// "nba" label stripped off WEB_DOMAIN_NAME.
		const recordName =
			hostedZoneName === WEB_DOMAIN_NAME
				? undefined
				: WEB_DOMAIN_NAME.slice(0, -(hostedZoneName.length + 1));

		new ARecord(this, `${appName}-${deploymentType}-web-a-record`, {
			zone: hostedZone,
			recordName,
			target: aliasTarget,
		});

		new AaaaRecord(this, `${appName}-${deploymentType}-web-aaaa-record`, {
			zone: hostedZone,
			recordName,
			target: aliasTarget,
		});
	}
}
