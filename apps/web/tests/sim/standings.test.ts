import { describe, expect, it } from 'vitest';
import type { ScheduledGame } from '../../src/sim/schedule';
import { expectedWins, standings, type GameScore } from '../../src/sim/standings';

const game = (day: number, home: number, away: number): ScheduledGame => ({ day, home, away });

describe('standings', () => {
    const schedule = [game(0, 0, 1), game(0, 2, 3), game(1, 1, 2), game(1, 3, 0), game(2, 0, 2)];

    it('counts wins, losses and points, ignoring games not played yet', () => {
        const scores: GameScore[] = [
            [100, 90],
            [95, 105],
            [110, 100],
        ];
        const rows = standings(4, schedule, scores);
        expect(rows.map((r) => [r.team, r.wins, r.losses, r.pointsFor, r.pointsAgainst])).toEqual([
            [0, 1, 0, 100, 90],
            [3, 1, 0, 105, 95],
            [1, 1, 1, 200, 200],
            [2, 0, 2, 195, 215],
        ]);
        expect(rows.map((r) => r.gamesBack)).toEqual([0, 0, 0.5, 1.5]);
    });

    it('ranks a better record of the same percentage first', () => {
        // 0 wins twice by 1, 3 wins once by 30: 2-0 still leads 1-0.
        const rows = standings(4, [game(0, 0, 1), game(0, 3, 2), game(1, 0, 2)], [
            [101, 100],
            [130, 100],
            [101, 100],
        ]);
        expect(rows.slice(0, 2).map((r) => [r.team, r.gamesBack])).toEqual([
            [0, 0],
            [3, 0.5],
        ]);
    });

    it('breaks a tie in record by point differential, then by team', () => {
        const rows = standings(4, [game(0, 0, 1), game(0, 3, 2)], [
            [101, 100],
            [110, 100],
        ]);
        expect(rows.map((r) => r.team)).toEqual([3, 0, 1, 2]);
        expect(standings(3, [], []).map((r) => r.team)).toEqual([0, 1, 2]);
    });

    it('shows a team below a leader with fewer games as games ahead', () => {
        // Team 0 is 5-0, team 1 is 8-1: .889 is below 1.000, but a game up.
        const games: ScheduledGame[] = [];
        const scores: GameScore[] = [];
        for (let i = 0; i < 5; i += 1) {
            games.push(game(i, 0, 2));
            scores.push([100, 90]);
        }
        for (let i = 0; i < 9; i += 1) {
            games.push(game(i, 1, 3));
            scores.push(i === 0 ? [90, 100] : [100, 90]);
        }
        const [first, second] = standings(4, games, scores);
        expect([first.team, first.wins, first.losses]).toEqual([0, 5, 0]);
        expect([second.team, second.wins, second.losses, second.gamesBack]).toEqual([1, 8, 1, -1]);
    });

    it('gives each team the record its points predict', () => {
        const [row] = standings(2, [game(0, 0, 1)], [[110, 100]]);
        expect(row.expectedWins).toBeCloseTo(expectedWins(110, 100, 1), 10);
    });
});

describe('expectedWins', () => {
    it('predicts about 65 wins from 110 scored and 100 allowed a game', () => {
        expect(expectedWins(110 * 82, 100 * 82, 82)).toBeCloseTo(64.9, 1);
    });

    it('predicts half the games from equal points, and none from no games', () => {
        expect(expectedWins(8000, 8000, 82)).toBe(41);
        expect(expectedWins(0, 0, 0)).toBe(0);
    });
});
