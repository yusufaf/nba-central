import { OVERTIME_SECONDS, QUARTER_SECONDS, REGULATION_PERIODS } from '../utils/gameClock';
import { seededRandom } from '../utils/seededRandom';
import type { Side } from './winModel';

// Replay: play the rest of a game out from one state, possession by possession,
// many times over. Teams play at league rates nudged by the pregame spread, not
// at this game's box-score rates: those include the plays the replay drops, so
// they would leak the real result into it.
// scripts/what-if/calibrate-replay.ts checks it against real games.

// Bump when a change makes the same state and seed play out differently.
export const REPLAY_VERSION = 1;
export const REPLAY_RUNS = 10_000;

// At most one of possession, loose and freeThrows is set. With none, nobody
// knows who has the ball, as at the start of a period, and each side gets it
// half the time.
export interface ReplayState {
    homeScore: number;
    awayScore: number;
    period: number;
    secondsLeft: number;
    // home's expected final margin before the game
    spread: number;
    possession: Side | null;
    // a missed shot nobody has rebounded yet, and who took it
    loose: { side: Side; shot: 'fg' | 'ft' } | null;
    // awarded but not shot yet; keepsBall for flagrant, clear path, away from play and transition take fouls
    freeThrows: { side: Side; count: number; keepsBall: boolean } | null;
}

export interface ReplayRequest {
    state: ReplayState;
    runs: number;
    seed: number;
}

export interface ReplayResult {
    version: number;
    seed: number;
    runs: number;
    homeWins: number;
    homeWp: number;
    standardError: number;
    // home's final margin and how many runs ended on it, ascending
    margins: [margin: number, count: number][];
    // runs that went to an overtime after the state's own period
    overtimes: number;
}

export interface ReplayParams {
    // shares of plays that end in a turnover or a two-shot trip
    turnover: number;
    trip: number;
    // of field goal attempts
    threeShare: number;
    twoPct: number;
    threePct: number;
    ftPct: number;
    // and-ones per made field goal
    andOne: number;
    // the shooting side's share of rebounds after a missed field goal, and after a missed last free throw
    orb: number;
    ftOrb: number;
    // mean seconds of a new possession, and after an offensive rebound
    firstSeconds: number;
    againSeconds: number;
    // field goal log-odds per point of spread, and lost per point of lead
    spreadEdge: number;
    leadEase: number;
    // a team down by up to maxLead fouls on purpose from `from` to `until` seconds left; ascending by maxLead
    foulWindows: { maxLead: number; from: number; until: number }[];
    foulChance: number;
}

export const REPLAY_PARAMS: ReplayParams = {
    turnover: 0.138,
    trip: 0.09,
    threeShare: 0.436,
    twoPct: 0.545,
    threePct: 0.348,
    ftPct: 0.774,
    andOne: 0.06,
    orb: 0.325,
    ftOrb: 0.138,
    firstSeconds: 13.7,
    againSeconds: 7,
    spreadEdge: 0.0125,
    leadEase: 0.003,
    foulWindows: [
        { maxLead: 3, from: 24, until: 1 },
        { maxLead: 6, from: 42, until: 2 },
        { maxLead: 8, from: 42, until: 20 },
    ],
    foulChance: 0.75,
};

export interface Live {
    // home minus away
    margin: number;
    period: number;
    left: number;
    offence: Side;
    // false after an offensive rebound
    fresh: boolean;
}

export type PlayEnd = 'trip' | 'turnover' | 'make' | 'miss' | 'time';

const other = (side: Side): Side => (side === 'home' ? 'away' : 'home');
const signOf = (side: Side) => (side === 'home' ? 1 : -1);
const coin = (random: () => number): Side => (random() < 0.5 ? 'home' : 'away');

const scaleOdds = (probability: number, factor: number) => {
    const odds = (probability / (1 - probability)) * factor;
    return odds / (1 + odds);
};

const giveUpBall = (live: Live) => {
    live.offence = other(live.offence);
    live.fresh = true;
};

const rebound = (live: Live, offensiveRate: number, random: () => number) => {
    if (random() < offensiveRate) live.fresh = false;
    else giveUpBall(live);
};

const shootFreeThrows = (
    live: Live,
    count: number,
    keepsBall: boolean,
    params: ReplayParams,
    random: () => number,
) => {
    let made = false;
    for (let i = 0; i < count; i++) {
        made = random() < params.ftPct;
        if (made) live.margin += signOf(live.offence);
    }
    if (keepsBall) live.fresh = true;
    else if (made) giveUpBall(live);
    else rebound(live, params.ftOrb, random);
};

