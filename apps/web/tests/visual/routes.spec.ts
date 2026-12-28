import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect, type Page, type TestInfo } from '@playwright/test';
import gameSummaryFixture from './fixtures/game-summary.json' with { type: 'json' };
import publicTeamFixture from './fixtures/public-team.json' with { type: 'json' };
import liveStandings from '../fixtures/liveData/standings.json' with { type: 'json' };
import liveSchedule from '../fixtures/liveData/schedule.json' with { type: 'json' };
import liveHeadshots from '../fixtures/liveData/headshots.json' with { type: 'json' };
import liveInjuries from '../fixtures/liveData/injuries.json' with { type: 'json' };
import teamSeasonsIndex from '../fixtures/liveData/team-seasons-index.json' with { type: 'json' };
import scoreboardEventFinal from '../components/fixtures/scoreboard-event-final.json' with { type: 'json' };
import { DAILY_ERA_FIRST_DATE } from '../../src/constants/dailyEra';
import { CAP_FIVE_FIRST_DATE } from '../../src/constants/capFive';
import { picks, puzzleView, result as capFiveResult } from '../helpers/capFive';

/**
 * One screenshot per route, plus the overlay surfaces that the global
 * `[role="dialog"]` rules used to distort.
 *
 * These routes read live data (ESPN news and leaders from the browser, scores
 * and box scores through /api/scores/*), so it would make every snapshot
 * differ run to run. The network is stubbed with fixed responses; the point
 * of the suite is layout, not content.
 */

const ESPN = 'https://site.api.espn.com/**';
const ESPN_IMAGES = 'https://a.espncdn.com/**';
const LIVE_FILES: Record<string, unknown> = {
    'standings.json': liveStandings,
    'schedule.json': liveSchedule,
    'headshots.json': liveHeadshots,
    // Dated 2026-10-26, so it's stale (no badges) unless a test fixes the clock.
    'injuries.json': liveInjuries,
    // live/team-seasons/index.json; current.json 404s, as before opening night.
    'index.json': teamSeasonsIndex,
};
// Arena photos are hotlinked Wikimedia thumbnails. A fixed grey pixel keeps
// the arena tile's layout in the shot without depending on the live image.
const WIKIMEDIA = 'https://*.wikimedia.org/**';
const GREY_PIXEL = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==',
    'base64',
);

const DAILY_ERA_HIT = {
    success: true,
    data: {
        hit: true,
        direction: null,
        band: null,
        answer: {
            runLabel: '1995-96 – 1998-99',
            teamName: 'Vancouver Grizzlies',
            franchise: 'MEM',
            shownIdentity: {
                franchise: 'MEM',
                name: 'Vancouver Grizzlies 1995-2000 Home and Road Jersey',
                startYear: 1996,
                mediaId: '31d308_d7be6e06a283493ea15be25ca7e6bd3a',
            },
        },
    },
};

async function stubNetwork(page: Page) {
    await page.route(WIKIMEDIA, (route) =>
        route.fulfill({ status: 200, contentType: 'image/png', body: GREY_PIXEL }),
    );
    await page.route(ESPN, (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ events: [], articles: [], leaders: [] }),
        }),
    );
    await page.route('**/api/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify([]),
        }),
    );
    // Playwright runs routes in the reverse order of registration, so these
    // have to come after the catch-all above to actually take priority over it.
    await page.route('**/api/scores/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ events: [] }),
        }),
    );
    await page.route('**/api/teams/public/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(publicTeamFixture),
        }),
    );
    // Daily Era: the same puzzle for every date, numbered by that date as the
    // API does, and every guess is a hit (DAILY_ERA_HIT).
    await page.route('**/api/daily/era/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(
                route.request().method() === 'POST'
                    ? DAILY_ERA_HIT
                    : {
                          success: true,
                          data: {
                              // Both bare YYYY-MM-DD, so both parse as UTC midnight.
                              puzzleNumber:
                                  Math.round(
                                      (Date.parse(new URL(route.request().url()).pathname.split('/').at(-1)!) -
                                          Date.parse(DAILY_ERA_FIRST_DATE)) /
                                          86_400_000,
                                  ) + 1,
                              puzzleId: 'visual',
                              imageUrl: 'https://visual.invalid/daily-era/visual.webp',
                          },
                      },
            ),
        }),
    );
    // Cap Five: the same pool for every date, numbered by its date, and a fixed
    // 412 of 415 reveal.
    await page.route('**/api/daily/cap-five/**', (route) => {
        const date = new URL(route.request().url()).pathname.split('/').at(-1)!;
        const isSubmit = route.request().method() === 'POST';
        const submitted = isSubmit ? (route.request().postDataJSON() as { date: string }).date : date;
        // Both bare YYYY-MM-DD, so both parse as UTC midnight.
        const numberFor = (day: string) =>
            Math.round((Date.parse(day) - Date.parse(CAP_FIVE_FIRST_DATE)) / 86_400_000) + 1;
        return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                success: true,
                data: isSubmit
                    ? capFiveResult({ date: submitted, puzzleNumber: numberFor(submitted) })
                    : { ...puzzleView, date, puzzleNumber: numberFor(date) },
            }),
        });
    });
    await page.route('https://visual.invalid/**', (route) =>
        route.fulfill({ status: 200, contentType: 'image/png', body: GREY_PIXEL }),
    );
    // The season files setSeasonContextData writes to the assets CDN.
    await page.route('https://d2s6ea2hcvgd9x.cloudfront.net/live/**', (route) => {
        const name = new URL(route.request().url()).pathname.split('/').at(-1)!;
        if (name.endsWith('.png')) {
            return route.fulfill({ status: 200, contentType: 'image/png', body: GREY_PIXEL });
        }
        const file = LIVE_FILES[name];
        return file
            ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(file) })
            : route.fulfill({ status: 404, body: '' });
    });
    // The bundled current team logos (#217).
    await page.route('https://d2s6ea2hcvgd9x.cloudfront.net/logos/current/**', (route) =>
        route.fulfill({ status: 200, contentType: 'image/png', body: GREY_PIXEL }),
    );
}

/** ESPN unreachable: the page has to work from the cached files alone. */
async function cutEspn(page: Page) {
    // Registered after stubNetwork, so these win over its ESPN stub.
    await page.route(ESPN, (route) => route.abort());
    await page.route(ESPN_IMAGES, (route) => route.abort());
}

/** Lazy views render after load; wait for the routed one, not a timer. */
const viewRendered = (page: Page) => page.locator('.app-main > *').first().waitFor({ state: 'attached' });

/** Hides anything whose content is inherently unstable, then waits for paint. */
async function settle(page: Page) {
    // The hero clip would land on a different frame every run. Its stream also
    // means the page never reaches networkidle, so do not wait for that.
    await page.addStyleTag({
        content: `
            video { visibility: hidden !important; }
            .typewriter, [data-testid="typewriter"] { visibility: hidden !important; }
            *, *::before, *::after { transition: none !important; animation: none !important; }
        `,
    });
    await viewRendered(page);
    await page.waitForLoadState('load');
    await page.evaluate(() => document.fonts.ready);
    // Vue renders after mount; one frame is enough once fonts have resolved.
    await page.waitForTimeout(300);
}

const ROUTES = [
    { path: '/', name: 'home' },
    { path: '/teambuilder', name: 'teambuilder' },
    { path: '/scores', name: 'scores' },
    { path: '/news', name: 'news' },
    // Before the fixture's first tip-off in every US zone, or Next goes blank;
    // offline proves the page needs nothing from ESPN.
    { path: '/standings', name: 'standings', clock: '2026-10-26T08:00:00', offline: true },
    // Fixed, or the archive's dates would change the screenshot every day.
    { path: '/daily', name: 'daily', clock: '2026-11-06T20:00:00' },
    { path: '/cap-five', name: 'cap-five', clock: '2026-11-06T20:00:00' },
    { path: '/teams', name: 'teams' },
    { path: '/login', name: 'login' },
    { path: '/sign-up', name: 'sign-up' },
    { path: '/t/visual-team', name: 'public-team' },
    { path: '/data-deleted', name: 'data-deleted' },
    { path: '/no-such-page', name: 'not-found' },
];

for (const { path, name, clock, offline } of ROUTES) {
    test(`route ${name}`, async ({ page }) => {
        if (clock) await page.clock.setFixedTime(new Date(clock));
        await stubNetwork(page);
        if (offline) await cutEspn(page);
        await page.goto(path);
        await settle(page);
        await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
    });
}

test('daily reveal', async ({ page }) => {
    // Before the reveal's countdown is rendered, so it reads the same every run.
    await page.clock.setFixedTime(new Date('2026-11-06T20:00:00'));
    await stubNetwork(page);
    // The reveal shows the bundled jersey art from the assets CDN.
    await page.route('https://d2s6ea2hcvgd9x.cloudfront.net/**', (route) =>
        route.fulfill({ status: 200, contentType: 'image/png', body: GREY_PIXEL }),
    );
    await page.goto('/daily');
    await page.getByTestId('guess-button').waitFor();
    // Nine decades must wrap rather than scroll the page sideways on a phone.
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.getByText('1990s', { exact: true }).click();
    await page.getByRole('button', { name: '1995-96', exact: true }).click();
    await page.getByTestId('guess-button').click();
    await page.getByText('Got it in 1/4').waitFor();
    await page.getByTestId('share-copy').waitFor();
    // The clicks scrolled the page, and a full-page shot taken mid-scroll
    // paints the sticky header halfway down.
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page);
    await expect(page).toHaveScreenshot('daily-reveal.png', { fullPage: true });
});

test('cap-five result', async ({ page }) => {
    // Before the countdown is rendered, so it reads the same every run.
    await page.clock.setFixedTime(new Date('2026-11-06T20:00:00'));
    await stubNetwork(page);
    await page.goto('/cap-five');
    await page.getByTestId('lock-in-button').waitFor();
    const names = new Map(puzzleView.candidates.map((c) => [c.id, c.name]));
    for (const id of picks) {
        await page.getByTestId('cap-five-candidate').filter({ hasText: names.get(id)! }).click();
    }
    await page.getByTestId('lock-in-button').click();
    await page.getByText('412 / 415').waitFor();
    await page.getByTestId('share-copy').waitFor();
    // The clicks scrolled the page, and a full-page shot taken mid-scroll
    // paints the sticky header halfway down.
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page);
    await expect(page).toHaveScreenshot('cap-five-result.png', { fullPage: true });
});

test('page shell width is consistent across routes', async ({ page }) => {
    // Visits every route in one test, so it needs more than the per-test default.
    test.setTimeout(90_000);
    await stubNetwork(page);
    const widths = new Map<string, string>();

    for (const { path, name } of ROUTES) {
        // domcontentloaded, not load: the hero video keeps load pending.
        await page.goto(path, { waitUntil: "domcontentloaded" });
        await viewRendered(page);
        await page.waitForTimeout(200);
        // Read the DOM directly: a locator would retry for its full timeout on
        // the routes that legitimately have no shell (home and the auth pages).
        const max = await page.evaluate(() => {
            const el = document.querySelector('.page-shell');
            return el ? getComputedStyle(el).maxWidth : null;
        });
        if (max) widths.set(name, max);
    }

    // Every shell must resolve to one of the two container tokens, never to a
    // width a view invented for itself.
    const allowed = new Set(['1440px', '1200px', 'none']);
    for (const [route, width] of widths) {
        expect(allowed, `${route} uses an off-system container width`).toContain(width);
    }
});

