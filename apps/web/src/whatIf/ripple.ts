import { REGULATION_PERIODS } from '../utils/gameClock';
import { possessionAfter, type GamePlay, type GameTimeline, type Shot } from './plays';
import { homeWinProbability, WIN_MODEL, type Side, type WinModelParams, type WinState } from './winModel';

// Ripple: flip one shot, keep every later play as it happened, and shift the
// score from that play on. It is a score shift, not a replayed game: later
// plays still assume the real game state.
// apps/cdk/utilities/what-if.ts mirrors the score shift for link previews, and
// its test fails if the two drift.

export interface ModelPoint {
    playId: string;
    elapsed: number;
    homeWp: number;
}

export interface Outcome {
    homeScore: number;
    awayScore: number;
    periods: number;
    // level after the last kept play: the game would go to another overtime
    tiedAtEnd: boolean;
}

export interface FlipCandidate {
    playId: string;
    // into timeline.plays
    index: number;
    side: Side;
    // the real shot
    shot: Shot;
    // the shooting team's WP right after the play, flipped minus real
    swing: number;
}

export interface RippleResult {
    playId: string;
    side: Side;
    shot: Shot;
    // the net change in home - away at the end
    homeShift: number;
    // the "1 of 1" free throw removed with a flipped made field goal, if any
    andOne: GamePlay | null;
    original: Outcome;
    edited: Outcome;
    // the edited game's plays, cut at the end of an overtime it no longer needs
    plays: GamePlay[];
    originalWp: ModelPoint[];
    editedWp: ModelPoint[];
    winnerChanged: boolean;
}

const AND_ONE_FREE_THROW = 'Free Throw - 1 of 1';
const POSSESSION_CHANGE = /turnover|traveling/i;

const opponent = (side: Side): Side => (side === 'home' ? 'away' : 'home');

/**
 * The and-one free throw of the made field goal at `index`: a "1 of 1" by the
 * shooter's team after a shooting foul by the other team, before the next
 * field goal, rebound, turnover or jump ball. There is no clock bound: the
 * foul and free throw can come a second or more after the shot.
 */
export const andOneOf = (plays: GamePlay[], index: number): GamePlay | null => {
    const shooting = plays[index];
    if (shooting?.shot?.kind !== 'fg' || !shooting.shot.made || shooting.side === null) return null;
    const defence = opponent(shooting.side);
    let fouled = false;
    for (const play of plays.slice(index + 1)) {
        if (play.period !== shooting.period || play.shot?.kind === 'fg') return null;
        if (/rebound|jump ?ball/i.test(play.type)) return null;
        if (POSSESSION_CHANGE.test(play.type) || POSSESSION_CHANGE.test(play.text)) return null;
        if (play.type === 'Shooting Foul' && play.side === defence) fouled = true;
        if (
            fouled &&
            play.shot?.kind === 'ft' &&
            play.shot.ftKind === 'trip' &&
            play.side === shooting.side &&
            play.type === AND_ONE_FREE_THROW
        ) {
            return play;
        }
    }
    return null;
};

export const isEditable = (play: GamePlay): boolean => play.shot !== null && play.side !== null;

const winStateOf = (timeline: GameTimeline, play: GamePlay): WinState => ({
    margin: play.homeScore - play.awayScore,
    period: play.period,
    secondsLeft: play.secondsLeft,
    spread: timeline.spread,
    possession: play.possession,
});

export const modelSeries = (
    timeline: GameTimeline,
    plays: GamePlay[] = timeline.plays,
    params: WinModelParams = WIN_MODEL,
): ModelPoint[] =>
    plays.map((play) => ({
        playId: play.id,
        elapsed: play.elapsed,
        homeWp: homeWinProbability(winStateOf(timeline, play), params),
    }));

// The editable play at `index` with its shot flipped, its team's score moved
// by the shot's points and possession recomputed from the play before it.
export const flippedPlay = (timeline: GameTimeline, index: number): GamePlay => {
    const target = timeline.plays[index];
    const shot = target.shot!;
    const shift = shot.points * (shot.made ? -1 : 1);
    const previous = timeline.plays[index - 1];
    const before = previous && previous.period === target.period ? previous.possession : null;
    const moved: GamePlay = {
        ...target,
        shot: { ...shot, made: !shot.made },
        homeScore: target.homeScore + (target.side === 'home' ? shift : 0),
        awayScore: target.awayScore + (target.side === 'away' ? shift : 0),
    };
    moved.possession = possessionAfter(before, moved);
    return moved;
};

