import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION, offensiveReboundChance, playGame, ratesFor } from '../../src/sim/engine';
import { playSeries } from '../../src/sim/series';
import type { BoxLine, TeamResult } from '../../src/sim/types';
import { modernEnv, noLineEnv, profile, team } from './fixtures';

const game = (seed: number, env = modernEnv) => playGame({ home: team('H'), away: team('A'), env, seed });

const checkBox = (side: TeamResult) => {
    for (const p of side.players) {
        expect(p.pts).toBe(2 * p.fgm + p.fg3m + p.ftm);
        expect(p.fgm).toBeLessThanOrEqual(p.fga);
        expect(p.fg3m).toBeLessThanOrEqual(p.fg3a);
        expect(p.fg3a).toBeLessThanOrEqual(p.fga);
        expect(p.ftm).toBeLessThanOrEqual(p.fta);
        expect(p.pf).toBeLessThanOrEqual(6);
    }
    for (const key of Object.keys(side.totals) as (keyof BoxLine)[]) {
        expect(side.totals[key]).toBe(side.players.reduce((sum, p) => sum + p[key], 0));
    }
    expect(side.score).toBe(side.totals.pts);
    expect(side.periods.reduce((sum, n) => sum + n, 0)).toBe(side.score);
};

describe('playGame', () => {
    it('plays the same game for the same seed, and another for another', () => {
        expect(game(42)).toEqual(game(42));
        expect(game(42)).not.toEqual(game(43));
        expect(game(42).engineVersion).toBe(ENGINE_VERSION);
    });

    it('keeps the box score consistent', () => {
        for (let seed = 1; seed <= 50; seed++) {
            const result = game(seed);
            checkBox(result.home);
            checkBox(result.away);
            expect(result.home.score).not.toBe(result.away.score);
            expect(result.home.periods).toHaveLength(4 + result.overtimes);
            for (const side of [result.home, result.away]) {
                expect(side.totals.min).toBe(240 + 25 * result.overtimes);
            }
        }
    });

    it('plays overtime until someone wins', () => {
        const overtime = Array.from({ length: 400 }, (_, i) => game(i)).find((g) => g.overtimes > 0);
        expect(overtime).toBeDefined();
        expect(overtime!.home.periods.length).toBe(4 + overtime!.overtimes);
    });

    it('takes no threes in a season without the line', () => {
        for (let seed = 1; seed <= 20; seed++) {
            const { home, away } = game(seed, noLineEnv);
            expect(home.totals.fg3a + away.totals.fg3a).toBe(0);
        }
    });

    it('marks the starters and the reserves', () => {
        const result = playGame({ home: team('H', {}, [38, 38, 38, 38, 38]), away: team('A'), env: modernEnv, seed: 1 });
        expect(result.home.players.filter((p) => p.starter)).toHaveLength(5);
        expect(result.home.players.filter((p) => p.filler).map((p) => p.name)).toEqual(['Reserve 1']);
    });
});

describe('playGame with fouls', () => {
    it('sits a player once he fouls out, and plays someone else in his minutes', () => {
        const hackers = team('H', { pf: 2.5 });
        const games = Array.from({ length: 200 }, (_, seed) => playGame({ home: hackers, away: team('A'), env: modernEnv, seed }));
        const fouledOut = games.flatMap((g) => g.home.players.filter((p) => p.pf >= 6));
        expect(fouledOut.length).toBeGreaterThan(20);
        for (const g of games) {
            expect(g.home.totals.min).toBe(240 + 25 * g.overtimes);
            for (const p of g.home.players) expect(p.pf).toBeLessThanOrEqual(6);
        }
        // Fouled-out starters lose minutes against their plan.
        const starterMinutes = (pick: (g: (typeof games)[number]) => number) => games.reduce((n, g) => n + pick(g), 0);
        const fouledStarters = starterMinutes((g) => g.home.players.filter((p) => p.starter && p.pf >= 6).reduce((n, p) => n + p.min, 0));
        const count = starterMinutes((g) => g.home.players.filter((p) => p.starter && p.pf >= 6).length);
        expect(fouledStarters / count).toBeLessThan(31);
    });

    it('lets a five that fouls more commit more fouls and send its opponents to the line more', () => {
        const totals = (pf: number) => {
            const games = Array.from({ length: 300 }, (_, seed) =>
                playGame({ home: team('H', { pf }), away: team('A'), env: modernEnv, seed }),
            );
            return {
                fouls: games.reduce((n, g) => n + g.home.totals.pf, 0),
                opponentFta: games.reduce((n, g) => n + g.away.totals.fta, 0),
            };
        };
        const average = totals(1);
        const hacking = totals(1.5);
        expect(hacking.fouls).toBeGreaterThan(average.fouls * 1.15);
        expect(hacking.opponentFta).toBeGreaterThan(average.opponentFta * 1.15);
    });

    it('plays average for an index the payload left out or broke', () => {
        const broken = team('H');
        broken.players = broken.players.map((p, i) => ({
            ...p,
            profile: { ...p.profile, mpg: i === 0 ? Number.NaN : p.profile.mpg, indices: { ...p.profile.indices, fg2: Number.NaN, off: undefined as unknown as number } },
        }));
        const result = playGame({ home: broken, away: team('A'), env: modernEnv, seed: 3 });
        expect(result.home.score).toBeGreaterThan(60);
        expect(result.home.totals.min).toBe(240 + 25 * result.overtimes);
    });
});