test('no Tailwind class on a rendered page failed to compile', async ({ page }) => {
    test.setTimeout(90_000);
    await stubNetwork(page);
    for (const { path } of ROUTES) {
        await page.goto(path, { waitUntil: "domcontentloaded" });
        await viewRendered(page);
        await page.waitForTimeout(200);
        const dead = await page.evaluate(() =>
            [...document.querySelectorAll('[class]')]
                .flatMap((el) => [...el.classList])
                .filter((c) => /-\d*\.?\d+rem$/.test(c) && !c.includes('[')),
        );
        expect(dead, `${path} has classes that emit no CSS`).toEqual([]);
    }
});

// #165: App.vue used to fetch team logos on every page load, invoking a
// Lambda that makes 30 ESPN requests, and nothing read the result.
test('no route requests the team-logos endpoint', async ({ page }) => {
    test.setTimeout(90_000);
    await stubNetwork(page);
    const hits: string[] = [];
    await page.route('**/api/data/get-team-logos', (route) => {
        hits.push(route.request().url());
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });
    for (const { path } of ROUTES) {
        await page.goto(path, { waitUntil: 'domcontentloaded' });
        await viewRendered(page);
        await page.waitForTimeout(500);
    }
    expect(hits).toEqual([]);
});

// #188: TeamBuilderHeader fetched all 30 team logos from ESPN's API on every
// mount. The Current logo tab now reads a bundled JSON instead. #217: the
// dialog's Current tab now loads the 30 logos from the assets CDN, not ESPN.
test('/teambuilder and its logo dialog request nothing from ESPN', async ({ page }) => {
    await stubNetwork(page);
    const espn: string[] = [];
    const current = new Set<string>();
    page.on('request', (request) => {
        const url = request.url();
        if (/(^|\.)espn(cdn)?\.com$/.test(new URL(url).hostname)) espn.push(url);
        if (url.includes('/logos/current/')) current.add(url);
    });
    await page.goto('/teambuilder', { waitUntil: 'domcontentloaded' });
    await viewRendered(page);
    await page.getByTitle('Team settings').click();
    await expect(page.locator('img.team-logo')).toHaveCount(30);
    await expect.poll(() => current.size).toBe(30);
    expect(espn).toEqual([]);
});

test('/standings requests no ESPN data', async ({ page }) => {
    await stubNetwork(page);
    const espn: string[] = [];
    page.on('request', (request) => {
        // Team logos and headshots come from our CDN, like the data (#217).
        if (/(^|\.)espn(cdn)?\.com$/.test(new URL(request.url()).hostname)) espn.push(request.url());
    });
    await page.goto('/standings', { waitUntil: 'domcontentloaded' });
    await page.getByText('Eastern Conference').waitFor();
    expect(espn).toEqual([]);
});

// #263: /scores, its calendar and /game/:id read /api/scores/* instead of
// ESPN's API. Team logos and headshots are still hotlinked from espncdn.com.
const recordScoresRequests = (page: Page) => {
    const espn: string[] = [];
    const scores: string[] = [];
    page.on('request', (request) => {
        const url = new URL(request.url());
        if (/(^|\.)espn\.com$/.test(url.hostname)) espn.push(request.url());
        if (url.pathname.startsWith('/api/scores/')) scores.push(url.pathname);
    });
    return { espn, scores };
};

test("/scores requests nothing from ESPN's API", async ({ page }) => {
    await stubNetwork(page);
    const { espn, scores } = recordScoresRequests(page);
    // Before goto: the onMounted fetch can finish before goto returns.
    const dayRequest = page.waitForRequest('**/api/scores/day/**');
    await page.goto('/scores', { waitUntil: 'domcontentloaded' });
    await dayRequest;

    const monthRequest = page.waitForRequest('**/api/scores/month/**');
    await page.locator('.gameday-container button').click();
    await monthRequest;

    expect(espn).toEqual([]);
    expect(scores.some((path) => path.startsWith('/api/scores/day/'))).toBe(true);
    expect(scores.some((path) => path.startsWith('/api/scores/month/'))).toBe(true);
});

// #218: the score card's team tooltip fetched ESPN's team API when opened.
// It now reads live/standings.json from the assets CDN.
test("/scores tooltip requests nothing from ESPN's API", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'tooltips open on hover');
    await stubNetwork(page);
    // After stubNetwork, so it wins over the empty scoreboard.
    await page.route('**/api/scores/day/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ events: [scoreboardEventFinal] }),
        }),
    );
    const { espn } = recordScoresRequests(page);
    await page.goto('/scores', { waitUntil: 'domcontentloaded' });
    // Whichever the tooltip asks for first: ESPN before the fix, standings after.
    const tooltipRequest = page.waitForRequest(
        (request) =>
            /(^|\.)espn\.com$/.test(new URL(request.url()).hostname) ||
            request.url().endsWith('/live/standings.json'),
        { timeout: 5_000 },
    );
    await page.locator('.score-card .record').first().hover(); // ORL, the away team, renders first
    await tooltipRequest;
    expect(espn).toEqual([]);
    await page.getByText('13th in Eastern Conference').waitFor();
    expect(espn).toEqual([]);
});

test("/game/:id requests nothing from ESPN's API", async ({ page }) => {
    await stubNetwork(page);
    await page.route('**/api/scores/game/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(gameSummaryFixture),
        }),
    );
    const { espn, scores } = recordScoresRequests(page);
    await page.goto('/game/401859965', { waitUntil: 'domcontentloaded' });
    // Rendering the fixture's team proves the summary request already happened.
    await page.getByText('New York Knicks').first().waitFor();

    expect(espn).toEqual([]);
    expect(scores).toContain('/api/scores/game/401859965');
});

test('route boxscore', async ({ page }) => {
    // /game/:id was missing from ROUTES entirely - the box score's line
    // score, DNP rows and stat-tab typography all shipped unreviewed
    // because no baseline ever rendered them. The shared scores stub above
    // returns { events: [] }, which is fine for every other route but
    // renders the box score's own empty state - override it with a real
    // captured summary response for this game's specific URL.
    await stubNetwork(page);
    await page.route('**/api/scores/game/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(gameSummaryFixture),
        }),
    );
    await page.goto('/game/401859965');
    await settle(page);
    await expect(page).toHaveScreenshot('boxscore.png', { fullPage: true });
});

test('route boxscore, team stats and advanced tabs', async ({ page }) => {
    // Team Stats and Advanced only render behind a tab click, so the route
    // screenshot above never exercises them - that's exactly why their
    // typography (and, briefly during this fix, a missing SectionHeading
    // import that silently rendered as an unstyled <sectionheading> tag)
    // went unreviewed. Same fixture as the route boxscore test.
    await stubNetwork(page);
    await page.route('**/api/scores/game/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(gameSummaryFixture),
        }),
    );
    await page.goto('/game/401859965');
    await settle(page);

    await page.getByRole('tab', { name: /team stats/i }).click();
    await page.waitForTimeout(100);
    await expect(page).toHaveScreenshot('boxscore-team-stats.png', { fullPage: true });

    await page.getByRole('tab', { name: /advanced/i }).click();
    await page.waitForTimeout(100);
    await expect(page).toHaveScreenshot('boxscore-advanced.png', { fullPage: true });
});

test('route boxscore play-by-play big swings', async ({ page }) => {
    // The Big swings filter and its badges only show behind two clicks.
    await stubNetwork(page);
    await page.route('**/api/scores/game/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(gameSummaryFixture),
        }),
    );
    await page.goto('/game/401859965');
    await settle(page);

    await page.getByRole('tab', { name: /play-by-play/i }).click();
    await page.getByRole('button', { name: /big swings/i }).click();
    await page.waitForTimeout(100);
    await expect(page).toHaveScreenshot('boxscore-big-swings.png', { fullPage: true });
});

const stubBoxScore = async (page: Page) => {
    await stubNetwork(page);
    await page.route('**/api/scores/game/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(gameSummaryFixture),
        }),
    );
};

test('route boxscore what-if', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the mobile layout is the sheet test below');
    await stubBoxScore(page);
    await page.goto('/game/401859965');
    await settle(page);

    await page.getByTestId('wp-what-if').click();
    await page.getByTestId('wp-flip-suggestion').first().click();
    await expect(page.getByTestId('wp-what-if-result')).toBeVisible();
    await expect(page).toHaveScreenshot('boxscore-what-if.png', { fullPage: true });
});

test('route boxscore what-if link on mobile', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'the sheet is the narrow layout');
    await stubBoxScore(page);
    // 401859965716 is the fixture's top-ranked flip, a missed three by SA.
    await page.goto('/game/401859965?whatif=401859965716');
    await settle(page);

    await expect(page.getByRole('dialog').getByTestId('wp-what-if-result')).toBeVisible();
    await expect(page).toHaveScreenshot('boxscore-what-if-sheet.png');
});

// 401859965634 is a turnover with 4:57 left.
const REPLAY_LINK = '/game/401859965?replay=401859965634&seed=7&v=1';

test('route boxscore replay link', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the mobile layout is the sheet test below');
    await stubBoxScore(page);
    await page.goto(REPLAY_LINK);
    await settle(page);

    await expect(page.getByTestId('replay-table')).toBeVisible();
    await expect(page).toHaveScreenshot('boxscore-replay.png', { fullPage: true });
});

test('route boxscore replay link on mobile', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'the sheet is the narrow layout');
    await stubBoxScore(page);
    await page.goto(REPLAY_LINK);
    await settle(page);

    await expect(page.getByRole('dialog').getByTestId('replay-table')).toBeVisible();
    await expect(page).toHaveScreenshot('boxscore-replay-sheet.png');
});

// Saves the result card and attaches it for review: the card is a PNG of
// its own, so no page screenshot shows it.
const downloadWhatIfCard = async (page: Page, testInfo: TestInfo, name: string) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('what-if-download').click()]);
    expect(download.suggestedFilename()).toMatch(/^what-if-.+\.png$/);
    const path = testInfo.outputPath(name);
    await download.saveAs(path);
    const bytes = readFileSync(path);
    expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await testInfo.attach(name, { path, contentType: 'image/png' });
};

test('route boxscore what-if card download', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'one viewport is enough for the card');
    await stubBoxScore(page);
    await page.goto('/game/401859965?whatif=401859965716');
    await settle(page);

    await expect(page.getByTestId('wp-what-if-result')).toBeVisible();
    await downloadWhatIfCard(page, testInfo, 'what-if-card.png');
});

test('route boxscore what-if card download in Spanish', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'one viewport is enough for the card');
    await page.addInitScript((code) => localStorage.setItem('nba-language', code), 'es');
    await stubBoxScore(page);
    // 40185996526 is Castle's and-one layup, so the sentence takes its longest form.
    await page.goto('/game/401859965?whatif=40185996526');
    await settle(page);

    await expect(page.getByTestId('wp-what-if-result')).toContainText('sin tiro adicional');
    await downloadWhatIfCard(page, testInfo, 'what-if-card-es.png');
});

test('route boxscore what-if from play-by-play', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'one viewport is enough for the tab switch');
    await stubBoxScore(page);
    await page.goto('/game/401859965');
    await settle(page);

    await page.getByRole('tab', { name: /play-by-play/i }).click();
    // Record what gets scrolled to: at this viewport the card is on screen either way.
    await page.evaluate(() => {
        const scrolled: string[] = [];
        (window as unknown as { scrolled: string[] }).scrolled = scrolled;
        const original = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function (this: Element, ...args) {
            scrolled.push(this.textContent ?? '');
            return original.apply(this, args);
        };
    });
    await page.getByTestId('pbp-flip').first().click();
    await expect(page.getByRole('tab', { name: /box score/i })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('wp-what-if-result')).toBeVisible();
    await expect
        .poll(() => page.evaluate(() => (window as unknown as { scrolled: string[] }).scrolled.at(-1)))
        .toContain('Win Probability');
    expect(page.url()).toContain('whatif=');
});

