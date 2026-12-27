import type { GamePlay, GameTimeline } from './plays';
import type { ReplayState } from './replay';
import { andOneOf, flippedPlay, isEditable } from './ripple';
import type { Side } from './winModel';

// The edits a replay can start from: flip a shot, or take away a turnover or a
// foul. Each has a real state, the game as it stood after the play, and an
// edited one, so both can be played out with the same model.

export type ReplayEditKind = 'shot' | 'turnover' | 'foul';

type Ball = Partial<Pick<ReplayState, 'possession' | 'loose' | 'freeThrows'>>;

const FOUL = /^((Shooting|Personal|Personal Take|Loose Ball|Offensive|Away from Play|Transition Take) Foul|Offensive Charge)$/;
// ESPN logs both again as an 'Offensive Foul Turnover'
const OFFENSIVE_FOUL = /^Offensive (Foul|Charge)$/;
const TURNOVER = /turnover|traveling/i;
// dead-ball entries that say nothing about who has the ball
const NEUTRAL = /substitution|timeout|challenge|ejection/i;
const ENDS_SEARCH = /foul|charge|rebound|jump ?ball|turnover|traveling/i;

const other = (side: Side): Side => (side === 'home' ? 'away' : 'home');

// some ESPN types hold a newline
const typeOf = (play: GamePlay) => play.type.replace(/\s+/g, ' ');

const isFoul = (play: GamePlay) => play.side !== null && FOUL.test(typeOf(play));

const isTechnical = (play: GamePlay) =>
    play.shot ? play.shot.ftKind === 'technical' : /technical/i.test(play.type);

const isNeutral = (play: GamePlay) => NEUTRAL.test(play.type) || isTechnical(play);

const tripLabel = (play: GamePlay) => {
    const [, taken, of] = /(\d) of (\d)/.exec(play.type) ?? ['', '1', '1'];
    return { taken: Number(taken), of: Number(of) };
};

const freeThrowsFor = (play: GamePlay, count: number): ReplayState['freeThrows'] =>
    play.side !== null && count > 0
        ? { side: play.side, count, keepsBall: play.shot?.ftKind === 'retain' }
        : null;

// From the label, not the plays after it: ESPN logs a dead-ball rebound after a missed "1 of 2".
const restOfTrip = (play: GamePlay) => {
    const { taken, of } = tripLabel(play);
    return freeThrowsFor(play, of - taken);
};

// Free throws awarded by the end of the play at `index` but not shot yet.
const awardedFreeThrows = (plays: GamePlay[], index: number): ReplayState['freeThrows'] => {
    for (const play of plays.slice(index + 1)) {
        if (play.period !== plays[index].period) return null;
        if (isTechnical(play)) continue;
        if (play.shot?.kind === 'ft') {
            const { taken, of } = tripLabel(play);
            return freeThrowsFor(play, of - taken + 1);
        }
        if (play.shot || ENDS_SEARCH.test(play.type)) return null;
    }
    return null;
};

const missOf = ({ shot, side }: GamePlay): ReplayState['loose'] =>
    shot && !shot.made && shot.ftKind !== 'technical' && side !== null ? { side, shot: shot.kind } : null;

const lastMiss = (plays: GamePlay[], index: number): ReplayState['loose'] => {
    for (let i = index; i >= 0 && plays[i].period === plays[index].period; i--) {
        const loose = missOf(plays[i]);
        if (loose) return loose;
    }
    return null;
};

const stateAt = (timeline: GameTimeline, play: GamePlay, ball: Ball): ReplayState => ({
    homeScore: play.homeScore,
    awayScore: play.awayScore,
    period: play.period,
    secondsLeft: play.secondsLeft,
    spread: timeline.spread,
    possession: null,
    loose: null,
    freeThrows: null,
    ...ball,
});