describe('playGame over many seeds', () => {
    const series = (home = team('H'), away = team('A'), neutral = true) =>
        playSeries({ home, away, env: modernEnv, neutral }, 2000, 1);

    it('splits evenly between two average teams on a neutral court, near the host season', () => {
        const even = series();
        expect(even.homeWinShare).toBeGreaterThan(0.46);
        expect(even.homeWinShare).toBeLessThan(0.54);
        const ppg = (even.homePoints + even.awayPoints) / 2;
        expect(Math.abs(ppg - modernEnv.ppg)).toBeLessThan(modernEnv.ppg * 0.08);
        expect(even.marginSd).toBeGreaterThan(9);
        expect(even.marginSd).toBeLessThan(17);
    });

    it('gives home court a few points', () => {
        const home = series(team('H'), team('A'), false);
        expect(home.margin).toBeGreaterThan(1.5);
        expect(home.margin).toBeLessThan(5);
    });

    it('lets the better shooting team win more', () => {
        const better = series(team('H', { fg2: 1.15, fg3: 1.15 }), team('A'));
        expect(better.homeWinShare).toBeGreaterThan(0.6);
    });

    it('lets a better team defense hold its opponents to fewer points', () => {
        const defended = series(team('H', { def: 0.95 }), team('A'));
        expect(defended.homeWinShare).toBeGreaterThan(0.55);
        expect(defended.awayPoints).toBeLessThan(series().awayPoints - 3);
    });

    it('lets a better team offense score more', () => {
        const attacking = series(team('H', { off: 1.05 }), team('A'));
        expect(attacking.homePoints).toBeGreaterThan(series().homePoints + 1);
    });

    it('rebuilds the host season box score for two average teams', () => {
        const games = Array.from({ length: 1000 }, (_, seed) => game(seed));
        const per = (stat: keyof BoxLine) => games.reduce((n, g) => n + g.home.totals[stat] + g.away.totals[stat], 0) / (2 * games.length);
        const minutes = per('min') / 240;
        expect(per('fga') / minutes).toBeCloseTo((modernEnv.fga * 240) / modernEnv.minutes, -0.5);
        expect(per('fta') / per('fga')).toBeCloseTo(modernEnv.ftRate, 1);
        expect(per('fg3a') / per('fga')).toBeCloseTo(modernEnv.fg3Share, 1);
        expect(per('tov') / (per('fga') + 0.44 * per('fta') + per('tov'))).toBeCloseTo(modernEnv.tovRate, 2);
    });

    it('gives the better offensive rebounding team more offensive rebounds', () => {
        const many = Array.from({ length: 200 }, (_, seed) =>
            playGame({ home: team('H', { orb: 2 }), away: team('A'), env: modernEnv, seed, neutral: true }),
        );
        const orb = (pick: (g: (typeof many)[number]) => TeamResult) => many.reduce((n, g) => n + pick(g).totals.orb, 0);
        expect(orb((g) => g.home)).toBeGreaterThan(orb((g) => g.away) * 1.3);
    });
});

describe('offensiveReboundChance', () => {
    const rates = (orb: number, drb: number) =>
        Array.from({ length: 5 }, (_, i) => ratesFor(profile(`p${i}`, 30, { orb, drb }), modernEnv));

    it('gives two average fives the host season rate', () => {
        expect(offensiveReboundChance(rates(1, 1), rates(1, 1), modernEnv)).toBeCloseTo(modernEnv.orbPct, 10);
    });

    it('rises with the offense and falls with the defense', () => {
        const average = modernEnv.orbPct;
        expect(offensiveReboundChance(rates(1.5, 1), rates(1, 1), modernEnv)).toBeGreaterThan(average);
        expect(offensiveReboundChance(rates(1, 1), rates(1, 1.5), modernEnv)).toBeLessThan(average);
    });

    it('stays between 0 and 1 for extreme fives', () => {
        for (const [o, d] of [
            [10, 0.1],
            [0.1, 10],
            [0.01, 0.01],
        ]) {
            const p = offensiveReboundChance(rates(o, 1), rates(1, d), modernEnv);
            expect(p).toBeGreaterThan(0);
            expect(p).toBeLessThan(1);
        }
    });
});
