import { playGame } from './engine';
import { gameSeed, type SeasonLeague } from './season';
import type { GameInput, League } from './types';

// Each league-season's playoffs as a list of series, played after the
// regular season. The season files have no conferences or divisions, so seeds
// are league-wide: 1 is the best record, and the top seed meets the lowest.
// Each era keeps its real number of teams, byes, series lengths and play-in.

// A series slot: a regular-season seed (1 = best record), or the winner or
// loser of an earlier series. `seed` labels the bracket seed a play-in winner takes.
export type Slot = { seed: number } | { winner: number; seed?: number } | { loser: number };
export type BestOf = 1 | 3 | 5 | 7;

export interface SeriesSpec {
    round: number;
    bestOf: BestOf;
    top: Slot;
    bottom: Slot;
}

export interface PlayoffFormat {
    // Regular-season seeds 1..qualifiers get a playoff or play-in place.
    qualifiers: number;
    // Names by round index; 'Play-in' first when there is one.
    rounds: string[];
    // In play order: a slot only refers to a lower index.
    series: SeriesSpec[];
}

export const PLAY_IN = 'Play-in';

/** Bracket positions top to bottom, so that seeds 1 and 2 can only meet in the last round. */
export const bracketOrder = (size: number): number[] => {
    let order = [1];
    while (order.length < size) {
        const pairSum = 2 * order.length + 1;
        order = order.flatMap((s) => [s, pairSum - s]);
    }
    return order;
};

const ROUND_NAMES = ['Finals', 'Semifinals', 'Quarterfinals'];

/**
 * A fixed bracket of `teams` seeds, the top `byes` of them straight into the
 * second round. `bestOf` gives each round's series length. With `playIn`,
 * seeds teams-3 to teams+4 first play for the last four places, in two pods
 * that stand in for the two conferences' 7-10 games.
 */
export const bracket = (spec: { teams: number; byes?: number; bestOf: BestOf[]; playIn?: boolean }): PlayoffFormat => {
    const t = spec.teams;
    const byes = spec.byes ?? 0;
    const first = t - byes;
    const size = byes + first / 2;
    const depth = Math.log2(size);
    if (
        !Number.isInteger(t) ||
        !Number.isInteger(byes) ||
        byes < 0 ||
        first <= 0 ||
        first % 2 !== 0 ||
        !Number.isInteger(depth) ||
        depth < 1 ||
        spec.bestOf.length !== depth + 1 ||
        (spec.playIn && t < 4)
    ) {
        throw new RangeError(`No bracket for ${t} teams with ${byes} byes and ${spec.bestOf.length} rounds`);
    }
    const roundCount = spec.bestOf.length;
    const names = Array.from({ length: roundCount }, (_, r) => ROUND_NAMES[roundCount - 1 - r] ?? 'First round');
    const series: SeriesSpec[] = [];
    let slotFor = (s: number): Slot => ({ seed: s });
    if (spec.playIn) {
        const a = [t - 3, t - 1, t + 1, t + 3];
        const b = [t - 2, t, t + 2, t + 4];
        series.push(
            { round: 0, bestOf: 1, top: { seed: a[0] }, bottom: { seed: a[1] } },
            { round: 0, bestOf: 1, top: { seed: b[0] }, bottom: { seed: b[1] } },
            { round: 0, bestOf: 1, top: { seed: a[2] }, bottom: { seed: a[3] } },
            { round: 0, bestOf: 1, top: { seed: b[2] }, bottom: { seed: b[3] } },
            { round: 0, bestOf: 1, top: { loser: 0 }, bottom: { winner: 2 } },
            { round: 0, bestOf: 1, top: { loser: 1 }, bottom: { winner: 3 } },
        );
        const won: Record<number, number> = { [t - 3]: 0, [t - 2]: 1, [t - 1]: 4, [t]: 5 };
        slotFor = (s) => (s in won ? { winner: won[s], seed: s } : { seed: s });
    }
    const offset = spec.playIn ? 1 : 0;
    let leaves: Slot[] = bracketOrder(size).map((s) => {
        if (s <= byes) return slotFor(s);
        series.push({ round: offset, bestOf: spec.bestOf[0], top: slotFor(s), bottom: slotFor(t + byes + 1 - s) });
        return { winner: series.length - 1 };
    });
    for (let k = 1; leaves.length > 1; k += 1) {
        const next: Slot[] = [];
        for (let j = 0; j < leaves.length; j += 2) {
            series.push({ round: offset + k, bestOf: spec.bestOf[k], top: leaves[j], bottom: leaves[j + 1] });
            next.push({ winner: series.length - 1 });
        }
        leaves = next;
    }
    return { qualifiers: spec.playIn ? t + 4 : t, rounds: spec.playIn ? [PLAY_IN, ...names] : names, series };
};