test('teambuilder card shows a cached injury with ESPN cut', async ({ page }) => {
    // An hour after the fixture's generatedAt, inside its 12-hour window.
    await page.clock.setFixedTime(new Date('2026-10-26T13:00:00Z'));
    await stubNetwork(page);
    await cutEspn(page);
    // Registered after stubNetwork, so it wins for this team.
    await page.route('**/api/teams/public/injury-team', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                ...publicTeamFixture,
                data: {
                    ...publicTeamFixture.data,
                    teamUUID: 'injury-team',
                    title: 'Injury Check',
                    playerCount: 1,
                    roster: [
                        {
                            slot: 1,
                            player: {
                                id: 'jamesle01',
                                fullName: 'LeBron James',
                                first_name: 'LeBron',
                                last_name: 'James',
                                position: 'SF',
                                team: { full_name: 'Los Angeles Lakers', abbreviation: 'LAL' },
                            },
                        },
                    ],
                },
            }),
        }),
    );
    await page.goto('/teambuilder?remix=injury-team');
    await settle(page);

    const badge = page.locator('.injury-badge').first();
    await expect(badge).toBeVisible();
    // Not getByText('Out'): the badge also holds a screen-reader prefix.
    await expect(badge).toContainText('Out');
    const card = page.locator('.player-card-wrapper').first();
    await expect(card).toHaveScreenshot('teambuilder-injury-card.png');

    await card.locator('.main-content').click();
    await expect(card.locator('.injury-notice')).toBeVisible();
    await expect(card).toHaveScreenshot('teambuilder-injury-card-back.png');
});

test('dialog and popover do not share modal sizing', async ({ page }) => {
    await stubNetwork(page);
    await page.goto('/teambuilder');
    await settle(page);

    await page.getByRole('button', { name: /add player/i }).first().click();
    const sheet = page.locator('[role="dialog"]').first();
    await expect(sheet).toBeVisible();

    // A control inside an overlay keeps its own variant metrics. The global
    // rule this replaced forced 0.75rem/2rem onto every button in a dialog.
    const padding = await sheet
        .getByRole('button')
        .first()
        .evaluate((el) => getComputedStyle(el).padding);
    expect(padding).not.toBe('12px 32px');

    await expect(sheet).toHaveScreenshot('sheet-add-player.png');
});

test('real-team picker with a season chosen', async ({ page }) => {
    await stubNetwork(page);
    await page.goto('/teambuilder');
    await settle(page);
    await page.getByTestId('real-team-button').click();
    await page.getByTestId('real-team-franchise').click();
    await page.getByRole('option', { name: 'Chicago Bulls' }).click();
    await page.getByTestId('real-team-season').filter({ hasText: '1996-97' }).click();
    const dialog = page.locator('[role="dialog"]').first();
    await expect(dialog).toHaveScreenshot('dialog-real-team.png');
});

// #382: the card clips what overflows it, so a row too wide to fit hides Save.
for (const language of ['en', 'es', 'pt-BR', 'fr', 'zh-CN', 'ja']) {
    for (const isPublic of [true, false]) {
        test(`teambuilder header shows every button, ${language}, ${isPublic ? 'public' : 'private'}`, async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== 'desktop', 'desktop widths only');
            await page.addInitScript((code) => localStorage.setItem('nba-language', code), language);
            await stubNetwork(page);
            // Registered after stubNetwork, so it wins for this team.
            await page.route('**/api/teams/get/header-team', (route) =>
                route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        success: true,
                        data: { teamUUID: 'header-team', title: 'Header Check', public: isPublic, roster: [], username: 'visual' },
                    }),
                }),
            );
            await page.goto('/teambuilder?team=header-team');
            await settle(page);
            await expect(page.locator('#team-name')).toHaveValue('Header Check');
            await expect(page.locator('html')).toHaveAttribute('lang', language);
            const buttons = page.locator('.header-card .action-buttons button');
            await expect(buttons).toHaveCount(isPublic ? 8 : 7);

            for (const width of [1280, 1440, 1920]) {
                await page.setViewportSize({ width, height: 900 });
                const clipped = await buttons.evaluateAll((els) => {
                    // .header fills the card inside its border, which is where the card clips.
                    const visible = els[0].closest('.header')!.getBoundingClientRect();
                    return els
                        .filter((el) => {
                            const box = el.getBoundingClientRect();
                            return box.left < visible.left || box.right > visible.right || box.top < visible.top || box.bottom > visible.bottom;
                        })
                        .map((el) => el.textContent?.trim());
                });
                expect(clipped, `clipped at ${width} px`).toEqual([]);
            }
        });
    }
}

// Every message as `area.key.path → text`, read from the locale files.
const flatValues = (code: string): Map<string, string> => {
    const dir = fileURLToPath(new URL(`../../src/i18n/locales/${code}/`, import.meta.url));
    const values = new Map<string, string>();
    const walk = (node: unknown, path: string) => {
        if (typeof node === 'string') values.set(path, node);
        else if (node && typeof node === 'object') {
            for (const [key, child] of Object.entries(node)) walk(child, path ? `${path}.${key}` : key);
        }
    };
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
        walk(JSON.parse(readFileSync(`${dir}${file}`, 'utf8')), '');
    }
    return values;
};

// A message's whole-line texts, lowercased because innerText applies
// text-transform (SectionHeading is uppercase). Interpolated parts are
// dropped: they never match a rendered line exactly.
const uiStrings = (value: string): string[] =>
    value
        .split(' | ')
        .map((part) => part.trim().toLowerCase())
        .filter((part) => part && !part.includes('{'));

// Texts only one language has, so a rendered line that matches one can only
// have come from that language's messages. Values the two languages share on
// purpose (PTS, Playoffs, Final) drop out.
const onlyIn = (code: string, other: string): Set<string> => {
    const mine = flatValues(code);
    const theirs = flatValues(other);
    const theirParts = new Set([...theirs.values()].flatMap(uiStrings));
    return new Set(
        [...mine]
            .filter(([key, value]) => theirs.get(key) !== value)
            .flatMap(([, value]) => uiStrings(value))
            .filter((part) => !theirParts.has(part)),
    );
};
// Lines that match an English message but come from data that stays English
// (#359): the box score's column heads are ESPN's own `statistics.names`.
const STAYS_ENGLISH = new Set(['fg', 'ft', 'stl', 'blk']);
const ENGLISH_ONLY = new Set([...onlyIn('en', 'es')].filter((text) => !STAYS_ENGLISH.has(text)));
const SPANISH_ONLY = onlyIn('es', 'en');

const textLines = async (page: Page, selector: string): Promise<string[]> =>
    (await page.locator(selector).innerText())
        .split('\n')
        .map((line) => line.trim().toLowerCase())
        .filter(Boolean);

test.describe('Spanish browser', () => {
    test.use({ locale: 'es-MX' });

    const routes = [
        ...ROUTES,
        { path: '/game/401859965', name: 'boxscore', summary: true },
        { path: '/sim/game', name: 'sim-game' },
        { path: '/sim/season', name: 'sim-season' },
    ] as { path: string; name: string; clock?: string; offline?: boolean; summary?: boolean }[];

    for (const { path, name, clock, offline, summary } of routes) {
        test(`route ${name} renders in Spanish`, async ({ page }) => {
            if (clock) await page.clock.setFixedTime(new Date(clock));
            await stubNetwork(page);
            if (offline) await cutEspn(page);
            if (summary) {
                await page.route('**/api/scores/game/**', (route) =>
                    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(gameSummaryFixture) }),
                );
            }
            await page.goto(path);
            await settle(page);

            await expect(page.locator('html')).toHaveAttribute('lang', 'es');
            await expect(page.getByTestId('mobile-menu-trigger')).toHaveAttribute('aria-label', 'Menú');
            // Picked from the browser, not stored as a choice.
            expect(await page.evaluate(() => localStorage.getItem('nba-language'))).toBeNull();

            // Header, view and footer: no line of English UI copy.
            expect((await textLines(page, '.app-shell')).filter((line) => ENGLISH_ONLY.has(line))).toEqual([]);
            // The view's own copy rendered in Spanish. Not `main`: some views nest their own.
            expect((await textLines(page, '.app-main')).some((line) => SPANISH_ONLY.has(line))).toBe(true);
        });
    }
});

// The items of the desktop nav whose label breaks onto a second line. Each
// label's text nodes are measured, not the items: the list stretches every
// item to one height, and a flex item's own box is one rect however its text
// wraps. Only text is measured, so the Daily chevron doesn't count.
const wrappedItems = (page: Page): Promise<string[]> =>
    page.evaluate(() =>
        [...document.querySelectorAll('.desktop-nav ul > *')]
            .filter((item) => {
                const tops: number[] = [];
                const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
                for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                    if (!node.textContent?.trim()) continue;
                    const range = document.createRange();
                    range.selectNodeContents(node);
                    tops.push(...[...range.getClientRects()].map((rect) => rect.top));
                }
                return tops.some((top) => Math.abs(top - tops[0]) > 1);
            })
            .map((item) => item.textContent?.trim() ?? ''),
    );

// Each language's NAV_BREAKPOINTS entry in Header.vue, in rem.
for (const [language, rem] of [
    ['en', 79],
    ['es', 87],
    ['pt-BR', 84],
    ['fr', 88],
    ['zh-CN', 79],
    ['ja', 80],
] as const) {
    test(`header nav fits on one line, ${language}`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop', 'desktop widths only');
        await page.addInitScript((code) => localStorage.setItem('nba-language', code), language);
        await stubNetwork(page);
        await page.goto('/');
        await settle(page);

        // Signed in, the header has no theme button and the login link is the
        // user menu at its widest: avatar 1.5 + gap .375 + name truncated at
        // max-w-40 (10) + gap .375 + chevron 1 = 13.25rem.
        await page.evaluate(() => {
            document.querySelector('.desktop-nav .theme-trigger')?.remove();
            const login = document.querySelector('.desktop-nav .login')!;
            const user = document.createElement('span');
            user.style.cssText = 'display: inline-block; width: 13.25rem';
            login.replaceChildren(user);
        });

        for (const width of [rem * 16, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            const nav = page.locator('.desktop-nav');
            await expect(nav, `nav shown at ${width} px`).toBeVisible();
            expect(await wrappedItems(page), `wrapped at ${width} px`).toEqual([]);
            const edges = await page.evaluate(() => ({
                login: document.querySelector('.desktop-nav .login')!.getBoundingClientRect().right,
                nav: document.querySelector('.desktop-nav')!.getBoundingClientRect().right,
                viewport: document.documentElement.clientWidth,
            }));
            expect(edges.login, `login inside the nav at ${width} px`).toBeLessThanOrEqual(edges.nav + 1);
            expect(edges.nav, `nav inside the viewport at ${width} px`).toBeLessThanOrEqual(edges.viewport + 1);
        }

        // Too narrow for any language: the check has to see the wrap.
        await page.setViewportSize({ width: 960, height: 900 });
        await page.evaluate(() => {
            (document.querySelector('.desktop-nav') as HTMLElement).style.display = 'flex';
        });
        expect(await wrappedItems(page)).not.toEqual([]);
    });
}