const ballAfter = (plays: GamePlay[], index: number, play: GamePlay): Ball => {
    if (andOneOf(plays, index)) {
        // flipped to a miss, the same foul is worth the shot's points in free throws
        return { freeThrows: freeThrowsFor(play, play.shot!.made ? 1 : play.shot!.points) };
    }
    let from = index;
    while (isNeutral(plays[from]) && plays[from - 1]?.period === play.period) from--;
    const last = from === index ? play : plays[from];

    const isTrip = last.shot?.kind === 'ft' && !isTechnical(last);
    const freeThrows = isTrip ? restOfTrip(last) : awardedFreeThrows(plays, from);
    if (freeThrows) return { freeThrows };
    if (isFoul(last)) return { possession: other(last.side!) };
    if (last.possession !== null) return { possession: last.possession };
    return { loose: missOf(last) ?? lastMiss(plays, from) };
};

/**
 * The game as it stood after the play at `index`. Unlike a play's own
 * `possession`, it counts free throws already awarded. Pass `play` to use a
 * flipped version of that play.
 */
export const stateAfter = (
    timeline: GameTimeline,
    index: number,
    play: GamePlay = timeline.plays[index],
): ReplayState => stateAt(timeline, play, ballAfter(timeline.plays, index, play));

const ballWithoutFoul = ({ plays }: GameTimeline, index: number, real: ReplayState): Ball | null => {
    const play = plays[index];
    const side = play.side!;
    const type = typeOf(play);
    if (OFFENSIVE_FOUL.test(type)) return { possession: side };
    if (type === 'Shooting Foul') {
        if (!real.freeThrows) return null;
        // One free throw means the basket counted, and it stands without the foul.
        return real.freeThrows.count === 1 ? { possession: side } : { loose: { side: other(side), shot: 'fg' } };
    }
    if (play.possession !== null) return { possession: play.possession };
    const loose = lastMiss(plays, index);
    return loose && { loose };
};

const sameState = (a: ReplayState, b: ReplayState) => JSON.stringify(a) === JSON.stringify(b);

const editAt = (timeline: GameTimeline, index: number): { kind: ReplayEditKind; edited: ReplayState } | null => {
    const play = timeline.plays[index];
    if (!play || play.side === null) return null;
    if (isEditable(play)) {
        return { kind: 'shot', edited: stateAfter(timeline, index, flippedPlay(timeline, index)) };
    }

    const type = typeOf(play);
    if (TURNOVER.test(type)) {
        // an offensive foul's turnover goes with the foul, which is its own edit
        if (type === 'Offensive Foul Turnover' || play.secondsLeft <= 0) return null;
        return { kind: 'turnover', edited: stateAt(timeline, play, { possession: play.side }) };
    }

    if (!isFoul(play)) return null;
    const real = stateAfter(timeline, index);
    // with no time left, only free throws can still change the game
    if (play.secondsLeft <= 0 && !real.freeThrows) return null;
    const ball = ballWithoutFoul(timeline, index, real);
    if (!ball) return null;
    const edited = stateAt(timeline, play, ball);
    // a non-bonus foul only stops play, so removing it changes nothing
    return sameState(edited, real) ? null : { kind: 'foul', edited };
};

const indexOf = (timeline: GameTimeline, playId: string) => timeline.plays.findIndex((play) => play.id === playId);

/** What the replay can change about the play at `index`, or null if nothing. */
export const replayEditKind = (timeline: GameTimeline, index: number): ReplayEditKind | null =>
    editAt(timeline, index)?.kind ?? null;

/** The state to replay from with the edit made; null for a play that can't be edited. */
export const editedState = (timeline: GameTimeline, playId: string): ReplayState | null =>
    editAt(timeline, indexOf(timeline, playId))?.edited ?? null;

/** The same point as it really happened; null for a play that can't be edited. */
export const realState = (timeline: GameTimeline, playId: string): ReplayState | null => {
    const index = indexOf(timeline, playId);
    return editAt(timeline, index) ? stateAfter(timeline, index) : null;
};
