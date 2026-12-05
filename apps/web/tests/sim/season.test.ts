import { describe, expect, it } from 'vitest';
import { playGame } from '../../src/sim/engine';
import { scheduleSeason } from '../../src/sim/schedule';
import {
    DAYS_PER_WEEK,
    endOfDays,
    gameSeed,
    playSeasonGames,
    seasonGameInput,
    seasonLeague,
    USER_TEAM,
} from '../../src/sim/season';
import { standings } from '../../src/sim/standings';
import type { SimSeasonProfilesResponse, SimSeasonSide } from '../../src/sim/types';
import { modernEnv, profile } from './fixtures';

const MINUTES = [34, 33, 32, 31, 30, 22, 18, 16, 14, 10];

const side = (code: string, skill: number): SimSeasonSide => ({
    code,
    name: `Team ${code}`,
    league: 'NBA',
    year: 2016,
    label: '2015-16',
    players: MINUTES.map((mpg, i) => ({
        id: `${code.toLowerCase()}${i}`,
        name: `${code} ${i}`,
        profile: profile(`${code.toLowerCase()}${i}`, mpg, { off: skill, def: 2 - skill }),
    })),
    missing: 0,
});

const response: SimSeasonProfilesResponse = {
    version: 1,
    env: modernEnv,
    replacement: { ...profile('replacement', 12), season: null },
    players: ['a01', 'custom', 'b01', 'c01', 'd01'].map((id) => ({
        id,
        name: id === 'custom' ? null : `Player ${id}`,
        profile: profile(id, 34),
    })),
    replaced: { code: 'CHI', name: 'Team CHI', league: 'NBA', year: 2016, label: '2015-16' },
    teams: [side('BOS', 1.05), side('LAL', 1), side('NYK', 0.95), side('SAS', 1.1), side('GSW', 0.9)],
};

const league = seasonLeague(response, 'My team');
const SEED = 2024;
const schedule = scheduleSeason(league.teams.length, 20, SEED);

describe('seasonLeague', () => {
    it("puts the user's team first, then the season's teams in order", () => {
        expect(USER_TEAM).toBe(0);
        expect(league.teams.map((t) => t.name)).toEqual(['My team', 'Team BOS', 'Team LAL', 'Team NYK', 'Team SAS', 'Team GSW']);
        expect(league.teams[0].players.map((p) => [p.name, p.profile.id])).toEqual([
            ['Player a01', '0-a01'],
            ['Custom player', '1-custom'],
            ['Player b01', '2-b01'],
            ['Player c01', '3-c01'],
            ['Player d01', '4-d01'],
        ]);
        expect(league.teams[1].players[0].profile.id).toBe('0-bos0');
        expect(league.teams[1].replacement).toBe(response.replacement);
        expect(league.env).toBe(modernEnv);
    });
});

describe('playSeasonGames', () => {
    const whole = playSeasonGames(league, schedule, SEED, 0, schedule.length);

    it('plays the same season a day at a time as all at once', () => {
        const chunked = [];
        for (let from = 0; from < schedule.length; ) {
            const to = endOfDays(schedule, from, 1);
            chunked.push(...playSeasonGames(league, schedule, SEED, from, to));
            from = to;
        }
        expect(chunked).toEqual(whole);
    });

    it("replays any one game's box score from its seed alone", () => {
        for (const i of [0, 17, schedule.length - 1]) {
            const result = playGame(seasonGameInput(league, schedule, SEED, i));
            expect([result.home.score, result.away.score]).toEqual(whole[i]);
            expect(result.seed).toBe(gameSeed(SEED, i));
            expect(result.home.name).toBe(league.teams[schedule[i].home].name);
        }
    });

    it('ends in standings that account for every game', () => {
        const rows = standings(league.teams.length, schedule, whole);
        expect(rows.reduce((sum, r) => sum + r.wins, 0)).toBe(schedule.length);
        expect(rows.every((r) => r.wins + r.losses === 20)).toBe(true);
    });

    it('stops at the end of the schedule', () => {
        expect(playSeasonGames(league, schedule, SEED, schedule.length - 2, schedule.length + 10)).toHaveLength(2);
    });
});

describe('gameSeed', () => {
    it('gives every game of a season its own unsigned 32-bit seed', () => {
        const seeds = Array.from({ length: 1230 }, (_, i) => gameSeed(4_000_000_000, i));
        expect(new Set(seeds).size).toBe(1230);
        expect(seeds.every((s) => Number.isInteger(s) && s >= 0 && s < 2 ** 32)).toBe(true);
    });
});

describe('endOfDays', () => {
    it('ends a day, a week, or the season', () => {
        const end = endOfDays(schedule, 0, 1);
        expect(schedule.slice(0, end).every((g) => g.day === 0)).toBe(true);
        expect(schedule[end].day).toBe(1);

        const week = endOfDays(schedule, end, DAYS_PER_WEEK);
        expect(schedule[week - 1].day).toBe(DAYS_PER_WEEK);
        expect(schedule[week]?.day ?? Infinity).toBeGreaterThan(DAYS_PER_WEEK);

        expect(endOfDays(schedule, 0, 10_000)).toBe(schedule.length);
        expect(endOfDays(schedule, schedule.length, 1)).toBe(schedule.length);
    });
});
