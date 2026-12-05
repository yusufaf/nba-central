import { describe, expect, it } from 'vitest';
import { playGame } from '../../src/sim/engine';
import { scheduleSeason } from '../../src/sim/schedule';
import { playSeasonGames, seasonGameInput, USER_TEAM, withMatchups, type PlayedGame, type SeasonLeague } from '../../src/sim/season';
import { finishText, ordinal, seasonLeaders, type SeasonLeaders } from '../../src/sim/summary';
import { modernEnv, team } from './fixtures';

const league: SeasonLeague = {
    teams: Array.from({ length: 6 }, (_, i) => team(`T${i}`, { off: 1.05 - i * 0.02, def: 0.95 + i * 0.02 })),
    env: modernEnv,
};
const SEED = 31;
const schedule = scheduleSeason(league.teams.length, 20, SEED);
const played = withMatchups(schedule, 0, playSeasonGames(league, schedule, SEED, 0, schedule.length));

// The leaders worked out here from the box scores, independently of seasonLeaders' bookkeeping.
const expected = (games: PlayedGame[], who: number): SeasonLeaders => {
    const rows: Record<string, { name: string; games: number; pts: number; reb: number; ast: number }> = {};
    let teamGames = 0;
    games.forEach(([, home, away], i) => {
        if (home !== who && away !== who) return;
        teamGames += 1;
        const result = playGame(seasonGameInput(league, schedule, SEED, i));
        for (const p of (home === who ? result.home : result.away).players) {
            if (p.filler || p.min === 0) continue;
            rows[p.id] ??= { name: p.name, games: 0, pts: 0, reb: 0, ast: 0 };
            rows[p.id].games += 1;
            rows[p.id].pts += p.pts;
            rows[p.id].reb += p.orb + p.drb;
            rows[p.id].ast += p.ast;
        }
    });
    const eligible = Object.values(rows).filter((r) => r.games * 2 >= teamGames);
    const top = (stat: 'pts' | 'reb' | 'ast') => {
        const best = eligible.reduce((a, b) => (b[stat] / b.games > a[stat] / a.games ? b : a));
        return { name: best.name, perGame: best[stat] / best.games };
    };
    return { points: top('pts'), rebounds: top('reb'), assists: top('ast') };
};

const closeTo = (leaders: SeasonLeaders, want: SeasonLeaders) => {
    for (const stat of ['points', 'rebounds', 'assists'] as const) {
        expect(leaders[stat]?.name).toBe(want[stat]?.name);
        expect(leaders[stat]?.perGame).toBeCloseTo(want[stat]!.perGame, 9);
    }
};

describe('seasonLeaders', () => {
    it("finds the team's per-game leaders from the replayed games", () => {
        const leaders = seasonLeaders(league, schedule, SEED, played);
        closeTo(leaders, expected(played, USER_TEAM));
        expect(leaders.points!.perGame).toBeGreaterThan(0);
    });

    it('works for any team', () => {
        closeTo(seasonLeaders(league, schedule, SEED, played, 3), expected(played, 3));
    });

    it('has none before a game is played', () => {
        expect(seasonLeaders(league, schedule, SEED, [])).toEqual({ points: null, rebounds: null, assists: null });
    });

    it("has none when one of the team's games no longer replays to its score", () => {
        const mine = played.findIndex(([, home, away]) => home === USER_TEAM || away === USER_TEAM);
        const tampered = played.map((g, i): PlayedGame => (i === mine ? [g[0], g[1], g[2], g[3] + 1, g[4]] : g));
        expect(seasonLeaders(league, schedule, SEED, tampered)).toEqual({ points: null, rebounds: null, assists: null });

        const other = played.findIndex(([, home, away]) => home !== USER_TEAM && away !== USER_TEAM);
        const elsewhere = played.map((g, i): PlayedGame => (i === other ? [g[0], g[1], g[2], g[3] + 1, g[4]] : g));
        expect(seasonLeaders(league, schedule, SEED, elsewhere)).toEqual(seasonLeaders(league, schedule, SEED, played));
    });
});

describe('finishText', () => {
    it('says how far the team got', () => {
        expect(finishText({ kind: 'champion' })).toBe('Won the title');
        expect(finishText({ kind: 'lost', round: 'Finals' })).toBe('Lost in the Finals');
        expect(finishText({ kind: 'lost', round: 'First round' })).toBe('Lost in the first round');
        expect(finishText({ kind: 'lost', round: 'Semifinals' })).toBe('Lost in the semifinals');
        expect(finishText({ kind: 'playIn' })).toBe('Lost in the play-in');
        expect(finishText({ kind: 'missed' })).toBe('Missed the playoffs');
        expect(finishText({ kind: 'none' })).toBe('Final standings');
    });
});

describe('ordinal', () => {
    it('adds the English suffix', () => {
        expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
            '1st',
            '2nd',
            '3rd',
            '4th',
            '11th',
            '12th',
            '13th',
            '21st',
            '22nd',
            '23rd',
            '101st',
            '111th',
        ]);
    });
});
