import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';

vi.mock('@/network/api', () => ({ dataApi: { getSimProfiles: vi.fn() } }));
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { toast } from 'vue-sonner';
import { loadLocale } from '@/i18n';
import { dataApi } from '@/network/api';
import { track } from '@/lib/analytics';
import SimGame from '@/views/SimGame.vue';
import PlayerStatsTable from '@/components/BoxScore/PlayerStatsTable.vue';
import RealTeamPicker from '@/components/TeamBuilder/RealTeamPicker.vue';
import type { SimProfilesResponse } from '@/sim/types';
import { modernEnv, noLineEnv, profile } from '../sim/fixtures';
import { currentSeasonEndYear } from '@/utils/season';

const getSimProfiles = vi.mocked(dataApi.getSimProfiles);

const response = (over: Partial<SimProfilesResponse['opponent']> = {}, env = modernEnv): SimProfilesResponse => ({
    version: 1,
    env,
    replacement: { ...profile('replacement', 12), season: null },
    players: ['a01', 'b01', 'c01', 'd01', 'custom'].map((id) => ({
        id,
        name: id === 'custom' ? null : `Player ${id}`,
        profile: profile(id, 36, { fg2: 1.1 }),
    })),
    opponent: {
        code: 'CHI',
        name: 'Chicago Bulls',
        league: 'NBA',
        year: 2016,
        label: '2015-16',
        players: Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, name: `Bull ${i}`, profile: profile(`o${i}`, 24) })),
        missing: 0,
        ...over,
    },
});

const season1996 = (id: string, mpg: number) => ({ ...profile(id, mpg), season: { league: 'NBA' as const, year: 1996 } });
const bulls1996 = Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, name: `Bull ${i}`, profile: season1996(`b${i}`, 30) }));

// The 1995-96 Bulls as the user's side against the 2015-16 Warriors.
const teamResponse = (): SimProfilesResponse => {
    const base = response({ code: 'GSW', name: 'Golden State Warriors' });
    return {
        ...base,
        players: [],
        team: {
            code: 'CHI',
            name: 'Chicago Bulls',
            league: 'NBA',
            year: 1996,
            label: '1995-96',
            players: bulls1996,
            missing: 0,
            env: { ...modernEnv, year: 1996 },
        },
    };
};

const mirrorResponse = (): SimProfilesResponse => {
    const side = { code: 'CHI', name: 'Chicago Bulls', league: 'NBA' as const, year: 1996, label: '1995-96', players: bulls1996, missing: 1 };
    const env = { ...modernEnv, year: 1996 };
    return { ...response(), env, players: [], opponent: side, team: { ...side, env } };
};

const LINK = '/sim/game?sim=a01,b01,c01,d01,custom&opp=CHI-2016&seed=5&court=home&v=1&name=Dream';
const TEAM_LINK = '/sim/game?team=CHI-1996&opp=GSW-2016&seed=5&court=home&v=1';

// The season in each roster row of a box score (rows for the roster come first).
const rosterSeasons = (table: VueWrapper, n: number): string[] =>
    (table.props('statistics') as { athletes: { athlete: { position: { abbreviation: string } } }[] }).athletes
        .slice(0, n)
        .map((a) => a.athlete.position.abbreviation);

let wrapper: VueWrapper | null = null;
let router: Router;

const mountPage = async (path = LINK, before: string | null = null) => {
    router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/sim/game', name: 'simGame', component: SimGame },
            { path: '/teambuilder', component: { template: '<div />' } },
        ],
    });
    if (before) await router.push(before);
    await router.push(path);
    await router.isReady();
    wrapper = mount(SimGame, {
        global: {
            plugins: [router],
            stubs: { PageShell: { template: '<div><slot /></div>' }, RealTeamPicker: true },
        },
    });
    await flushPromises();
    return wrapper;
};

const score = (w: VueWrapper) => w.get('[data-testid="sim-score"]').text();

// The visitor's players with these ids have no season in our stats.
const withoutSeason = (...ids: string[]): SimProfilesResponse => {
    const base = response();
    return {
        ...base,
        players: base.players.map((p) => (ids.includes(p.id) ? { ...p, profile: { ...p.profile, season: null } } : p)),
    };
};

beforeEach(() => {
    vi.clearAllMocks();
    getSimProfiles.mockResolvedValue(response());
});

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
});

