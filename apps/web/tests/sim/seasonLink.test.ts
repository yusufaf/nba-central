import { describe, expect, it } from 'vitest';
import { parseSeasonQuery, seasonKey, seasonQuery } from '../../src/sim/seasonLink';

const SIM = 'jordami01,pippesc01,custom,harpero01,longllu01';
const full = { season: 'CHI-1996', sim: SIM, seed: '7', games: '60', v: '1', name: 'Bulls', days: '34', rounds: '3' };

describe('parseSeasonQuery', () => {
    it('reads every part of a full link', () => {
        expect(parseSeasonQuery(full)).toEqual({
            season: 'CHI-1996',
            players: ['jordami01', 'pippesc01', 'custom', 'harpero01', 'longllu01'],
            seed: 7,
            games: 60,
            version: 1,
            name: 'Bulls',
            days: 34,
            rounds: 3,
        });
    });

    it('reads playoff rounds of one or two digits, from 1', () => {
        expect(parseSeasonQuery({ ...full, rounds: '12' })!.rounds).toBe(12);
        for (const rounds of ['0', 'x', '123', '-1', '1.5']) expect(parseSeasonQuery({ ...full, rounds })!.rounds).toBeNull();
        expect(parseSeasonQuery({ ...full, rounds: undefined })!.rounds).toBeNull();
    });

    it.each(['CHI96', 'chi-1996', ''])('refuses the season %j', (season) => {
        expect(parseSeasonQuery({ ...full, season })).toBeNull();
    });

    it('refuses too few, too many and malformed players', () => {
        expect(parseSeasonQuery({ ...full, sim: 'a,b,c,d' })).toBeNull();
        expect(parseSeasonQuery({ ...full, sim: Array.from({ length: 16 }, (_, i) => `p${i}`).join(',') })).toBeNull();
        expect(parseSeasonQuery({ ...full, sim: 'a,b,c,d,e f' })).toBeNull();
        expect(parseSeasonQuery({ season: 'CHI-1996' })).toBeNull();
    });

    it('falls back to 82 games for a length it does not offer', () => {
        expect(parseSeasonQuery({ ...full, games: '50' })!.games).toBe(82);
        expect(parseSeasonQuery({ ...full, games: undefined })!.games).toBe(82);
        expect(parseSeasonQuery({ ...full, games: '20' })!.games).toBe(20);
    });

    it('leaves a missing or bad seed for the page to pick', () => {
        expect(parseSeasonQuery({ ...full, seed: undefined })!.seed).toBeNull();
        expect(parseSeasonQuery({ ...full, seed: 'x' })!.seed).toBeNull();
        expect(parseSeasonQuery({ ...full, seed: String(2 ** 32) })!.seed).toBeNull();
        expect(parseSeasonQuery({ ...full, seed: String(2 ** 32 - 1) })!.seed).toBe(2 ** 32 - 1);
    });

    it('trims and cuts the name, and names a blank one', () => {
        expect(parseSeasonQuery({ ...full, name: '  Bulls  ' })!.name).toBe('Bulls');
        expect(parseSeasonQuery({ ...full, name: 'x'.repeat(50) })!.name).toBe('x'.repeat(40));
        expect(parseSeasonQuery({ ...full, name: '   ' })!.name).toBe('Your team');
    });

    it('reads days only when it is a positive count', () => {
        expect(parseSeasonQuery({ ...full, days: '0' })!.days).toBeNull();
        expect(parseSeasonQuery({ ...full, days: 'x' })!.days).toBeNull();
        expect(parseSeasonQuery({ ...full, days: undefined })!.days).toBeNull();
        expect(parseSeasonQuery({ ...full, v: undefined })!.version).toBeNull();
    });
});

describe('seasonQuery', () => {
    const link = parseSeasonQuery(full)! as ReturnType<typeof parseSeasonQuery> & { seed: number };

    it('writes the parts in a stable order', () => {
        expect(Object.keys(seasonQuery(link, 1, 5))).toEqual(['season', 'sim', 'seed', 'games', 'v', 'name', 'days']);
        expect(Object.keys(seasonQuery(link, 1, 5, 2))).toEqual(['season', 'sim', 'seed', 'games', 'v', 'name', 'days', 'rounds']);
        expect(seasonQuery(link, 1, null, 2)).toMatchObject({ rounds: '2' });
        expect(seasonQuery(link, 2, 5)).toMatchObject({ v: '2', days: '5', seed: '7', games: '60' });
    });

    it('leaves out the default name and a null day count', () => {
        const query = seasonQuery({ ...link, name: 'Your team' }, 1);
        expect(query).not.toHaveProperty('name');
        expect(query).not.toHaveProperty('days');
        expect(query).not.toHaveProperty('rounds');
    });

    it('round-trips through parseSeasonQuery', () => {
        expect(parseSeasonQuery(seasonQuery(link, 1, 34, 3))).toEqual(link);
        expect(parseSeasonQuery(seasonQuery(link, 1))).toEqual({ ...link, days: null, rounds: null });
    });
});

describe('seasonKey', () => {
    const link = { ...parseSeasonQuery(full)!, seed: 7 };

    it('ignores the name, version, days and rounds', () => {
        expect(seasonKey({ ...link, name: 'Other', version: 9, days: null, rounds: null } as typeof link)).toBe(
            seasonKey(link),
        );
    });

    it('changes with what decides the games', () => {
        const key = seasonKey(link);
        expect(seasonKey({ ...link, seed: 8 })).not.toBe(key);
        expect(seasonKey({ ...link, games: 82 })).not.toBe(key);
        expect(seasonKey({ ...link, players: [...link.players].reverse() })).not.toBe(key);
        expect(seasonKey({ ...link, season: 'BOS-1986' })).not.toBe(key);
    });
});