// 1947 and 1948: the two division winners met in a best-of-7 semifinal while
// the 2nd and 3rd places played best-of-3s for the other final place.
const BAA_1947: PlayoffFormat = {
    qualifiers: 6,
    rounds: ['Quarterfinals', 'Semifinals', 'Finals'],
    series: [
        { round: 0, bestOf: 3, top: { seed: 3 }, bottom: { seed: 4 } },
        { round: 0, bestOf: 3, top: { seed: 5 }, bottom: { seed: 6 } },
        { round: 1, bestOf: 7, top: { seed: 1 }, bottom: { seed: 2 } },
        { round: 1, bestOf: 3, top: { winner: 0 }, bottom: { winner: 1 } },
        { round: 2, bestOf: 7, top: { winner: 2 }, bottom: { winner: 3 } },
    ],
};

// 1950: twelve teams, three best-of-3 rounds down to three, one of which went
// straight to the final.
const NBA_1950: PlayoffFormat = {
    qualifiers: 12,
    rounds: ['First round', 'Quarterfinals', 'Semifinals', 'Finals'],
    series: [
        { round: 0, bestOf: 3, top: { seed: 1 }, bottom: { seed: 12 } },
        { round: 0, bestOf: 3, top: { seed: 6 }, bottom: { seed: 7 } },
        { round: 0, bestOf: 3, top: { seed: 2 }, bottom: { seed: 11 } },
        { round: 0, bestOf: 3, top: { seed: 5 }, bottom: { seed: 8 } },
        { round: 0, bestOf: 3, top: { seed: 3 }, bottom: { seed: 10 } },
        { round: 0, bestOf: 3, top: { seed: 4 }, bottom: { seed: 9 } },
        { round: 1, bestOf: 3, top: { winner: 0 }, bottom: { winner: 1 } },
        { round: 1, bestOf: 3, top: { winner: 2 }, bottom: { winner: 3 } },
        { round: 1, bestOf: 3, top: { winner: 4 }, bottom: { winner: 5 } },
        { round: 2, bestOf: 3, top: { winner: 7 }, bottom: { winner: 8 } },
        { round: 3, bestOf: 7, top: { winner: 6 }, bottom: { winner: 9 } },
    ],
};

interface FormatRow {
    league: League;
    // End years, inclusive; a null `to` runs on.
    from: number;
    to: number | null;
    format: PlayoffFormat;
    note?: string;
}

export const PLAYOFF_FORMATS: readonly FormatRow[] = [
    { league: 'BAA', from: 1947, to: 1948, format: BAA_1947 },
    { league: 'BAA', from: 1949, to: 1949, format: bracket({ teams: 8, bestOf: [3, 3, 7] }) },
    {
        league: 'NBA',
        from: 1950,
        to: 1950,
        format: NBA_1950,
        note: "In 1950 the bye into the final went to the best surviving record; here it goes to the top seed's side.",
    },
    { league: 'NBA', from: 1951, to: 1953, format: bracket({ teams: 8, bestOf: [3, 5, 7] }) },
    {
        league: 'NBA',
        from: 1954,
        to: 1954,
        format: bracket({ teams: 6, byes: 2, bestOf: [3, 3, 7] }),
        note: 'The 1954 playoffs opened with a round robin; here they are a bracket with the same teams and series lengths.',
    },
    { league: 'NBA', from: 1955, to: 1957, format: bracket({ teams: 6, byes: 2, bestOf: [3, 5, 7] }) },
    { league: 'NBA', from: 1958, to: 1960, format: bracket({ teams: 6, byes: 2, bestOf: [3, 7, 7] }) },
    { league: 'NBA', from: 1961, to: 1966, format: bracket({ teams: 6, byes: 2, bestOf: [5, 7, 7] }) },
    { league: 'NBA', from: 1967, to: 1967, format: bracket({ teams: 8, bestOf: [5, 7, 7] }) },
    { league: 'NBA', from: 1968, to: 1974, format: bracket({ teams: 8, bestOf: [7, 7, 7] }) },
    { league: 'NBA', from: 1975, to: 1976, format: bracket({ teams: 10, byes: 6, bestOf: [3, 7, 7, 7] }) },
    { league: 'NBA', from: 1977, to: 1983, format: bracket({ teams: 12, byes: 4, bestOf: [3, 7, 7, 7] }) },
    { league: 'NBA', from: 1984, to: 2002, format: bracket({ teams: 16, bestOf: [5, 7, 7, 7] }) },
    { league: 'NBA', from: 2003, to: 2020, format: bracket({ teams: 16, bestOf: [7, 7, 7, 7] }) },
    { league: 'NBA', from: 2021, to: null, format: bracket({ teams: 16, bestOf: [7, 7, 7, 7], playIn: true }) },
    { league: 'ABA', from: 1968, to: 1968, format: bracket({ teams: 8, bestOf: [5, 7, 7] }) },
    { league: 'ABA', from: 1969, to: 1975, format: bracket({ teams: 8, bestOf: [7, 7, 7] }) },
    { league: 'ABA', from: 1976, to: 1976, format: bracket({ teams: 5, byes: 3, bestOf: [3, 7, 7] }) },
];

