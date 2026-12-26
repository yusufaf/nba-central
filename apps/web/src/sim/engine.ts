import { seededRandom } from '../utils/seededRandom';
import {
    OVERTIME_MINUTES,
    PERIOD_MINUTES,
    REGULATION_MINUTES,
    closingFive,
    planMinutes,
    scheduleMinutes,
    type RotationSlot,
} from './rotation';
import type { BoxLine, GameInput, GameResult, IndexStat, PlayerResult, SimEnv, SimProfile, SimTeam, TeamResult } from './types';

// Bump whenever a change alters any game for the same seed: a shared link
// carries it, so an old link can say it no longer replays.
export const ENGINE_VERSION = 1;

// The home side's field-goal odds are scaled up by this and the road side's
// down, about 3 points a game between them.
export const HOME_EDGE = 1.03;
// How strongly the five on the floor's team ratings (the off and def
// indices) scale field-goal odds, from calibration against real standings:
// the weights that make the sim's spread in team offensive and defensive
// ratings match the real one. Defense needs more, since box scores carry
// little of it.
export const OFFENSE_WEIGHT = 0.75;
export const DEFENSE_WEIGHT = 2;
// Game-to-game spread in pace, as a share of the host season's.
const PACE_SPREAD = 0.04;
const MAX_PLAYS = 12;
// The league's possession formula counts 0.44 of a free throw as a trip to
// the line. Two-shot trips carry 0.88 of that, and-ones the rest.
const FT_TRIP = 0.44;
const TRIP_SHOTS = 2;
const AND_ONE_SHARE = 1 - FT_TRIP * TRIP_SHOTS;
const FOUL_OUT = 6;

type Random = () => number;

const INDEX_STATS: IndexStat[] = [
    'usage',
    'fg2',
    'fg3',
    'fg3Share',
    'ft',
    'ftRate',
    'tov',
    'orb',
    'drb',
    'ast',
    'stl',
    'blk',
    'pf',
    'def',
    'off',
];

const odds = (p: number) => p / (1 - p);
const fromOdds = (o: number) => o / (1 + o);
const scaleOdds = (p: number, factor: number) => (p <= 0 ? 0 : fromOdds(odds(p) * factor));
const clamp = (min: number, max: number, n: number) => Math.min(max, Math.max(min, n));

const emptyLine = (): BoxLine => ({
    min: 0,
    pts: 0,
    fgm: 0,
    fga: 0,
    fg3m: 0,
    fg3a: 0,
    ftm: 0,
    fta: 0,
    orb: 0,
    drb: 0,
    ast: 0,
    stl: 0,
    blk: 0,
    tov: 0,
    pf: 0,
});

/** A player's rates in the host season: his indices applied to its baseline. */
export interface Rates {
    usage: number;
    tov: number;
    // Chance a play is a two-shot trip to the line with no shot counted.
    trip: number;
    // Chance a made field goal comes with an and-one.
    andOne: number;
    share3: number;
    fg2: number;
    fg3: number;
    ft: number;
    orb: number;
    drb: number;
    ast: number;
    stl: number;
    blk: number;
    pf: number;
    def: number;
    off: number;
}

export const ratesFor = (profile: SimProfile, env: SimEnv): Rates => {
    // A payload from an older or broken endpoint shouldn't sink a game: an
    // index that isn't a number plays as average.
    const i = Object.fromEntries(
        INDEX_STATS.map((stat) => {
            const value = profile.indices?.[stat];
            return [stat, typeof value === 'number' && Number.isFinite(value) ? value : 1];
        }),
    ) as Record<IndexStat, number>;
    const ftRate = i.ftRate * env.ftRate;
    const hasLine = env.fg3Pct !== null;
    const fgPct = hasLine ? (1 - env.fg3Share) * env.fg2Pct + env.fg3Share * (env.fg3Pct ?? 0) : env.fg2Pct;
    return {
        usage: Math.max(i.usage, 0.01),
        tov: scaleOdds(env.tovRate, i.tov),
        // Trips per field-goal attempt are 0.44 of his free throws per attempt.
        trip: (FT_TRIP * ftRate) / (1 + FT_TRIP * ftRate),
        // The rest of his free throws, spread over his makes.
        andOne: clamp(0, 0.5, (AND_ONE_SHARE * ftRate) / fgPct),
        share3: hasLine ? scaleOdds(env.fg3Share, i.fg3Share) : 0,
        fg2: scaleOdds(env.fg2Pct, i.fg2),
        fg3: hasLine ? scaleOdds(env.fg3Pct ?? 0, i.fg3) : 0,
        ft: scaleOdds(env.ftPct, i.ft),
        orb: i.orb,
        drb: i.drb,
        ast: i.ast,
        stl: i.stl,
        blk: i.blk,
        pf: i.pf,
        def: i.def,
        off: i.off,
    };
};

