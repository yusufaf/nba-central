import { describe, expect, it } from 'vitest';
import { scheduleSeason, SEASON_LENGTHS, type ScheduledGame } from '../../src/sim/schedule';

const counts = (teamCount: number, schedule: ScheduledGame[]) => {
    const games = new Array<number>(teamCount).fill(0);
    const home = new Array<number>(teamCount).fill(0);
    for (const game of schedule) {
        games[game.home] += 1;
        games[game.away] += 1;
        home[game.home] += 1;
    }
    return { games, home };
};

const meetings = (teamCount: number, schedule: ScheduledGame[]) => {
    const pairs = new Map<string, number>();
    for (const { home, away } of schedule) {
        const key = `${Math.min(home, away)}-${Math.max(home, away)}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
    for (let a = 0; a < teamCount; a += 1) {
        for (let b = a + 1; b < teamCount; b += 1) if (!pairs.has(`${a}-${b}`)) pairs.set(`${a}-${b}`, 0);
    }
    return [...pairs.values()];
};

describe('scheduleSeason', () => {
    it.each([
        [30, 82],
        [29, 82],
        [11, 82],
        [8, 60],
        [30, 20],
        [2, 82],
    ])('gives each of %i teams exactly %i games, half at home', (teamCount, gamesPerTeam) => {
        const schedule = scheduleSeason(teamCount, gamesPerTeam, 12345);
        const { games, home } = counts(teamCount, schedule);
        expect(new Set(games)).toEqual(new Set([gamesPerTeam]));
        expect(new Set(home)).toEqual(new Set([gamesPerTeam / 2]));
        const met = meetings(teamCount, schedule);
        expect(Math.max(...met) - Math.min(...met)).toBeLessThanOrEqual(1);
    });

    it.each([
        [4, 3],
        [30, 81],
    ])('gives each of %i teams %i games and a home count half a game off even', (teamCount, gamesPerTeam) => {
        const { games, home } = counts(teamCount, scheduleSeason(teamCount, gamesPerTeam, 99));
        expect(new Set(games)).toEqual(new Set([gamesPerTeam]));
        for (const count of home) expect(Math.abs(count - gamesPerTeam / 2)).toBe(0.5);
    });

    it('never has a team play twice in a day, and numbers days from 0 with no gaps', () => {
        const schedule = scheduleSeason(30, 82, 7);
        expect(schedule[0].day).toBe(0);
        for (let i = 1; i < schedule.length; i += 1) {
            expect(schedule[i].day - schedule[i - 1].day).toBeGreaterThanOrEqual(0);
            expect(schedule[i].day - schedule[i - 1].day).toBeLessThanOrEqual(1);
        }
        const byDay = new Map<number, number[]>();
        for (const { day, home, away } of schedule) byDay.set(day, [...(byDay.get(day) ?? []), home, away]);
        for (const teams of byDay.values()) expect(new Set(teams).size).toBe(teams.length);
        expect(schedule.at(-1)!.day + 1).toBeLessThanOrEqual(100);
    });

    it('gives the same schedule for a seed, and another for another seed', () => {
        expect(scheduleSeason(30, 82, 42)).toEqual(scheduleSeason(30, 82, 42));
        expect(scheduleSeason(30, 82, 42)).not.toEqual(scheduleSeason(30, 82, 43));
    });

    it('takes every offered length for any team count', () => {
        for (const length of SEASON_LENGTHS) {
            for (const teamCount of [8, 17, 23, 30]) expect(() => scheduleSeason(teamCount, length, 1)).not.toThrow();
        }
    });

    it.each([
        [11, 41],
        [1, 82],
        [30, 0],
        [2.5, 4],
    ])('refuses %i teams of %i games', (teamCount, gamesPerTeam) => {
        expect(() => scheduleSeason(teamCount, gamesPerTeam, 1)).toThrow(RangeError);
    });
});
