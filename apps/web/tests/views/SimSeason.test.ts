import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';

vi.mock('@/network/api', () => ({ dataApi: { getSimSeason: vi.fn() } }));
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
// A Map stands in for IndexedDB, so these tests don't wait on its events;
// resumeState stays real.
vi.mock('@/utils/seasonStore', async (importActual) => ({
    ...(await importActual<typeof import('@/utils/seasonStore')>()),
    loadSeason: vi.fn(),
    saveSeason: vi.fn(),
}));
// The real runs, spied on, so a test can count them or fail one.
vi.mock('@/sim/playoffRun', async (importActual) => {
    const actual = await importActual<typeof import('@/sim/playoffRun')>();
    return { playPlayoffRun: vi.fn(actual.playPlayoffRun), playLeadersRun: vi.fn(actual.playLeadersRun) };
});
vi.mock('@/components/Sim/seasonCard', () => ({ renderSeasonCard: vi.fn(async () => new Blob(['png'])) }));
vi.mock('@/utils/downloadFile', async (importActual) => ({
    ...(await importActual<typeof import('@/utils/downloadFile')>()),
    downloadBlobAsFile: vi.fn(),
}));

import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { toast } from 'vue-sonner';
import { loadLocale } from '@/i18n';
import { dataApi } from '@/network/api';
import { track } from '@/lib/analytics';
import { loadSeason, saveSeason, type StoredSeason } from '@/utils/seasonStore';
import SimSeason from '@/views/SimSeason.vue';
import SeasonShare from '@/components/Sim/SeasonShare.vue';
import { ENGINE_VERSION } from '@/sim/engine';
import { scheduleSeason } from '@/sim/schedule';
import { DAYS_PER_WEEK, endOfDays, playedStandings, playSeasonGames, seasonLeague, USER_TEAM, withMatchups } from '@/sim/season';
import { playLeadersRun, playPlayoffRun } from '@/sim/playoffRun';
import { playoffFormat, playPlayoffRounds } from '@/sim/playoffs';
import { downloadBlobAsFile } from '@/utils/downloadFile';
import type { SimSeasonProfilesResponse, SimSeasonSide } from '@/sim/types';
import { modernEnv, profile } from '../sim/fixtures';
import { currentSeasonEndYear } from '@/utils/season';

const getSimSeason = vi.mocked(dataApi.getSimSeason);
const load = vi.mocked(loadSeason);
const save = vi.mocked(saveSeason);

const side = (code: string, skill: number): SimSeasonSide => ({
    code,
    name: `Team ${code}`,
    league: 'NBA',
    year: 2016,
    label: '2015-16',
    players: [34, 33, 32, 31, 30, 30, 26, 24].map((mpg, i) => ({
        id: `${code.toLowerCase()}${i}`,
        name: `${code} ${i}`,
        profile: profile(`${code.toLowerCase()}${i}`, mpg, { off: skill, def: 2 - skill }),
    })),
    missing: 0,
});

const TOKENS = ['a01', 'b01', 'c01', 'd01', 'e01'];
const response = (): SimSeasonProfilesResponse => ({
    version: 1,
    env: modernEnv,
    replacement: { ...profile('replacement', 12), season: null },
    players: TOKENS.map((id) => ({ id, name: `Player ${id}`, profile: profile(id, 40) })),
    replaced: { code: 'CHI', name: 'Chicago Bulls', league: 'NBA', year: 2016, label: '2015-16' },
    teams: [side('BOS', 1.05), side('LAL', 1), side('NYK', 0.95), side('SAS', 1.1), side('GSW', 0.9)],
});

// 1955-56: six teams, the top two straight into the semifinals, so the
// six-team league holds the whole format.
const response1956 = (): SimSeasonProfilesResponse => ({
    ...response(),
    replaced: { code: 'CHI', name: 'Chicago Bulls', league: 'NBA', year: 1956, label: '1955-56' },
    teams: response().teams.map((t) => ({ ...t, year: 1956, label: '1955-56' })),
});

