import { describe, expect, it } from 'vitest';
import { loadLocale } from '@/i18n';
import simEn from '@/i18n/locales/en/sim.json';
import { playGame } from '@/sim/engine';
import { CUSTOM_PLAYER_NAME } from '@/sim/exhibition';
import { competitors, playerStatistics, SIM_STAT_NAMES } from '@/utils/simBoxScore';
import { mergeEnglish } from '../helpers/i18n';
import { modernEnv, team } from '../sim/fixtures';

mergeEnglish(simEn);

// Fifteen players, the last five planned no minutes by the rotation's 240.
const home = team('H', {}, [34, 33, 32, 31, 30, 22, 18, 16, 14, 10, 8, 8, 8, 8, 8]);
const away = team('A', {}, [40, 40, 40, 40]);
const result = playGame({ home, away, env: modernEnv, seed: 11 });

const column = (name: string) => SIM_STAT_NAMES.indexOf(name);
const sum = (rows: string[][], name: string) => rows.reduce((total, r) => total + Number(r[column(name)]), 0);

describe('playerStatistics', () => {
    it('lists every roster spot, the ones out of the rotation as did-not-play', () => {
        const stats = playerStatistics(home, result.home);
        expect(stats.athletes.map((a) => a.athlete.id)).toEqual(home.players.map((p) => p.profile.id));
        const dnp = stats.athletes.filter((a) => a.didNotPlay);
        expect(dnp.length).toBe(home.players.length - result.home.players.length);
        expect(dnp.length).toBeGreaterThan(0);
        expect(stats.athletes.filter((a) => a.starter)).toHaveLength(5);
    });

    it('adds the reserves a short roster needs after the roster', () => {
        const stats = playerStatistics(away, result.away);
        const reserves = stats.athletes.slice(away.players.length);
        expect(reserves.length).toBeGreaterThan(0);
        expect(reserves.every((a) => a.athlete.displayName.startsWith('Reserve'))).toBe(true);
        expect(reserves[0].athlete.position.abbreviation).toBe('Replacement level');
        expect(stats.athletes[0].athlete.position.abbreviation).toBe('2015-16');
    });

    it('adds up to the team line', () => {
        for (const [simTeam, side] of [[home, result.home], [away, result.away]] as const) {
            const stats = playerStatistics(simTeam, side);
            const rows = stats.athletes.filter((a) => !a.didNotPlay).map((a) => a.stats);
            expect(rows.every((r) => r.length === SIM_STAT_NAMES.length)).toBe(true);
            expect(sum(rows, 'PTS')).toBe(side.score);
            expect(Number(stats.totals![column('PTS')])).toBe(side.score);
            expect(sum(rows, 'REB')).toBe(Number(stats.totals![column('REB')]));
            expect(stats.totals![column('FG')]).toBe(`${side.totals.fgm}-${side.totals.fga}`);
        }
    });

    it('names reserves, custom players and benched players in Spanish', async () => {
        await loadLocale('es');
        const reserves = playerStatistics(away, result.away).athletes.slice(away.players.length);
        expect(reserves.length).toBeGreaterThan(0);
        expect(reserves.every((a) => /^Suplente \d+$/.test(a.athlete.displayName))).toBe(true);
        expect(reserves[0].athlete.position.abbreviation).toBe('Nivel de reemplazo');
        const dnp = playerStatistics(home, result.home).athletes.filter((a) => a.didNotPlay);
        expect(dnp.length).toBeGreaterThan(0);
        expect(dnp.every((a) => a.reason === 'Fuera de la rotación')).toBe(true);

        const custom = { ...home, players: home.players.map((p, i) => (i === 0 ? { ...p, name: CUSTOM_PLAYER_NAME } : p)) };
        const replayed = playGame({ home: custom, away, env: modernEnv, seed: 11 });
        expect(playerStatistics(custom, replayed.home).athletes[0].athlete.displayName).toBe('Jugador personalizado');
    });
});

describe('competitors', () => {
    it('gives QuarterScores each side, its periods adding up to its score', () => {
        const display = { home: { name: 'Home', abbreviation: 'HOM', logo: '' }, away: { name: 'Away', abbreviation: 'AWY', logo: 'a.png' } };
        const [h, a] = competitors(result.home, result.away, display);
        expect(h).toMatchObject({ homeAway: 'home', score: String(result.home.score), team: { abbreviation: 'HOM' } });
        expect(a).toMatchObject({ homeAway: 'away', team: { logo: 'a.png' } });
        expect(h.linescores!.reduce((total, l) => total + l.value!, 0)).toBe(result.home.score);
        expect(h.winner).toBe(result.home.score > result.away.score);
        expect(h.winner).not.toBe(a.winner);
    });
});
