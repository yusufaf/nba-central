import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ESPNGameSummary } from '@/models/types';
import { gameTimeline, type GameTimeline } from '@/whatIf/plays';
import type { ReplayState } from '@/whatIf/replay';
import { editedState, realState, replayEditKind, stateAfter } from '@/whatIf/replayEdits';
import { flippedPlay } from '@/whatIf/ripple';
import { espnSummary, event, fg, ft, type PlaySpec } from './espnBuilder';

type Ball = Partial<Pick<ReplayState, 'possession' | 'loose' | 'freeThrows'>>;

const timelineOf = (specs: PlaySpec[]): GameTimeline =>
    gameTimeline(espnSummary(specs, { start: { home: 100, away: 100 } }))!;

const ballOf = (state: ReplayState | null) =>
    state && { possession: state.possession, loose: state.loose, freeThrows: state.freeThrows };
const ball = (over: Ball) => ({ possession: null, loose: null, freeThrows: null, ...over });
const shots = (side: 'home' | 'away', count: number, keepsBall = false): Ball => ({
    freeThrows: { side, count, keepsBall },
});

// Asserts who has the ball after play `index`, really and once edited.
const expectEdit = (specs: PlaySpec[], index: number, real: Ball, edited: Ball) => {
    const timeline = timelineOf(specs);
    expect(replayEditKind(timeline, index)).not.toBeNull();
    expect(ballOf(realState(timeline, `p${index}`))).toEqual(ball(real));
    expect(ballOf(editedState(timeline, `p${index}`))).toEqual(ball(edited));
};

const expectNotOffered = (specs: PlaySpec[], index: number) => {
    const timeline = timelineOf(specs);
    expect(replayEditKind(timeline, index)).toBeNull();
    expect(realState(timeline, `p${index}`)).toBeNull();
    expect(editedState(timeline, `p${index}`)).toBeNull();
};

const homeBall = event('home', '1:10', 'Defensive Rebound');

describe('shot flips', () => {
    it('gives the other team the ball after a miss turned make', () => {
        expectEdit([fg('home', '1:00', 3, false)], 0, { loose: { side: 'home', shot: 'fg' } }, { possession: 'away' });
    });

    it('leaves a make turned miss loose, with the score, clock and spread of the edit', () => {
        const specs = [fg('home', '1:00', 3, true)];
        expectEdit(specs, 0, { possession: 'away' }, { loose: { side: 'home', shot: 'fg' } });
        const timeline = timelineOf(specs);
        const place = { period: 4, secondsLeft: 60, spread: 1.5, awayScore: 100 };
        expect(realState(timeline, 'p0')).toMatchObject({ ...place, homeScore: 103 });
        expect(editedState(timeline, 'p0')).toMatchObject({ ...place, homeScore: 100 });
    });

    it.each([2, 3] as const)('sends a missed and-one %i to the line for its points', (points) => {
        const specs = [
            fg('home', '1:00', points, true),
            event('away', '1:00', 'Shooting Foul'),
            ft('home', '1:00', '1 of 1', true),
        ];
        expectEdit(specs, 0, shots('home', 1), shots('home', points));
    });

    it('settles the ball after a flipped last free throw', () => {
        const trip = (made: boolean) => [ft('home', '1:00', '1 of 2', true), ft('home', '1:00', '2 of 2', made)];
        const missed: Ball = { loose: { side: 'home', shot: 'ft' } };
        expectEdit(trip(true), 1, { possession: 'away' }, missed);
        expectEdit(trip(false), 1, missed, { possession: 'away' });
    });

    it('keeps the rest of the trip after an earlier free throw', () => {
        const specs = [ft('home', '1:00', '1 of 3', true), ft('home', '1:00', '2 of 3', true)];
        const timeline = timelineOf(specs);
        for (const state of [realState(timeline, 'p0'), editedState(timeline, 'p0')]) {
            expect(ballOf(state)).toEqual(ball(shots('home', 2)));
        }
        expect(editedState(timeline, 'p0')!.homeScore).toBe(100);
    });

    it('takes the rest of a trip from the label, not from a dead-ball rebound', () => {
        const specs = [
            ft('home', '1:00', '1 of 2', false),
            event('home', '1:00', 'Offensive Rebound'),
            ft('home', '1:00', '2 of 2', true),
        ];
        expectEdit(specs, 0, shots('home', 1), shots('home', 1));
    });

    it('lets the shooter keep the ball after a flagrant free throw', () => {
        const specs = [
            event('away', '1:00', 'Flagrant Foul Type 1'),
            ft('home', '1:00', 'Flagrant 1 of 2', true),
            ft('home', '1:00', 'Flagrant 2 of 2', true),
        ];
        expectEdit(specs, 1, shots('home', 1, true), shots('home', 1, true));
        expectEdit(specs, 2, { possession: 'home' }, { possession: 'home' });
    });

    it('does not move the ball for a technical free throw', () => {
        const specs = [homeBall, event('home', '1:00', 'Technical Foul'), ft('away', '1:00', 'Technical', true)];
        expectEdit(specs, 2, { possession: 'home' }, { possession: 'home' });
    });

    it('does not rebound a missed technical free throw', () => {
        expectEdit([ft('away', '12:00', 'Technical', false)], 0, {}, {});
        const missed: Ball = { loose: { side: 'home', shot: 'ft' } };
        expectEdit([ft('home', '1:00', '2 of 2', false), ft('away', '1:00', 'Technical', false)], 1, missed, missed);
    });
});