const SEED = 11;
const BASE = `/sim/season?season=CHI-2016&sim=${TOKENS.join(',')}`;
const LINK = `${BASE}&seed=${SEED}&games=20&v=1&name=Dream`;
const KEY = `CHI-2016|${TOKENS.join(',')}|${SEED}|20`;
const schedule = scheduleSeason(6, 20, SEED);
const league = seasonLeague(response(), 'Dream');
const playedTo = (to: number) => withMatchups(schedule, 0, playSeasonGames(league, schedule, SEED, 0, to));
const TOTAL_DAYS = schedule[schedule.length - 1].day + 1;
const format1956 = playoffFormat('NBA', 1956)!;
const fullSeason = playedTo(schedule.length);
const ranking = playedStandings(6, fullSeason).map((row) => row.team);
const fullPlayoffs = playPlayoffRounds(league, format1956, ranking, SEED, [], 3);

let store: Map<string, StoredSeason>;
let wrapper: VueWrapper | null = null;
let router: Router;

const mountPage = async (path = LINK) => {
    router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/sim/season', name: 'simSeason', component: SimSeason },
            { path: '/teambuilder', component: { template: '<div />' } },
        ],
    });
    await router.push(path);
    await router.isReady();
    wrapper = mount(SimSeason, {
        global: { plugins: [router], stubs: { PageShell: { template: '<div><slot /></div>' } } },
    });
    await flushPromises();
    return wrapper;
};

const click = async (w: VueWrapper, testId: string) => {
    await w.get(`[data-testid="${testId}"]`).trigger('click');
    await flushPromises();
};

// W and L of every standings row, user's included.
const records = (w: VueWrapper) =>
    w.findAll('[data-testid^="season-standings-"]').map((row) => {
        const cells = row.findAll('td');
        return [Number(cells[2].text()), Number(cells[3].text())];
    });
const winsTotal = (w: VueWrapper) => records(w).reduce((sum, [wins]) => sum + wins, 0);
const standingsText = (w: VueWrapper) => w.findAll('[data-testid^="season-standings-"]').map((r) => r.text());
const summaryText = (w: VueWrapper) => w.get('[data-testid="season-summary"]').text();
const seriesRows = (w: VueWrapper) => w.findAll('[data-testid^="season-series"]');
const simButtonsDisabled = (w: VueWrapper) =>
    ['season-sim-day', 'season-sim-week', 'season-sim-all'].map(
        (id) => w.get(`[data-testid="${id}"]`).attributes('disabled') !== undefined,
    );
const lastSaved = () => save.mock.calls[save.mock.calls.length - 1][0];
const stored = (over: Partial<StoredSeason> = {}): StoredSeason => ({
    key: KEY,
    season: 'CHI-2016',
    tokens: TOKENS,
    name: 'Dream',
    seed: SEED,
    games: 20,
    engineVersion: ENGINE_VERSION,
    scheduleVersion: 1,
    played: playedTo(endOfDays(schedule, 0, 3)),
    updatedAt: 1,
    ...over,
});

const writeText = vi.fn();

beforeEach(() => {
    vi.clearAllMocks();
    store = new Map();
    getSimSeason.mockResolvedValue(response());
    load.mockImplementation(async (key) => store.get(key) ?? null);
    save.mockImplementation(async (record) => {
        store.set(record.key, structuredClone(record));
        return true;
    });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
});

