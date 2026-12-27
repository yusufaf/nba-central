// Checks the what-if replay (src/whatIf/replay.ts) against real results and exits 1 if a gate fails.
//   bun scripts/what-if/calibrate-replay.ts
// The first run fetches about 370 game summaries (a few minutes); later runs take about a minute.
// Rates were set from the 80 corpus.json games; the gates run on the other games in outcomes.json.
// The fouling chance and stop times came from those 80 and every other held-out game, so the
// trip-share gates are not a clean holdout.
import type { ESPNGameSummary } from '../../src/models/types';
import { REGULATION_PERIODS } from '../../src/utils/gameClock';
import { seededRandom } from '../../src/utils/seededRandom';
import { gameTimeline, type GamePlay, type GameTimeline } from '../../src/whatIf/plays';
import {
    playPossession,
    replayGame,
    REPLAY_PARAMS,
    startLive,
    type ReplayParams,
    type ReplayState,
} from '../../src/whatIf/replay';
import { stateAfter } from '../../src/whatIf/replayEdits';
import { homeWinProbability, secondsToPlay, type Side } from '../../src/whatIf/winModel';
import corpus from './corpus.json';
import { fetchSummary } from './espn';
import outcomes from './outcomes.json';

const MIN_HELD_OUT = 350;
const STATE_RUNS = 400;
const TRIP_RUNS = 200;
const TRIP_SEED = 7;
const LEVEL_RUNS = 2_000;
const TIP_RUNS = 20_000;
const TIP_SEED = 7;
const RESAMPLES = 1_000;
const RESAMPLE_SEED = 1;

const VARIANTS = {
    replay: REPLAY_PARAMS,
    noFouling: { ...REPLAY_PARAMS, foulChance: 0 },
} satisfies Record<string, ReplayParams>;
type Variant = keyof typeof VARIANTS;

type GameSet = 'fit' | 'heldOut';

interface Row {
    game: string;
    closeLate: boolean;
    homeWon: number;
    stern: number;
    espn: number;
    state: ReplayState;
}

// One team's time with the ball, as the leader late in a game.
interface LeaderPossession {
    cell: string;
    state: ReplayState;
    trip: boolean;
}

interface LevelState {
    window: string;
    state: ReplayState;
    overtime: boolean;
}

interface Tally {
    twos: number;
    twosMade: number;
    threes: number;
    threesMade: number;
    freeThrows: number;
    freeThrowsMade: number;
    trips: number;
    andOnes: number;
    turnovers: number;
    fgMisses: number;
    fgOffensive: number;
    ftMisses: number;
    ftOffensive: number;
}

const emptyTally = (): Tally => ({
    twos: 0,
    twosMade: 0,
    threes: 0,
    threesMade: 0,
    freeThrows: 0,
    freeThrowsMade: 0,
    trips: 0,
    andOnes: 0,
    turnovers: 0,
    fgMisses: 0,
    fgOffensive: 0,
    ftMisses: 0,
    ftOffensive: 0,
});

const TIME_CELLS = ['<=24 s', '24-60 s', '60-120 s'];
const LEAD_CELLS = ['up 1-3', 'up 4-8'];
const TRIP_CELLS = TIME_CELLS.flatMap((time) => LEAD_CELLS.map((lead) => `${time}, ${lead}`));
const LEVEL_WINDOWS: [low: number, high: number][] = [
    [0, 3],
    [3, 12],
    [12, 30],
];

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const fixed = (value: number, digits = 4) => value.toFixed(digits);
const isTurnover = (play: GamePlay) => play.side !== null && /turnover|traveling/i.test(play.type);
const startsTrip = (play: GamePlay) => play.shot?.ftKind === 'trip' && /1 of [23]/.test(play.type);

const tallyGame = (plays: GamePlay[], tally: Tally) => {
    for (const [index, play] of plays.entries()) {
        const { shot } = play;
        if (isTurnover(play)) tally.turnovers++;
        if (!shot) continue;
        const made = shot.made ? 1 : 0;
        if (shot.kind === 'ft') {
            tally.freeThrows++;
            tally.freeThrowsMade += made;
            if (/- 1 of [23]/.test(play.type)) tally.trips++;
            if (shot.ftKind === 'trip' && /1 of 1/.test(play.type)) tally.andOnes++;
        } else if (shot.points === 3) {
            tally.threes++;
            tally.threesMade += made;
        } else {
            tally.twos++;
            tally.twosMade += made;
        }
        if (shot.made || play.possession !== null) continue;
        const rebound = plays.slice(index + 1, index + 6).find((next) => /rebound/i.test(next.type));
        if (!rebound?.side) continue;
        const offensive = rebound.side === play.side ? 1 : 0;
        if (shot.kind === 'fg') {
            tally.fgMisses++;
            tally.fgOffensive += offensive;
        } else {
            tally.ftMisses++;
            tally.ftOffensive += offensive;
        }
    }
};

