import { describe, expect, it } from 'vitest';
import { playGame } from '../../src/sim/engine';
import {
    bracket,
    bracketOrder,
    gameInSeries,
    PLAY_IN,
    playoffFinish,
    playoffFormat,
    playoffGameInput,
    playoffNote,
    playoffSeed,
    playoffState,
    playPlayoffRounds,
    shortRound,
    winsNeeded,
    type PlayoffFormat,
    type PlayoffGame,
    type Slot,
} from '../../src/sim/playoffs';
import type { SeasonLeague } from '../../src/sim/season';
import type { League } from '../../src/sim/types';
import { modernEnv, team } from './fixtures';

const format = (league: League, year: number): PlayoffFormat => {
    const f = playoffFormat(league, year);
    if (!f) throw new Error(`no format for ${league} ${year}`);
    return f;
};

const seedOf = (slot: Slot): number | null => ('winner' in slot || 'loser' in slot ? null : slot.seed);
const firstRound = (f: PlayoffFormat, round: number) => f.series.filter((s) => s.round === round);

describe('bracketOrder', () => {
    it('keeps seeds 1 and 2 apart until the last round', () => {
        expect(bracketOrder(2)).toEqual([1, 2]);
        expect(bracketOrder(4)).toEqual([1, 4, 2, 3]);
        expect(bracketOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    });
});

describe('bracket', () => {
    it('refuses a field that does not halve to one', () => {
        expect(() => bracket({ teams: 7, bestOf: [7, 7, 7] })).toThrow(RangeError);
        expect(() => bracket({ teams: 12, bestOf: [7, 7, 7, 7] })).toThrow(RangeError);
        expect(() => bracket({ teams: 16, bestOf: [7, 7, 7] })).toThrow(RangeError);
    });
});

describe('playoff formats', () => {
    it('BAA 1947 and 1948: the division winners meet in a semifinal', () => {
        expect(format('BAA', 1947)).toEqual({
            qualifiers: 6,
            rounds: ['Quarterfinals', 'Semifinals', 'Finals'],
            series: [
                { round: 0, bestOf: 3, top: { seed: 3 }, bottom: { seed: 4 } },
                { round: 0, bestOf: 3, top: { seed: 5 }, bottom: { seed: 6 } },
                { round: 1, bestOf: 7, top: { seed: 1 }, bottom: { seed: 2 } },
                { round: 1, bestOf: 3, top: { winner: 0 }, bottom: { winner: 1 } },
                { round: 2, bestOf: 7, top: { winner: 2 }, bottom: { winner: 3 } },
            ],
        });
        expect(format('BAA', 1948)).toBe(format('BAA', 1947));
    });

    it('NBA 1984: 16 teams, best-of-5 first round', () => {
        const f = format('NBA', 1984);
        expect(f.qualifiers).toBe(16);
        expect(f.rounds).toEqual(['First round', 'Quarterfinals', 'Semifinals', 'Finals']);
        expect(f.series).toHaveLength(15);
        const first = firstRound(f, 0);
        expect(first.map((s) => [seedOf(s.top), seedOf(s.bottom)])).toEqual([
            [1, 16],
            [8, 9],
            [4, 13],
            [5, 12],
            [2, 15],
            [7, 10],
            [3, 14],
            [6, 11],
        ]);
        expect(first.every((s) => s.bestOf === 5)).toBe(true);
        expect(f.series.filter((s) => s.round > 0).every((s) => s.bestOf === 7)).toBe(true);
        expect(firstRound(format('NBA', 2002), 0)[0].bestOf).toBe(5);
        expect(firstRound(format('NBA', 2003), 0)[0].bestOf).toBe(7);
    });

    it('NBA 2021 on: a play-in for seeds 13-20 in two pods', () => {
        const f = format('NBA', 2021);
        expect(f.qualifiers).toBe(20);
        expect(f.rounds).toEqual([PLAY_IN, 'First round', 'Quarterfinals', 'Semifinals', 'Finals']);
        expect(f.series.slice(0, 6)).toEqual([
            { round: 0, bestOf: 1, top: { seed: 13 }, bottom: { seed: 15 } },
            { round: 0, bestOf: 1, top: { seed: 14 }, bottom: { seed: 16 } },
            { round: 0, bestOf: 1, top: { seed: 17 }, bottom: { seed: 19 } },
            { round: 0, bestOf: 1, top: { seed: 18 }, bottom: { seed: 20 } },
            { round: 0, bestOf: 1, top: { loser: 0 }, bottom: { winner: 2 } },
            { round: 0, bestOf: 1, top: { loser: 1 }, bottom: { winner: 3 } },
        ]);
        const first = firstRound(f, 1);
        expect(first.map((s) => [s.top, s.bottom])).toEqual([
            [{ seed: 1 }, { winner: 5, seed: 16 }],
            [{ seed: 8 }, { seed: 9 }],
            [{ seed: 4 }, { winner: 0, seed: 13 }],
            [{ seed: 5 }, { seed: 12 }],
            [{ seed: 2 }, { winner: 4, seed: 15 }],
            [{ seed: 7 }, { seed: 10 }],
            [{ seed: 3 }, { winner: 1, seed: 14 }],
            [{ seed: 6 }, { seed: 11 }],
        ]);
        expect(format('NBA', 2020).qualifiers).toBe(16);
        expect(format('NBA', 2020).rounds[0]).toBe('First round');
        expect(format('NBA', 2027)).toBe(f);
    });

    it('byes: 1975, 1977 and ABA 1976', () => {
        const f1975 = format('NBA', 1975);
        expect(firstRound(f1975, 0).map((s) => [seedOf(s.top), seedOf(s.bottom), s.bestOf])).toEqual([
            [8, 9, 3],
            [7, 10, 3],
        ]);
        expect(firstRound(f1975, 1).map((s) => seedOf(s.top))).toEqual([1, 4, 2, 3]);
        const f1977 = format('NBA', 1977);
        expect(f1977.qualifiers).toBe(12);
        expect(firstRound(f1977, 0)).toHaveLength(4);
        expect(firstRound(f1977, 0).every((s) => s.bestOf === 3)).toBe(true);
        const aba1976 = format('ABA', 1976);
        expect(aba1976.qualifiers).toBe(5);
        expect(firstRound(aba1976, 0).map((s) => [seedOf(s.top), seedOf(s.bottom), s.bestOf])).toEqual([[4, 5, 3]]);
        expect(firstRound(format('ABA', 1968), 0)[0].bestOf).toBe(5);
        expect(firstRound(format('ABA', 1969), 0)[0].bestOf).toBe(7);
    });

    it('approximates 1950 and 1954, with a note', () => {
        const f1950 = format('NBA', 1950);
        expect(f1950.qualifiers).toBe(12);
        expect(f1950.rounds).toEqual(['First round', 'Quarterfinals', 'Semifinals', 'Finals']);
        expect(f1950.series.map((s) => [s.round, s.bestOf, s.top, s.bottom])).toEqual([
            [0, 3, { seed: 1 }, { seed: 12 }],
            [0, 3, { seed: 6 }, { seed: 7 }],
            [0, 3, { seed: 2 }, { seed: 11 }],
            [0, 3, { seed: 5 }, { seed: 8 }],
            [0, 3, { seed: 3 }, { seed: 10 }],
            [0, 3, { seed: 4 }, { seed: 9 }],
            [1, 3, { winner: 0 }, { winner: 1 }],
            [1, 3, { winner: 2 }, { winner: 3 }],
            [1, 3, { winner: 4 }, { winner: 5 }],
            [2, 3, { winner: 7 }, { winner: 8 }],
            [3, 7, { winner: 6 }, { winner: 9 }],
        ]);
        expect(playoffNote('NBA', 1950)).toMatch(/bye/);
        expect(format('NBA', 1954)).toEqual(bracket({ teams: 6, byes: 2, bestOf: [3, 3, 7] }));
        expect(playoffNote('NBA', 1954)).toMatch(/round robin/);
        expect(playoffNote('NBA', 1996)).toBeNull();
    });

    // The smallest league each era has in the season files.
    const smallest = (league: League, year: number): number => {
        if (league === 'BAA') return 8;
        if (league === 'ABA') return year === 1976 ? 9 : 10;
        if (year === 1950) return 17;
        if (year <= 1953) return 10;
        if (year <= 1955) return 9;
        if (year <= 1966) return 8;
        if (year === 1967) return 10;
        if (year <= 1974) return 12;
        if (year <= 1976) return 18;
        if (year <= 1983) return 22;
        return 23;
    };
    const years: [League, number][] = [
        ...[1947, 1948, 1949].map((y): [League, number] => ['BAA', y]),
        ...Array.from({ length: 2027 - 1950 + 1 }, (_, i): [League, number] => ['NBA', 1950 + i]),
        ...Array.from({ length: 9 }, (_, i): [League, number] => ['ABA', 1968 + i]),
    ];

    it.each(years)('%s %i is a well-formed bracket that fits the league', (league, year) => {
        const f = format(league, year);
        f.series.forEach((s, i) => {
            for (const slot of [s.top, s.bottom]) {
                if ('winner' in slot) expect(slot.winner).toBeLessThan(i);
                if ('loser' in slot) expect(slot.loser).toBeLessThan(i);
            }
        });
        const seeds = f.series.flatMap((s) => [seedOf(s.top), seedOf(s.bottom)]).filter((s) => s !== null);
        expect([...seeds].sort((a, b) => a - b)).toEqual(Array.from({ length: f.qualifiers }, (_, i) => i + 1));
        const last = Math.max(...f.series.map((s) => s.round));
        expect(f.rounds).toHaveLength(last + 1);
        expect(f.series.filter((s) => s.round === last)).toHaveLength(1);
        expect(f.qualifiers).toBeLessThanOrEqual(smallest(league, year));
    });

    it('has no format outside the leagues’ years', () => {
        expect(playoffFormat('NBA', 1949)).toBeNull();
        expect(playoffFormat('ABA', 1977)).toBeNull();
        expect(playoffFormat('BAA', 1950)).toBeNull();
    });

    it('shortens round names', () => {
        expect([PLAY_IN, 'First round', 'Quarterfinals', 'Semifinals', 'Finals'].map(shortRound)).toEqual([
            'PI',
            'R1',
            'QF',
            'SF',
            'F',
        ]);
    });
});

// Twenty teams, best first.
const league: SeasonLeague = {
    teams: Array.from({ length: 22 }, (_, i) => team(`T${i}`, { off: 1.15 - i * 0.012, def: 0.85 + i * 0.012 })),
    env: modernEnv,
};
const ranking = Array.from({ length: 22 }, (_, i) => i);
const f2021 = format('NBA', 2021);
const SEED = 7;
const full = playPlayoffRounds(league, f2021, ranking, SEED, [], 5);

describe('playPlayoffRounds', () => {
    it('plays every series to its end', () => {
        const state = playoffState(f2021, ranking, full);
        expect(state).not.toBeNull();
        expect(state!.roundsPlayed).toBe(5);
        expect(state!.champion).not.toBeNull();
        f2021.series.forEach((spec, i) => {
            const s = state!.series[i];
            const need = winsNeeded(spec.bestOf);
            expect(Math.max(...s.wins)).toBe(need);
            expect(Math.min(...s.wins)).toBeLessThan(need);
            const count = full.filter((g) => g[0] === i).length;
            expect(count).toBeGreaterThanOrEqual(need);
            expect(count).toBeLessThanOrEqual(spec.bestOf);
        });
        expect(state!.series[4].teams?.slice().sort()).toEqual(
            [state!.series[0].loser!, state!.series[2].winner!].sort(),
        );
        expect(state!.seeds.get(state!.series[0].winner!)).toBe(13);
        expect(state!.seeds.get(state!.series[1].winner!)).toBe(14);
        expect(state!.seeds.get(state!.series[4].winner!)).toBe(15);
        expect(state!.seeds.get(state!.series[5].winner!)).toBe(16);
    });

    it('gives the better-ranked team games 1, 2, 5 and 7 of a best-of-7', () => {
        const state = playoffState(f2021, ranking, full)!;
        const i = f2021.series.findIndex((s) => s.bestOf === 7);
        const better = state.series[i].teams![0];
        full.filter((g) => g[0] === i).forEach((g, n) => expect(g[1] === better).toBe([0, 1, 4, 6].includes(n)));
    });

    it('replays from the seed, a round at a time as all at once', () => {
        expect(playPlayoffRounds(league, f2021, ranking, SEED, [], 5)).toEqual(full);
        expect(playPlayoffRounds(league, f2021, ranking, SEED + 1, [], 5)).not.toEqual(full);
        let games: PlayoffGame[] = [];
        for (let r = 0; r < 5; r += 1) games = [...games, ...playPlayoffRounds(league, f2021, ranking, SEED, games, 1)];
        expect(games).toEqual(full);
        expect(playPlayoffRounds(league, f2021, ranking, SEED, full, 1)).toEqual([]);
    });

    it('replays any game alone', () => {
        full.forEach((g, k) => {
            const result = playGame(playoffGameInput(league, SEED, g, gameInSeries(full, k)));
            expect([result.home.score, result.away.score]).toEqual([g[3], g[4]]);
        });
    });

    it('refuses a part-played round', () => {
        const partial = full.slice(0, full.length - 1);
        expect(() => playPlayoffRounds(league, f2021, ranking, SEED, partial, 1)).toThrow();
    });
});

describe('playoffState', () => {
    it('knows the first matchups before any game', () => {
        const state = playoffState(f2021, ranking, [])!;
        expect(state.roundsPlayed).toBe(0);
        expect(state.series[0].teams).toEqual([12, 14]);
        expect(state.series[4].teams).toBeNull();
        expect(state.series[6].teams).toBeNull();
        expect(state.series[7].teams).toEqual([7, 8]);
        expect(state.champion).toBeNull();
        expect([...state.seeds]).toEqual(Array.from({ length: 20 }, (_, i) => [i, i + 1]));
    });

    it('rejects games that do not fit the bracket', () => {
        const swapped = full.map((g, k): PlayoffGame => (k === 10 ? [g[0], g[2], g[1], g[4], g[3]] : g));
        expect(playoffState(f2021, ranking, swapped)).toBeNull();
        const decided = full.findIndex((g, k) => k > 0 && g[0] !== full[k - 1][0]) - 1;
        const extra = [...full.slice(0, decided + 1), full[decided], ...full.slice(decided + 1)];
        expect(playoffState(f2021, ranking, extra)).toBeNull();
        expect(playoffState(f2021, ranking, full.slice(0, -1))).toBeNull();
        const tied = full.map((g, k): PlayoffGame => (k === 0 ? [g[0], g[1], g[2], 100, 100] : g));
        expect(playoffState(f2021, ranking, tied)).toBeNull();
        expect(playoffState(f2021, ranking, [[99, 0, 1, 100, 90]])).toBeNull();
        const firstR1 = full.findIndex((g) => f2021.series[g[0]].round === 1);
        const early = [full[firstR1], ...full.slice(0, firstR1), ...full.slice(firstR1 + 1)];
        expect(playoffState(f2021, ranking, early)).toBeNull();
    });
});

// A series between `teams` (better-ranked first) that the first or the second team wins in the fewest games.
const sweep = (series: number, teams: [number, number], topWins: boolean, bestOf: 1 | 7): PlayoffGame[] => {
    const homes = bestOf === 1 ? [true] : [true, true, false, false];
    return homes.map((topHome) => {
        const [home, away] = topHome ? teams : [teams[1], teams[0]];
        const homeWins = topWins === topHome;
        return [series, home, away, homeWins ? 101 : 99, homeWins ? 99 : 101];
    });
};

describe('playoffFinish and playoffSeed', () => {
    const state = playoffState(f2021, ranking, full)!;

    it('names the champion, a Finals loser and a play-in loser', () => {
        expect(playoffFinish(f2021, state, state.champion!)).toEqual({ kind: 'champion' });
        const finals = state.series[state.series.length - 1];
        expect(playoffFinish(f2021, state, finals.loser!)).toEqual({ kind: 'lost', round: 'Finals' });
        const out = state.series[2].loser!;
        expect(playoffFinish(f2021, state, out)).toEqual({ kind: 'playIn' });
        expect(playoffSeed(f2021, state, out)).toBeNull();
    });

    it('takes the last loss of a team that lost a play-in game and went on', () => {
        // Rank 13 (index 12) loses to rank 15, beats the 17-19 winner, then loses in the first round.
        const playIn = [
            ...sweep(0, [12, 14], false, 1),
            ...sweep(1, [13, 15], true, 1),
            ...sweep(2, [16, 18], true, 1),
            ...sweep(3, [17, 19], true, 1),
            ...sweep(4, [12, 16], true, 1),
            ...sweep(5, [15, 17], true, 1),
        ];
        const afterPlayIn = playoffState(f2021, ranking, playIn)!;
        expect(afterPlayIn.series[4].winner).toBe(12);
        const firstRoundGames = afterPlayIn.series.flatMap((s, i) =>
            f2021.series[i].round === 1 ? sweep(i, s.teams!, s.teams![0] !== 12, 7) : [],
        );
        const s = playoffState(f2021, ranking, [...playIn, ...firstRoundGames])!;
        expect(s.roundsPlayed).toBe(2);
        expect(playoffFinish(f2021, s, 12)).toEqual({ kind: 'lost', round: 'First round' });
        expect(playoffSeed(f2021, s, 12)).toBe(15);
    });

    it('says a team below the play-in missed the playoffs', () => {
        expect(playoffFinish(f2021, state, 20)).toEqual({ kind: 'missed' });
        expect(playoffSeed(f2021, state, 20)).toBeNull();
    });

    it('BAA 1947: seeds 1 and 2 meet in a best-of-7 semifinal', () => {
        const f = format('BAA', 1947);
        const games = playPlayoffRounds(league, f, ranking, SEED, [], 3);
        const state = playoffState(f, ranking, games)!;
        expect(state.series[2].teams).toEqual([0, 1]);
        expect(games.filter((g) => g[0] === 2).length).toBeGreaterThanOrEqual(4);
    });
});