// The baselines above run in dark (colorScheme in playwright.config.ts, and
// Theme defaults to System). These are the same surfaces in the light theme.
test.describe('light theme', () => {
    test.use({ colorScheme: 'light' });

    for (const { path, name, clock, offline } of ROUTES) {
        test(`route ${name}`, async ({ page }) => {
            if (clock) await page.clock.setFixedTime(new Date(clock));
            await stubNetwork(page);
            if (offline) await cutEspn(page);
            await page.goto(path);
            await settle(page);
            await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
            await expect(page).toHaveScreenshot(`light-${name}.png`, { fullPage: true });
        });
    }

    test('route boxscore', async ({ page }) => {
        await stubNetwork(page);
        await page.route('**/api/scores/game/**', (route) =>
            route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(gameSummaryFixture),
            }),
        );
        await page.goto('/game/401859965');
        await settle(page);
        await expect(page).toHaveScreenshot('light-boxscore.png', { fullPage: true });
    });

    test('add player sheet', async ({ page }) => {
        await stubNetwork(page);
        await page.goto('/teambuilder');
        await settle(page);
        await page.getByRole('button', { name: /add player/i }).first().click();
        const sheet = page.locator('[role="dialog"]').first();
        await expect(sheet).toBeVisible();
        await expect(sheet).toHaveScreenshot('light-sheet-add-player.png');
    });
});

