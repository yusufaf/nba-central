import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ESPNGameSummary } from '@/models/types';
import { gameTimeline, type GameTimeline } from '@/whatIf/plays';
import { homeWinProbability } from '@/whatIf/winModel';
import { andOneOf, decidingEdits, isEditable, modelSeries, rankFlips, ripple } from '@/whatIf/ripple';
import { endPeriod, espnSummary, event, fg, ft, type PlaySpec } from './espnBuilder';

const timelineOf = (specs: PlaySpec[], start = { home: 100, away: 100 }): GameTimeline =>
    gameTimeline(espnSummary(specs, { start }))!;

const scores = (plays: { homeScore: number; awayScore: number }[]) => plays.map((p) => [p.homeScore, p.awayScore]);

describe('ripple', () => {
    it('takes a flipped make off the shooting team from that play on', () => {
        const timeline = timelineOf(
            [fg('home', '1:30', 2, true), fg('away', '1:00', 3, true), fg('home', '0:30', 2, true), endPeriod(4)],
            { home: 100, away: 98 },
        );
        const result = ripple(timeline, 'p1')!;
        expect(result.side).toBe('away');
        expect(result.homeShift).toBe(3);
        expect(result.andOne).toBeNull();
        expect(result.original).toEqual({ homeScore: 104, awayScore: 101, periods: 4, tiedAtEnd: false });
        expect(result.edited).toEqual({ homeScore: 104, awayScore: 98, periods: 4, tiedAtEnd: false });
        expect(result.winnerChanged).toBe(false);
        // The play before the edit is untouched, and so is its WP.
        expect(result.originalWp[0]).toEqual(result.editedWp[0]);
        expect(result.editedWp[1].homeWp).toBeGreaterThan(result.originalWp[1].homeWp);
    });

    it('gives a flipped miss its points', () => {
        const timeline = timelineOf([fg('home', '1:00', 2, false), endPeriod(4)]);
        const result = ripple(timeline, 'p0')!;
        expect(result.homeShift).toBe(2);
        expect(result.edited).toMatchObject({ homeScore: 102, awayScore: 100 });
        expect(result.winnerChanged).toBe(true);
    });

    it('takes a point off for a flipped made free throw', () => {
        const timeline = timelineOf([ft('away', '1:00', '1 of 2', true), ft('away', '1:00', '2 of 2', true), endPeriod(4)]);
        const result = ripple(timeline, 'p0')!;
        expect(result.homeShift).toBe(1);
        expect(result.edited).toMatchObject({ homeScore: 100, awayScore: 101 });
    });

    it('is null for a play that is not a shot, or not in the game', () => {
        const timeline = timelineOf([event('home', '1:00', 'Defensive Rebound'), endPeriod(4)]);
        expect(isEditable(timeline.plays[0])).toBe(false);
        expect(ripple(timeline, 'p0')).toBeNull();
        expect(ripple(timeline, 'nope')).toBeNull();
    });

    it('removes the and-one free throw along with the make', () => {
        const timeline = timelineOf([
            fg('home', '2:00', 2, true),
            event('away', '2:00', 'Shooting Foul'),
            ft('home', '2:00', '1 of 1', true),
            endPeriod(4),
        ]);
        const result = ripple(timeline, 'p0')!;
        expect(result.andOne?.id).toBe('p2');
        expect(result.homeShift).toBe(-3);
        expect(scores(timeline.plays)).toEqual([
            [102, 100],
            [102, 100],
            [103, 100],
            [103, 100],
        ]);
        // -2 from the shot, then -3 once its free throw is gone too.
        expect(scores(result.plays)).toEqual([
            [100, 100],
            [100, 100],
            [100, 100],
            [100, 100],
        ]);
        expect(result.edited).toEqual({ homeScore: 100, awayScore: 100, periods: 4, tiedAtEnd: true });
    });

    it('takes nothing more off when the and-one free throw was missed', () => {
        const timeline = timelineOf([
            fg('home', '2:00', 2, true),
            event('away', '2:00', 'Shooting Foul'),
            ft('home', '2:00', '1 of 1', false),
            endPeriod(4),
        ]);
        const result = ripple(timeline, 'p0')!;
        expect(result.andOne?.id).toBe('p2');
        expect(result.homeShift).toBe(-2);
        expect(result.edited).toMatchObject({ homeScore: 100, awayScore: 100 });
    });

    it('cuts the overtime an edit makes unnecessary', () => {
        const timeline = timelineOf(
            [fg('away', '0:05', 2, true), endPeriod(4), fg('away', '4:00', 2, true, 5), endPeriod(5)],
            { home: 100, away: 98 },
        );
        const result = ripple(timeline, 'p0')!;
        expect(result.original).toEqual({ homeScore: 100, awayScore: 102, periods: 5, tiedAtEnd: false });
        expect(result.edited).toEqual({ homeScore: 100, awayScore: 98, periods: 4, tiedAtEnd: false });
        expect(result.editedWp).toHaveLength(2);
        expect(result.editedWp.at(-1)!.homeWp).toBe(1);
        expect(result.winnerChanged).toBe(true);
    });

    it('sends a game the edit ties to overtime without resolving it', () => {
        const timeline = timelineOf([fg('home', '0:20', 2, true), endPeriod(4)]);
        const result = ripple(timeline, 'p0')!;
        expect(result.edited.tiedAtEnd).toBe(true);
        expect(result.editedWp.at(-1)!.homeWp).toBe(0.5);
        expect(result.winnerChanged).toBe(false);
    });

    it('recomputes possession on the edited play only', () => {
        const timeline = timelineOf([fg('home', '1:00', 2, true), event('away', '0:50', 'Substitution'), endPeriod(4)]);
        const params = { sigma: 12, possessionPoints: 1, floorSeconds: 0 };
        const result = ripple(timeline, 'p0', params)!;
        expect(timeline.plays.map((p) => p.possession)).toEqual(['away', 'away', 'away']);
        // A miss leaves the ball loose; later plays keep what the real game said.
        expect(result.plays.map((p) => p.possession)).toEqual([null, 'away', 'away']);
        expect(result.editedWp[0].homeWp).toBeCloseTo(
            homeWinProbability({ margin: 0, period: 4, secondsLeft: 60, spread: 1.5, possession: null }, params),
            10,
        );
    });
});

