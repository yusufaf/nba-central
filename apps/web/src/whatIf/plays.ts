import type { ESPNGameSummary, ESPNPlay } from '../models/types';
import { elapsedSeconds, parseClock } from '../utils/gameClock';
import type { Side } from './winModel';

// apps/cdk/utilities/what-if.ts mirrors these play rules for link previews,
// and its test fails if the two drift.

// trip: an ordinary shooting, bonus or and-one free throw.
// technical: the ball stays where it was.
// retain: the fouled team keeps the ball (flagrant, clear path, away from play, transition take).
export type FreeThrowKind = 'trip' | 'technical' | 'retain';

export interface Shot {
    kind: 'fg' | 'ft';
    points: 1 | 2 | 3;
    made: boolean;
    lastFreeThrow: boolean;
    // null for field goals
    ftKind: FreeThrowKind | null;
}

export interface GamePlay {
    id: string;
    period: number;
    secondsLeft: number;
    elapsed: number;
    side: Side | null;
    homeScore: number;
    awayScore: number;
    shot: Shot | null;
    type: string;
    text: string;
    // who has the ball after this play, as far as the plays so far tell; null while it is loose
    possession: Side | null;
}

export interface GameTimeline {
    homeId: string;
    awayId: string;
    homeAbbr: string;
    awayAbbr: string;
    // home's expected final margin; 0 when ESPN has no line
    spread: number;
    spreadKnown: boolean;
    plays: GamePlay[];
}

// ESPN reuses this one label for technicals, away-from-play and transition
// take free throws, so only it is classified by the foul before it.
const AMBIGUOUS_FREE_THROW = 'Free Throw - 1 of 1';
const RETAIN_FOUL = /flagrant|clear path|away from play|transition take/i;

const freeThrowKind = (type: string, lastFoulType: string | null): FreeThrowKind => {
    if (/technical/i.test(type)) return 'technical';
    if (/flagrant|clear path/i.test(type)) return 'retain';
    if (type === AMBIGUOUS_FREE_THROW && lastFoulType !== null) {
        if (/technical/i.test(lastFoulType)) return 'technical';
        if (RETAIN_FOUL.test(lastFoulType)) return 'retain';
    }
    return 'trip';
};

export const shotOf = (play: ESPNPlay, lastFoulType: string | null = null): Shot | null => {
    const type = play.type.text.trim();
    const made = play.scoringPlay === true;
    if (/free throw/i.test(type)) {
        const trip = /(\d) of (\d)/.exec(type);
        return {
            kind: 'ft',
            points: 1,
            made,
            lastFreeThrow: trip === null || trip[1] === trip[2],
            ftKind: freeThrowKind(type, lastFoulType),
        };
    }
    const shooting =
        play.shootingPlay === undefined ? /\b(makes|misses)\b/i.test(play.text) : play.shootingPlay === true;
    if (!shooting) return null;
    let points: 2 | 3 = 2;
    if (play.pointsAttempted === 2 || play.pointsAttempted === 3) points = play.pointsAttempted;
    else if (made && (play.scoreValue === 2 || play.scoreValue === 3)) points = play.scoreValue;
    else if (/three point/i.test(play.text)) points = 3;
    return { kind: 'fg', points, made, lastFreeThrow: false, ftKind: null };
};

const other = (side: Side): Side => (side === 'home' ? 'away' : 'home');

/**
 * Who has the ball after a play, from that play and the state before it only:
 * no look-ahead, so a miss's WP never knows who got the rebound.
 */
export const possessionAfter = (before: Side | null, play: Omit<GamePlay, 'possession'>): Side | null => {
    const { side, shot } = play;
    if (side === null) return before;
    if (shot?.kind === 'ft') {
        if (shot.ftKind === 'technical') return before;
        if (shot.ftKind === 'retain') return side;
        if (!shot.lastFreeThrow) return side;
        return shot.made ? other(side) : null;
    }
    if (shot?.kind === 'fg') return shot.made ? other(side) : null;
    if (/rebound/i.test(play.type)) return side;
    if (/turnover|traveling/i.test(play.type) || /turnover|traveling/i.test(play.text)) return other(side);
    if (/jump ?ball/i.test(play.type)) return side;
    return before;
};

export const gameTimeline = (summary: ESPNGameSummary): GameTimeline | null => {
    const competitors = summary.header?.competitions?.[0]?.competitors ?? [];
    const home = competitors.find((c) => c.homeAway === 'home');
    const away = competitors.find((c) => c.homeAway === 'away');
    if (!home || !away) return null;

    const line = summary.pickcenter?.[0]?.spread;
    const spreadKnown = typeof line === 'number' && Number.isFinite(line);
    const timeline: GameTimeline = {
        homeId: home.team.id,
        awayId: away.team.id,
        homeAbbr: home.team.abbreviation,
        awayAbbr: away.team.abbreviation,
        // pickcenter's spread is home's line: -1.5 means home is expected to win by 1.5.
        spread: spreadKnown ? -line || 0 : 0,
        spreadKnown,
        plays: [],
    };

    const seen = new Set<string>();
    let homeScore = 0;
    let awayScore = 0;
    let period = 0;
    let possession: Side | null = null;
    let lastFoulType: string | null = null;

    for (const play of summary.plays ?? []) {
        // Same duplicate key as buildWpSeries.
        const key = [play.period.number, play.clock.displayValue, play.text, play.awayScore, play.homeScore].join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        const secondsLeft = parseClock(play.clock.displayValue);
        const elapsed = elapsedSeconds(play.period.number, play.clock.displayValue);
        if (secondsLeft === null || elapsed === null) continue;

        if (play.period.number !== period) {
            period = play.period.number;
            possession = null;
            lastFoulType = null;
        }
        homeScore = play.homeScore ?? homeScore;
        awayScore = play.awayScore ?? awayScore;
        const teamId = play.team?.id;
        const side: Side | null = teamId === timeline.homeId ? 'home' : teamId === timeline.awayId ? 'away' : null;
        const type = play.type.text.trim();
        const shot = shotOf(play, lastFoulType);

        if (shot?.kind === 'fg') lastFoulType = null;
        else if (/foul|technical/i.test(type) && !/free throw/i.test(type)) lastFoulType = type;

        const entry: Omit<GamePlay, 'possession'> = {
            id: play.id,
            period,
            secondsLeft,
            elapsed,
            side,
            homeScore,
            awayScore,
            shot,
            type,
            text: play.text,
        };
        possession = possessionAfter(possession, entry);
        timeline.plays.push({ ...entry, possession });
    }
    return timeline;
};