// The 3D view at ?view=3d (#286). WebGL output differs by GPU, so these check
// behaviour, not pixels.
test.describe('3D team scene', () => {
    const renders = (page: Page) =>
        page.locator('[role="img"][data-render-count]').evaluate((el) => Number(el.getAttribute('data-render-count')));
    const memory = (page: Page) =>
        // Null until the lazy 3D chunk has loaded and set the probe.
        page.evaluate(
            () =>
                (
                    window as unknown as {
                        __scene3dInfo?: () => {
                            geometries: number;
                            textures: number;
                            canvases: number;
                            render: { calls: number; triangles: number };
                        };
                    }
                ).__scene3dInfo?.() ?? null,
        );
    const drawn = (page: Page) => memory(page).then((m) => m?.render ?? null);
    const LOOK = {
        version: 1,
        frame: 'm',
        skin: '#8d5a3b',
        hair: { style: 'parted', color: '#3b2a1e' },
        facialHair: { style: 'beard', color: '#3b2a1e' },
        build: { girth: 0, shoulders: 0, wingspan: 0 },
        accessories: [] as { id: string; color: string }[],
        pose: 'relaxed',
    };
    // #294: a custom coach's or GM's look.
    const STAFF_LOOK = {
        version: 1,
        frame: 'm',
        skin: '#8d5a3b',
        hair: { style: 'parted', color: '#3b2a1e' },
        facialHair: { style: 'beard', color: '#3b2a1e' },
        build: { girth: 0, shoulders: 0, wingspan: 0, heightIn: 76 },
        accessories: [{ id: 'glasses', color: '#1c1c1c' }] as { id: string; color: string }[],
        outfit: { style: 'tracksuit', primary: '#552583', secondary: '#fdb927' },
        ageLook: 'veteran',
        pose: 'armsCrossed',
    };
    type StaffLooks = { coach?: typeof STAFF_LOOK; gm?: typeof STAFF_LOOK };
    const customStaff = (role: 'coach' | 'gm', look: typeof STAFF_LOOK) => ({
        name: role === 'coach' ? 'Coach Vega' : 'Exec Ortiz',
        isCustom: true,
        uuid: `${role}-1`,
        appearance: look,
    });
    // The public team with these slots' players made custom, each in its own
    // look, and the coach and GM made custom when a staff look is given. Only
    // the routed response changes; the fixture file never does. An arena, when
    // given, replaces the team's.
    const withCustomPlayers = (page: Page, looks: Record<number, typeof LOOK>, staff: StaffLooks = {}, arena?: object) =>
        page.route('**/api/teams/public/visual-team', (route) =>
            route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    ...publicTeamFixture,
                    data: {
                        ...publicTeamFixture.data,
                        ...(staff.coach && { coach: customStaff('coach', staff.coach) }),
                        ...(staff.gm && { gm: customStaff('gm', staff.gm) }),
                        ...(arena && { arena }),
                        roster: publicTeamFixture.data.roster.map((entry) =>
                            looks[entry.slot]
                                ? {
                                      ...entry,
                                      player: {
                                          fullName: `Custom ${entry.slot}`,
                                          isCustom: true,
                                          playerUUID: `p${entry.slot}`,
                                          position: 'PG',
                                          heightFeet: 6,
                                          heightInches: 3,
                                          weightPounds: 195,
                                          appearance: looks[entry.slot],
                                      },
                                  }
                                : entry,
                        ),
                    },
                }),
            }),
        );
    const FULL_GEAR = [
        { id: 'headband', color: '#c8102e' },
        { id: 'armSleeve', color: '#1c1c1c' },
        { id: 'goggles', color: '#1c1c1c' },
    ];

    test('renders a frame without errors', async ({ page }) => {
        const errors: string[] = [];
        page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
        page.on('pageerror', (error) => errors.push(error.message));
        await stubNetwork(page);
        await page.goto('/t/visual-team?view=3d');
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        // The fixture's five starters, coach and GM, each with a name chip.
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        expect(errors).toEqual([]);
    });

    // #291: a custom player wears their own look (skin, hair, beard).
    test("renders a custom player's look", async ({ page }) => {
        test.setTimeout(90000);
        const problems: string[] = [];
        page.on('console', (message) => {
            if (message.type() === 'error' || (message.type() === 'warning' && /hair/i.test(message.text()))) {
                problems.push(message.text());
            }
        });
        page.on('pageerror', (error) => problems.push(error.message));
        await stubNetwork(page);

        // The plain fixture first: seven figurines, no hair.
        await page.goto('/t/visual-team?view=3d');
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        const baseline = (await memory(page))!;
        expect(baseline).not.toBeNull();

        await page.route('**/api/teams/public/visual-team', (route) =>
            route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    ...publicTeamFixture,
                    data: {
                        ...publicTeamFixture.data,
                        roster: publicTeamFixture.data.roster.map((entry) =>
                            entry.slot === 1
                                ? {
                                      ...entry,
                                      player: {
                                          fullName: 'Nova Reyes',
                                          isCustom: true,
                                          playerUUID: 'p1',
                                          position: 'PG',
                                          heightFeet: 6,
                                          heightInches: 3,
                                          weightPounds: 195,
                                          appearance: {
                                              version: 1,
                                              frame: 'm',
                                              skin: '#8d5a3b',
                                              hair: { style: 'parted', color: '#3b2a1e' },
                                              facialHair: { style: 'beard', color: '#3b2a1e' },
                                              build: { girth: 0, shoulders: 0, wingspan: 0 },
                                              accessories: [],
                                              pose: 'relaxed',
                                          },
                                      },
                                  }
                                : entry,
                        ),
                    },
                }),
            }),
        );
        await page.goto('/t/visual-team?view=3d');
        await expect(page.getByText('Nova Reyes').first()).toBeVisible({ timeout: 20000 });
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        // Hair, beard, eyes and brows add geometry; the hair adds its texture.
        await expect.poll(async () => (await memory(page))?.geometries ?? 0, { timeout: 15000 }).toBeGreaterThan(baseline.geometries);
        await expect.poll(async () => (await memory(page))?.textures ?? 0, { timeout: 15000 }).toBeGreaterThan(baseline.textures);
        await page.locator('[role="img"][data-render-count]').screenshot({ path: test.info().outputPath('custom-look.png') });
        expect(problems).toEqual([]);
    });

    // #293: gear is two meshes per player, one on the head and one on the forearm.
    test("renders a custom player's accessories", async ({ page }) => {
        test.setTimeout(90000);
        const problems: string[] = [];
        page.on('console', (message) => {
            if (message.type() === 'error' || (message.type() === 'warning' && /skipped the|accessor/i.test(message.text()))) {
                problems.push(message.text());
            }
        });
        page.on('pageerror', (error) => problems.push(error.message));
        await stubNetwork(page);

        await withCustomPlayers(page, { 1: LOOK });
        await page.goto('/t/visual-team?view=3d');
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        await expect.poll(async () => (await memory(page))?.geometries ?? 0, { timeout: 15000 }).toBeGreaterThan(0);
        const bare = (await memory(page))!.geometries;

        await page.unroute('**/api/teams/public/visual-team');
        await withCustomPlayers(page, {
            1: {
                ...LOOK,
                accessories: [
                    { id: 'headband', color: '#c8102e' },
                    { id: 'armSleeve', color: '#1c1c1c' },
                    { id: 'glasses', color: '#1c1c1c' },
                ],
            },
        });
        await page.goto('/t/visual-team?view=3d');
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        await expect.poll(async () => (await memory(page))?.geometries ?? 0, { timeout: 15000 }).toBe(bare + 2);
        await page.locator('[role="img"][data-render-count]').screenshot({ path: test.info().outputPath('accessories.png') });
        expect(problems).toEqual([]);
    });

    test("renders a custom coach and GM's look", async ({ page }) => {
        test.setTimeout(90000);
        const problems: string[] = [];
        page.on('console', (message) => {
            if (message.type() === 'error' || (message.type() === 'warning' && /hair|skipped the|accessor/i.test(message.text()))) {
                problems.push(message.text());
            }
        });
        page.on('pageerror', (error) => problems.push(error.message));
        await stubNetwork(page);

        await page.goto('/t/visual-team?view=3d');
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        const baseline = (await memory(page))!;

        await withCustomPlayers(page, {}, {
            coach: STAFF_LOOK,
            gm: {
                ...STAFF_LOOK,
                frame: 'f',
                hair: { style: 'long', color: '#1b1512' },
                facialHair: { style: 'none', color: '#1b1512' },
                accessories: [],
                outfit: { style: 'polo', primary: '#00471b', secondary: '#eee1c6' },
                ageLook: 'young',
                pose: 'handsOnHips',
            },
        });
        await page.goto('/t/visual-team?view=3d');
        await expect(page.getByText('Coach Vega').first()).toBeVisible({ timeout: 20000 });
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        await expect.poll(async () => (await memory(page))?.geometries ?? 0, { timeout: 15000 }).toBeGreaterThan(baseline.geometries);
        await page.locator('[role="img"][data-render-count]').screenshot({ path: test.info().outputPath('staff-looks.png') });
        expect(problems).toEqual([]);
    });

    // Every person has landed once the draw-call count stops climbing.
    const settleDraws = async (page: Page) => {
        let last = -1;
        await expect
            .poll(
                async () => {
                    const now = (await drawn(page))?.calls ?? 0;
                    const settled = now === last && now > 0;
                    last = now;
                    return settled;
                },
                { timeout: 30000, intervals: [1500] },
            )
            .toBe(true);
    };

    test('stays inside the draw budget with five geared custom players', async ({ page }, testInfo) => {
        test.setTimeout(300000);
        // The ribbon would otherwise re-render ~149k triangles back to back on
        // SwiftShader; the calls and triangles are the same still or moving.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await stubNetwork(page);
        const measure = async (look: typeof LOOK, staffLook?: typeof STAFF_LOOK, arena?: object) => {
            await page.unroute('**/api/teams/public/visual-team');
            await withCustomPlayers(
                page,
                Object.fromEntries([1, 2, 3, 4, 5].map((slot) => [slot, look])),
                staffLook ? { coach: staffLook, gm: staffLook } : {},
                arena,
            );
            await page.goto('/t/visual-team?view=3d');
            await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
            await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
            await settleDraws(page);
            return (await drawn(page))!;
        };
        const bearded = { ...LOOK, accessories: FULL_GEAR };
        const buns = {
            ...LOOK,
            frame: 'f',
            hair: { style: 'buns', color: '#3b2a1e' },
            facialHair: { style: 'none', color: '#3b2a1e' },
            accessories: FULL_GEAR,
        };
        // The worst staff looks a creator can save (#294): the most meshes for
        // calls (male, beard, glasses), the most triangles for the rest
        // (female, buns, glasses). Both bare rows keep figurine staff.
        const beardedStaff = { ...STAFF_LOOK, ageLook: 'prime', outfit: { ...STAFF_LOOK.outfit, style: 'suit' } };
        const bunsStaff = {
            ...STAFF_LOOK,
            frame: 'f',
            hair: { style: 'buns', color: '#3b2a1e' },
            facialHair: { style: 'none', color: '#3b2a1e' },
        };
        const results = {
            beardedBare: await measure({ ...bearded, accessories: [] }),
            bearded: await measure(bearded, beardedStaff),
            bunsBare: await measure({ ...buns, accessories: [] }),
            buns: await measure(buns, bunsStaff),
            // The deepest bowl a custom arena can have (#295): 24 lower rows and
            // a 16-row upper deck, seats patterned (patterns add no triangles),
            // with a scoreboard and an LED ribbon (#296), eight banners (#297) and
            // theater lighting (#298), whose lights add no calls or triangles.
            busiestBowl: await measure(buns, bunsStaff, {
                name: 'Harbor Pavilion',
                isCustom: true,
                arenaUUID: 'a1',
                capacity: 200000,
                venue: {
                    version: 1,
                    seats: { primary: '#1e293b', secondary: '#b91c1c', pattern: 'sections' },
                    upperDeck: true,
                    scoreboard: { text: 'HARBOR PAVILION', accent: '#ef4444' },
                    ribbon: { text: 'WELCOME TO HARBOR PAVILION', color: '#f59e0b' },
                    banners: Array.from({ length: 8 }, (_, i) => ({
                        kind: i % 2 ? 'number' : 'title',
                        title: 'X'.repeat(16),
                        subtitle: 'Y'.repeat(24),
                        color: '#1d2a44',
                    })),
                    lighting: { preset: 'theater', tint: '#a855f7' },
                },
            }),
        };
        // The same scene from Broadcast, which has the scoreboard and ribbon in view.
        const before = await renders(page);
        await page.getByRole('button', { name: 'Broadcast', exact: true }).click();
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThan(before);
        await settleDraws(page);
        const busiestBowlBroadcast = (await drawn(page))!;
        Object.assign(results, { busiestBowlBroadcast });
        testInfo.annotations.push({ type: 'draw budget', description: JSON.stringify(results) });
        console.log('DRAW BUDGET', JSON.stringify(results));
        expect(results.bearded.calls).toBeLessThanOrEqual(60);
        expect(results.buns.triangles).toBeLessThanOrEqual(150000);
        expect(results.busiestBowl.calls).toBeLessThanOrEqual(60);
        expect(results.busiestBowl.triangles).toBeLessThanOrEqual(150000);
        expect(busiestBowlBroadcast.calls).toBeLessThanOrEqual(60);
        expect(busiestBowlBroadcast.triangles).toBeLessThanOrEqual(150000);
    });

    // #296: the scoreboard and LED ribbon. A light scene (the fixture team,
    // an 18k bowl without an upper deck), since both projects render on
    // SwiftShader. Desktop only: a mobile run's touch emulation could change
    // whether the ribbon scrolls.
    test.describe('3D scoreboard and ribbon', () => {
        const ARENA = {
            name: 'Harbor Pavilion',
            isCustom: true,
            arenaUUID: 'a1',
            capacity: 18000,
            venue: {
                version: 1,
                scoreboard: { text: 'HARBOR', accent: '#ef4444' },
                ribbon: { text: 'WELCOME TO HARBOR PAVILION', color: '#f59e0b' },
            },
        };
        const load = async (page: Page) => {
            await stubNetwork(page);
            await withCustomPlayers(page, {}, {}, ARENA);
            await page.goto('/t/visual-team?view=3d');
            await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
            await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
            await settleDraws(page);
        };
        const rendersOver = async (page: Page, ms: number) => {
            const start = await renders(page);
            await page.waitForTimeout(ms);
            return (await renders(page)) - start;
        };

        test.describe.configure({ timeout: 120000 });
        test.skip(({ isMobile }) => isMobile, 'Pointer and motion rules are checked on desktop');

        test('shows both from broadcast and rafters', async ({ page }, testInfo) => {
            await load(page);
            for (const preset of ['Broadcast', 'Rafters']) {
                const before = await renders(page);
                await page.getByRole('button', { name: preset, exact: true }).click();
                await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThan(before);
                await page.waitForTimeout(500);
                await page
                    .locator('[role="img"][data-render-count]')
                    .screenshot({ path: testInfo.outputPath(`scoreboard-${preset.toLowerCase()}.png`) });
            }
        });

        test('scrolls with a fine pointer', async ({ page }) => {
            await load(page);
            expect(await rendersOver(page, 3000)).toBeGreaterThanOrEqual(6);
        });

        test('stays still under reduced motion', async ({ page }) => {
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await load(page);
            expect(await rendersOver(page, 3000)).toBe(0);
        });

        test('stays still on a touch screen', async ({ page }) => {
            await page.addInitScript(() => {
                const real = window.matchMedia.bind(window);
                window.matchMedia = (query: string) => real(query === '(pointer: coarse)' ? 'all' : query);
            });
            await load(page);
            expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
            expect(await rendersOver(page, 3000)).toBe(0);
        });
    });

    // #297: rafters banners, saved for review from Broadcast and Rafters. Years,
    // retired numbers and full-length titles, at eight and at five banners.
    test.describe('3D banners', () => {
        const BANNERS = [
            { kind: 'title', title: '1998', subtitle: 'NBA CHAMPIONS', color: '#1d2a44' },
            { kind: 'number', title: '23', subtitle: 'JORDAN', color: '#b91c1c' },
            { kind: 'title', title: 'WEST 1997', subtitle: 'CONFERENCE CHAMPIONS', color: '#c9a227' },
            { kind: 'number', title: '33', subtitle: 'PIPPEN', color: '#f5f5f4' },
            { kind: 'title', title: 'HARBOR CHAMPIONS', subtitle: 'WORLD CHAMPIONS 1996-98', color: '#0f6b3c' },
            { kind: 'title', title: '1996', subtitle: '72-10', color: '#4b2a7b' },
            { kind: 'number', title: '91', subtitle: 'RODMAN', color: '#16181d' },
            { kind: 'title', title: '1993', subtitle: 'THREE-PEAT', color: '#1d4ed8' },
        ];
        const arena = (count: number) => ({
            name: 'Harbor Pavilion',
            isCustom: true,
            arenaUUID: 'a1',
            capacity: 18000,
            venue: { version: 1, scoreboard: { text: 'HARBOR', accent: '#ef4444' }, banners: BANNERS.slice(0, count) },
        });
        const shoot = async (page: Page, count: number, presets: string[], testInfo: TestInfo) => {
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await stubNetwork(page);
            await withCustomPlayers(page, {}, {}, arena(count));
            await page.goto('/t/visual-team?view=3d');
            await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
            await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
            await settleDraws(page);
            for (const preset of presets) {
                const before = await renders(page);
                await page.getByRole('button', { name: preset, exact: true }).click();
                await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThan(before);
                await page.waitForTimeout(500);
                await page
                    .locator('[role="img"][data-render-count]')
                    // The sticky site header would cover the canvas's top, where the banners hang.
                    .screenshot({
                        path: testInfo.outputPath(`banners-${count}-${preset.toLowerCase()}.png`),
                        style: 'header { visibility: hidden; }',
                    });
            }
        };

        test.describe.configure({ timeout: 120000 });
        test.skip(({ isMobile }) => isMobile, 'Reviewed on the desktop canvas the legibility bar is set at');

        test('eight banners from broadcast, rafters and banners', async ({ page }, testInfo) => {
            await shoot(page, 8, ['Broadcast', 'Rafters', 'Banners'], testInfo);
        });

        test('five banners from broadcast and banners', async ({ page }, testInfo) => {
            await shoot(page, 5, ['Broadcast', 'Banners'], testInfo);
        });
    });

    // #298: lighting. The card path (what the share card ships) with an ash
    // court, the brightest wood, checks glare; a rafters render with a plain
    // floor checks the theater pool covers the court and not the seats.
    test.describe('3D lighting', () => {
        const LIGHTINGS = [
            { name: 'broadcast-white', lighting: null },
            { name: 'theater-white', lighting: { preset: 'theater', tint: '#ffffff' } },
            { name: 'theater-purple', lighting: { preset: 'theater', tint: '#a855f7' } },
        ];

        test.describe.configure({ timeout: 180000 });
        test.skip(({ isMobile }) => isMobile, 'Lighting is measured on the desktop card renderer');

        test('both presets light the court without glare', async ({ page }, testInfo) => {
            await stubNetwork(page);
            await page.goto('/t/visual-team');
            const results = await page.evaluate(
                async ({ team, lightings }) => {
                    const { renderTeamPhoto } = await import('/src/components/scene3d/teamPhoto.ts');
                    const { scenePeople } = await import('/src/components/scene3d/people.ts');
                    const { newCourt } = await import('/src/utils/court.ts');
                    const starters = team.roster
                        .filter((entry) => entry.slot >= 1 && entry.slot <= 5)
                        .sort((a, b) => a.slot - b.slot);
                    const people = scenePeople(starters as never, { coach: team.coach, gm: team.gm } as never);
                    const out: { name: string; png: string; clipped: number; floor: number; bowl: number }[] = [];
                    for (const { name, lighting } of lightings) {
                        const png = await renderTeamPhoto({
                            court: { ...newCourt('HARBOR'), centerLogo: 'none', wood: 'ash' },
                            capacity: 18000,
                            venue: lighting ? { version: 1, lighting } : null,
                            people,
                            teamName: team.title,
                        } as never);
                        const image = new Image();
                        image.src = png;
                        await image.decode();
                        const canvas = document.createElement('canvas');
                        canvas.width = 1200;
                        canvas.height = 630;
                        const context = canvas.getContext('2d')!;
                        context.drawImage(image, 0, 0);
                        const band = (y: number, h: number) => context.getImageData(0, y, 1200, h).data;
                        const luma = (d: Uint8ClampedArray, i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
                        const floor = band(450, 180);
                        let clipped = 0;
                        let floorSum = 0;
                        for (let i = 0; i < floor.length; i += 4) {
                            if (floor[i] >= 250 && floor[i + 1] >= 250 && floor[i + 2] >= 250) clipped++;
                            floorSum += luma(floor, i);
                        }
                        const bowl = band(0, 60);
                        let bowlSum = 0;
                        for (let i = 0; i < bowl.length; i += 4) bowlSum += luma(bowl, i);
                        const pixels = floor.length / 4;
                        out.push({
                            name,
                            png,
                            clipped: clipped / pixels,
                            floor: floorSum / pixels,
                            bowl: bowlSum / (bowl.length / 4),
                        });
                    }
                    return out;
                },
                { team: publicTeamFixture.data, lightings: LIGHTINGS },
            );
            for (const { name, png } of results) {
                await testInfo.attach(`card-${name}`, {
                    body: Buffer.from(png.split(',')[1], 'base64'),
                    contentType: 'image/png',
                });
            }
            const metrics = results.map(({ name, clipped, floor, bowl }) => ({ name, clipped, floor, bowl }));
            console.log('LIGHTING CARD', JSON.stringify(metrics));
            const [lit, ...dark] = metrics;
            for (const { clipped, floor } of metrics) {
                expect(clipped).toBeLessThanOrEqual(0.04);
                expect(floor).toBeLessThanOrEqual(215);
            }
            for (const theater of dark) {
                expect(theater.bowl).toBeLessThanOrEqual(0.5 * lit.bowl);
                expect(Math.abs(theater.floor - lit.floor)).toBeLessThanOrEqual(25);
            }
        });

        test('theater lights the whole court and not the seats', async ({ page }) => {
            await stubNetwork(page);
            await page.goto('/t/visual-team');
            const result = await page.evaluate(async () => {
                // three's own module URL, so these objects share the app's instance.
                const source = await (await fetch('/src/three/arena/lighting.ts')).text();
                const THREE = await import(source.match(/from\s+"([^"]*deps\/three\.js[^"]*)"/)![1]);
                const { getSharedRenderer, disposeObject } = await import('/src/three/renderer/shared.ts');
                const { renderToImageData } = await import('/src/three/renderer/offscreen.ts');
                const { buildArena, createStage } = await import('/src/three/scene/stage.ts');
                const { framePreset } = await import('/src/three/scene/cameraPresets.ts');
                const { COURT_DEPTH_M } = await import('/src/three/arena/court.ts');
                const W = 1200;
                const H = 630;
                const render = (lighting: { preset: 'broadcast' | 'theater'; tint: string }) => {
                    const renderer = getSharedRenderer();
                    const scene = createStage(lighting);
                    scene.add(buildArena(null, 18000, renderer, { version: 1, lighting }));
                    const { position, target, fov } = framePreset('rafters', W / H);
                    const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 200);
                    camera.position.set(...position);
                    camera.lookAt(...target);
                    camera.updateMatrixWorld();
                    const image = renderToImageData(renderer, scene, camera, W, H);
                    const sample = (point: [number, number, number]) => {
                        const v = new THREE.Vector3(...point).project(camera);
                        const px = Math.round(((v.x + 1) / 2) * W);
                        const py = Math.round(((1 - v.y) / 2) * H);
                        let sum = 0;
                        let n = 0;
                        for (let y = py - 4; y <= py + 4; y++) {
                            for (let x = px - 4; x <= px + 4; x++) {
                                const i = (y * W + x) * 4;
                                sum += 0.2126 * image.data[i] + 0.7152 * image.data[i + 1] + 0.0722 * image.data[i + 2];
                                n++;
                            }
                        }
                        return sum / n;
                    };
                    const out = {
                        left: sample([-14.5, 0, 0]),
                        right: sample([14.5, 0, 0]),
                        middle: sample([0, 0, 3]),
                        front: sample([0, 0.85, -(COURT_DEPTH_M / 2 + 5.2)]),
                    };
                    disposeObject(scene);
                    return out;
                };
                return {
                    broadcast: render({ preset: 'broadcast', tint: '#ffffff' }),
                    theater: render({ preset: 'theater', tint: '#ffffff' }),
                };
            });
            console.log('LIGHTING POOL', JSON.stringify(result));
            const { broadcast, theater } = result;
            const middle = theater.middle / broadcast.middle;
            const ends = Math.min(theater.left / broadcast.left, theater.right / broadcast.right);
            expect(ends).toBeGreaterThanOrEqual(0.75 * middle);
            expect(theater.front).toBeLessThanOrEqual(0.8 * broadcast.front);
        });

        test('review shots for every lighting', async ({ page }, testInfo) => {
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await stubNetwork(page);
            for (const { name, lighting } of LIGHTINGS) {
                await page.unroute('**/api/teams/public/visual-team');
                await withCustomPlayers(page, {}, {}, {
                    name: 'Harbor Pavilion',
                    isCustom: true,
                    arenaUUID: 'a1',
                    capacity: 18000,
                    venue: lighting ? { version: 1, lighting } : null,
                });
                await page.goto('/t/visual-team?view=3d');
                await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
                await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
                await settleDraws(page);
                for (const preset of ['Team photo', 'Broadcast']) {
                    // The scene opens on Team photo, so only Broadcast is a new frame.
                    const before = await renders(page);
                    await page.getByRole('button', { name: preset, exact: true }).click();
                    if (preset === 'Broadcast') {
                        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThan(before);
                    }
                    await page.waitForTimeout(500);
                    await page.locator('[role="img"][data-render-count]').screenshot({
                        path: testInfo.outputPath(`lighting-${name}-${preset.replace(' ', '-').toLowerCase()}.png`),
                        style: 'header { visibility: hidden; }',
                    });
                }
            }
        });
    });

    // #289: the share card's 3D team photo is drawn into an sRGB render target.
    // A plain one would read back linear, too dark: mid grey comes out near 55.
    test('offscreen render target writes sRGB', async ({ page }) => {
        test.setTimeout(120000);
        await stubNetwork(page);
        await page.goto('/t/visual-team');
        const pixel = await page.evaluate(async () => {
            const { getSharedRenderer } = await import('/src/three/renderer/shared.ts');
            const { renderToImageData, solidColourProbe } = await import('/src/three/renderer/offscreen.ts');
            const { scene, camera } = solidColourProbe('#808080');
            const image = renderToImageData(getSharedRenderer(), scene, camera, 64, 64);
            const i = (32 * 64 + 32) * 4;
            return Array.from(image.data.slice(i, i + 3));
        });
        for (const channel of pixel) expect(Math.abs(channel - 128)).toBeLessThanOrEqual(3);
    });

    test('3D share card renders under 2 MB', async ({ page }, testInfo) => {
        test.setTimeout(120000);
        await stubNetwork(page);
        // The builder merges the card's messages, so the card has to be drawn
        // there; on another page it would show raw keys.
        await page.goto('/teambuilder');
        await expect(page.getByTestId('real-team-button')).toBeVisible();
        const result = await page.evaluate(async (team) => {
            const { renderTeamCard } = await import('/src/composables/teamCard.ts');
            const { toShareCardProps } = await import('/src/composables/useShareCard.ts');
            const { scenePeople } = await import('/src/components/scene3d/people.ts');
            const starters = team.roster.filter((entry) => entry.slot >= 1 && entry.slot <= 5).sort((a, b) => a.slot - b.slot);
            const card = toShareCardProps({
                title: team.title,
                city: team.city,
                country: team.country,
                logoUrl: team.logoUrl,
                jerseyUrl: team.jerseyUrl,
                username: team.username,
                roster: team.roster,
                arena: team.arena,
            } as never);
            const photo = {
                court: null,
                capacity: null,
                people: scenePeople(starters as never, { coach: team.coach, gm: team.gm } as never),
                jerseyUrl: team.jerseyUrl || undefined,
                teamName: team.title,
            };
            const { png, rendered } = await renderTeamCard('3d', card, photo, { timeoutMs: 60000 });
            if (!png) return { rendered, png: null, mean: 0, spread: 0 };
            // The photo band: under the header, above the name strip.
            const image = new Image();
            image.src = `data:image/png;base64,${png}`;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = 1200;
            canvas.height = 630;
            const context = canvas.getContext('2d')!;
            context.drawImage(image, 0, 0);
            const { data } = context.getImageData(0, 220, 1200, 180);
            const lumas: number[] = [];
            for (let i = 0; i < data.length; i += 4) lumas.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
            const mean = lumas.reduce((a, b) => a + b, 0) / lumas.length;
            const spread = Math.sqrt(lumas.reduce((a, b) => a + (b - mean) ** 2, 0) / lumas.length);
            return { rendered, png, mean, spread };
        }, publicTeamFixture.data);

        expect(result.rendered).toBe('3d');
        const bytes = Buffer.from(result.png!, 'base64');
        await testInfo.attach('3d-share-card', { body: bytes, contentType: 'image/png' });
        expect(bytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        expect(bytes.length).toBeLessThan(2 * 1024 * 1024);
        // Not near-black: the background alone is luma ~12.
        expect(result.mean).toBeGreaterThan(20);
        // Something was drawn, not a flat fill.
        expect(result.spread).toBeGreaterThan(10);
    });

    test('toggling five times keeps one canvas and steady memory', async ({ page }) => {
        // Seven characters are rebuilt on each open, under software WebGL here.
        test.setTimeout(120000);
        await stubNetwork(page);
        // The arena lands after the court is rasterised, a beat after the first
        // frame, so wait for its geometry before comparing.
        const arenaReady = async () => {
            await expect.poll(async () => (await memory(page))?.geometries ?? 0, { timeout: 15000 }).toBeGreaterThan(0);
            // People arrive after the arena; all seven chips mean all are placed.
            await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        };
        await page.goto('/t/visual-team?view=3d');
        await arenaReady();
        const first = await memory(page);
        for (let i = 0; i < 5; i++) {
            await page.getByTestId('view-3d-button').click();
            await expect(page.getByTestId('scene3d-section')).toHaveCount(0);
            await page.getByTestId('view-3d-button').click();
            await arenaReady();
        }
        await expect.poll(() => memory(page)).toEqual(first);
        expect(first?.canvases).toBe(1);
    });

    test('the wheel and vertical swipes over the scene scroll the page', async ({ page }) => {
        await stubNetwork(page);
        await page.goto('/t/visual-team?view=3d');
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        const canvas = page.locator('[role="img"] canvas');
        await expect(canvas).toHaveCSS('touch-action', 'pan-y');
        const box = (await canvas.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, 300);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    });

    test('context loss shows paused and recovers', async ({ page }) => {
        await stubNetwork(page);
        await page.goto('/t/visual-team?view=3d');
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        // A lost context returns null from getExtension, so the extension is
        // kept from before the loss.
        type Probe = { __loseContext?: WEBGL_lose_context | null };
        const lose = (method: 'loseContext' | 'restoreContext') =>
            page.evaluate((m) => {
                const probe = window as unknown as Probe;
                if (!probe.__loseContext) {
                    const canvas = document.querySelector('[role="img"] canvas') as HTMLCanvasElement;
                    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
                    probe.__loseContext = gl?.getExtension('WEBGL_lose_context');
                }
                probe.__loseContext?.[m]();
            }, method);
        await lose('loseContext');
        await expect(page.getByText('3D view paused')).toBeVisible();
        const before = await renders(page);
        await lose('restoreContext');
        await expect(page.getByText('3D view paused')).toHaveCount(0);
        // A restored context recompiles every shader, slow under software WebGL.
        await expect.poll(() => renders(page), { timeout: 20000 }).toBeGreaterThan(before);
    });

    // #300: a context lost while 3D was closed is still noticed on the next open.
    test('opening 3D while the context is lost shows paused', async ({ page }) => {
        await stubNetwork(page);
        await page.goto('/t/visual-team?view=3d');
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        type Probe = { __loseContext?: WEBGL_lose_context | null };
        await page.evaluate(() => {
            const canvas = document.querySelector('[role="img"] canvas') as HTMLCanvasElement;
            const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
            (window as unknown as Probe).__loseContext = gl?.getExtension('WEBGL_lose_context');
        });
        await page.getByRole('button', { name: 'Hide 3D' }).click();
        await page.evaluate(() => (window as unknown as Probe).__loseContext?.loseContext());
        await page.getByRole('button', { name: 'View in 3D' }).click();
        await expect(page.getByText('3D view paused')).toBeVisible();
        const before = await renders(page);
        await page.evaluate(() => (window as unknown as Probe).__loseContext?.restoreContext());
        await expect(page.getByText('3D view paused')).toHaveCount(0);
        await expect.poll(() => renders(page), { timeout: 20000 }).toBeGreaterThan(before);
    });

    // #300: the page doesn't jump when the 3D chunk lands, on desktop and on a
    // phone (where the camera row wraps), with and without a Banners button.
    // At 440 px four buttons fit one row and five don't, so Banners counts.
    for (const [width, height] of [
        [1440, 900],
        [440, 900],
        [390, 844],
    ]) {
        for (const banners of [false, true]) {
            test(`the loading placeholder holds the scene's height at ${width} px${banners ? ', with banners' : ''}`, async ({
                page,
            }) => {
                await page.setViewportSize({ width, height });
                await stubNetwork(page);
                if (banners) {
                    await withCustomPlayers(page, {}, {}, {
                        name: 'Harbor Pavilion',
                        isCustom: true,
                        arenaUUID: 'a1',
                        capacity: 18000,
                        venue: { version: 1, banners: [{ kind: 'title', title: '1998', subtitle: 'NBA CHAMPIONS', color: '#1d2a44' }] },
                    });
                }
                // Hold the scene component back, so the placeholder is measured.
                await page.route('**/src/components/scene3d/TeamScene3D.vue*', async (route) => {
                    await new Promise((resolve) => setTimeout(resolve, 1500));
                    await route.continue();
                });
                await page.goto('/t/visual-team?view=3d');
                const section = page.getByTestId('scene3d-section');
                await expect(page.getByTestId('scene3d-loading')).toBeVisible();
                const loading = (await section.boundingBox())!.height;
                await expect.poll(() => renders(page), { timeout: 20000 }).toBeGreaterThanOrEqual(1);
                if (banners) await expect(page.getByRole('button', { name: 'Banners', exact: true })).toBeVisible();
                const loaded = (await section.boundingBox())!.height;
                expect(Math.abs(loaded - loading), `${loading} -> ${loaded}`).toBeLessThanOrEqual(1);
            });
        }
    }

    // "View in 3D" from the builder (#288): a sheet over the builder, for the
    // team as it is being edited.
    const sheet = (page: Page) => page.getByRole('dialog', { name: /in 3D/ });
    const openBuilder = async (page: Page) => {
        await stubNetwork(page);
        // The fixture was made for the public page, which needs only fullName;
        // the builder's cards also read first_name and last_name, as every
        // real player has. Registered after stubNetwork, so it wins.
        await page.route('**/api/teams/public/visual-team', (route) =>
            route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    ...publicTeamFixture,
                    data: {
                        ...publicTeamFixture.data,
                        roster: publicTeamFixture.data.roster.map((entry) => {
                            const [first, ...rest] = entry.player.fullName.split(' ');
                            return { ...entry, player: { ...entry.player, first_name: first, last_name: rest.join(' ') } };
                        }),
                    },
                }),
            }),
        );
        await page.goto('/teambuilder?remix=visual-team');
        await settle(page);
    };

    test('builder: opens over the builder and closes back to the button', async ({ page }) => {
        await openBuilder(page);
        const button = page.getByTestId('view-3d-button');
        await button.scrollIntoViewIfNeeded();
        const scrollY = await page.evaluate(() => window.scrollY);
        const url = page.url();
        await button.click();
        await expect(sheet(page)).toBeVisible();
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        await page.keyboard.press('Escape');
        await expect(sheet(page)).toHaveCount(0);
        await expect(page.locator('[role="img"] canvas')).toHaveCount(0);
        await expect(button).toBeFocused();
        expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
        expect(page.url()).toBe(url);
    });

    test('builder: reflects an unsaved roster change', async ({ page }) => {
        await openBuilder(page);
        await page.locator('.player-card-wrapper').first().locator('button.text-destructive-strong').click();
        await page.getByTestId('view-3d-button').click();
        await expect(page.getByTestId('name-chip')).toHaveCount(6, { timeout: 20000 });
    });

    test('builder: usable at 390px', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openBuilder(page);
        const header = page.locator('.section-header').first();
        expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await page.getByTestId('view-3d-button').click();
        const dialog = sheet(page);
        await expect(dialog).toBeVisible();
        expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(390);
        expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        for (const name of ['Team photo', 'Courtside', 'Broadcast', 'Rafters']) {
            await expect(dialog.getByRole('button', { name })).toBeVisible();
        }
        const before = await renders(page);
        await dialog.getByRole('button', { name: 'Broadcast' }).click();
        await expect.poll(() => renders(page)).toBeGreaterThan(before);
    });

    // #304: back-row names used to sit on front-row ones, on a phone (surnames)
    // and on a near-square tablet (full names).
    for (const size of [
        { width: 390, height: 844 },
        { width: 834, height: 1112 },
    ]) {
        test(`builder: no name chip covers another at ${size.width}x${size.height}`, async ({ page }) => {
            await page.setViewportSize(size);
            await openBuilder(page);
            await page.getByTestId('view-3d-button').click();
            await expect(sheet(page)).toBeVisible();
            const chips = page.getByTestId('name-chip');
            await expect(chips).toHaveCount(7, { timeout: 20000 });
            // The chips settle a frame after their sizes are measured.
            await expect
                .poll(async () => {
                    const boxes = (await Promise.all((await chips.all()).map((chip) => chip.boundingBox()))).filter((box) => box !== null);
                    const SLACK = 1;
                    const clashes: string[] = [];
                    boxes.forEach((a, i) =>
                        boxes.slice(i + 1).forEach((b, j) => {
                            const apart =
                                a.x + a.width - SLACK <= b.x ||
                                b.x + b.width - SLACK <= a.x ||
                                a.y + a.height - SLACK <= b.y ||
                                b.y + b.height - SLACK <= a.y;
                            if (!apart) clashes.push(`${i}/${i + j + 1}`);
                        }),
                    );
                    return clashes;
                })
                .toEqual([]);
            await page
                .locator('[role="img"][data-render-count]')
                .locator('..')
                .screenshot({ path: test.info().outputPath(`chips-${size.width}x${size.height}.png`) });
        });
    }
});


