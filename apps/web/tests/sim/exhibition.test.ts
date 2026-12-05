import { describe, expect, it } from 'vitest';
import {
    DEFAULT_TEAM_NAME,
    exhibitionInput,
    parseSimQuery,
    simQuery,
    spotId,
} from '../../src/sim/exhibition';
import type { SimProfilesResponse } from '../../src/sim/types';
import { modernEnv, profile } from './fixtures';

const five = 'jordami01,pippesc01,custom,rodmade01,harpero01';

describe('parseSimQuery', () => {
    it('reads a full link', () => {
        expect(
            parseSimQuery({ sim: five, opp: 'CHI-1996', seed: '42', court: 'away', v: '1', name: '  Dream Team ' }),
        ).toEqual({
            players: five.split(','),
            opp: 'CHI-1996',
            seed: 42,
            court: 'away',
            version: 1,
            name: 'Dream Team',
        });
    });

    it('fills in what a link leaves out', () => {
        expect(parseSimQuery({ sim: five, opp: 'CHI-1996' })).toMatchObject({
            seed: null,
            court: 'home',
            version: null,
            name: DEFAULT_TEAM_NAME,
        });
    });

    it('drops a seed or court it can\'t use, and trims a long name', () => {
        const game = parseSimQuery({ sim: five, opp: 'CHI-1996', seed: '99999999999', court: 'moon', name: 'x'.repeat(60) });
        expect(game).toMatchObject({ seed: null, court: 'home' });
        expect(game?.name).toHaveLength(40);
        expect(parseSimQuery({ sim: five, opp: 'CHI-1996', seed: '-3' })?.seed).toBeNull();
    });

    it.each([
        [{ opp: 'CHI-1996' }],
        [{ sim: 'a01,b01,c01,d01', opp: 'CHI-1996' }],
        [{ sim: Array.from({ length: 16 }, (_, i) => `p${i}`).join(','), opp: 'CHI-1996' }],
        [{ sim: 'a01,b01,c01,d01,<e>', opp: 'CHI-1996' }],
        [{ sim: five, opp: 'chi-1996' }],
        [{ sim: five }],
    ])('refuses %j', (query) => {
        expect(parseSimQuery(query)).toBeNull();
    });

    it('takes the first of a repeated parameter', () => {
        expect(parseSimQuery({ sim: [five, 'x'], opp: ['CHI-1996'] })?.opp).toBe('CHI-1996');
    });

    it('round-trips through simQuery', () => {
        const game = { players: five.split(','), opp: 'CHI-1996', seed: 7, court: 'neutral' as const, version: null, name: 'Dream Team' };
        expect(parseSimQuery(simQuery(game, 1))).toEqual({ ...game, version: 1 });
        expect(simQuery({ ...game, name: DEFAULT_TEAM_NAME }, 1)).not.toHaveProperty('name');
    });
});

describe('exhibitionInput', () => {
    const response: SimProfilesResponse = {
        version: 1,
        env: modernEnv,
        replacement: { ...profile('replacement', 12), season: null },
        players: ['a01', 'custom', 'a01', 'custom', 'b01'].map((id) => ({
            id,
            name: id === 'custom' ? null : `Player ${id}`,
            profile: profile(id, 30),
        })),
        opponent: {
            code: 'CHI',
            name: 'Chicago Bulls',
            league: 'NBA',
            year: 1996,
            label: '1995-96',
            players: ['x01', 'y01'].map((id) => ({ id, name: null, profile: profile(id, 30) })),
            missing: 0,
        },
    };
    const game = parseSimQuery({ sim: 'a01,custom,a01,custom,b01', opp: 'CHI-1996', seed: '1', name: 'Mine' })!;

    it('keeps every roster spot its own player, even a repeat', () => {
        const { input, visitorSide } = exhibitionInput(response, game);
        expect(visitorSide).toBe('home');
        expect(input.home.name).toBe('Mine');
        expect(input.home.players.map((p) => [p.profile.id, p.name])).toEqual([
            [spotId(0, 'a01'), 'Player a01'],
            ['1-custom', 'Custom player'],
            ['2-a01', 'Player a01'],
            ['3-custom', 'Custom player'],
            ['4-b01', 'Player b01'],
        ]);
        expect(input.away.players.map((p) => p.name)).toEqual(['x01', 'y01']);
        expect(input.neutral).toBe(false);
    });

    it('puts the visitor on the road or on a neutral court', () => {
        expect(exhibitionInput(response, { ...game, court: 'away' })).toMatchObject({
            visitorSide: 'away',
            input: { away: { name: 'Mine' }, home: { name: 'Chicago Bulls' }, neutral: false },
        });
        expect(exhibitionInput(response, { ...game, court: 'neutral' }).input.neutral).toBe(true);
    });
});