interface OnCourt {
    slot: RotationSlot;
    rates: Rates;
    line: BoxLine;
}

const pick = <T>(items: T[], weight: (item: T) => number, random: Random): T => {
    const total = items.reduce((sum, item) => sum + weight(item), 0);
    let roll = random() * total;
    for (const item of items) {
        roll -= weight(item);
        if (roll < 0) return item;
    }
    return items[items.length - 1];
};

const mean = (players: OnCourt[], value: (rates: Rates) => number) =>
    players.reduce((sum, p) => sum + value(p.rates), 0) / players.length;

/**
 * The chance a missed shot comes back to the offense, given who is on the
 * floor. Each player's `orb` and `drb` is his rebounding against an average
 * player of his own era (1 = average), and `env.orbPct` is the host
 * season's share of rebounds that are offensive.
 *
 * Two average fives must give exactly `env.orbPct`. A better offensive
 * rebounding five should get more, and a better defensive rebounding five
 * should take more away. The result must stay strictly between 0 and 1.
 */
export const offensiveReboundChance = (offense: Rates[], defense: Rates[], env: SimEnv): number => {
    // Each side's claim on the miss: the host season's split, scaled by how
    // much better than average its five rebounds. A share of the two claims
    // can't leave 0-1, however lopsided the fives.
    const average = (rates: Rates[], value: (r: Rates) => number) =>
        Math.max(rates.reduce((sum, r) => sum + value(r), 0) / rates.length, 1e-6);
    const attack = env.orbPct * average(offense, (r) => r.orb);
    const hold = (1 - env.orbPct) * average(defense, (r) => r.drb);
    return attack / (attack + hold);
};

interface Side {
    team: SimTeam;
    slots: RotationSlot[];
    schedule: number[][];
    closers: number[];
    players: OnCourt[];
    // Who was actually on the floor each minute (overtime minutes follow
    // regulation's), after anyone who fouled out was replaced.
    floor: Map<number, number[]>;
    played: number[];
    periods: number[];
    possessions: number;
    // Field-goal odds factor for home court.
    edge: number;
}

const makeSide = (team: SimTeam, env: SimEnv, edge: number): Side => {
    const slots = planMinutes(team);
    return {
        team,
        slots,
        schedule: scheduleMinutes(slots),
        closers: closingFive(slots),
        players: slots.map((slot) => ({ slot, rates: ratesFor(slot.profile, env), line: emptyLine() })),
        floor: new Map(),
        played: slots.map(() => 0),
        periods: [],
        possessions: 0,
        edge,
    };
};

/**
 * The five for a minute: the planned one, with anyone who has fouled out
 * replaced by the eligible bench player furthest behind his minutes. With
 * nobody left to bring in, a fouled-out player stays on, as the rules allow.
 */
const lineup = (side: Side, minute: number): number[] => {
    const planned = minute < REGULATION_MINUTES ? side.schedule[minute] : side.closers;
    const out = (i: number) => side.players[i].line.pf >= FOUL_OUT;
    const behind = (i: number) => side.slots[i].minutes - side.played[i];
    const five = planned.filter((i) => !out(i));
    const bench = side.players
        .map((_, i) => i)
        .filter((i) => !planned.includes(i) && !out(i))
        .sort((a, b) => behind(b) - behind(a) || a - b);
    five.push(...bench.slice(0, 5 - five.length));
    five.push(...planned.filter(out).slice(0, 5 - five.length));
    return five;
};

const fiveAt = (side: Side, minute: number): OnCourt[] => {
    const index = Math.floor(minute);
    let five = side.floor.get(index);
    if (!five) {
        five = lineup(side, index);
        side.floor.set(index, five);
        for (const i of five) side.played[i]++;
    }
    return five.map((i) => side.players[i]);
};

