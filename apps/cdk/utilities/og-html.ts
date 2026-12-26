import { PublicTeam } from "models/api/teams-api";
import type { WhatIfPreview } from "utilities/what-if";

// Everything here ends up inside an attribute value on a page anyone can
// load — team titles, cities, and player names are all user-controlled.
export const escapeHtml = (value: string): string =>
	value.replace(/[&<>"']/g, (c) => {
		switch (c) {
			case "&": return "&amp;";
			case "<": return "&lt;";
			case ">": return "&gt;";
			case '"': return "&quot;";
			default: return "&#39;";
		}
	});

const STARTER_SLOTS = new Set([1, 2, 3, 4, 5]);

export const describeTeam = (team: PublicTeam): string => {
	const starters = (team.roster ?? [])
		.filter((entry) => STARTER_SLOTS.has(entry.slot))
		.sort((a, b) => a.slot - b.slot)
		.map((entry) => entry.player.fullName);
	const parts: string[] = [];
	if (starters.length) parts.push(`Starting five: ${starters.join(", ")}`);
	if (team.coach?.name) parts.push(`Coach ${team.coach.name}`);
	parts.push(`by ${team.username}`);
	return parts.join(" · ");
};

interface ShareTags {
	title: string;
	description: string;
	image: string;
	imageAlt: string;
	url: string;
	// false on a page that shouldn't claim to be the indexed copy of anything
	canonical: boolean;
}

const HOME_IMAGE_ALT = "nba-central home preview";
const homeImage = (siteUrl: string): string => `${siteUrl}/og-image-home.jpg`;

// Takes raw values: everything is escaped here. Every image it is given is
// 1200x630, so og:image gets explicit dimensions and unfurlers don't probe.
const shareTags = (tags: ShareTags): string => {
	const title = escapeHtml(tags.title);
	const description = escapeHtml(tags.description);
	const image = escapeHtml(tags.image);
	const url = escapeHtml(tags.url);
	return [
		`<meta name="description" content="${description}">`,
		...(tags.canonical ? [`<link rel="canonical" href="${url}">`] : []),
		`<meta property="og:type" content="website">`,
		`<meta property="og:title" content="${title}">`,
		`<meta property="og:description" content="${description}">`,
		`<meta property="og:image" content="${image}">`,
		`<meta property="og:image:width" content="1200">`,
		`<meta property="og:image:height" content="630">`,
		`<meta property="og:image:alt" content="${escapeHtml(tags.imageAlt)}">`,
		`<meta property="og:url" content="${url}">`,
		`<meta name="twitter:card" content="summary_large_image">`,
		`<meta name="twitter:title" content="${title}">`,
		`<meta name="twitter:description" content="${description}">`,
		`<meta name="twitter:image" content="${image}">`,
	].join("\n");
};

export const buildOgTags = (team: PublicTeam, siteUrl: string): string => {
	const title = team.title || "Untitled team";
	return shareTags({
		title,
		description: describeTeam(team),
		image: team.cardUrl || homeImage(siteUrl),
		imageAlt: team.cardUrl ? `${title} team card` : HOME_IMAGE_ALT,
		url: `${siteUrl}/t/${team.teamUUID}`,
		canonical: true,
	});
};

// The site-wide description, canonical, and OG/Twitter tags index.html ships
// for every route. A team's own tags replace them: left in, the page would
// carry two of each and the canonical would claim the team page is the home
// page. og:site_name is the same on every page, so it stays. A tag added to
// index.html's head needs handling here too — og-html.test.ts checks every
// one of them against the real file. apps/web's build/gamePageHtml.ts strips
// the same set for /daily and /cap-five; keep the two in step.
const SHELL_DEFAULT_TAGS =
	/<(?:meta\s+(?:property="og:(?!site_name")[^"]*"|name="(?:twitter:[^"]*|description)")|link\s+rel="canonical")[^>]*>\s*/g;

export const stripShellDefaults = (shell: string): string => shell.replace(SHELL_DEFAULT_TAGS, "");

// An unknown or private team still gets the shell (the SPA shows its own
// not-found view), but the route can't answer 404 through CloudFront, so
// this keeps crawlers from indexing every made-up /t/ URL. No canonical or
// share tags: the home page's would misdescribe it.
export const notFoundPage = (shell: string): string =>
	stripShellDefaults(shell).replace("</head>", () => `<meta name="robots" content="noindex">\n</head>`);

// A what-if link's preview. No canonical: the plain game page isn't indexed
// either (the SPA marks it noindex). The <title> stays the shell's, because the
// app never sets it and an edit's would stay in the tab after a reset.
export const injectWhatIfTags = (
	shell: string,
	preview: WhatIfPreview,
	{ url, siteUrl }: { url: string; siteUrl: string },
): string => {
	const tags = shareTags({
		...preview,
		image: homeImage(siteUrl),
		imageAlt: HOME_IMAGE_ALT,
		url,
		canonical: false,
	});
	return stripShellDefaults(shell).replace("</head>", () => `${tags}\n</head>`);
};

// The SPA shell is index.html as deployed — hashed asset URLs and all. Only
// the <title> and the <head> tags change; the body boots Vue as usual.
export const injectOgTags = (shell: string, team: PublicTeam, siteUrl: string): string => {
	const title = `<title>${escapeHtml(team.title || "Untitled team")} — nba-central</title>`;
	return stripShellDefaults(shell)
		.replace(/<title>[\s\S]*?<\/title>/, () => title)
		.replace("</head>", () => `${buildOgTags(team, siteUrl)}\n</head>`);
};
