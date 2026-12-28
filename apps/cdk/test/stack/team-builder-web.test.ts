import { describe, it, expect, vi } from "vitest";
import { App, Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import {
	API_ORIGIN_ID,
	GAME_ORIGIN_FUNCTION_CODE,
	GAME_PAGES_FUNCTION_CODE,
	TeamBuilderWeb,
} from "../../service/team-builder-stack/team-builder-web";
import { DATA_CACHE_CONTROL, TEAM_PAGE_CACHE_CONTROL } from "../../utilities/public-cache";

// Construct-level CDK assertion test, following the isolated-construct
// pattern in test/stack/team-builder-dynamo.test.ts (dummy account/region,
// Template.fromStack, no real AWS calls).
const TEST_CERT_ARN =
	"arn:aws:acm:us-east-1:123456789012:certificate/test-web-cert";
const TEST_API_DOMAIN = "abc123.execute-api.us-west-2.amazonaws.com";

const buildTemplate = (hostedZoneName = "yusufaf.dev") => {
	const app = new App();
	const stack = new Stack(app, "test-stack", {
		env: { account: "123456789012", region: "us-west-2" },
	});
	new TeamBuilderWeb(stack, "web", {
		env: { account: "123456789012", region: "us-west-2" },
		appName: "team-builder",
		deploymentType: "test",
		hostedZoneId: "Z1234567890ABC",
		hostedZoneName,
		webCertificateArn: TEST_CERT_ARN,
		apiDomainName: TEST_API_DOMAIN,
	});
	return Template.fromStack(stack);
};

const getDistributionConfig = (template: Template) => {
	const distributions = template.findResources(
		"AWS::CloudFront::Distribution",
	);
	return Object.values(distributions)[0].Properties.DistributionConfig;
};

// Each cache policy's config, by logical id.
const cachePolicies = (template: Template): Record<string, { Name: string }> =>
	Object.fromEntries(
		Object.entries(template.findResources("AWS::CloudFront::CachePolicy")).map(([id, policy]) => [
			id,
			policy.Properties.CachePolicyConfig,
		]),
	);

describe("TeamBuilderWeb", () => {
	it("creates exactly one CloudFront distribution and one S3 bucket", () => {
		const template = buildTemplate();
		template.resourceCountIs("AWS::CloudFront::Distribution", 1);
		template.resourceCountIs("AWS::S3::Bucket", 1);
	});

	it("blocks all public access on the web bucket", () => {
		const template = buildTemplate();
		template.hasResourceProperties("AWS::S3::Bucket", {
			PublicAccessBlockConfiguration: {
				BlockPublicAcls: true,
				BlockPublicPolicy: true,
				IgnorePublicAcls: true,
				RestrictPublicBuckets: true,
			},
		});
	});

	it("uses an OriginAccessControl (not a legacy OAI) for the S3 origin", () => {
		const template = buildTemplate();
		template.resourceCountIs("AWS::CloudFront::OriginAccessControl", 1);
		template.resourceCountIs(
			"AWS::CloudFront::CloudFrontOriginAccessIdentity",
			0,
		);

		const distConfig = getDistributionConfig(template);
		const s3Origin = distConfig.Origins.find(
			(origin: any) => origin.OriginAccessControlId,
		);
		expect(s3Origin).toBeDefined();
		expect(s3Origin.S3OriginConfig).toBeDefined();
	});

	it("maps both 403 and 404 to /index.html with a 200 response", () => {
		const template = buildTemplate();
		const distConfig = getDistributionConfig(template);
		const errorResponses = distConfig.CustomErrorResponses;

		expect(errorResponses).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					ErrorCode: 403,
					ResponseCode: 200,
					ResponsePagePath: "/index.html",
				}),
				expect.objectContaining({
					ErrorCode: 404,
					ResponseCode: 200,
					ResponsePagePath: "/index.html",
				}),
			]),
		);
	});

	it("routes /api/* to a distinct non-S3 origin", () => {
		const template = buildTemplate();
		const distConfig = getDistributionConfig(template);

		const apiBehavior = distConfig.CacheBehaviors.find(
			(behavior: any) => behavior.PathPattern === "/api/*",
		);
		expect(apiBehavior).toBeDefined();

		const apiOrigin = distConfig.Origins.find(
			(origin: any) => origin.Id === apiBehavior.TargetOriginId,
		);
		expect(apiOrigin).toBeDefined();
		expect(apiOrigin.S3OriginConfig).toBeUndefined();
		expect(apiOrigin.CustomOriginConfig).toBeDefined();
		expect(apiOrigin.DomainName).toBe(TEST_API_DOMAIN);
	});

	it("serves nba.yusufaf.dev with the production web certificate", () => {
		const template = buildTemplate();
		const distConfig = getDistributionConfig(template);

		expect(distConfig.Aliases).toContain("nba.yusufaf.dev");
		expect(distConfig.ViewerCertificate.AcmCertificateArn).toBe(
			TEST_CERT_ARN,
		);
	});

	it("forwards viewer headers to the API origin except Host", () => {
		const template = buildTemplate();
		const distConfig = getDistributionConfig(template);

		const apiBehavior = distConfig.CacheBehaviors.find(
			(behavior: any) => behavior.PathPattern === "/api/*",
		);
		// ALL_VIEWER_EXCEPT_HOST_HEADER's managed policy id — API Gateway
		// rejects a request whose Host header isn't its own execute-api
		// hostname, so forwarding it (ALL_VIEWER) would 403 every API call.
		expect(apiBehavior.OriginRequestPolicyId).toBe(
			"b689b0a8-53d0-40ab-baf2-68738e2966ac",
		);
	});

	it("records the alias at the zone apex when the hosted zone IS the web domain (delegated subzone)", () => {
		const template = buildTemplate("nba.yusufaf.dev");

		const aRecords = template.findResources("AWS::Route53::RecordSet", {
			Properties: { Type: "A" },
		});
		const names = Object.values(aRecords).map(
			(record: any) => record.Properties.Name,
		);
		expect(names).toEqual(["nba.yusufaf.dev."]);
	});

	it("records the alias under the 'nba' label when the hosted zone is a parent domain", () => {
		const template = buildTemplate("yusufaf.dev");

		const aRecords = template.findResources("AWS::Route53::RecordSet", {
			Properties: { Type: "A" },
		});
		const names = Object.values(aRecords).map(
			(record: any) => record.Properties.Name,
		);
		expect(names).toEqual(["nba.yusufaf.dev."]);
	});

	it("throws if instantiated without production wiring props", () => {
		const app = new App();
		const stack = new Stack(app, "test-stack-missing-props", {
			env: { account: "123456789012", region: "us-west-2" },
		});

		expect(
			() =>
				new TeamBuilderWeb(stack, "web", {
					env: { account: "123456789012", region: "us-west-2" },
					appName: "team-builder",
					deploymentType: "test",
					apiDomainName: TEST_API_DOMAIN,
				}),
		).toThrow();
	});

	it("routes /t/* to the API origin, cached per the page Lambda's Cache-Control", () => {
		const template = buildTemplate();
		const config = getDistributionConfig(template);
		const behavior = config.CacheBehaviors.find((b: any) => b.PathPattern === "/t/*");
		expect(behavior).toBeDefined();
		expect(behavior.AllowedMethods).toEqual(["GET", "HEAD"]);
		expect(cachePolicies(template)[behavior.CachePolicyId.Ref]).toMatchObject({
			Name: "team-builder-test-team-page",
			DefaultTTL: 0,
			MinTTL: 0,
			MaxTTL: 300,
			ParametersInCacheKeyAndForwardedToOrigin: {
				QueryStringsConfig: { QueryStringBehavior: "none" },
				CookiesConfig: { CookieBehavior: "none" },
				HeadersConfig: { HeaderBehavior: "none" },
			},
		});
		// Managed "AllViewerExceptHostHeader" policy id.
		expect(behavior.OriginRequestPolicyId).toBe("b689b0a8-53d0-40ab-baf2-68738e2966ac");
		const apiBehavior = config.CacheBehaviors.find((b: any) => b.PathPattern === "/api/*");
		expect(behavior.TargetOriginId).toBe(apiBehavior.TargetOriginId);
	});

	it("serves /game/* from S3, uncached, with a function that can pick the API origin", () => {
		const template = buildTemplate();
		const config = getDistributionConfig(template);
		const behavior = (path: string) =>
			config.CacheBehaviors.find((b: { PathPattern: string }) => b.PathPattern === path);
		const game = behavior("/game/*");
		expect(game.TargetOriginId).toBe(config.DefaultCacheBehavior.TargetOriginId);
		expect(game.AllowedMethods).toEqual(["GET", "HEAD"]);
		expect(game.ViewerProtocolPolicy).toBe("redirect-to-https");
		// Managed "CachingDisabled" policy id.
		expect(game.CachePolicyId).toBe("4135ea2d-6df8-44a3-9df3-4b5a84be39ad");

		expect(game.FunctionAssociations).toHaveLength(1);
		expect(game.FunctionAssociations[0].EventType).toBe("viewer-request");
		const functionId = game.FunctionAssociations[0].FunctionARN["Fn::GetAtt"][0];
		expect(template.findResources("AWS::CloudFront::Function")[functionId].Properties.FunctionCode).toBe(
			GAME_ORIGIN_FUNCTION_CODE,
		);

		// Shared by both origins, so S3 gets nothing else from the viewer.
		const policies = template.findResources("AWS::CloudFront::OriginRequestPolicy");
		expect(policies[game.OriginRequestPolicyId.Ref].Properties.OriginRequestPolicyConfig).toMatchObject({
			QueryStringsConfig: { QueryStringBehavior: "whitelist", QueryStrings: ["whatif"] },
			HeadersConfig: { HeaderBehavior: "none" },
			CookiesConfig: { CookieBehavior: "none" },
		});
	});

	it("gives the API origin the id the /game/* function selects", () => {
		const config = getDistributionConfig(buildTemplate());
		const origin = config.Origins.find((o: { Id: string }) => o.Id === API_ORIGIN_ID);
		expect(origin.DomainName).toBe(TEST_API_DOMAIN);
		for (const path of ["/t/*", "/api/*"]) {
			const behavior = config.CacheBehaviors.find((b: { PathPattern: string }) => b.PathPattern === path);
			expect(behavior.TargetOriginId).toBe(API_ORIGIN_ID);
		}
	});

	it("sends only a ?whatif= game link to the API, and any other to index.html", () => {
		const [importLine, ...code] = GAME_ORIGIN_FUNCTION_CODE.split("\n");
		expect(importLine).toBe("import cf from 'cloudfront';");
		const selectRequestOriginById = vi.fn();
		const handler = new Function("cf", `${code.join("\n")}; return handler;`)({ selectRequestOriginById });
		const uriFor = (querystring: Record<string, { value: string }>) =>
			handler({ request: { uri: "/game/401909296", querystring } }).uri;

		expect(uriFor({})).toBe("/index.html");
		expect(uriFor({ utm_source: { value: "x" } })).toBe("/index.html");
		expect(selectRequestOriginById).not.toHaveBeenCalled();

		expect(uriFor({ whatif: { value: "401909296718" } })).toBe("/game/401909296");
		expect(selectRequestOriginById.mock.calls).toEqual([[API_ORIGIN_ID]]);

		// A failed switch costs the preview, not the page.
		selectRequestOriginById.mockImplementationOnce(() => {
			throw new Error("no such origin");
		});
		const log = vi.spyOn(console, "log").mockImplementation(() => {});
		expect(uriFor({ whatif: { value: "401909296718" } })).toBe("/index.html");
		log.mockRestore();
	});

	it("caches /api/daily/era/* per the origin's Cache-Control, ahead of /api/*", () => {
		const template = buildTemplate();
		const behaviors = getDistributionConfig(template).CacheBehaviors;
		const index = (path: string) => behaviors.findIndex((b: { PathPattern: string }) => b.PathPattern === path);
		expect(index("/api/daily/era/*")).toBeGreaterThanOrEqual(0);
		expect(index("/api/daily/era/*")).toBeLessThan(index("/api/*"));

		const behavior = behaviors[index("/api/daily/era/*")];
		const apiBehavior = behaviors[index("/api/*")];
		expect(behavior.TargetOriginId).toBe(apiBehavior.TargetOriginId);
		// ALLOW_ALL, so the POST guess still reaches the API.
		expect(behavior.AllowedMethods).toHaveLength(7);
		expect(behavior.AllowedMethods).toContain("POST");
		expect(behavior.OriginRequestPolicyId).toBe("b689b0a8-53d0-40ab-baf2-68738e2966ac");

		const policies = cachePolicies(template);
		expect(Object.keys(policies)).toHaveLength(4);
		const [policyId] = Object.entries(policies).find(([, config]) => config.Name.endsWith("-daily-era"))!;
		expect(behavior.CachePolicyId).toEqual({ Ref: policyId });
		expect(policies[policyId]).toMatchObject({
			DefaultTTL: 0,
			MinTTL: 0,
			MaxTTL: 3600,
		});
	});

	it("caches /api/scores/* per the origin's Cache-Control, ahead of /api/*", () => {
		const template = buildTemplate();
		const behaviors = getDistributionConfig(template).CacheBehaviors;
		const index = (path: string) => behaviors.findIndex((b: { PathPattern: string }) => b.PathPattern === path);
		expect(index("/api/scores/*")).toBeGreaterThanOrEqual(0);
		expect(index("/api/scores/*")).toBeLessThan(index("/api/*"));

		const behavior = behaviors[index("/api/scores/*")];
		expect(behavior.TargetOriginId).toBe(behaviors[index("/api/*")].TargetOriginId);
		expect(behavior.AllowedMethods).toEqual(["GET", "HEAD"]);
		expect(behavior.OriginRequestPolicyId).toBe("b689b0a8-53d0-40ab-baf2-68738e2966ac");

		// The max TTL must cover the settled day's max-age and stale-if-error.
		expect(cachePolicies(template)[behavior.CachePolicyId.Ref]).toMatchObject({
			Name: expect.stringMatching(/-scores$/),
			DefaultTTL: 0,
			MinTTL: 0,
			MaxTTL: 86400,
			ParametersInCacheKeyAndForwardedToOrigin: {
				QueryStringsConfig: { QueryStringBehavior: "none" },
				CookiesConfig: { CookieBehavior: "none" },
				HeadersConfig: { HeaderBehavior: "none" },
			},
		});
	});

	it("caches /api/data/* per the origin's Cache-Control and whole query, ahead of /api/*", () => {
		const template = buildTemplate();
		const behaviors = getDistributionConfig(template).CacheBehaviors;
		const index = (path: string) => behaviors.findIndex((b: { PathPattern: string }) => b.PathPattern === path);
		expect(index("/api/data/*")).toBeGreaterThanOrEqual(0);
		expect(index("/api/data/*")).toBeLessThan(index("/api/*"));

		const behavior = behaviors[index("/api/data/*")];
		expect(behavior.TargetOriginId).toBe(behaviors[index("/api/*")].TargetOriginId);
		expect(behavior.AllowedMethods).toEqual(["GET", "HEAD"]);
		expect(behavior.OriginRequestPolicyId).toBe("b689b0a8-53d0-40ab-baf2-68738e2966ac");

		expect(cachePolicies(template)[behavior.CachePolicyId.Ref]).toMatchObject({
			Name: "team-builder-test-data",
			DefaultTTL: 0,
			MinTTL: 0,
			MaxTTL: 3600,
			ParametersInCacheKeyAndForwardedToOrigin: {
				// Anything less would serve one search's answer to another.
				QueryStringsConfig: { QueryStringBehavior: "all" },
				CookiesConfig: { CookieBehavior: "none" },
				HeadersConfig: { HeaderBehavior: "none" },
			},
		});
	});

	it.each([
		["/api/data/*", DATA_CACHE_CONTROL],
		["/t/*", TEAM_PAGE_CACHE_CONTROL],
	])("lets %s stay at the edge as long as its Lambdas ask", (path, cacheControl) => {
		const template = buildTemplate();
		const behavior = getDistributionConfig(template).CacheBehaviors.find(
			(b: { PathPattern: string }) => b.PathPattern === path,
		);
		const policy = cachePolicies(template)[behavior.CachePolicyId.Ref] as unknown as { MaxTTL: number };
		const sMaxAge = Number(/s-maxage=(\d+)/.exec(cacheControl)![1]);
		expect(policy.MaxTTL).toBeGreaterThanOrEqual(sMaxAge);
	});

	it("caches /api/daily/cap-five/* like /api/daily/era/*, ahead of /api/*", () => {
		const behaviors = getDistributionConfig(buildTemplate()).CacheBehaviors;
		const index = (path: string) => behaviors.findIndex((b: { PathPattern: string }) => b.PathPattern === path);
		expect(index("/api/daily/cap-five/*")).toBeGreaterThanOrEqual(0);
		expect(index("/api/daily/cap-five/*")).toBeLessThan(index("/api/*"));

		const { PathPattern: _capFive, ...capFive } = behaviors[index("/api/daily/cap-five/*")];
		const { PathPattern: _era, ...era } = behaviors[index("/api/daily/era/*")];
		expect(capFive).toEqual(era);
	});

	it("serves /daily and /cap-five through one viewer-request function", () => {
		const template = buildTemplate();
		template.resourceCountIs("AWS::CloudFront::Function", 2);
		template.hasResourceProperties("AWS::CloudFront::Function", {
			Name: "team-builder-test-daily-page",
			FunctionConfig: { Runtime: "cloudfront-js-2.0" },
		});

		const config = getDistributionConfig(template);
		const behavior = (path: string) =>
			config.CacheBehaviors.find((b: { PathPattern: string }) => b.PathPattern === path);
		for (const path of ["/daily", "/cap-five"]) {
			expect(behavior(path)).toBeDefined();
			expect(behavior(path).TargetOriginId).toBe(config.DefaultCacheBehavior.TargetOriginId);
			expect(behavior(path).FunctionAssociations).toEqual([
				expect.objectContaining({ EventType: "viewer-request" }),
			]);
		}
		expect(behavior("/cap-five").FunctionAssociations).toEqual(behavior("/daily").FunctionAssociations);
	});

	it("rewrites each game's path to its page and keeps the query", () => {
		const handler = new Function(`${GAME_PAGES_FUNCTION_CODE}; return handler;`)();
		const querystring = { date: { value: "2026-10-12" } };
		expect(handler({ request: { uri: "/daily", querystring } }).uri).toBe("/daily.html");
		expect(handler({ request: { uri: "/daily", querystring } }).querystring).toBe(querystring);
		expect(handler({ request: { uri: "/cap-five", querystring } }).uri).toBe("/cap-five.html");
		expect(handler({ request: { uri: "/cap-five", querystring } }).querystring).toBe(querystring);
		expect(handler({ request: { uri: "/other" } }).uri).toBe("/other");
	});
});