describe('andOneOf', () => {
    const andOne = (specs: PlaySpec[]) => andOneOf(timelineOf(specs).plays, 0)?.id ?? null;

    it('finds the free throw when the foul comes a second or two after the make', () => {
        // 401909992: Kispert makes a two at 2:32, Ament fouls at 2:30, Kispert makes the 1 of 1.
        expect(
            andOne([
                fg('home', '2:32', 2, true),
                event('away', '2:30', 'Shooting Foul'),
                ft('home', '2:30', '1 of 1', true),
            ]),
        ).toBe('p2');
    });

    it('ignores a "1 of 1" for a technical', () => {
        // 401909091: McDaniels makes a pullup, Larsson flops, Ball misses "1 of 1".
        expect(
            andOne([
                fg('away', '9:45', 2, true),
                event('home', '9:44', 'Flopping Technical'),
                ft('away', '9:44', '1 of 1', false),
            ]),
        ).toBeNull();
    });

    it('needs a shooting foul by the other team', () => {
        expect(andOne([fg('home', '2:00', 2, true), ft('home', '2:00', '1 of 1', true)])).toBeNull();
        expect(
            andOne([fg('home', '2:00', 2, true), event('home', '2:00', 'Shooting Foul'), ft('home', '2:00', '1 of 1', true)]),
        ).toBeNull();
    });

    it('stops at the next field goal or rebound', () => {
        expect(
            andOne([
                fg('home', '2:00', 2, true),
                event('away', '2:00', 'Shooting Foul'),
                fg('away', '1:50', 2, true),
                ft('home', '1:50', '1 of 1', true),
            ]),
        ).toBeNull();
        expect(
            andOne([
                fg('home', '2:00', 2, true),
                event('away', '2:00', 'Shooting Foul'),
                event('away', '1:58', 'Defensive Rebound'),
                ft('home', '1:58', '1 of 1', true),
            ]),
        ).toBeNull();
    });

    it('ignores a technical free throw at the same clock', () => {
        expect(
            andOne([
                fg('home', '2:00', 2, true),
                event('away', '2:00', 'Technical Foul'),
                ft('home', '2:00', 'Technical', true),
            ]),
        ).toBeNull();
    });
});

describe('modelSeries', () => {
    it('prices every play with our model', () => {
        const timeline = timelineOf([fg('home', '6:00', 2, true, 2), endPeriod(4)]);
        const series = modelSeries(timeline);
        expect(series.map((p) => p.playId)).toEqual(['p0', 'p1']);
        expect(series[0].homeWp).toBeGreaterThan(0.5);
        expect(series[1].homeWp).toBe(1);
    });
});

describe('decidingEdits', () => {
    it('lists the edits that change the winner or force overtime, latest first', () => {
        const timeline = timelineOf([
            fg('home', '1:00', 2, true),
            fg('away', '0:30', 3, false),
            fg('home', '0:10', 2, false),
            endPeriod(4),
        ]);
        expect(decidingEdits(timeline).map((r) => [r.playId, r.winnerChanged, r.edited.tiedAtEnd])).toEqual([
            ['p1', true, false],
            ['p0', false, true],
        ]);
    });
});