/** A defender to charge a foul to, skipping anyone with six while others can take it. */
const fouler = (defense: OnCourt[], random: Random): OnCourt => {
    const able = defense.filter((p) => p.line.pf < FOUL_OUT);
    return pick(able.length ? able : defense, (p) => p.rates.pf, random);
};

/** One possession. Returns the points scored. */
const playPossession = (offense: OnCourt[], defense: OnCourt[], side: Side, env: SimEnv, random: Random): number => {
    const offenseRates = offense.map((p) => p.rates);
    const defenseRates = defense.map((p) => p.rates);
    // Steals are the share of turnovers a defense forces; a five that steals
    // more forces more of them.
    const stealShare = clamp(0, 0.95, env.stlRate / env.tovRate);
    const forced = 1 - stealShare + stealShare * mean(defense, (r) => r.stl);
    const blocks = env.blkRate * mean(defense, (r) => r.blk);
    // A better offense (off above 1) shoots better; a better defense (def
    // below 1) makes its opponents shoot worse.
    const shooting =
        side.edge * mean(offense, (r) => r.off) ** OFFENSE_WEIGHT * mean(defense, (r) => r.def) ** DEFENSE_WEIGHT;
    // Fouls nobody shoots for: the host's fouls a play less its shooting fouls
    // (trips and and-ones, per non-turnover play), more for a five that fouls
    // more. Who fouls is weighted by the same pf index.
    const shootingFouls = ((FT_TRIP + AND_ONE_SHARE) * env.ftRate) / (1 + FT_TRIP * env.ftRate);
    const fouling = mean(defense, (r) => r.pf);
    const otherFouls = Math.max(0, env.pfRate - (1 - env.tovRate) * shootingFouls) * fouling;
    // ...and a five that fouls more sends its opponents to the line more,
    // within the range real teams span.
    const tripFactor = clamp(0.67, 1.5, fouling);
    let points = 0;

    for (let play = 0; play < MAX_PLAYS; play++) {
        if (random() < otherFouls) fouler(defense, random).line.pf++;
        const shooter = pick(offense, (p) => p.rates.usage, random);
        const line = shooter.line;

        if (random() < clamp(0, 0.95, shooter.rates.tov * forced)) {
            line.tov++;
            if (random() < (stealShare * mean(defense, (r) => r.stl)) / forced) {
                pick(defense, (p) => p.rates.stl, random).line.stl++;
            }
            return points;
        }

        const freeThrows = (shots: number) => {
            fouler(defense, random).line.pf++;
            for (let shot = 0; shot < shots; shot++) {
                line.fta++;
                if (random() < shooter.rates.ft) {
                    line.ftm++;
                    line.pts++;
                    points++;
                }
            }
        };

        if (random() < clamp(0, 0.5, shooter.rates.trip * tripFactor)) {
            freeThrows(TRIP_SHOTS);
            return points;
        }

        const three = random() < shooter.rates.share3;
        line.fga++;
        if (three) line.fg3a++;
        let made: boolean;
        if (three) {
            made = random() < scaleOdds(shooter.rates.fg3, shooting);
        } else if (random() < blocks) {
            pick(defense, (p) => p.rates.blk, random).line.blk++;
            made = false;
        } else {
            // Blocks are part of the host's 2P%, so an unblocked shot falls a
            // little more often than the raw percentage.
            made = random() < clamp(0, 0.99, scaleOdds(shooter.rates.fg2, shooting) / (1 - env.blkRate));
        }

        if (made) {
            const value = three ? 3 : 2;
            line.fgm++;
            if (three) line.fg3m++;
            line.pts += value;
            points += value;
            const others = offense.filter((p) => p !== shooter);
            if (random() < clamp(0, 0.95, env.astRate * mean(others, (r) => r.ast))) {
                pick(others, (p) => p.rates.ast, random).line.ast++;
            }
            if (random() < shooter.rates.andOne) freeThrows(1);
            return points;
        }

        // At most one rebound a miss. Early eras credit more rebounds than
        // field-goal misses (missed free throws count too), so their box
        // scores show a few too few; who wins is unaffected.
        const credited = random() < Math.min(1, env.rebPerMiss);
        if (random() < offensiveReboundChance(offenseRates, defenseRates, env)) {
            if (credited) pick(offense, (p) => p.rates.orb, random).line.orb++;
            continue;
        }
        if (credited) pick(defense, (p) => p.rates.drb, random).line.drb++;
        return points;
    }
    return points;
};