// #292: a female custom player in the team scene. Named to run with -g "3D team scene".
test.describe('3D team scene, female look', () => {
    const renders = (page: Page) =>
        page.locator('[role="img"][data-render-count]').evaluate((el) => Number(el.getAttribute('data-render-count')));

    test("renders a female custom player's look", async ({ page }) => {
        test.setTimeout(90000);
        const problems: string[] = [];
        page.on('console', (message) => {
            if (message.type() === 'error' || (message.type() === 'warning' && /hair/i.test(message.text()))) {
                problems.push(message.text());
            }
        });
        page.on('pageerror', (error) => problems.push(error.message));
        await stubNetwork(page);
        await page.route('**/api/teams/public/visual-team', (route) =>
            route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    ...publicTeamFixture,
                    data: {
                        ...publicTeamFixture.data,
                        roster: publicTeamFixture.data.roster.map((entry) =>
                            entry.slot === 1
                                ? {
                                      ...entry,
                                      player: {
                                          fullName: 'Nova Reyes',
                                          isCustom: true,
                                          playerUUID: 'p1',
                                          position: 'PG',
                                          heightFeet: 6,
                                          heightInches: 0,
                                          weightPounds: 170,
                                          appearance: {
                                              version: 1,
                                              frame: 'f',
                                              skin: '#b6825c',
                                              hair: { style: 'long', color: '#3b2a1e' },
                                              facialHair: { style: 'none', color: '#3b2a1e' },
                                              build: { girth: 0, shoulders: 0, wingspan: 0.3 },
                                              accessories: [],
                                              pose: 'handsOnHips',
                                          },
                                      },
                                  }
                                : entry,
                        ),
                    },
                }),
            }),
        );
        // The files themselves, not the dev server's `?url` module imports.
        const file = (pattern: RegExp) => (request: { url: () => string }) => {
            const url = new URL(request.url());
            return !url.search && pattern.test(url.pathname);
        };
        const female = page.waitForRequest(file(/athletic-female[^/]*\.glb$/));
        const long = page.waitForRequest(file(/\/hair\/long[^/]*\.glb$/));
        await page.goto('/t/visual-team?view=3d');
        await female;
        await long;
        await expect(page.getByTestId('name-chip')).toHaveCount(7, { timeout: 20000 });
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
        await page.locator('[role="img"][data-render-count]').screenshot({ path: test.info().outputPath('female-look.png') });
        expect(problems).toEqual([]);
    });
});

