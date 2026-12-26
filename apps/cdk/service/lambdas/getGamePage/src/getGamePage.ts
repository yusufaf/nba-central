import { APIGatewayProxyEventV2, APIGatewayProxyResultV2, Handler } from "aws-lambda";
import { S3Client } from "@aws-sdk/client-s3";
import { fetchEspnJson } from "resources/espn";
import { loadShell } from "resources/s3/web-shell";
import { injectWhatIfTags, stripShellDefaults } from "utilities/og-html";
import { htmlPage, siteUnavailable, tryAgainLater } from "utilities/page-responses";
import { parseGameIdParam } from "utilities/scores";
import { whatIfPreview, type EspnSummary, type WhatIfPreview } from "utilities/what-if";

const { webBucket = "", siteUrl = "" } = process.env;

const s3Client = new S3Client({});

// Shorter than the scores proxy's: a person may be waiting on this page.
const SUMMARY_TIMEOUT_MS = 4_000;

const buildPreview = (summary: unknown, playId: string): WhatIfPreview | null => {
	try {
		return whatIfPreview(summary as EspnSummary, playId);
	} catch (err) {
		console.error("Unexpected game summary shape:", err);
		return null;
	}
};

// /game/:gameId?whatif=<playId>, with that edit's share tags. CloudFront serves
// a plain game link from S3 and never sends it here, so the shell as deployed
// is only for a junk or impossible edit and for direct calls.
export const handler: Handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
	let shell: string;
	try {
		shell = await loadShell(s3Client, webBucket);
	} catch (err) {
		console.error("Error loading SPA shell:", err);
		return siteUnavailable();
	}

	const gameId = parseGameIdParam(event.pathParameters?.gameId);
	const playId = event.queryStringParameters?.whatif ?? "";
	if (gameId === null || !/^\d{1,20}$/.test(playId)) return htmlPage(shell);

	// Our own route, not ESPN: a finished game is a CDN hit, and made-up play
	// ids can't cause ESPN calls.
	const res = await fetchEspnJson(`${siteUrl}/api/scores/game/${gameId}`, SUMMARY_TIMEOUT_MS);
	if (!res.ok) {
		// Not a game: the app says so itself.
		if (res.status === 400 || res.status === 410) return htmlPage(shell);
		console.error(`Game summary ${gameId} unavailable:`, res.reason);
		return tryAgainLater(stripShellDefaults(shell));
	}

	// The app ignores an edit it can't make, so its link is a plain game page.
	const preview = buildPreview(res.body, playId);
	if (!preview) return htmlPage(shell);
	const url = `${siteUrl}/game/${gameId}?whatif=${playId}`;
	return htmlPage(injectWhatIfTags(shell, preview, { url, siteUrl }));
};