const rowsOf = (game: string, summary: ESPNGameSummary, timeline: GameTimeline, homeWon: number): Row[] => {
    const espnWp = new Map((summary.winprobability ?? []).map((entry) => [entry.playId, entry.homeWinPercentage]));
    return timeline.plays.flatMap((play, index): Row[] => {
        const espn = espnWp.get(play.id);
        const left = secondsToPlay(play.period, play.secondsLeft);
        if (espn === undefined || left <= 0) return [];
        const margin = play.homeScore - play.awayScore;
        const late = play.period >= REGULATION_PERIODS && left <= 120;
        const wanted = late ? Math.abs(margin) <= 6 && index % 2 === 0 : left > 300 && index % 20 === 0;
        if (!wanted) return [];
        const { period, secondsLeft, possession } = play;
        const stern = homeWinProbability({ margin, period, secondsLeft, spread: timeline.spread, possession });
        return [{ game, closeLate: late, homeWon, stern, espn, state: stateAfter(timeline, index) }];
    });
};

const tripCell = (play: GamePlay, holder: Side): string | null => {
    const { period, secondsLeft } = play;
    const lead = (play.homeScore - play.awayScore) * (holder === 'home' ? 1 : -1);
    if (period < REGULATION_PERIODS || secondsLeft <= 0 || secondsLeft > 120 || lead < 1 || lead > 8) return null;
    const time = TIME_CELLS[secondsLeft <= 24 ? 0 : secondsLeft <= 60 ? 1 : 2];
    return `${time}, ${LEAD_CELLS[lead <= 3 ? 0 : 1]}`;
};

// A possession ends when the other team gets the ball or the period runs out.
const leaderPossessionsOf = ({ plays, spread }: GameTimeline): LeaderPossession[] => {
    const found: LeaderPossession[] = [];
    let holder: Side | null = null;
    let start = 0;
    const close = (end: number) => {
        const first = plays[start];
        const cell = holder && tripCell(first, holder);
        if (!holder || !cell) return;
        const { homeScore, awayScore, period, secondsLeft } = first;
        const ball = { possession: holder, loose: null, freeThrows: null };
        found.push({
            cell,
            state: { homeScore, awayScore, period, secondsLeft, spread, ...ball },
            trip: plays.slice(start + 1, end + 1).some((play) => play.side === holder && startsTrip(play)),
        });
    };
    for (const [index, play] of plays.entries()) {
        if (index > 0 && plays[index - 1].period !== play.period) {
            close(index - 1);
            holder = null;
        }
        if (play.possession === null || play.possession === holder) continue;
        close(index);
        holder = play.possession;
        start = index;
    }
    close(plays.length - 1);
    return found;
};

const windowName = ([low, high]: [number, number]) => `${low}-${high} s`;

// The first level play in each window of every period that could end the game.
const levelStatesOf = (timeline: GameTimeline): LevelState[] => {
    const { plays } = timeline;
    const lastPeriod = plays.at(-1)!.period;
    const found: LevelState[] = [];
    for (let period = REGULATION_PERIODS; period <= lastPeriod; period++) {
        for (const window of LEVEL_WINDOWS) {
            const [low, high] = window;
            const index = plays.findIndex(
                (play) =>
                    play.period === period &&
                    play.secondsLeft > low &&
                    play.secondsLeft <= high &&
                    play.homeScore === play.awayScore,
            );
            if (index < 0) continue;
            const state = stateAfter(timeline, index);
            found.push({ window: windowName(window), state, overtime: lastPeriod > period });
        }
    }
    return found;
};

const load = async () => {
    const fitGames = new Set(corpus.games);
    const tallies: Record<GameSet, Tally> = { fit: emptyTally(), heldOut: emptyTally() };
    const counts: Record<GameSet, number> = { fit: 0, heldOut: 0 };
    const rows: Row[] = [];
    const possessions: LeaderPossession[] = [];
    const levels: LevelState[] = [];
    const skipped: string[] = [];
    for (const id of outcomes.games) {
        let summary: ESPNGameSummary;
        try {
            summary = await fetchSummary(id);
        } catch (error) {
            skipped.push(`${id} (${(error as Error).message})`);
            continue;
        }
        const timeline = gameTimeline(summary);
        const last = timeline?.plays.at(-1);
        if (!timeline || !last) {
            skipped.push(`${id} (no timeline)`);
            continue;
        }
        const set: GameSet = fitGames.has(id) ? 'fit' : 'heldOut';
        counts[set]++;
        tallyGame(timeline.plays, tallies[set]);
        levels.push(...levelStatesOf(timeline));
        if (set === 'heldOut') {
            rows.push(...rowsOf(id, summary, timeline, last.homeScore > last.awayScore ? 1 : 0));
            possessions.push(...leaderPossessionsOf(timeline));
        }
    }
    return { tallies, counts, rows, possessions, levels, skipped };
};