const normal = (random: Random) => {
    const u = Math.max(random(), Number.EPSILON);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
};

const sumLines = (lines: BoxLine[]): BoxLine => {
    const total = emptyLine();
    for (const line of lines) {
        for (const key of Object.keys(total) as (keyof BoxLine)[]) total[key] += line[key];
    }
    return total;
};

const teamResult = (side: Side): TeamResult => {
    const players: PlayerResult[] = side.players.map(({ slot, line }, i) => ({
        id: slot.profile.id,
        name: slot.name,
        starter: side.floor.get(0)?.includes(i) ?? false,
        filler: slot.filler,
        ...line,
    }));
    return {
        name: side.team.name,
        score: players.reduce((sum, p) => sum + p.pts, 0),
        periods: side.periods,
        players,
        totals: sumLines(players),
        possessions: side.possessions,
    };
};

/**
 * Possessions per team per 48 minutes in the engine's own terms: the host's
 * plays (shots, 0.44 of its free throws, turnovers) less the misses an
 * offensive rebound keeps alive. Basketball-Reference's pace counts
 * possessions a little differently, and playing to it would give every era
 * a few too few shots.
 */
export const possessionsPer48 = (env: SimEnv): number => {
    const share3 = env.fg3Pct === null ? 0 : env.fg3Share;
    const fgPct = (1 - share3) * env.fg2Pct + share3 * (env.fg3Pct ?? 0);
    const plays = (env.fga * (1 + FT_TRIP * env.ftRate)) / (1 - env.tovRate);
    const kept = env.orbPct * env.fga * (1 - fgPct);
    return ((plays - kept) * REGULATION_MINUTES * 5) / env.minutes;
};

/** Plays one game. The same input always plays the same game. */
export const playGame = (input: GameInput): GameResult => {
    const { env, seed, neutral = false } = input;
    const random = seededRandom(seed);
    const home = makeSide(input.home, env, neutral ? 1 : HOME_EDGE);
    const away = makeSide(input.away, env, neutral ? 1 : 1 / HOME_EDGE);
    const pace = possessionsPer48(env) * clamp(0.85, 1.15, 1 + PACE_SPREAD * normal(random));
    // Both teams' possessions share the 48 minutes.
    const meanSeconds = (REGULATION_MINUTES * 60) / (2 * pace);

    const tipWinner = random() < 0.5 ? home : away;
    const other = (side: Side) => (side === home ? away : home);
    let overtimes = 0;

    const playPeriod = (index: number, first: Side) => {
        const regulation = index < 4;
        const length = (regulation ? PERIOD_MINUTES : OVERTIME_MINUTES) * 60;
        const start = (regulation ? index * PERIOD_MINUTES : REGULATION_MINUTES + (index - 4) * OVERTIME_MINUTES) * 60;
        home.periods.push(0);
        away.periods.push(0);
        let offense = first;
        // A possession is played if at least half of it fits before the
        // buzzer, so a period holds its share of the game's possessions on
        // average rather than half a possession more.
        for (let clock = 0; ; ) {
            const duration = meanSeconds * (0.5 + random());
            if (clock + duration / 2 > length) break;
            const minute = (start + clock) / 60;
            const defense = other(offense);
            const points = playPossession(fiveAt(offense, minute), fiveAt(defense, minute), offense, env, random);
            offense.periods[offense.periods.length - 1] += points;
            offense.possessions++;
            clock += duration;
            offense = defense;
        }
    };

    // The tip winner starts the 1st and 4th quarters, the other team the 2nd
    // and 3rd.
    [tipWinner, other(tipWinner), other(tipWinner), tipWinner].forEach((first, i) => playPeriod(i, first));
    const total = (side: Side) => side.periods.reduce((sum, n) => sum + n, 0);
    while (total(home) === total(away)) {
        playPeriod(4 + overtimes, random() < 0.5 ? home : away);
        overtimes++;
    }

    // Minutes are the floor time actually played; a minute no possession
    // started in (possible only in a very slow game) still gets its five.
    for (const side of [home, away]) {
        for (let minute = 0; minute < REGULATION_MINUTES + OVERTIME_MINUTES * overtimes; minute++) fiveAt(side, minute);
        side.players.forEach((p, i) => (p.line.min = side.played[i]));
    }

    return { engineVersion: ENGINE_VERSION, seed, home: teamResult(home), away: teamResult(away), overtimes };
};