describe('removing a turnover', () => {
    it('lets the offence keep the ball', () => {
        const kept: [Ball, Ball] = [{ possession: 'away' }, { possession: 'home' }];
        expectEdit([homeBall, event('home', '1:00', 'Bad Pass\nTurnover')], 1, ...kept);
        expectEdit([homeBall, event('home', '1:00', 'Traveling')], 1, ...kept);
    });

    it('is not offered with no time left, without a team, or for an offensive foul', () => {
        expectNotOffered([homeBall, event('home', '0.0', 'Lost Ball Turnover')], 1);
        expectNotOffered([homeBall, event(null, '1:00', 'Lost Ball Turnover')], 1);
        expectNotOffered([homeBall, event('home', '1:00', 'Offensive Foul Turnover')], 1);
    });
});

describe('removing a foul', () => {
    const missed = fg('home', '1:05', 2, false);

    it('keeps the basket but not the free throw of an and-one', () => {
        const specs = [
            fg('home', '1:00', 2, true),
            event('away', '1:00', 'Shooting Foul'),
            ft('home', '1:00', '1 of 1', true),
        ];
        expectEdit(specs, 1, shots('home', 1), { possession: 'away' });
        expect(editedState(timelineOf(specs), 'p1')!.homeScore).toBe(102);
    });

    it.each([2, 3])('turns a fouled shot worth %i free throws into a live miss', (count) => {
        const specs = [
            homeBall,
            event('away', '1:00', 'Shooting Foul'),
            ft('home', '1:00', `1 of ${count}`, true),
        ];
        expectEdit(specs, 1, shots('home', count), { loose: { side: 'home', shot: 'fg' } });
    });

    it.each(['Offensive Foul', 'Offensive Charge'])('lets the offence keep the ball without its %s', (type) => {
        const specs = [homeBall, event('home', '1:00', type), event('home', '1:00', 'Offensive Foul Turnover')];
        expectEdit(specs, 1, { possession: 'away' }, { possession: 'home' });
    });

    it.each(['Personal Foul', 'Personal Take Foul', 'Loose Ball Foul'])('takes away the free throws of a %s', (type) => {
        const specs = [homeBall, event('away', '1:00', type), ft('home', '1:00', '1 of 2', true)];
        expectEdit(specs, 1, shots('home', 2), { possession: 'home' });
    });

    it.each(['Away from Play Foul', 'Transition Take Foul'])('takes away the free throw of an %s', (type) => {
        const specs = [homeBall, event('away', '1:00', type), ft('home', '1:00', '1 of 1', true)];
        expectEdit(specs, 1, shots('home', 1, true), { possession: 'home' });
    });

    it('leaves the ball loose without a loose ball foul on an unrebounded miss', () => {
        const specs = [missed, event('home', '1:04', 'Loose Ball Foul')];
        expectEdit(specs, 1, { possession: 'away' }, { loose: { side: 'home', shot: 'fg' } });
    });

    it('is not offered when it would change nothing', () => {
        expectNotOffered([homeBall, event('away', '1:00', 'Personal Foul')], 1);
    });

    it('is not offered when nobody knows who had the ball', () => {
        expectNotOffered([event('away', '12:00', 'Personal Foul')], 0);
    });

    it('is not offered for a shooting foul whose free throws are missing', () => {
        expectNotOffered([homeBall, event('away', '1:00', 'Shooting Foul'), missed], 1);
    });

    it.each(['Technical Foul', 'Flagrant Foul Type 1', 'Double Personal Foul'])('is not offered for a %s', (type) => {
        expectNotOffered([homeBall, event('away', '1:00', type), ft('home', '1:00', '1 of 2', true)], 1);
    });

    it('is not offered without a team', () => {
        expectNotOffered([homeBall, event(null, '1:00', 'Shooting Foul'), ft('home', '1:00', '1 of 2', true)], 1);
    });

    it('is offered at 0.0 only while free throws are pending', () => {
        const line = ft('home', '0.0', '1 of 2', true);
        const missedShot: Ball = { loose: { side: 'home', shot: 'fg' } };
        expectEdit([homeBall, event('away', '0.0', 'Shooting Foul'), line], 1, shots('home', 2), missedShot);
        expectEdit([homeBall, event('away', '0.0', 'Personal Foul'), line], 1, shots('home', 2), { possession: 'home' });
        expectNotOffered([homeBall, event('home', '0.0', 'Offensive Foul')], 1);
        expectNotOffered([missed, event('away', '0.0', 'Personal Take Foul')], 1);
    });
});

