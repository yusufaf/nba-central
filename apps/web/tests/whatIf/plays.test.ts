import { describe, expect, it } from 'vitest';
import type { ESPNPlay } from '@/models/types';
import { gameTimeline, possessionAfter, shotOf, type GamePlay, type Shot } from '@/whatIf/plays';
import { endPeriod, espnPlays, espnSummary, event, fg, ft, type PlaySpec } from './espnBuilder';

const raw = (spec: PlaySpec): ESPNPlay => espnPlays([spec])[0];

describe('shotOf', () => {
    it('reads field goal points from pointsAttempted', () => {
        expect(shotOf(raw(fg('home', '5:00', 2, true)))).toEqual({
            kind: 'fg',
            points: 2,
            made: true,
            lastFreeThrow: false,
            ftKind: null,
        });
        expect(shotOf(raw(fg('away', '5:00', 3, false)))).toMatchObject({ kind: 'fg', points: 3, made: false });
    });

    it('falls back to the text when ESPN sends no shot fields', () => {
        const three: ESPNPlay = {
            ...raw(event('home', '5:00', 'Jump Shot', 4, 'X makes 26-foot three point jumper')),
            scoringPlay: true,
            scoreValue: 3,
        };
        expect(shotOf(three)).toMatchObject({ kind: 'fg', points: 3, made: true });
        const miss = raw(event('home', '5:00', 'Jump Shot', 4, 'X misses three point jumper'));
        expect(shotOf(miss)).toMatchObject({ kind: 'fg', points: 3, made: false });
        const two = raw(event('home', '5:00', 'Layup Shot', 4, 'X misses layup'));
        expect(shotOf(two)).toMatchObject({ kind: 'fg', points: 2, made: false });
    });

    it('is null for a play that is not a shot', () => {
        expect(shotOf(raw(event('home', '5:00', 'Defensive Rebound')))).toBeNull();
    });

    it('marks the last free throw of a trip', () => {
        expect(shotOf(raw(ft('home', '5:00', '1 of 2', true)))).toEqual({
            kind: 'ft',
            points: 1,
            made: true,
            lastFreeThrow: false,
            ftKind: 'trip',
        });
        expect(shotOf(raw(ft('home', '5:00', '2 of 2', false)))).toMatchObject({ lastFreeThrow: true, made: false });
        expect(shotOf(raw(ft('home', '5:00', 'Technical', true)))).toMatchObject({
            lastFreeThrow: true,
            ftKind: 'technical',
        });
        expect(shotOf(raw(ft('home', '5:00', 'Flagrant 2 of 2', true)))).toMatchObject({ ftKind: 'retain' });
    });

    it('classifies a "1 of 1" by the foul before it', () => {
        const oneOfOne = raw(ft('home', '5:00', '1 of 1', true));
        expect(shotOf(oneOfOne, 'Shooting Foul')?.ftKind).toBe('trip');
        expect(shotOf(oneOfOne, null)?.ftKind).toBe('trip');
        expect(shotOf(oneOfOne, 'Flopping Technical')?.ftKind).toBe('technical');
        expect(shotOf(oneOfOne, 'Away from Play Foul')?.ftKind).toBe('retain');
        expect(shotOf(oneOfOne, 'Transition Take Foul')?.ftKind).toBe('retain');
    });

    it('trusts any other free throw label as typed', () => {
        expect(shotOf(raw(ft('home', '5:00', '1 of 2', true)), 'Technical Foul')?.ftKind).toBe('trip');
    });
});

describe('possessionAfter', () => {
    const play = (spec: PlaySpec, shot?: Shot | null): Omit<GamePlay, 'possession'> => {
        const espn = raw(spec);
        return {
            id: espn.id,
            period: 4,
            secondsLeft: 300,
            elapsed: 2580,
            side: spec.side,
            homeScore: 0,
            awayScore: 0,
            shot: shot === undefined ? shotOf(espn) : shot,
            type: spec.type,
            text: espn.text,
        };
    };

    it('keeps the ball where it was for a play no team made', () => {
        expect(possessionAfter('home', play(event(null, '5:00', 'Official Timeout')))).toBe('home');
    });

    it('gives the ball to the other team after a make', () => {
        expect(possessionAfter('home', play(fg('home', '5:00', 2, true)))).toBe('away');
        expect(possessionAfter('home', play(ft('home', '5:00', '2 of 2', true)))).toBe('away');
    });

    it('keeps the ball with the shooter between free throws', () => {
        expect(possessionAfter('home', play(ft('home', '5:00', '1 of 2', true)))).toBe('home');
        expect(possessionAfter('home', play(ft('home', '5:00', '1 of 2', false)))).toBe('home');
    });

    it('leaves the ball loose after a miss', () => {
        expect(possessionAfter('home', play(fg('home', '5:00', 3, false)))).toBeNull();
        expect(possessionAfter('home', play(ft('home', '5:00', '2 of 2', false)))).toBeNull();
    });

    it('never moves the ball on a technical free throw', () => {
        expect(possessionAfter('away', play(ft('home', '5:00', 'Technical', true)))).toBe('away');
        expect(possessionAfter('away', play(ft('home', '5:00', 'Technical', false)))).toBe('away');
        expect(possessionAfter(null, play(ft('home', '5:00', 'Technical', true)))).toBeNull();
    });

    it('lets the fouled team keep the ball after a flagrant', () => {
        expect(possessionAfter('away', play(ft('home', '5:00', 'Flagrant 2 of 2', true)))).toBe('home');
        expect(possessionAfter('away', play(ft('home', '5:00', 'Flagrant 2 of 2', false)))).toBe('home');
    });

    it('gives the ball to the rebounder', () => {
        expect(possessionAfter(null, play(event('away', '5:00', 'Defensive Rebound')))).toBe('away');
    });

    it('gives the ball away on a turnover, travelling included', () => {
        expect(possessionAfter('home', play(event('home', '5:00', 'Lost Ball Turnover')))).toBe('away');
        expect(possessionAfter('home', play(event('home', '5:00', 'Bad Pass\nTurnover')))).toBe('away');
        expect(
            possessionAfter('home', play(event('home', '5:00', 'Traveling', 4, 'Patrick Williams traveling turnover'))),
        ).toBe('away');
        expect(possessionAfter('away', play(event('away', '5:00', 'Offensive Foul Turnover')))).toBe('home');
    });

    it('gives the ball to the team that wins a jump ball', () => {
        expect(possessionAfter(null, play(event('home', '12:00', 'Jumpball')))).toBe('home');
    });

    it('leaves the ball alone on fouls, subs and timeouts', () => {
        expect(possessionAfter('home', play(event('away', '5:00', 'Offensive Foul')))).toBe('home');
        expect(possessionAfter('home', play(event('away', '5:00', 'Shooting Foul')))).toBe('home');
        expect(possessionAfter('home', play(event('away', '5:00', 'Substitution')))).toBe('home');
    });
});