const rateRow = (name: string, tally: Tally) => {
    const attempts = tally.twos + tally.threes;
    const plays = attempts + tally.trips + tally.turnovers;
    const rates = [
        tally.turnovers / plays,
        tally.trips / plays,
        tally.threes / attempts,
        tally.twosMade / tally.twos,
        tally.threesMade / tally.threes,
        tally.freeThrowsMade / tally.freeThrows,
        tally.andOnes / (tally.twosMade + tally.threesMade),
        tally.fgOffensive / tally.fgMisses,
        tally.ftOffensive / tally.ftMisses,
    ];
    return `| ${name} | ${rates.map((rate) => fixed(rate, 3)).join(' | ')} |`;
};

type ErrorOf = (index: number) => number;

// 95% interval of the mean difference, resampling whole games: plays within a game are correlated.
const bootstrap = (rows: Row[], indexes: number[], difference: ErrorOf): [low: number, high: number] => {
    const byGame = new Map<string, number[]>();
    for (const index of indexes) {
        const { game } = rows[index];
        byGame.set(game, [...(byGame.get(game) ?? []), index]);
    }
    const games = [...byGame.values()];
    const random = seededRandom(RESAMPLE_SEED);
    const means = Array.from({ length: RESAMPLES }, () => {
        const sample = games.flatMap(() => games[Math.floor(random() * games.length)]);
        return mean(sample.map(difference));
    }).sort((a, b) => a - b);
    return [means[Math.floor(RESAMPLES * 0.025)], means[Math.floor(RESAMPLES * 0.975)]];
};

const simulatedTripShare = (possessions: LeaderPossession[], params: ReplayParams) => {
    const random = seededRandom(TRIP_SEED);
    let trips = 0;
    for (const { state } of possessions) {
        for (let run = 0; run < TRIP_RUNS; run++) {
            const live = startLive(state, params, random);
            const { offence } = live;
            let trip = false;
            while (live.offence === offence && live.left > 0) {
                if (playPossession(live, state.spread, params, random) === 'trip') trip = true;
            }
            if (trip) trips++;
        }
    }
    return trips / possessions.length / TRIP_RUNS;
};

const tipOff = (spread: number) => {
    const state: ReplayState = {
        homeScore: 0,
        awayScore: 0,
        period: 1,
        secondsLeft: 720,
        spread,
        possession: null,
        loose: null,
        freeThrows: null,
    };
    const { homeWp, margins, overtimes, runs } = replayGame({ state, runs: TIP_RUNS, seed: TIP_SEED });
    const average = margins.reduce((sum, [margin, count]) => sum + margin * count, 0) / runs;
    const variance = margins.reduce((sum, [margin, count]) => sum + count * (margin - average) ** 2, 0) / runs;
    return { homeWp, marginSd: Math.sqrt(variance), overtimeShare: overtimes / runs };
};

interface Gate {
    name: string;
    pass: boolean;
    detail: string;
}