describe('SimSeason', () => {
    it("notes current-season stats when the season plays in its own env", async () => {
        const year = currentSeasonEndYear();
        getSimSeason.mockResolvedValue({
            ...response(),
            env: { ...modernEnv, year },
            replaced: { ...response().replaced, year, label: 'current' },
            teams: response().teams.map((t) => ({ ...t, year, label: 'current' })),
        });
        const w = await mountPage(`/sim/season?season=CHI-${year}&sim=${TOKENS.join(',')}&seed=${SEED}&games=20&v=1`);
        expect(w.text()).toContain('Current-season players play their stats so far');
    });

    it('leaves the current-season note off a finished season', async () => {
        const w = await mountPage();
        expect(w.text()).not.toContain('Current-season players');
    });

    it('writes a seed and version into a link without them, and shows a blank table', async () => {
        const w = await mountPage(`${BASE}&games=20`);
        const query = router.currentRoute.value.query;
        expect(query).toMatchObject({ season: 'CHI-2016', games: '20', v: String(ENGINE_VERSION) });
        expect(query.seed).toMatch(/^\d+$/);
        expect(getSimSeason).toHaveBeenCalledWith('CHI-2016', TOKENS);
        const table = w.findAll('[data-testid^="season-standings-"]');
        expect(table).toHaveLength(6);
        expect(table[0].text()).toContain('—');
        expect(w.text()).not.toContain('NaN');
        expect(w.get('[data-testid="season-status"]').text()).toContain('Day 0 of');
    });

    it("plays one day's games and saves them", async () => {
        const w = await mountPage();
        await click(w, 'season-sim-day');
        const dayOne = endOfDays(schedule, 0, 1);
        expect(winsTotal(w)).toBe(dayOne);
        expect(lastSaved()).toMatchObject({ key: KEY, engineVersion: ENGINE_VERSION, scheduleVersion: 1 });
        expect(lastSaved().played).toEqual(playedTo(dayOne));
        expect(track).toHaveBeenCalledWith('sim_season_simmed', { season: 'CHI-2016', span: 'day', games: dayOne });
    });

    it('plays the season to its end', async () => {
        const w = await mountPage();
        expect(w.find('[data-testid="season-length"]').exists()).toBe(true);
        await click(w, 'season-sim-all');
        expect(records(w).every(([wins, losses]) => wins + losses === 20)).toBe(true);
        expect(vi.mocked(track).mock.calls.filter(([event]) => event === 'sim_season_finished')).toHaveLength(1);
        expect(track).toHaveBeenCalledWith(
            'sim_season_finished',
            expect.objectContaining({ season: 'CHI-2016', teams: 6, games: 20, source: 'link' }),
        );
        for (const id of ['season-sim-day', 'season-sim-week', 'season-sim-all', 'season-sim-round']) {
            expect(w.find(`[data-testid="${id}"]`).exists()).toBe(false);
        }
        expect(w.find('[data-testid="season-length"]').exists()).toBe(false);
        expect(w.get('[data-testid="season-status"]').text()).toContain('Final standings');
        // 2015-16's sixteen-team playoffs don't fit a six-team league: the season ends here.
        expect(w.find('[data-testid="season-playoffs"]').exists()).toBe(false);
        expect(w.get('[data-testid="season-summary-finish"]').text()).toBe('Final standings');
    });

    it('resumes a season where it was left', async () => {
        let w = await mountPage();
        await click(w, 'season-sim-week');
        const week = endOfDays(schedule, 0, DAYS_PER_WEEK);
        const before = standingsText(w);
        const saves = save.mock.calls.length;
        w.unmount();

        w = await mountPage();
        expect(standingsText(w)).toEqual(before);
        expect(save.mock.calls).toHaveLength(saves);
        await click(w, 'season-sim-day');
        expect(lastSaved().played).toEqual(playedTo(endOfDays(schedule, week, 1)));
    });

    it("opens a played game's box score, replayed from its seed", async () => {
        store.set(KEY, stored());
        const w = await mountPage();
        await click(w, 'season-game');
        const [, , , homeScore, awayScore] = stored().played.find(([, h, a]) => h === USER_TEAM || a === USER_TEAM)!;
        const dialog = document.body.querySelector('[data-testid="season-box-score"]')!;
        expect(dialog.textContent).toContain(`${awayScore}-${homeScore}`);
        expect(dialog.textContent).toContain('Player a01');
        expect(document.body.querySelector('[data-testid="season-box-mismatch"]')).toBeNull();
    });

    it("says so when a box score no longer matches the game's stored score", async () => {
        const record = stored();
        const i = record.played.findIndex(([, h, a]) => h === USER_TEAM || a === USER_TEAM);
        record.played[i] = [...record.played[i]];
        record.played[i][3] += 1;
        record.played[i][4] = record.played[i][3] + 5;
        store.set(KEY, record);
        const w = await mountPage();
        await click(w, 'season-game');
        expect(document.body.querySelector('[data-testid="season-box-mismatch"]')).not.toBeNull();
    });

    it('keeps a season from an older engine read-only until it is replayed', async () => {
        const record = stored({ engineVersion: ENGINE_VERSION + 1 });
        store.set(KEY, record);
        const w = await mountPage(LINK.replace('v=1', `v=${ENGINE_VERSION + 1}`));
        expect(w.find('[data-testid="season-stale"]').exists()).toBe(true);
        expect(simButtonsDisabled(w)).toEqual([true, true, true]);
        expect(w.find('button[data-testid="season-game"]').exists()).toBe(false);
        expect(w.findAll('[data-testid="season-game"][aria-disabled="true"]').length).toBeGreaterThan(0);
        expect(winsTotal(w)).toBe(record.played.length);

        await click(w, 'season-replay');
        expect(w.find('[data-testid="season-stale"]').exists()).toBe(false);
        expect(lastSaved()).toMatchObject({ engineVersion: ENGINE_VERSION, scheduleVersion: 1 });
        expect(lastSaved().played).toEqual(playedTo(endOfDays(schedule, 0, 3)));
        expect(router.currentRoute.value.query.v).toBe(String(ENGINE_VERSION));
        expect(simButtonsDisabled(w)).toEqual([false, false, false]);
    });

    it('changes the length before the first game, keeping the seed and the profiles', async () => {
        const w = await mountPage();
        await w.get('[data-testid="season-length"]').findAll('button').find((b) => b.text() === '40')!.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query).toMatchObject({ games: '40', seed: String(SEED) });
        expect(getSimSeason).toHaveBeenCalledTimes(1);
    });

    it('waits for the stored season before offering a length', async () => {
        let finish: (value: StoredSeason | null) => void = () => {};
        load.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
        const w = await mountPage();
        expect(w.find('[data-testid="season-length"]').exists()).toBe(false);
        expect(simButtonsDisabled(w)).toEqual([true, true, true]);
        finish(null);
        await flushPromises();
        expect(w.find('[data-testid="season-length"]').exists()).toBe(true);
    });

    it("explains a season it doesn't have, and tries again", async () => {
        getSimSeason.mockRejectedValueOnce(Object.assign(new Error('Bad'), { isAxiosError: true, response: { status: 400 } }));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const w = await mountPage();
        expect(w.get('[data-testid="season-error"]').text()).toContain("We don't have that team-season");
        await w.get('[data-testid="season-error"] button').trigger('click');
        await flushPromises();
        expect(getSimSeason).toHaveBeenCalledTimes(2);
        expect(w.find('[data-testid="season-standings-user"]').exists()).toBe(true);
    });

    it("plays a shared link as far as the sharer had, then drops days", async () => {
        const w = await mountPage(`${LINK}&days=2`);
        const two = endOfDays(schedule, 0, 2);
        expect(winsTotal(w)).toBe(two);
        expect(lastSaved().played).toHaveLength(two);
        expect(router.currentRoute.value.query.days).toBeUndefined();

        await click(w, 'season-copy-link');
        expect(writeText.mock.calls[0][0]).toContain('days=2');
        expect(track).toHaveBeenCalledWith('sim_season_shared', { method: 'copy' });
    });

    it("says when this browser isn't saving", async () => {
        save.mockResolvedValue(false);
        const w = await mountPage();
        await click(w, 'season-sim-day');
        expect(w.text()).toContain("This browser isn't saving seasons");
    });

    it("keeps unsaved games through its own URL changes", async () => {
        save.mockResolvedValue(false);
        load.mockResolvedValue(null);
        let w = await mountPage(`${LINK}&days=2`);
        expect(router.currentRoute.value.query.days).toBeUndefined();
        expect(winsTotal(w)).toBe(endOfDays(schedule, 0, 2));
        expect(load).toHaveBeenCalledTimes(1);
        w.unmount();

        load.mockClear();
        w = await mountPage(LINK.replace('v=1', 'v=0'));
        await click(w, 'season-sim-day');
        expect(router.currentRoute.value.query.v).toBe(String(ENGINE_VERSION));
        expect(winsTotal(w)).toBe(endOfDays(schedule, 0, 1));
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('still opens the season when replaying a shared link fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.stubGlobal(
            'Worker',
            class {
                onerror: ((event: { message: string }) => void) | null = null;
                terminate = vi.fn();
                postMessage() {
                    this.onerror?.({ message: 'boom' });
                }
            },
        );
        const w = await mountPage(`${LINK}&days=2`);
        expect(toast.error).toHaveBeenCalledWith("Couldn't play those games");
        expect(router.currentRoute.value.query.days).toBeUndefined();
        expect(simButtonsDisabled(w)).toEqual([false, false, false]);
        expect(winsTotal(w)).toBe(0);
    });

    it('notes that a shared link from an older engine may not match', async () => {
        const w = await mountPage(`${LINK.replace('v=1', 'v=0')}&days=2`);
        expect(winsTotal(w)).toBe(endOfDays(schedule, 0, 2));
        expect(w.text()).toContain('these games may not match the ones that were shared');
        expect(router.currentRoute.value.query).toMatchObject({ v: String(ENGINE_VERSION) });
        expect(router.currentRoute.value.query.days).toBeUndefined();
    });

    it('stops a run that a new link replaces', async () => {
        const terminate = vi.fn();
        vi.stubGlobal(
            'Worker',
            class {
                onmessage = null;
                onerror = null;
                terminate = terminate;
                postMessage() {}
            },
        );
        const w = await mountPage();
        await click(w, 'season-sim-week');
        expect(simButtonsDisabled(w)).toEqual([true, true, true]);
        await router.replace(LINK.replace(`seed=${SEED}`, 'seed=12'));
        await flushPromises();
        expect(terminate).toHaveBeenCalled();
        expect(simButtonsDisabled(w)).toEqual([false, false, false]);
        expect(winsTotal(w)).toBe(0);
    });

    it('closes an open box score when the link changes', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        store.set(KEY, stored());
        const w = await mountPage();
        await click(w, 'season-game');
        expect(document.body.querySelector('[data-testid="season-box-score"]')).not.toBeNull();
        await router.replace(LINK.replace(`seed=${SEED}`, 'seed=12'));
        await flushPromises();
        expect(document.body.querySelector('[data-testid="season-box-score"]')).toBeNull();
        expect(error).not.toHaveBeenCalled();
        expect(w.find('[data-testid="season-standings-user"]').exists()).toBe(true);
    });

    it("leaves the sharer's progress out of a stale season's link", async () => {
        store.set(KEY, stored({ engineVersion: ENGINE_VERSION + 1 }));
        const w = await mountPage();
        await click(w, 'season-copy-link');
        expect(writeText.mock.calls[0][0]).not.toContain('days=');
    });

    it('never loads a season before the link has its seed', async () => {
        await mountPage(`${BASE}&games=20`);
        expect(load).toHaveBeenCalled();
        for (const [key] of load.mock.calls) expect(key).toMatch(/\|\d+\|\d+$/);
    });

    it('counts the teams missing players in one message', async () => {
        const short = (n: number) => ({ ...response(), teams: response().teams.map((t, i) => ({ ...t, missing: i < n ? 1 : 0 })) });
        getSimSeason.mockResolvedValue(short(1));
        expect((await mountPage()).text()).toContain('1 team is missing players from our stats');
        wrapper!.unmount();
        getSimSeason.mockResolvedValue(short(2));
        expect((await mountPage()).text()).toContain('2 teams are missing players from our stats');
    });

    describe('playoffs', () => {
        beforeEach(() => {
            getSimSeason.mockResolvedValue(response1956());
        });

        it('plays the playoffs a round at a time', async () => {
            const w = await mountPage();
            await click(w, 'season-sim-all');
            expect(w.find('[data-testid="season-sim-day"]').exists()).toBe(false);
            expect(w.find('[data-testid="season-sim-round"]').exists()).toBe(true);
            expect(w.find('[data-testid="season-sim-playoffs"]').exists()).toBe(true);
            expect(seriesRows(w)).toHaveLength(5);
            expect(w.find('[data-testid="season-summary"]').exists()).toBe(false);

            await click(w, 'season-sim-round');
            const firstRound = fullPlayoffs.filter(([series]) => format1956.series[series].round === 0);
            expect(lastSaved().playoffs).toEqual(firstRound);
            expect(lastSaved().played).toEqual(fullSeason);
            expect(w.get('[data-testid="season-status"]').text()).toMatch(/^Playoffs: Semifinals/);
            expect(track).toHaveBeenCalledWith('sim_season_simmed', {
                season: 'CHI-2016',
                span: 'round',
                games: firstRound.length,
            });
        });

        it('plays them out and sums the season up', async () => {
            const w = await mountPage();
            await click(w, 'season-sim-all');
            await click(w, 'season-sim-playoffs');
            expect(lastSaved().playoffs).toEqual(fullPlayoffs);
            expect(w.find('[data-testid="season-sim-round"]').exists()).toBe(false);
            const finish = w.get('[data-testid="season-summary-finish"]').text();
            expect(finish).toMatch(/^(Won the title|Lost in the (first round|semifinals|Finals))$/);
            expect(w.get('[data-testid="season-status"]').text().startsWith(finish)).toBe(true);
            expect(w.findAll('[data-testid="season-summary-leader"]')).toHaveLength(3);
            const finished = vi.mocked(track).mock.calls.filter(([event]) => event === 'sim_playoffs_finished');
            expect(finished).toHaveLength(1);
            expect(finished[0][1]).toMatchObject({ season: 'CHI-2016', teams: 6, source: 'link' });
            expect(w.text()).toContain('Playoff seeds are league-wide');
        });

        it('resumes the bracket, and drops one that no longer fits', async () => {
            let w = await mountPage();
            await click(w, 'season-sim-all');
            await click(w, 'season-sim-playoffs');
            const summary = summaryText(w);
            const bracket = seriesRows(w).map((row) => row.text());
            w.unmount();

            w = await mountPage();
            expect(summaryText(w)).toBe(summary);
            expect(seriesRows(w).map((row) => row.text())).toEqual(bracket);
            w.unmount();

            const record = store.get(KEY)!;
            const [series, home, away, hs, as] = record.playoffs![0];
            record.playoffs![0] = [series, away, home, as, hs];
            w = await mountPage();
            expect(w.find('[data-testid="season-summary"]').exists()).toBe(false);
            expect(w.get('[data-testid="season-sim-round"]').attributes('disabled')).toBeUndefined();
            expect(records(w).every(([wins, losses]) => wins + losses === 20)).toBe(true);
        });

        it('replays a summary link to the same summary', async () => {
            let w = await mountPage();
            await click(w, 'season-sim-all');
            await click(w, 'season-sim-playoffs');
            const summary = summaryText(w);
            await click(w, 'season-copy-link');
            const url = new URL(writeText.mock.calls[0][0]);
            expect(url.searchParams.get('days')).toBe(String(TOTAL_DAYS));
            expect(url.searchParams.get('rounds')).toBe('3');
            w.unmount();

            store.clear();
            save.mockClear();
            vi.mocked(playLeadersRun).mockClear();
            w = await mountPage(`${url.pathname}${url.search}`);
            expect(summaryText(w)).toBe(summary);
            expect(router.currentRoute.value.query.days).toBeUndefined();
            expect(router.currentRoute.value.query.rounds).toBeUndefined();
            expect(lastSaved().playoffs).toEqual(fullPlayoffs);
            // Once, though the link was rewritten on the way.
            expect(playLeadersRun).toHaveBeenCalledTimes(1);
        });

        it('replays a stale season with its playoffs', async () => {
            store.set(KEY, stored({ engineVersion: ENGINE_VERSION + 1, played: fullSeason, playoffs: fullPlayoffs }));
            const w = await mountPage();
            expect(w.find('[data-testid="season-stale"]').exists()).toBe(true);
            expect(seriesRows(w)).toHaveLength(5);
            expect(w.find('[data-testid="season-summary"]').exists()).toBe(false);
            expect(w.find('[data-testid="season-sim-round"]').exists()).toBe(false);

            await click(w, 'season-replay');
            expect(w.find('[data-testid="season-stale"]').exists()).toBe(false);
            expect(w.find('[data-testid="season-summary"]').exists()).toBe(true);
            expect(lastSaved()).toMatchObject({ engineVersion: ENGINE_VERSION, played: fullSeason, playoffs: fullPlayoffs });
        });

        it('keeps a stale season as it was when its playoff replay fails', async () => {
            vi.spyOn(console, 'error').mockImplementation(() => {});
            store.set(KEY, stored({ engineVersion: ENGINE_VERSION + 1, played: fullSeason, playoffs: fullPlayoffs }));
            vi.mocked(playPlayoffRun).mockImplementationOnce(() => ({ promise: Promise.reject(new Error('boom')), cancel: () => {} }));
            const w = await mountPage();
            const before = standingsText(w);
            await click(w, 'season-replay');
            expect(toast.error).toHaveBeenCalledWith("Couldn't play those games");
            expect(w.find('[data-testid="season-stale"]').exists()).toBe(true);
            expect(standingsText(w)).toEqual(before);
            expect(seriesRows(w)).toHaveLength(5);
            expect(save).not.toHaveBeenCalled();
        });

        it('picks up a season saved before the playoffs', async () => {
            const { playoffs: _, ...old } = stored({ played: fullSeason });
            store.set(KEY, old as StoredSeason);
            const w = await mountPage();
            await click(w, 'season-sim-round');
            expect(lastSaved().playoffs).toEqual(
                fullPlayoffs.filter(([series]) => format1956.series[series].round === 0),
            );
        });

        it("opens one of the team's playoff games", async () => {
            store.set(KEY, stored({ played: fullSeason, playoffs: fullPlayoffs }));
            const w = await mountPage();
            const label = w.findAll('[data-testid="season-game"] span[title]').find((s) => s.attributes('title')?.includes(', game '))!;
            expect(label.text()).toMatch(/^(QF|SF|F) G\d$/);
            await label.element.closest('button')!.click();
            await flushPromises();
            const dialog = document.body.querySelector('[data-testid="season-box-score"]')!;
            expect(dialog.textContent).toContain(`${label.attributes('title')}:`);
            expect(document.body.querySelector('[data-testid="season-box-mismatch"]')).toBeNull();
        });

        it('downloads the summary card', async () => {
            store.set(KEY, stored({ played: fullSeason, playoffs: fullPlayoffs }));
            const w = await mountPage();
            await click(w, 'share-download');
            expect(downloadBlobAsFile).toHaveBeenCalledTimes(1);
            const [blob, name] = vi.mocked(downloadBlobAsFile).mock.calls[0];
            expect(blob).toBeInstanceOf(Blob);
            expect(name).toBe('dream-1955-56.png');
            expect(track).toHaveBeenCalledWith('sim_season_shared', { method: 'download' });
        });

        it('plays the playoffs in Spanish', async () => {
            await loadLocale('es');
            const w = await mountPage();
            await click(w, 'season-sim-all');
            expect(w.get('[data-testid="season-status"]').text()).toMatch(/^Playoffs: Cuartos de final · /);
            const playoffs = w.get('[data-testid="season-playoffs"]');
            expect(playoffs.findAll('section h3').map((h) => h.text())).toEqual(['Cuartos de final', 'Semifinales', 'Finales']);
            expect(playoffs.text()).toContain('Al mejor de 3');
            expect(playoffs.text()).toContain('Por definir');

            await click(w, 'season-sim-playoffs');
            expect(w.get('[data-testid="season-summary-finish"]').text()).toMatch(
                /^(Ganó el título|Eliminado en (cuartos de final|semifinales)|Perdió las Finales)$/,
            );
            expect(summaryText(w)).toContain('Resumen de la temporada');
            const leaders = w.findAll('[data-testid="season-summary-leader"]').map((l) => l.get('span').text());
            expect(leaders).toEqual(['Puntos', 'Rebotes', 'Asistencias']);
            expect(w.text()).toContain('Los sembrados de los playoffs son de toda la liga');

            const label = w
                .findAll('[data-testid="season-game"] span[title]')
                .find((span) => span.attributes('title')?.includes(', partido '))!;
            expect(label.text()).toMatch(/^(CF|SF|F) P\d$/);
            await label.element.closest('button')!.click();
            await flushPromises();
            const dialog = document.body.querySelector('[data-testid="season-box-score"]')!;
            expect(dialog.textContent).toContain(`${label.attributes('title')}:`);
            expect(dialog.textContent).toContain(' en ');
        });

        it('says when its games fail to play, in Spanish', async () => {
            vi.spyOn(console, 'error').mockImplementation(() => {});
            await loadLocale('es');
            store.set(KEY, stored({ engineVersion: ENGINE_VERSION + 1, played: fullSeason, playoffs: fullPlayoffs }));
            vi.mocked(playPlayoffRun).mockImplementationOnce(() => ({ promise: Promise.reject(new Error('boom')), cancel: () => {} }));
            const w = await mountPage();
            await click(w, 'season-replay');
            expect(toast.error).toHaveBeenCalledWith('No se pudieron jugar esos partidos');
        });

        it('shares the finished season in Spanish', async () => {
            const share = vi.fn().mockResolvedValue(undefined);
            Object.defineProperty(navigator, 'share', { value: share, configurable: true });
            try {
                await loadLocale('es');
                store.set(KEY, stored({ played: fullSeason, playoffs: fullPlayoffs }));
                const w = await mountPage();
                await w.findAll('button').find((b) => b.text() === 'Compartir')!.trigger('click');
                await flushPromises();
                expect(share.mock.calls[0][0].text).toMatch(
                    /^Dream \d+-\d+ en la temporada \S+\. (Ganó el título|Eliminado en (cuartos de final|semifinales)|Perdió las Finales)\.$/,
                );
            } finally {
                Reflect.deleteProperty(navigator, 'share');
            }
        });

        it('remakes the summary card after a language switch', async () => {
            store.set(KEY, stored({ played: fullSeason, playoffs: fullPlayoffs }));
            const w = await mountPage();
            const first = w.findComponent(SeasonShare).vm.$.uid;
            await loadLocale('es');
            await flushPromises();
            expect(w.findComponent(SeasonShare).vm.$.uid).not.toBe(first);
            expect(w.get('[data-testid="share-download"]').text()).toBe('Descargar imagen');
        });
    });
});