describe('SimGame', () => {
    it('plays the linked game, with both box scores and the odds', async () => {
        const w = await mountPage();
        expect(getSimProfiles).toHaveBeenCalledWith('CHI-2016', ['a01', 'b01', 'c01', 'd01', 'custom'], null);
        expect(score(w)).toContain('Dream');
        expect(score(w)).toContain('Chicago Bulls (2015-16)');
        expect(w.text()).toContain('Player a01');
        expect(w.text()).toContain('Custom player');
        expect(w.text()).toContain('Bull 0');
        expect(w.get('[data-testid="sim-odds"]').text()).toMatch(/Your team wins \d+% of 1,000 games/);
        expect(track).toHaveBeenCalledWith('sim_game_finished', expect.objectContaining({ opp: 'CHI-2016', source: 'link' }));
    });

    it('replays the same score from the same link', async () => {
        const first = score(await mountPage());
        wrapper!.unmount();
        expect(score(await mountPage())).toBe(first);
    });

    it('writes a seed into a link that has none, keeping the rest', async () => {
        await mountPage('/sim/game?sim=a01,b01,c01,d01,custom&opp=CHI-2016');
        expect(router.currentRoute.value.query).toMatchObject({ sim: 'a01,b01,c01,d01,custom', opp: 'CHI-2016', v: '1' });
        expect(router.currentRoute.value.query.seed).toMatch(/^\d+$/);
    });

    it('plays again on a new seed without asking for the profiles again', async () => {
        const w = await mountPage();
        const games = new Set([score(w)]);
        // A few tries: two seeds can end in the same score.
        for (let i = 0; i < 5 && games.size < 2; i++) {
            await w.get('[data-testid="sim-play-again"]').trigger('click');
            await flushPromises();
            games.add(score(w));
        }
        expect(router.currentRoute.value.query.seed).not.toBe('5');
        expect(games.size).toBeGreaterThan(1);
        expect(getSimProfiles).toHaveBeenCalledTimes(1);
        expect(w.get('[data-testid="sim-odds"]').text()).toMatch(/Your team wins \d+%/);
    });

    it("never plays a new link's game with the old link's teams", async () => {
        const w = await mountPage();
        let answer: (value: SimProfilesResponse) => void = () => {};
        getSimProfiles.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
        await router.push(LINK.replace('CHI-2016', 'BOS-2016'));
        await flushPromises();
        expect(w.find('[data-testid="sim-score"]').exists()).toBe(false);
        answer(response({ code: 'BOS', name: 'Boston Celtics' }));
        await flushPromises();
        expect(score(w)).toContain('Boston Celtics');
    });

    it('says how custom players and players without stats play', async () => {
        getSimProfiles.mockResolvedValue(withoutSeason('d01'));
        const w = await mountPage();
        expect(w.text()).toContain('Custom players have no stats');
        expect(w.text()).toContain("1 of your players isn't in our stats yet");
    });

    it('goes back to the bare builder, which restores the kept team', async () => {
        const w = await mountPage();
        window.history.replaceState({ ...window.history.state, back: '/teambuilder?real=CHI-1996' }, '');
        await w.get('[data-testid="sim-back"]').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe('/teambuilder');
    });

    it('says when a link is broken or the team-season is unknown', async () => {
        expect((await mountPage('/sim/game?sim=a01&opp=CHI-2016')).find('[data-testid="sim-bad-link"]').exists()).toBe(true);
        wrapper!.unmount();
        getSimProfiles.mockRejectedValueOnce(Object.assign(new Error('Bad'), { isAxiosError: true, response: { status: 400 } }));
        const w = await mountPage();
        expect(w.get('[data-testid="sim-error"]').text()).toContain("don't have that team-season");
    });

    it('notes a host season with no 3-point line and players the stats are missing', async () => {
        getSimProfiles.mockResolvedValue(response({ missing: 2, year: 1965, label: '1964-65' }, noLineEnv));
        const w = await mountPage('/sim/game?sim=a01,b01,c01,d01,custom&opp=CHI-1965&seed=5');
        expect(w.text()).toContain('Played under 1964-65 rules: no 3-point line.');
        expect(w.text()).toContain("2 of the Chicago Bulls' players aren't in our stats yet");
        expect(w.text()).not.toContain('Current-season players');
    });

    it("notes current-season stats when a current-season opponent plays in its own season's env", async () => {
        const year = currentSeasonEndYear();
        getSimProfiles.mockResolvedValue(response({ year, label: 'current' }, { ...modernEnv, year }));
        const w = await mountPage(`/sim/game?sim=a01,b01,c01,d01,custom&opp=CHI-${year}&seed=5`);
        expect(w.text()).toContain('Current-season players play their stats so far');
    });

    it('leaves the current-season note off a finished season', async () => {
        const w = await mountPage();
        expect(w.text()).not.toContain('Current-season players');
    });

    it('warns that a link from another engine version may play differently', async () => {
        const w = await mountPage(LINK.replace('v=1', 'v=0'));
        expect(w.text()).toContain('older version of the sim');
    });

    it("plays a real-vs-real link, each side in its own season", async () => {
        getSimProfiles.mockResolvedValue(teamResponse());
        const w = await mountPage(TEAM_LINK);
        expect(getSimProfiles).toHaveBeenCalledWith('GSW-2016', [], 'CHI-1996');
        expect(score(w)).toContain('Chicago Bulls (1995-96)');
        expect(score(w)).toContain('Golden State Warriors (2015-16)');
        const [away, home] = w.findAllComponents(PlayerStatsTable);
        const homeSeasons = rosterSeasons(home, bulls1996.length);
        const awaySeasons = rosterSeasons(away, teamResponse().opponent.players.length);
        expect(new Set(homeSeasons)).toEqual(new Set(['1995-96']));
        expect(new Set(awaySeasons)).toEqual(new Set(['2015-16']));
        expect(w.get('[data-testid="sim-odds"]').text()).toMatch(/The 1995-96 Chicago Bulls win \d+% of 1,000 games/);
        expect(w.text()).toContain('Each team plays its own season, adjusted to the 1995-96 league.');
        expect(w.text()).not.toContain('your players');
        expect(track).toHaveBeenCalledWith('sim_game_finished', expect.objectContaining({ team: 'CHI-1996' }));
    });

    it('switches the host season with the court, without a new request', async () => {
        getSimProfiles.mockResolvedValue(teamResponse());
        const w = await mountPage(TEAM_LINK);
        await router.replace(TEAM_LINK.replace('court=home', 'court=away'));
        await flushPromises();
        expect(getSimProfiles).toHaveBeenCalledTimes(1);
        expect(w.text()).toContain('adjusted to the 2015-16 league.');
    });

    it('replays the same real-vs-real game from its seed', async () => {
        getSimProfiles.mockResolvedValue(teamResponse());
        const first = score(await mountPage(TEAM_LINK));
        wrapper!.unmount();
        expect(score(await mountPage(TEAM_LINK))).toBe(first);
    });

    it('plays a mirror match', async () => {
        getSimProfiles.mockResolvedValue(mirrorResponse());
        const w = await mountPage('/sim/game?team=CHI-1996&opp=CHI-1996&seed=5&court=home&v=1');
        expect(score(w).match(/Chicago Bulls \(1995-96\)/g)).toHaveLength(2);
        const tables = w.findAllComponents(PlayerStatsTable);
        expect(tables).toHaveLength(2);
        for (const table of tables) expect(new Set(rosterSeasons(table, bulls1996.length))).toEqual(new Set(['1995-96']));
        expect(w.text().split("1 of the Chicago Bulls' players aren't in our stats yet")).toHaveLength(2);
    });

    it("picks a real team for the user's side, keeping the way back to the builder", async () => {
        const w = await mountPage(LINK, '/teambuilder');
        expect(w.get('[data-testid="sim-pick-team"]').text()).toContain('Play as a real team');
        const picker = w.findComponent(RealTeamPicker);
        expect(picker.props('mode')).toBe('team');
        await w.get('[data-testid="sim-pick-team"]').trigger('click');
        expect(picker.props('open')).toBe(true);
        picker.vm.$emit('pick', 'CHI-1996');
        await flushPromises();
        const query = router.currentRoute.value.query;
        expect(query).toMatchObject({ team: 'CHI-1996', opp: 'CHI-2016' });
        expect(query).not.toHaveProperty('sim');
        expect(query).not.toHaveProperty('name');
        expect(query.seed).toMatch(/^\d+$/);
        expect(track).toHaveBeenCalledWith('sim_team_picked', { team: 'CHI-1996', opp: 'CHI-2016' });
        router.back();
        await flushPromises();
        expect(router.currentRoute.value.path).toBe('/teambuilder');
    });

    it('switches the default name and notes when the language changes', async () => {
        const w = await mountPage(LINK.replace('&name=Dream', ''));
        expect(score(w)).toContain('Your team');
        await loadLocale('es');
        await flushPromises();
        expect(score(w)).toContain('Tu equipo');
        expect(w.text()).toContain('Cada uno de tus jugadores');
        expect(w.text()).toContain('Suplente 1');
        expect(w.text()).toContain('Jugador personalizado');
        expect(w.text()).not.toContain('Replacement level');
    });
});