const main = async () => {
    const { tallies, counts, rows, possessions, levels, skipped } = await load();
    console.log(`# What-if replay calibration\n`);
    console.log(`Games: ${counts.fit} fitted, ${counts.heldOut} held out.`);
    console.log(`Skipped: ${skipped.length ? skipped.join(', ') : 'none'}`);
    if (counts.heldOut < MIN_HELD_OUT) throw new Error(`only ${counts.heldOut} held-out games, need ${MIN_HELD_OUT}`);
    const gates: Gate[] = [];

    console.log(`\n## League rates\n`);
    console.log(`| Games | Turnover | Trip | 3PA share | 2P% | 3P% | FT% | And-one | ORB | ORB after FT |`);
    console.log(`|---|---|---|---|---|---|---|---|---|---|`);
    console.log(rateRow('Fitted', tallies.fit));
    console.log(rateRow('Held out', tallies.heldOut));

    const predict = (params: ReplayParams, state: ReplayState, index: number) =>
        replayGame({ state, runs: STATE_RUNS, seed: index + 1 }, params).homeWp;
    const predictions: Record<Variant, number[]> = {
        replay: rows.map(({ state }, i) => predict(VARIANTS.replay, state, i)),
        // early states barely see fouling and take most of the time, so they are left out
        noFouling: rows.map(({ state, closeLate }, i) => (closeLate ? predict(VARIANTS.noFouling, state, i) : NaN)),
    };
    const squared = (wp: number, index: number) => (wp - rows[index].homeWon) ** 2;
    // minus the part of the error that comes from playing only STATE_RUNS runs
    const variantError =
        (name: Variant): ErrorOf =>
        (index) => {
            const wp = predictions[name][index];
            return squared(wp, index) - (wp * (1 - wp)) / (STATE_RUNS - 1);
        };
    const sternError: ErrorOf = (index) => squared(rows[index].stern, index);
    const espnError: ErrorOf = (index) => squared(rows[index].espn, index);

    console.log(`\n## Brier score against real results, held-out games\n`);
    console.log(`| States | Plays | Games | Replay | Without fouling | Stern | ESPN | Replay - Stern, 95% CI |`);
    console.log(`|---|---|---|---|---|---|---|---|`);
    // allowance: how far above Stern the replay may score
    const zones: { name: string; allowance: number; includes: (row: Row) => boolean }[] = [
        { name: 'Last 2:00 + OT, within 6', allowance: -0.002, includes: (row) => row.closeLate },
        {
            name: 'Same, free throws pending',
            allowance: 0,
            includes: (row) => row.closeLate && row.state.freeThrows !== null,
        },
        { name: 'More than 5:00 left', allowance: 0.002, includes: (row) => !row.closeLate },
    ];
    for (const { name, allowance, includes } of zones) {
        const indexes = rows.flatMap((row, index) => (includes(row) ? [index] : []));
        const brier = (error: ErrorOf) => mean(indexes.map(error));
        const replayError = variantError('replay');
        const replay = brier(replayError);
        const stern = brier(sternError);
        const [low, high] = bootstrap(rows, indexes, (index) => replayError(index) - sternError(index));
        const games = new Set(indexes.map((index) => rows[index].game)).size;
        const scores = [replay, brier(variantError('noFouling')), stern, brier(espnError)].map((score) =>
            Number.isNaN(score) ? '-' : fixed(score),
        );
        console.log(
            `| ${name} | ${indexes.length} | ${games} | ${scores.join(' | ')} | ${fixed(low)} to ${fixed(high)} |`,
        );
        gates.push({
            name: `Brier, ${name}`,
            pass: replay <= stern + allowance,
            detail: `${fixed(replay)}, limit ${fixed(stern + allowance)}`,
        });
    }

    console.log(`\n## Leader's possessions with a two- or three-shot trip, held-out games\n`);
    console.log(`| Cell | Possessions | Real | Replay | Without fouling |`);
    console.log(`|---|---|---|---|---|`);
    for (const cell of TRIP_CELLS) {
        const members = possessions.filter((possession) => possession.cell === cell);
        const real = mean(members.map(({ trip }) => (trip ? 1 : 0)));
        const replay = simulatedTripShare(members, VARIANTS.replay);
        const noFouling = simulatedTripShare(members, VARIANTS.noFouling);
        console.log(
            `| ${cell} | ${members.length} | ${fixed(real, 3)} | ${fixed(replay, 3)} | ${fixed(noFouling, 3)} |`,
        );
        const gap = Math.abs(replay - real);
        gates.push({ name: `Trip share, ${cell}`, pass: gap <= 0.12, detail: `gap ${fixed(gap, 3)}, limit 0.12` });
    }

    console.log(`\n## Level late: share that go to overtime, all games (too few to gate)\n`);
    console.log(`| Left | States | Real | Replay |`);
    console.log(`|---|---|---|---|`);
    for (const window of LEVEL_WINDOWS.map(windowName)) {
        const members = levels.filter((level) => level.window === window);
        const real = mean(members.map(({ overtime }) => (overtime ? 1 : 0)));
        const replay = mean(
            members.map(({ state }, i) => replayGame({ state, runs: LEVEL_RUNS, seed: i + 1 }).overtimes / LEVEL_RUNS),
        );
        console.log(`| ${window} | ${members.length} | ${fixed(real, 2)} | ${fixed(replay, 2)} |`);
    }

    const even = tipOff(0);
    const favourite = tipOff(8);
    const within = (name: string, value: number, low: number, high: number): Gate => ({
        name,
        pass: value >= low && value <= high,
        detail: `${fixed(value, 3)}, allowed ${low} to ${high}`,
    });
    gates.push(
        within('Tip-off home WP, no spread', even.homeWp, 0.48, 0.52),
        within('Tip-off margin SD', even.marginSd, 13, 16),
        within('Tip-off overtime share', even.overtimeShare, 0.025, 0.055),
        within('Tip-off home WP, favoured by 8', favourite.homeWp, 0.66, 0.74),
    );

    console.log(`\n## Gates\n`);
    for (const { name, pass, detail } of gates) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}: ${detail}`);
    if (gates.some(({ pass }) => !pass)) process.exitCode = 1;
};

await main();