describe('gameTimeline', () => {
    it('returns null without both teams', () => {
        const summary = espnSummary([fg('home', '5:00', 2, true)]);
        summary.header!.competitions[0].competitors = summary.header!.competitions[0].competitors.slice(0, 1);
        expect(gameTimeline(summary)).toBeNull();
        expect(gameTimeline({})).toBeNull();
    });

    it("reads home's expected margin from the spread", () => {
        expect(gameTimeline(espnSummary([endPeriod(4)], { spread: -1.5 }))).toMatchObject({
            spread: 1.5,
            spreadKnown: true,
        });
        expect(gameTimeline(espnSummary([endPeriod(4)], { spread: 6 }))?.spread).toBe(-6);
        expect(gameTimeline(espnSummary([endPeriod(4)], { spread: null }))).toMatchObject({
            spread: 0,
            spreadKnown: false,
        });
    });

    it('walks the plays in order with sides, clock and scores', () => {
        const timeline = gameTimeline(
            espnSummary([event('home', '12:00', 'Jumpball', 1), fg('home', '11:40', 2, true, 1), endPeriod(1)]),
        )!;
        expect(timeline.homeAbbr).toBe('HOM');
        expect(timeline.awayAbbr).toBe('AWY');
        expect(timeline.plays.map((p) => [p.side, p.secondsLeft, p.elapsed, p.homeScore, p.possession])).toEqual([
            ['home', 720, 0, 0, 'home'],
            ['home', 700, 20, 2, 'away'],
            [null, 0, 720, 2, 'away'],
        ]);
    });

    it('drops a repeated play', () => {
        const specs = [fg('home', '5:00', 2, false), event('away', '4:58', 'Defensive Rebound')];
        const summary = espnSummary(specs);
        summary.plays!.push({ ...summary.plays![1], id: 'copy' });
        expect(gameTimeline(summary)!.plays.map((p) => p.id)).toEqual(['p0', 'p1']);
    });

    it('starts each period with the ball unknown', () => {
        const timeline = gameTimeline(
            espnSummary([fg('home', '0:10', 2, true, 1), endPeriod(1), event('away', '11:50', 'Substitution', 2)]),
        )!;
        expect(timeline.plays.map((p) => p.possession)).toEqual(['away', 'away', null]);
    });

    it('treats a "1 of 1" after a flopping technical as a technical free throw', () => {
        // 401909091: McDaniels makes a pullup, Larsson is called for flopping, Ball misses "1 of 1".
        const timeline = gameTimeline(
            espnSummary([
                fg('away', '9:45', 2, true, 1),
                event('home', '9:44', 'Flopping Technical', 1),
                ft('away', '9:44', '1 of 1', false, 1),
            ]),
        )!;
        const freeThrow = timeline.plays[2];
        expect(freeThrow.shot?.ftKind).toBe('technical');
        expect(freeThrow.possession).toBe(timeline.plays[1].possession);
        expect(freeThrow.possession).toBe('home');
    });

    it('lets the fouled team keep the ball after an away-from-play "1 of 1"', () => {
        // 401909992 Q2 7:02.
        const timeline = gameTimeline(
            espnSummary([
                event('away', '7:02', 'Personal Foul', 2),
                event('away', '7:02', 'Away from Play Foul', 2),
                ft('home', '7:02', '1 of 1', true, 2),
            ]),
        )!;
        expect(timeline.plays[2].shot?.ftKind).toBe('retain');
        expect(timeline.plays[2].possession).toBe('home');
    });

    it('forgets the last foul once a field goal is taken', () => {
        const timeline = gameTimeline(
            espnSummary([
                event('home', '3:00', 'Flopping Technical'),
                fg('away', '2:40', 2, true),
                event('home', '2:40', 'Shooting Foul'),
                ft('away', '2:40', '1 of 1', true),
            ]),
        )!;
        expect(timeline.plays[3].shot?.ftKind).toBe('trip');
    });
});