/** Plays up to the next shot, trip or turnover, or until time runs out. Changes `live`. */
export const playPossession = (
    live: Live,
    spread: number,
    params: ReplayParams,
    random: () => number,
): PlayEnd => {
    const sign = signOf(live.offence);
    const lead = live.margin * sign;
    const { left, fresh } = live;
    const late = live.period >= REGULATION_PERIODS;
    // a possession takes mean * (shortest + range * random()) seconds
    let mean = fresh ? params.firstSeconds : params.againSeconds;
    let shortest = 0.4;
    let range = 1.2;
    let threeShare = params.threeShare;

    if (late) {
        const foulWindow = lead > 0 ? params.foulWindows.find(({ maxLead }) => lead <= maxLead) : undefined;
        const fouls = foulWindow !== undefined && left <= foulWindow.from && left > foulWindow.until;
        if (fouls && random() < params.foulChance) {
            live.left = Math.max(Math.min(0.3, left), left - (1 + random() * 4));
            shootFreeThrows(live, 2, false, params, random);
            return 'trip';
        }
        if (lead > 0 && left <= 120) {
            mean = fresh ? 18 : 12;
        } else if (lead < 0 && left <= 60) {
            if (!fresh) mean = 4;
            else mean = lead <= -4 ? 8 : 10;
            if (lead <= -3) threeShare = 0.66;
        } else if (lead <= -4 && left <= 150) {
            mean = fresh ? 11 : 5;
        } else if (lead === 0 && left >= 2.5 && left <= 30) {
            // Holds for the last shot. Not below 2.5 s: the mean would go
            // negative there and run the clock backwards.
            mean = left - 1.5;
            shortest = 0.9;
            range = 0.12;
        }
    }

    let seconds = mean * (shortest + range * random());
    if (seconds > left) {
        const leaderHolds = late && lead > 0;
        const noTimeToShoot = () => left < 2.5 && random() > left / 4;
        if (leaderHolds || noTimeToShoot()) {
            live.left = 0;
            return 'time';
        }
        seconds = left;
    }
    live.left -= seconds;

    const action = random();
    if (action < params.turnover) {
        giveUpBall(live);
        return 'turnover';
    }
    if (action < params.turnover + params.trip) {
        shootFreeThrows(live, 2, false, params, random);
        return 'trip';
    }

    const isThree = random() < threeShare;
    const edge = Math.exp(params.spreadEdge * spread * sign - params.leadEase * lead);
    if (random() < scaleOdds(isThree ? params.threePct : params.twoPct, edge)) {
        live.margin += sign * (isThree ? 3 : 2);
        if (random() < params.andOne) shootFreeThrows(live, 1, false, params, random);
        else giveUpBall(live);
        return 'make';
    }
    rebound(live, params.orb, random);
    return 'miss';
};

/** Settles who has the ball: shoots pending free throws or draws the rebound. */
export const startLive = (state: ReplayState, params: ReplayParams, random: () => number): Live => {
    const live: Live = {
        margin: state.homeScore - state.awayScore,
        period: state.period,
        left: state.secondsLeft,
        offence: state.possession ?? 'home',
        fresh: true,
    };
    if (state.freeThrows) {
        live.offence = state.freeThrows.side;
        shootFreeThrows(live, state.freeThrows.count, state.freeThrows.keepsBall, params, random);
    } else if (state.loose) {
        live.offence = state.loose.side;
        rebound(live, state.loose.shot === 'ft' ? params.ftOrb : params.orb, random);
    } else if (state.possession === null) {
        live.offence = coin(random);
    }
    return live;
};

const startNextPeriod = (live: Live, tipWinner: Side, random: () => number) => {
    live.period++;
    live.fresh = true;
    if (live.period > REGULATION_PERIODS) {
        live.left = OVERTIME_SECONDS;
        live.offence = coin(random);
        return;
    }
    live.left = QUARTER_SECONDS;
    // the tip winner also starts Q4; the other team starts Q2 and Q3
    live.offence = live.period === REGULATION_PERIODS ? tipWinner : other(tipWinner);
};

/** Plays the rest of the game out `runs` times from `state`. */
export const replayGame = (
    { state, runs, seed }: ReplayRequest,
    params: ReplayParams = REPLAY_PARAMS,
): ReplayResult => {
    const random = seededRandom(seed);
    const counts = new Map<number, number>();
    let homeWins = 0;
    let overtimes = 0;
    for (let run = 0; run < runs; run++) {
        const live = startLive(state, params, random);
        const tipWinner = coin(random);
        while (live.left > 0 || live.period < REGULATION_PERIODS || live.margin === 0) {
            if (live.left > 0) playPossession(live, state.spread, params, random);
            else startNextPeriod(live, tipWinner, random);
        }
        if (live.period > Math.max(REGULATION_PERIODS, state.period)) overtimes++;
        if (live.margin > 0) homeWins++;
        counts.set(live.margin, (counts.get(live.margin) ?? 0) + 1);
    }
    const homeWp = homeWins / runs;
    return {
        version: REPLAY_VERSION,
        seed,
        runs,
        homeWins,
        homeWp,
        standardError: Math.sqrt((homeWp * (1 - homeWp)) / runs),
        margins: [...counts].sort(([a], [b]) => a - b),
        overtimes,
    };
};
