import {
	APIGatewayProxyEventV2,
	APIGatewayProxyResultV2,
	Handler,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { S3Client } from "@aws-sdk/client-s3";
import { queryPublicTeam } from "resources/dynamo/teams";
import { loadShell } from "resources/s3/web-shell";
import { injectOgTags, notFoundPage, stripShellDefaults } from "utilities/og-html";
import { htmlPage, siteUnavailable, tryAgainLater } from "utilities/page-responses";
import { NO_STORE } from "utilities/public-cache";
import { isHead } from "utilities/scores";

const { mainTable = "", webBucket = "", siteUrl = "" } = process.env;

const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const s3Client = new S3Client({});

// The SPA shell with a published team's OG tags, for /t/:teamUUID.
export const handler: Handler = async (
	event: APIGatewayProxyEventV2,
	context,
): Promise<APIGatewayProxyResultV2> => {
	console.log(JSON.stringify({ event, context }, null, 4));

	const teamUUID = event.pathParameters?.teamUUID || "";

	let shell: string;
	try {
		shell = await loadShell(s3Client, webBucket);
	} catch (err) {
		console.error("Error loading SPA shell:", err);
		return siteUnavailable();
	}

	try {
		const team = teamUUID ? await queryPublicTeam(docClient, mainTable, teamUUID) : null;
		// Unknown or private: the shell marked noindex, and the SPA shows its own
		// 404. Not cached, so a team published a moment later unfurls.
		if (!team) return htmlPage(notFoundPage(shell), NO_STORE);
		// Crawlers probe with HEAD, so it gets the real headers, but its empty
		// body must not be stored for a GET.
		return htmlPage(injectOgTags(shell, team, siteUrl), isHead(event) ? NO_STORE : undefined);
	} catch (err) {
		console.error("Error building public team page:", err);
		return tryAgainLater(stripShellDefaults(shell));
	}
};