// #292: the custom player creator. WebGL output differs by GPU, so the canvas
// is masked in screenshots and the checks are about behaviour.
test.describe('player creator', () => {
    const preview = (page: Page) => page.locator('[role="img"][data-render-count]');
    const renders = (page: Page) => preview(page).evaluate((el) => Number(el.getAttribute('data-render-count')));
    const openCreator = async (page: Page) => {
        await page.getByRole('button', { name: /add player/i }).first().click();
        await page.getByRole('button', { name: 'Create Custom Player' }).click();
        await expect.poll(() => renders(page), { timeout: 30000 }).toBeGreaterThanOrEqual(1);
    };
    const openTab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click();
    const choose = (page: Page, name: string) => page.getByRole('dialog').last().getByRole('button', { name, exact: true }).click();
    // Which body and hair files a request is for, e.g. "athletic-male", "hair/long".
    const glbName = (url: string): string | null => {
        const path = new URL(url).pathname;
        const hair = path.match(/\/hair\/([^/]+?)(-[\w-]+)?\.glb$/);
        if (hair) return `hair/${hair[1]}`;
        const body = path.match(/(athletic-(?:male|female))[^/]*\.glb$/);
        return body ? body[1] : null;
    };

    test.beforeEach(async ({ page }) => {
        test.setTimeout(90000);
        await stubNetwork(page);
    });

    test('loads only the body and hair in use', async ({ page }) => {
        const fetched = new Set<string>();
        page.on('request', (request) => {
            // The files themselves, not the dev server's `?url` module imports.
            if (new URL(request.url()).search) return;
            const name = glbName(request.url());
            if (name) fetched.add(name);
        });
        await page.goto('/teambuilder');
        await settle(page);
        await openCreator(page);
        // The first frame can be the empty stage, before the person lands.
        await expect.poll(() => [...fetched].sort()).toEqual(['athletic-male', 'hair/buzzed']);

        await openTab(page, 'Body');
        await choose(page, 'Athletic F');
        await expect.poll(() => [...fetched].sort()).toEqual(['athletic-female', 'athletic-male', 'hair/buzzed', 'hair/buzzedFemale']);

        await openTab(page, 'Hair');
        await choose(page, 'Long');
        await expect.poll(() => fetched.has('hair/long')).toBe(true);
        for (const never of ['hair/parted', 'hair/buns', 'hair/beard']) expect(fetched.has(never)).toBe(false);
    });

    test('works from the keyboard', async ({ page }) => {
        await page.goto('/teambuilder');
        await settle(page);
        await openCreator(page);

        await page.getByRole('tab', { name: 'Profile', exact: true }).focus();
        // Arrows walk the tabs; Home goes back (the vendored TabsList doesn't wrap).
        for (const [key, name] of [
            ['ArrowRight', 'Body'],
            ['ArrowRight', 'Face'],
            ['ArrowRight', 'Hair'],
            ['ArrowRight', 'Gear'],
            ['ArrowRight', 'Pose'],
            ['Home', 'Profile'],
            ['ArrowRight', 'Body'],
        ]) {
            await page.keyboard.press(key);
            await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
        }

        const girth = page.getByRole('slider', { name: 'Girth' });
        let presses = 0;
        while (!(await girth.evaluate((el) => el === document.activeElement))) {
            expect(++presses, 'Girth is reachable by Tab').toBeLessThanOrEqual(25);
            await page.keyboard.press('Tab');
        }
        const before = await renders(page);
        for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
        await expect(girth).toHaveAttribute('aria-valuenow', '0.3');
        await expect(page.getByText('+0.3')).toBeVisible();
        await expect.poll(() => renders(page)).toBeGreaterThan(before);

        const rotated = await renders(page);
        await page.getByRole('button', { name: 'Rotate right' }).focus();
        await page.keyboard.press('Enter');
        await expect.poll(() => renders(page)).toBeGreaterThan(rotated);

        await page.keyboard.press('Escape');
        await expect(page.getByRole('heading', { name: 'Create player' })).toHaveCount(0);
    });

    test('saves the look it shows', async ({ page }) => {
        let body: { appearance?: Record<string, unknown> } | null = null;
        await page.route('**/api/custom-entities/player/create', async (route) => {
            body = route.request().postDataJSON();
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ success: true, data: { playerUUID: 'p1', ...body } }),
            });
        });
        await page.goto('/teambuilder');
        await settle(page);
        await openCreator(page);

        await page.locator('#creator-name').fill('Nova Reyes');
        await openTab(page, 'Body');
        await choose(page, 'Athletic F');
        await openTab(page, 'Hair');
        await choose(page, 'Long');
        await page.getByLabel('Hair colour hex').fill('#aa5500');
        await openTab(page, 'Pose');
        await choose(page, 'Celebrate');
        await page.getByRole('button', { name: 'Create player' }).click();

        await expect.poll(() => body).not.toBeNull();
        expect(body!.appearance).toMatchObject({ frame: 'f', hair: { style: 'long', color: '#aa5500' }, pose: 'celebrate' });
    });

    test('wears the gear it shows', async ({ page }, testInfo) => {
        let body: { appearance?: Record<string, unknown> } | null = null;
        await page.route('**/api/custom-entities/player/create', async (route) => {
            body = route.request().postDataJSON();
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ success: true, data: { playerUUID: 'p1', ...body } }),
            });
        });
        await page.goto('/teambuilder');
        await settle(page);
        await openCreator(page);
        await page.locator('#creator-name').fill('Nova Reyes');
        await openTab(page, 'Gear');
        for (const name of ['Headband', 'Arm sleeve', 'Goggles', 'Glasses']) {
            const before = await renders(page);
            await choose(page, name);
            await expect.poll(() => renders(page)).toBeGreaterThan(before);
        }
        await expect(page.getByRole('button', { name: 'Goggles', exact: true })).toHaveAttribute('aria-pressed', 'false');
        await page.getByRole('radiogroup', { name: 'Headband colour' }).getByRole('radio', { name: 'Red' }).click();
        await page.getByRole('dialog').last().screenshot({ path: testInfo.outputPath('creator-gear-desktop.png') });
        await page.getByRole('button', { name: 'Create player' }).click();

        await expect.poll(() => body).not.toBeNull();
        expect(body!.appearance!.accessories).toEqual([
            { id: 'headband', color: '#c8102e' },
            { id: 'armSleeve', color: '#1c1c1c' },
            { id: 'glasses', color: '#1c1c1c' },
        ]);
    });

    test('wears gear from the keyboard', async ({ page }) => {
        await page.goto('/teambuilder');
        await settle(page);
        await openCreator(page);
        await page.getByRole('tab', { name: 'Profile', exact: true }).focus();
        for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
        await expect(page.getByRole('tab', { name: 'Gear', exact: true })).toHaveAttribute('aria-selected', 'true');

        const inAccessories = () =>
            page.evaluate(() => document.activeElement?.closest('[aria-labelledby="creator-accessories-label"]') != null);
        let presses = 0;
        while (!(await inAccessories())) {
            expect(++presses, 'the accessories are reachable by Tab').toBeLessThanOrEqual(10);
            await page.keyboard.press('Tab');
        }
        const headband = page.getByRole('button', { name: 'Headband', exact: true });
        presses = 0;
        while (!(await headband.evaluate((el) => el === document.activeElement))) {
            expect(++presses, 'arrows reach Headband').toBeLessThanOrEqual(4);
            await page.keyboard.press('ArrowRight');
        }
        let before = await renders(page);
        await page.keyboard.press('Space');
        await expect(headband).toHaveAttribute('aria-pressed', 'true');
        const colours = page.getByRole('radiogroup', { name: 'Headband colour' });
        await expect(colours).toBeVisible();
        await expect.poll(() => renders(page)).toBeGreaterThan(before);

        presses = 0;
        while (!(await page.evaluate(() => document.activeElement?.getAttribute('role') === 'radio'))) {
            expect(++presses, 'the colour swatches are reachable by Tab').toBeLessThanOrEqual(10);
            await page.keyboard.press('Tab');
        }
        const checked = () => colours.locator('[aria-checked="true"]').getAttribute('aria-label');
        const was = await checked();
        before = await renders(page);
        await page.keyboard.press('ArrowRight');
        await expect.poll(checked).not.toBe(was);
        await expect.poll(() => renders(page)).toBeGreaterThan(before);
    });

    test('desktop layout puts the preview beside the controls', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop', 'the side-by-side layout needs the desktop width');
        for (const scheme of ['dark', 'light'] as const) {
            await page.emulateMedia({ colorScheme: scheme });
            await page.goto('/teambuilder');
            await settle(page);
            await openCreator(page);
            const canvas = await preview(page).boundingBox();
            const tabs = await page.getByRole('tablist').boundingBox();
            expect(tabs!.x).toBeGreaterThanOrEqual(canvas!.x + canvas!.width);
            await expect(page.getByRole('dialog').last()).toHaveScreenshot(scheme === 'dark' ? 'creator-desktop.png' : 'light-creator-desktop.png', {
                mask: [page.locator('canvas')],
            });
            await page.screenshot({ path: testInfo.outputPath(`creator-desktop-${scheme}.png`) });
        }
    });

    test.describe('at 390 px', () => {
        test.use({ viewport: { width: 390, height: 844 } });

        for (const scheme of ['dark', 'light'] as const) {
            test(`fits and keeps focus in view, ${scheme}`, async ({ page }, testInfo) => {
                await page.emulateMedia({ colorScheme: scheme });
                await page.goto('/teambuilder');
                await settle(page);
                await openCreator(page);

                expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
                for (const name of ['Profile', 'Body', 'Face', 'Hair', 'Gear', 'Pose']) {
                    await expect(page.getByRole('tab', { name, exact: true })).toBeInViewport();
                }
                await expect(page.getByRole('button', { name: 'Create player' })).toBeInViewport();

                await expect(page.getByRole('dialog').last()).toHaveScreenshot(scheme === 'dark' ? 'creator-390.png' : 'light-creator-390.png', {
                    mask: [page.locator('canvas')],
                });
                await page.screenshot({ path: testInfo.outputPath(`creator-390-${scheme}.png`) });

                // Shift+Tab back up the Body tab: nothing focused hides under
                // the pinned preview and tab list.
                await openTab(page, 'Body');
                await page.getByTestId('creator-scroller').evaluate((el) => el.scrollTo(0, el.scrollHeight));
                await page.getByLabel('Skin hex').focus();
                const tablist = page.getByRole('tablist');
                for (let i = 0; i < 6; i++) {
                    await page.keyboard.press('Shift+Tab');
                    const top = await page.evaluate(() => (document.activeElement as HTMLElement).getBoundingClientRect().top);
                    const list = (await tablist.boundingBox())!;
                    expect(top, `focus ${i + 1} sits below the tab list`).toBeGreaterThanOrEqual(list.y + list.height - 1);
                }
            });
        }

        test('fits the Gear tab, dark', async ({ page }, testInfo) => {
            await page.goto('/teambuilder');
            await settle(page);
            await openCreator(page);
            await openTab(page, 'Gear');
            for (const name of ['Headband', 'Arm sleeve', 'Glasses']) await choose(page, name);
            await expect(page.getByRole('radiogroup', { name: 'Glasses colour' })).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
            await expect(page.getByRole('button', { name: 'Create player' })).toBeInViewport();
            await expect(page.getByRole('dialog').last()).toHaveScreenshot('creator-gear-390.png', { mask: [page.locator('canvas')] });
            await page.screenshot({ path: testInfo.outputPath('creator-gear-390.png') });
        });
    });
});

