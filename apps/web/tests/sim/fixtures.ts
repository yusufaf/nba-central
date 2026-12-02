import type { IndexStat, SimEnv, SimProfile, SimTeam } from '../../src/sim/types';

// Round, made-up host seasons in the shape the profiles endpoint returns.
export const modernEnv: SimEnv = {
    league: 'NBA',
    year: 2016,
    pace: 96,
    ppg: 103,
    minutes: 241,
    fga: 84,
    fg2Pct: 0.49,
    fg3Pct: 0.355,
    fg3Share: 0.29,
    ftPct: 0.76,
    ftRate: 0.27,
    tovRate: 0.125,
    orbPct: 0.24,
    rebPerMiss: 0.98,
    astRate: 0.58,
    stlRate: 0.068,
    blkRate: 0.082,
    pfRate: 0.17,
    imputed: false,
};

export const noLineEnv: SimEnv = {
    ...modernEnv,
    league: 'NBA',
    year: 1965,
    pace: 112,
    ppg: 110,
    fg2Pct: 0.43,
    fg3Pct: null,
    fg3Share: 0,
    imputed: true,
};

const STATS: IndexStat[] = ['usage', 'fg2', 'fg3', 'fg3Share', 'ft', 'ftRate', 'tov', 'orb', 'drb', 'ast', 'stl', 'blk', 'pf', 'def', 'off'];

export const profile = (id: string, mpg: number, indices: Partial<Record<IndexStat, number>> = {}): SimProfile => ({
    id,
    season: { league: 'NBA', year: 2016 },
    mpg,
    indices: { ...Object.fromEntries(STATS.map((stat) => [stat, 1])), ...indices } as Record<IndexStat, number>,
});

// A ten-man rotation that adds up to 240 minutes.
const ROTATION = [34, 33, 32, 31, 30, 22, 18, 16, 14, 10];

export const team = (name: string, indices: Partial<Record<IndexStat, number>> = {}, minutes = ROTATION): SimTeam => ({
    name,
    players: minutes.map((mpg, i) => ({ profile: profile(`${name}-${i}`, mpg, indices), name: `${name} ${i + 1}` })),
    replacement: { ...profile('replacement', 12), season: null },
});