describe('rankFlips', () => {
    it('ranks a late flip above an early flip of the same shot', () => {
        const timeline = timelineOf([
            fg('home', '6:00', 3, false, 1),
            endPeriod(1),
            fg('home', '1:00', 3, false),
            endPeriod(4),
        ]);
        expect(rankFlips(timeline).map((c) => c.playId)).toEqual(['p2', 'p0']);
    });

    it('signs the swing for the shooting team', () => {
        const timeline = timelineOf([fg('away', '2:00', 2, true), fg('home', '1:00', 3, false), endPeriod(4)]);
        const byId = Object.fromEntries(rankFlips(timeline).map((c) => [c.playId, c]));
        expect(byId.p0.swing).toBeLessThan(0);
        expect(byId.p0.side).toBe('away');
        expect(byId.p1.swing).toBeGreaterThan(0);
        expect(byId.p1.shot).toMatchObject({ points: 3, made: false });
        expect(byId.p1.index).toBe(1);
    });

    it('caps the list at n and skips plays that are not editable shots', () => {
        const timeline = timelineOf([
            fg('home', '3:00', 2, true),
            event('away', '2:50', 'Defensive Rebound'),
            { ...fg('home', '2:40', 2, true), side: null },
            fg('away', '2:00', 2, false),
            fg('home', '1:00', 2, true),
            endPeriod(4),
        ]);
        const ids = rankFlips(timeline, 10).map((c) => c.playId);
        expect(ids.sort()).toEqual(['p0', 'p3', 'p4']);
        expect(rankFlips(timeline, 2)).toHaveLength(2);
    });

    it("matches ripple's edited WP at the edited play", () => {
        const timeline = timelineOf([
            fg('home', '3:00', 2, true),
            event('away', '2:58', 'Shooting Foul'),
            ft('home', '2:58', '1 of 1', true),
            fg('away', '2:00', 3, false),
            ft('away', '1:00', '1 of 2', true),
            ft('away', '1:00', '2 of 2', false),
            fg('home', '0:20', 2, false),
            endPeriod(4),
        ]);
        const real = modelSeries(timeline);
        const candidates = rankFlips(timeline, 100);
        expect(candidates.length).toBeGreaterThan(4);
        for (const candidate of candidates) {
            const edited = ripple(timeline, candidate.playId)!.editedWp[candidate.index].homeWp;
            const homeDelta = edited - real[candidate.index].homeWp;
            expect(candidate.swing).toBeCloseTo(candidate.side === 'home' ? homeDelta : -homeDelta, 12);
        }
    });
});

describe('ripple on a real game', () => {
    // 401909296: NY 104 @ IND 106, 2026-27 (trimmed ESPN summary, test-only).
    const summary = JSON.parse(
        readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures/whatIf/game-401909296.json'), 'utf8'),
    ) as ESPNGameSummary;
    const timeline = gameTimeline(summary)!;

    it('ends on the final score with no time left', () => {
        const last = timeline.plays.at(-1)!;
        const score = (side: 'home' | 'away') =>
            Number(summary.header!.competitions[0].competitors.find((c) => c.homeAway === side)!.score);
        expect([last.homeScore, last.awayScore]).toEqual([score('home'), score('away')]);
        expect([last.homeScore, last.awayScore]).toEqual([106, 104]);
        expect(last.secondsLeft).toBe(0);
        expect(modelSeries(timeline).at(-1)!.homeWp).toBe(1);
        expect(timeline.plays.filter(isEditable).length).toBeGreaterThan(100);
    });

    it("turns Brunson's missed three with 42 seconds left into a NY win", () => {
        const result = ripple(timeline, '401909296718')!;
        expect(result.shot).toMatchObject({ kind: 'fg', points: 3, made: false });
        expect(result.edited).toEqual({ homeScore: 106, awayScore: 107, periods: 4, tiedAtEnd: false });
        expect(result.winnerChanged).toBe(true);
    });

    it("takes Nesmith's and-one free throw away with his layup", () => {
        const result = ripple(timeline, '40190929654')!;
        expect(result.andOne?.id).toBe('40190929657');
        expect(result.edited).toMatchObject({ homeScore: 103, awayScore: 104 });
    });

    it("ranks Towns' last-second miss as the biggest flip", () => {
        const flips = rankFlips(timeline);
        expect(flips).toHaveLength(5);
        expect(flips[0].playId).toBe('401909296748');
        expect(flips[0].swing).toBeCloseTo(0.194, 2);
        const sizes = flips.map((c) => Math.abs(c.swing));
        expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    });
});