describe('SimGame in Spanish', () => {
    beforeEach(async () => {
        // An earlier test leaves the builder behind the page in history.
        window.history.replaceState(null, '');
        await loadLocale('es');
    });

    it('plays a game in Spanish, the default names translated', async () => {
        getSimProfiles.mockResolvedValue(withoutSeason('d01'));
        const w = await mountPage(LINK.replace('&name=Dream', ''));
        expect(score(w)).toContain('Tu equipo');
        expect(score(w)).not.toContain('Your team');
        const text = w.text();
        expect(text).toContain('Jugador personalizado');
        expect(text).toContain('Suplente 1');
        expect(text).toContain('Nivel de reemplazo');
        expect(text).toContain('Cada uno de tus jugadores juega su mejor temporada, ajustada a la liga de 2015-16.');
        expect(text).toContain('Los jugadores personalizados no tienen estadísticas');
        expect(text).toContain(
            '1 de tus jugadores aún no está en nuestras estadísticas, así que juega como un jugador de banca promedio.',
        );
        expect(text).toContain('TÚ');
        expect(text).not.toContain('YOU');
        expect(w.get('[data-testid="sim-odds"]').text()).toMatch(/^Tu equipo gana el \d+\s%\sde 1\.?000 partidos contra ellos\.$/);
        expect(w.get('[data-testid="sim-back"]').text()).toBe('Crea tu propio equipo');
        expect(w.get('[data-testid="sim-pick-team"]').text()).toBe('Jugar con un equipo real');
        expect(w.get('[data-testid="sim-play-again"]').text()).toBe('Jugar de nuevo');
        expect(w.get('[data-testid="sim-copy-link"]').text()).toBe('Copiar enlace');
        for (const label of ['Local', 'Visitante', 'Neutral']) expect(text).toContain(label);
        const final = w.get('[data-testid="sim-score"]').element.previousElementSibling!.textContent!.trim();
        expect(final === 'Final' || final.startsWith('Final/TE')).toBe(true);
    });

    it('uses the plural branch for two players without stats', async () => {
        getSimProfiles.mockResolvedValue(withoutSeason('d01', 'c01'));
        const w = await mountPage(LINK.replace('&name=Dream', ''));
        expect(w.text()).toContain('2 de tus jugadores aún no están en nuestras estadísticas');
    });

    it('plays a real team in Spanish', async () => {
        getSimProfiles.mockResolvedValue(teamResponse());
        const w = await mountPage(TEAM_LINK);
        expect(w.get('[data-testid="sim-odds"]').text()).toMatch(/^Los Chicago Bulls de 1995-96 ganan el \d+\s%/);
        expect(w.text()).toContain('Cada equipo juega su propia temporada, ajustada a la liga de 1995-96.');
        expect(w.find('[aria-label="Dónde juegan los Chicago Bulls"]').exists()).toBe(true);
        expect(w.get('[data-testid="sim-pick-team"]').text()).toBe('Cambiar equipo');
    });

    it('notes the 3-point line and missing players in Spanish', async () => {
        getSimProfiles.mockResolvedValue(response({ missing: 2, year: 1965, label: '1964-65' }, noLineEnv));
        const w = await mountPage('/sim/game?sim=a01,b01,c01,d01,custom&opp=CHI-1965&seed=5');
        expect(w.text()).toContain('Se juega con las reglas de 1964-65: sin línea de 3 puntos.');
        expect(w.text()).toContain('Jugadores de los Chicago Bulls que aún no están en nuestras estadísticas: 2.');
    });

    it('says when a link is broken in Spanish', async () => {
        const bad = await mountPage('/sim/game?sim=a01&opp=CHI-2016');
        expect(bad.get('[data-testid="sim-bad-link"]').text()).toContain('Este enlace no indica ningún partido');
        wrapper!.unmount();
        getSimProfiles.mockRejectedValueOnce(Object.assign(new Error('Bad'), { isAxiosError: true, response: { status: 400 } }));
        const w = await mountPage();
        const error = w.get('[data-testid="sim-error"]');
        expect(error.text()).toContain('No tenemos esa temporada de ese equipo');
        expect(error.get('button').text()).toBe('Intentar de nuevo');
    });

    it('copies the link in Spanish', async () => {
        const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        const w = await mountPage();
        await w.get('[data-testid="sim-copy-link"]').trigger('click');
        await flushPromises();
        expect(toast.success).toHaveBeenCalledWith('Enlace copiado');
        await w.get('[data-testid="sim-copy-link"]').trigger('click');
        await flushPromises();
        expect(toast.error).toHaveBeenCalledWith('No se pudo copiar el enlace');
    });
});