describe('SimSeason in Spanish', () => {
    beforeEach(async () => {
        await loadLocale('es');
    });

    it('reopens a season saved in English with Spanish default names', async () => {
        store.set(KEY, stored({ name: 'Your team' }));
        const w = await mountPage(LINK.replace('&name=Dream', ''));
        expect(w.get('h1').text()).toBe('Tu equipo');
        const user = w.get('[data-testid="season-standings-user"]').text();
        expect(user).toContain('Tu equipo');
        expect(user).toContain('TÚ');
        expect(user).not.toContain('YOU');
        expect(w.get('[data-testid="season-status"]').text()).toMatch(/^Día \d+ de \d+ · \d+-\d+ · \d de 6$/);
        const text = w.text();
        expect(text).toContain('En la temporada 2015-16, en lugar de los Chicago Bulls');
        expect(text).toContain('Tu calendario');
        expect(text).toContain('Clasificación');
        expect(text).toContain('Un jugador traspasado durante la temporada');
        expect(['season-sim-day', 'season-sim-week', 'season-sim-all'].map((id) => w.get(`[data-testid="${id}"]`).text())).toEqual([
            'Simular día',
            'Simular semana',
            'Simular hasta el final',
        ]);
        const game = w.get('[data-testid="season-game"]');
        expect(game.text()).toMatch(/^Día /);
        expect(game.text()).toMatch(/(vs|en) /);
        expect(game.get('.font-semibold span').text()).toMatch(/^(G|P)$/);
    });

    it('says when the season is unknown or stale in Spanish', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        getSimSeason.mockRejectedValueOnce(Object.assign(new Error('Bad'), { isAxiosError: true, response: { status: 400 } }));
        const missing = await mountPage();
        expect(missing.get('[data-testid="season-error"]').text()).toContain('No tenemos esa temporada de ese equipo');
        wrapper!.unmount();
        store.set(KEY, stored({ engineVersion: ENGINE_VERSION + 1 }));
        const w = await mountPage();
        expect(w.get('[data-testid="season-stale"]').text()).toContain('Esta temporada se jugó con una versión anterior del simulador.');
        expect(w.get('[data-testid="season-replay"]').text()).toBe('Volver a jugar con el simulador actual');
    });

    it('counts the teams missing players in Spanish', async () => {
        const short = (n: number) => ({ ...response(), teams: response().teams.map((t, i) => ({ ...t, missing: i < n ? 1 : 0 })) });
        getSimSeason.mockResolvedValue(short(1));
        expect((await mountPage()).text()).toContain('A 1 equipo le faltan jugadores');
        wrapper!.unmount();
        getSimSeason.mockResolvedValue(short(2));
        expect((await mountPage()).text()).toContain('A 2 equipos les faltan jugadores');
    });
});