describe('free throws already awarded', () => {
    const pendingAfter = (specs: PlaySpec[], index: number) => stateAfter(timelineOf(specs), index).freeThrows;
    const foul = event('away', '1:00', 'Personal Foul');
    const line = ft('home', '1:00', '1 of 2', true);

    it('does not credit a foul with a later foul\'s free throws', () => {
        const specs = [homeBall, foul, event('away', '0:58', 'Shooting Foul'), line];
        expect(pendingAfter(specs, 1)).toBeNull();
        expect(pendingAfter(specs, 2)).toEqual(shots('home', 2).freeThrows);
        expectNotOffered(specs, 1);
    });

    it('stops at the end of the period', () => {
        const specs = [
            event('home', '0:02', 'Defensive Rebound', 3),
            event('away', '0:01', 'Personal Foul', 3),
            ft('home', '12:00', '1 of 2', true),
        ];
        expect(pendingAfter(specs, 1)).toBeNull();
    });

    it('looks past technical free throws and substitutions', () => {
        const technical = ft('away', '1:00', 'Technical', true);
        const substitution = event('home', '1:00', 'Substitution');
        expect(pendingAfter([homeBall, foul, technical, line], 1)).toEqual(shots('home', 2).freeThrows);
        const specs = [homeBall, foul, substitution, line];
        expect(pendingAfter(specs, 1)).toEqual(shots('home', 2).freeThrows);
        expect(pendingAfter(specs, 2)).toEqual(shots('home', 2).freeThrows);
    });
});

describe('a real game', () => {
    const fixture = resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures/whatIf/game-401909296.json');
    const timeline = gameTimeline(JSON.parse(readFileSync(fixture, 'utf8')) as ESPNGameSummary)!;

    it('offers only edits that change the state', () => {
        const counts = { shot: 0, turnover: 0, foul: 0 };
        for (const [index, { id }] of timeline.plays.entries()) {
            const kind = replayEditKind(timeline, index);
            if (!kind) continue;
            counts[kind]++;
            expect(editedState(timeline, id), id).not.toEqual(realState(timeline, id));
        }
        expect(counts).toEqual({ shot: 220, turnover: 29, foul: 24 });
    });

    it('scores a flipped shot as ripple does', () => {
        for (const [index, { id }] of timeline.plays.entries()) {
            if (replayEditKind(timeline, index) !== 'shot') continue;
            const { homeScore, awayScore } = flippedPlay(timeline, index);
            expect(editedState(timeline, id), id).toMatchObject({ homeScore, awayScore });
        }
    });
});