const formatRow = (league: League, year: number): FormatRow | null =>
    PLAYOFF_FORMATS.find((row) => row.league === league && row.from <= year && year <= (row.to ?? Infinity)) ?? null;

/** The playoffs of a league-season, by its end year. */
export const playoffFormat = (league: League, year: number): PlayoffFormat | null =>
    formatRow(league, year)?.format ?? null;

/** Where the format stands in for something the sim doesn't play. */
export const playoffNote = (league: League, year: number): string | null => formatRow(league, year)?.note ?? null;

const SHORT_ROUNDS: Record<string, string> = {
    [PLAY_IN]: 'PI',
    'First round': 'R1',
    Quarterfinals: 'QF',
    Semifinals: 'SF',
    Finals: 'F',
};

export const shortRound = (name: string): string => SHORT_ROUNDS[name] ?? name;

// A played playoff game: the series' index in its format, then as PlayedGame.
export type PlayoffGame = [series: number, home: number, away: number, homeScore: number, awayScore: number];

export interface SeriesState {
    // Team indices, better regular-season rank first (it has home court); null
    // until both slots are known. Not bracket order: after an upset the
    // better-ranked side still hosts.
    teams: [number, number] | null;
    wins: [number, number];
    winner: number | null;
    loser: number | null;
}

export interface PlayoffState {
    series: SeriesState[];
    // Leading rounds with every series decided.
    roundsPlayed: number;
    champion: number | null;
    // Team -> its bracket seed: its rank for every qualifier, then the seed a play-in win gave it.
    seeds: Map<number, number>;
}

export const winsNeeded = (bestOf: BestOf): number => (bestOf + 1) / 2;

// Whether game n is at the better-ranked team: 2-2-1-1-1, 2-2-1, 1-1-1.
const HOME_GAMES: Record<BestOf, boolean[]> = {
    1: [true],
    3: [true, false, true],
    5: [true, true, false, false, true],
    7: [true, true, false, false, true, false, true],
};

// Keeps series seeds apart from the regular season's game seeds.
const PLAYOFF_SALT = 0x85ebca6b;

export const seriesSeed = (seasonSeed: number, series: number): number =>
    gameSeed((seasonSeed ^ PLAYOFF_SALT) >>> 0, series);

/** Game n of a series is played on the series' seed plus n, as in playSeries, so any game replays alone. */
export const playoffGameInput = (league: SeasonLeague, seasonSeed: number, game: PlayoffGame, n: number): GameInput => ({
    home: league.teams[game[1]],
    away: league.teams[game[2]],
    env: league.env,
    seed: (seriesSeed(seasonSeed, game[0]) + n) >>> 0,
});

/** How many games of the same series come before `games[index]`. */
export const gameInSeries = (games: PlayoffGame[], index: number): number =>
    games.slice(0, index).filter((game) => game[0] === games[index][0]).length;