const outcomeOf = (plays: GamePlay[]): Outcome => {
    const last = plays.at(-1);
    const homeScore = last?.homeScore ?? 0;
    const awayScore = last?.awayScore ?? 0;
    return { homeScore, awayScore, periods: last?.period ?? 0, tiedAtEnd: homeScore === awayScore };
};

// Ends the game after the first period from the 4th on that no longer finishes level.
const cutOvertime = (plays: GamePlay[]): GamePlay[] => {
    const lastPeriod = plays.at(-1)?.period ?? 0;
    for (let period = REGULATION_PERIODS; period < lastPeriod; period++) {
        const end = plays.findLastIndex((play) => play.period === period);
        if (end >= 0 && plays[end].homeScore !== plays[end].awayScore) return plays.slice(0, end + 1);
    }
    return plays;
};

export const ripple = (
    timeline: GameTimeline,
    playId: string,
    params: WinModelParams = WIN_MODEL,
): RippleResult | null => {
    const index = timeline.plays.findIndex((play) => play.id === playId);
    const target = timeline.plays[index];
    if (!target || !isEditable(target)) return null;
    const shot = target.shot!;
    const side = target.side!;

    const shotShift = shot.points * (shot.made ? -1 : 1);
    const andOne = andOneOf(timeline.plays, index);
    const andOneIndex = andOne ? timeline.plays.indexOf(andOne) : -1;
    const andOneShift = andOne?.shot?.made ? -1 : 0;

    const edited = timeline.plays.map((play, i): GamePlay => {
        if (i < index) return play;
        if (i === index) return flippedPlay(timeline, index);
        const shift = shotShift + (andOneIndex >= 0 && i >= andOneIndex ? andOneShift : 0);
        return {
            ...play,
            homeScore: play.homeScore + (side === 'home' ? shift : 0),
            awayScore: play.awayScore + (side === 'away' ? shift : 0),
        };
    });
    const plays = cutOvertime(edited);

    const original = { ...outcomeOf(timeline.plays), tiedAtEnd: false };
    const result = outcomeOf(plays);
    const originalMargin = Math.sign(original.homeScore - original.awayScore);
    const editedMargin = Math.sign(result.homeScore - result.awayScore);

    return {
        playId,
        side,
        shot,
        homeShift: (side === 'home' ? 1 : -1) * (shotShift + andOneShift),
        andOne,
        original,
        edited: result,
        plays,
        originalWp: modelSeries(timeline, timeline.plays, params),
        editedWp: modelSeries(timeline, plays, params),
        winnerChanged: !result.tiedAtEnd && editedMargin !== originalMargin,
    };
};

/** Every flip that changes the winner or sends the game to overtime, latest first. */
export const decidingEdits = (timeline: GameTimeline, params: WinModelParams = WIN_MODEL): RippleResult[] =>
    timeline.plays
        .filter(isEditable)
        .map((play) => ripple(timeline, play.id, params)!)
        .filter((result) => result.winnerChanged || result.edited.tiedAtEnd)
        .reverse();

/**
 * The `n` flips that move the shooting team's WP most at the edited play,
 * by our model: leverage, not whether the result changes.
 */
export const rankFlips = (timeline: GameTimeline, n = 5, params: WinModelParams = WIN_MODEL): FlipCandidate[] =>
    timeline.plays
        .flatMap((play, index): FlipCandidate[] => {
            if (!isEditable(play)) return [];
            const real = homeWinProbability(winStateOf(timeline, play), params);
            const edited = homeWinProbability(winStateOf(timeline, flippedPlay(timeline, index)), params);
            const homeDelta = edited - real;
            return [
                { playId: play.id, index, side: play.side!, shot: play.shot!, swing: play.side === 'home' ? homeDelta : -homeDelta },
            ];
        })
        .sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing) || b.index - a.index)
        .slice(0, n);