// #294: the creator in staff mode, for custom coaches and GMs. As above, the
// canvas is masked and the checks are about layout and behaviour.
test.describe('staff creator', () => {
    const preview = (page: Page) => page.locator('[role="img"][data-render-count]');
    const renders = (page: Page) => preview(page).evaluate((el) => Number(el.getAttribute('data-render-count')));
    const openCreator = async (page: Page, kind: 'coach' | 'GM') => {
        await page.getByRole('button', { name: kind === 'coach' ? 'Add coach' : 'Add GM', exact: true }).click();
        await page.getByRole('button', { name: kind === 'coach' ? 'Create Custom Coach' : 'Create Custom GM' }).click();
        await expect.poll(() => renders(page), { timeout: 30000 }).toBeGreaterThanOrEqual(1);
    };
    const openTab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click();
    test.beforeEach(() => {
        test.setTimeout(90000);
    });
    const choose = (page: Page, name: string) => page.getByRole('dialog').last().getByRole('button', { name, exact: true }).click();

    test('dresses the preview from the Outfit and Body tabs', async ({ page }, testInfo) => {
        test.setTimeout(90000);
        const problems: string[] = [];
        page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
        page.on('pageerror', (error) => problems.push(error.message));
        await stubNetwork(page);
        await page.goto('/teambuilder');
        await settle(page);
        await openCreator(page, 'coach');
        for (const outfit of ['Polo', 'Tracksuit', 'Suit']) {
            await openTab(page, 'Outfit');
            const before = await renders(page);
            await choose(page, outfit);
            await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThan(before);
            await preview(page).screenshot({ path: testInfo.outputPath(`staff-${outfit.toLowerCase()}.png`) });
        }
        await openTab(page, 'Body');
        await choose(page, 'Veteran');
        await openTab(page, 'Outfit');
        await choose(page, 'Glasses');
        await expect(page.getByRole('radiogroup', { name: 'Glasses colour' })).toBeVisible();
        await expect.poll(() => renders(page), { timeout: 15000 }).toBeGreaterThan(1);
        await preview(page).screenshot({ path: testInfo.outputPath('staff-veteran-glasses.png') });
        expect(problems).toEqual([]);
    });

    test.describe('at 390 px', () => {
        test.use({ viewport: { width: 390, height: 844 } });

        for (const scheme of ['dark', 'light'] as const) {
            test(`fits the coach creator, ${scheme}`, async ({ page }, testInfo) => {
                await page.emulateMedia({ colorScheme: scheme });
                await stubNetwork(page);
                await page.goto('/teambuilder');
                await settle(page);
                await openCreator(page, 'coach');

                expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
                for (const name of ['Profile', 'Body', 'Face', 'Hair', 'Outfit', 'Pose']) {
                    await expect(page.getByRole('tab', { name, exact: true })).toBeInViewport();
                }
                await expect(page.getByRole('button', { name: 'Create coach' })).toBeInViewport();
                await expect(page.getByRole('dialog').last()).toHaveScreenshot(
                    scheme === 'dark' ? 'staff-creator-390.png' : 'light-staff-creator-390.png',
                    { mask: [page.locator('canvas')] },
                );
                await page.screenshot({ path: testInfo.outputPath(`staff-creator-390-${scheme}.png`) });

                await openTab(page, 'Outfit');
                await choose(page, 'Glasses');
                await expect(page.getByRole('radiogroup', { name: 'Glasses colour' })).toBeVisible();
                expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
                await page.screenshot({ path: testInfo.outputPath(`staff-outfit-390-${scheme}.png`) });
            });
        }

        test("fits the GM creator's team picker", async ({ page }, testInfo) => {
            await stubNetwork(page);
            await page.goto('/teambuilder');
            await settle(page);
            await openCreator(page, 'GM');
            await page.getByRole('combobox', { name: 'Add a team' }).click();
            await page.getByRole('option', { name: /^BOS/ }).click();
            await expect(page.getByRole('button', { name: 'Remove BOS' })).toBeInViewport();
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
            await expect(page.getByRole('button', { name: 'Create GM' })).toBeInViewport();
            await page.screenshot({ path: testInfo.outputPath('staff-gm-390.png') });
        });
    });
});