/** The bracket after `games`, or null when they don't fit it. */
const walk = (format: PlayoffFormat, ranking: number[], games: PlayoffGame[]): PlayoffState | null => {
    const seeds = new Map<number, number>();
    for (let s = 1; s <= format.qualifiers; s += 1) {
        if (ranking[s - 1] === undefined) return null;
        seeds.set(ranking[s - 1], s);
    }
    const series: SeriesState[] = format.series.map(() => ({ teams: null, wins: [0, 0], winner: null, loser: null }));
    const team = (slot: Slot): number | null => {
        if ('winner' in slot) return series[slot.winner].winner;
        if ('loser' in slot) return series[slot.loser].loser;
        return ranking[slot.seed - 1] ?? null;
    };
    const matchup = (i: number): [number, number] | null => {
        const a = team(format.series[i].top);
        const b = team(format.series[i].bottom);
        if (a === null || b === null) return null;
        return ranking.indexOf(a) <= ranking.indexOf(b) ? [a, b] : [b, a];
    };

    let lastRound = 0;
    for (const [i, home, away, homeScore, awayScore] of games) {
        if (!Number.isInteger(i) || i < 0 || i >= series.length) return null;
        const spec = format.series[i];
        const state = series[i];
        if (spec.round < lastRound || state.winner !== null || homeScore === awayScore) return null;
        if (format.series.some((other, j) => other.round < spec.round && series[j].winner === null)) return null;
        lastRound = spec.round;
        state.teams ??= matchup(i);
        if (!state.teams) return null;
        const topHome = HOME_GAMES[spec.bestOf][state.wins[0] + state.wins[1]];
        const [top, bottom] = state.teams;
        if (home !== (topHome ? top : bottom) || away !== (topHome ? bottom : top)) return null;
        state.wins[homeScore > awayScore === topHome ? 0 : 1] += 1;
        const need = winsNeeded(spec.bestOf);
        if (state.wins[0] === need || state.wins[1] === need) {
            const topWon = state.wins[0] === need;
            state.winner = topWon ? top : bottom;
            state.loser = topWon ? bottom : top;
        }
    }

    format.series.forEach((spec, i) => {
        series[i].teams ??= matchup(i);
        for (const slot of [spec.top, spec.bottom]) {
            if ('winner' in slot && slot.seed !== undefined) {
                const winner = series[slot.winner].winner;
                if (winner !== null) seeds.set(winner, slot.seed);
            }
        }
    });
    let roundsPlayed = 0;
    while (
        roundsPlayed < format.rounds.length &&
        format.series.every((spec, i) => spec.round !== roundsPlayed || series[i].winner !== null)
    ) {
        roundsPlayed += 1;
    }
    return { series, roundsPlayed, champion: series[series.length - 1].winner, seeds };
};

/**
 * The bracket after `games`, or null when they don't fit it. Games are
 * stored a whole round at a time, so a round left part-played doesn't fit.
 * `ranking` is the team indices in standings order.
 */
export const playoffState = (format: PlayoffFormat, ranking: number[], games: PlayoffGame[]): PlayoffState | null => {
    const state = walk(format, ranking, games);
    if (!state || games.length === 0) return state;
    const lastRound = format.series[games[games.length - 1][0]].round;
    return format.series.every((spec, i) => spec.round > lastRound || state.series[i].winner !== null) ? state : null;
};

/** The games of the next `rounds` rounds after `games`; only the new ones. */
export const playPlayoffRounds = (
    league: SeasonLeague,
    format: PlayoffFormat,
    ranking: number[],
    seasonSeed: number,
    games: PlayoffGame[],
    rounds: number,
): PlayoffGame[] => {
    const start = playoffState(format, ranking, games);
    if (!start) throw new Error('Those playoff games do not fit the bracket');
    const all = [...games];
    const end = Math.min(start.roundsPlayed + rounds, format.rounds.length);
    for (let round = start.roundsPlayed; round < end; round += 1) {
        format.series.forEach((spec, i) => {
            if (spec.round !== round) return;
            // Again for each series: a play-in game can depend on one just played.
            const teams = walk(format, ranking, all)?.series[i].teams;
            if (!teams) throw new Error('Those playoff games do not fit the bracket');
            const need = winsNeeded(spec.bestOf);
            const wins = [0, 0];
            for (let n = 0; wins[0] < need && wins[1] < need; n += 1) {
                const topHome = HOME_GAMES[spec.bestOf][n];
                const home = topHome ? teams[0] : teams[1];
                const away = topHome ? teams[1] : teams[0];
                const result = playGame(playoffGameInput(league, seasonSeed, [i, home, away, 0, 0], n));
                all.push([i, home, away, result.home.score, result.away.score]);
                wins[result.home.score > result.away.score === topHome ? 0 : 1] += 1;
            }
        });
    }
    return all.slice(games.length);
};

export type Finish =
    | { kind: 'champion' }
    | { kind: 'lost'; round: string }
    | { kind: 'playIn' }
    | { kind: 'missed' }
    | { kind: 'none' };

/** How far `team` got in a finished bracket. */
export const playoffFinish = (format: PlayoffFormat, state: PlayoffState, team: number): Finish => {
    if (state.champion === team) return { kind: 'champion' };
    // The last loss: a 7-v-8 play-in loser can win its next game and lose again later.
    for (let i = state.series.length - 1; i >= 0; i -= 1) {
        if (state.series[i].loser !== team) continue;
        const round = format.rounds[format.series[i].round];
        return round === PLAY_IN ? { kind: 'playIn' } : { kind: 'lost', round };
    }
    return { kind: 'missed' };
};

/** `team`'s bracket seed, or null when it never reached the bracket proper. */
export const playoffSeed = (format: PlayoffFormat, state: PlayoffState, team: number): number | null => {
    const inBracket = state.series.some(
        (series, i) => format.rounds[format.series[i].round] !== PLAY_IN && series.teams?.includes(team),
    );
    return inBracket ? (state.seeds.get(team) ?? null) : null;
};
