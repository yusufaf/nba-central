// Fits the what-if win model (src/whatIf/winModel.ts) against ESPN's own WP.
//   bun scripts/what-if/calibrate.ts            report on the committed corpus
//   bun scripts/what-if/calibrate.ts --refresh  rebuild corpus.json first
//   bun scripts/what-if/calibrate.ts --json     print only the chosen params
// Every metric is out of fold: 2-fold cross-validation by game.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ESPNGameSummary } from '../../src/models/types';
import { gameTimeline } from '../../src/whatIf/plays';
import { normalCdf, secondsToPlay, STERN_PARAMS, type WinModelParams } from '../../src/whatIf/winModel';
import { fetchScoreboard, fetchSummary } from './espn';

const HERE = dirname(fileURLToPath(import.meta.url));
const CORPUS_FILE = join(HERE, 'corpus.json');
const SEASON_START = '2026-10-20';
const SEASON_END = '2026-12-12';
const TARGET_GAMES = 80;
const MIN_GAMES = 60;
const GAME_SECONDS = 2880;
const LATE_SLICES = ['120-60', '<=60', 'OT'];

const args = new Set(process.argv.slice(2));
const jsonOnly = args.has('--json');
const log = (...lines: string[]) => {
    if (!jsonOnly) console.log(lines.join('\n'));
};

const dates = (from: string, to: string): string[] => {
    const out: string[] = [];
    for (let day = new Date(`${from}T12:00:00Z`); day <= new Date(`${to}T12:00:00Z`); ) {
        out.push(day.toISOString().slice(0, 10).replaceAll('-', ''));
        day = new Date(day.getTime() + 86_400_000);
    }
    return out;
};

const usable = (summary: ESPNGameSummary) =>
    Number.isFinite(summary.pickcenter?.[0]?.spread) && (summary.winprobability?.length ?? 0) > 0;

const buildCorpus = async (): Promise<string[]> => {
    const ids: string[] = [];
    for (const date of dates(SEASON_START, SEASON_END)) {
        for (const event of await fetchScoreboard(date)) if (event.status.type.state === 'post') ids.push(event.id);
    }
    ids.sort();
    const stride = Math.max(1, Math.floor(ids.length / TARGET_GAMES));
    const kept: string[] = [];
    const skipped: string[] = [];
    visit: for (let offset = 0; offset < stride; offset++) {
        for (let i = offset; i < ids.length; i += stride) {
            if (kept.length >= TARGET_GAMES) break visit;
            try {
                if (usable(await fetchSummary(ids[i]))) kept.push(ids[i]);
                else skipped.push(`${ids[i]} (no spread or WP)`);
            } catch (error) {
                skipped.push(`${ids[i]} (${(error as Error).message})`);
            }
        }
    }
    log(`Corpus: ${ids.length} finished games ${SEASON_START}..${SEASON_END}, stride ${stride}, kept ${kept.length}.`);
    if (skipped.length) log(`Skipped while building: ${skipped.join(', ')}`);
    if (kept.length < MIN_GAMES) throw new Error(`only ${kept.length} usable games, need ${MIN_GAMES}`);
    kept.sort();
    writeFileSync(CORPUS_FILE, `${JSON.stringify({ games: kept }, null, 4)}\n`);
    return kept;
};

const loadCorpus = async (): Promise<string[]> =>
    !args.has('--refresh') && existsSync(CORPUS_FILE)
        ? (JSON.parse(readFileSync(CORPUS_FILE, 'utf8')) as { games: string[] }).games
        : buildCorpus();

// One row per play with an ESPN WP entry, as flat arrays for the grid search.
interface Rows {
    game: number[];
    fold: number[];
    left: number[];
    tau: number[];
    base: number[]; // margin + spread * tau
    possession: number[];
    espn: number[];
    homeWon: number[];
    slice: string[];
}

const sliceOf = (period: number, left: number) =>
    period > 4 ? 'OT' : left > 720 ? '>720' : left > 300 ? '720-300' : left > 120 ? '300-120' : left > 60 ? '120-60' : '<=60';

interface Fouling {
    closeGames: number;
    lateTrips: number;
    lateTakes: number;
    restTrips: number;
    restTakes: number;
    games: number;
}

const loadRows = async (games: string[]) => {
    const rows: Rows = {
        game: [],
        fold: [],
        left: [],
        tau: [],
        base: [],
        possession: [],
        espn: [],
        homeWon: [],
        slice: [],
    };
    const fouling: Fouling = { closeGames: 0, lateTrips: 0, lateTakes: 0, restTrips: 0, restTakes: 0, games: 0 };
    const skipped: string[] = [];
    for (const [index, id] of games.entries()) {
        let summary: ESPNGameSummary;
        try {
            summary = await fetchSummary(id);
        } catch (error) {
            skipped.push(`${id} (${(error as Error).message})`);
            continue;
        }
        const timeline = gameTimeline(summary);
        if (!timeline || !usable(summary)) {
            skipped.push(`${id} (no timeline, spread or WP)`);
            continue;
        }
        const last = timeline.plays.at(-1)!;
        const homeWon = last.homeScore > last.awayScore ? 1 : 0;
        const wp = new Map((summary.winprobability ?? []).map((entry) => [entry.playId, entry.homeWinPercentage]));
        for (const play of timeline.plays) {
            const espn = wp.get(play.id);
            if (espn === undefined) continue;
            const left = secondsToPlay(play.period, play.secondsLeft);
            const tau = left / GAME_SECONDS;
            rows.game.push(index);
            rows.fold.push(index % 2);
            rows.left.push(left);
            rows.tau.push(tau);
            rows.base.push(play.homeScore - play.awayScore + timeline.spread * tau);
            rows.possession.push(play.possession === 'home' ? 1 : play.possession === 'away' ? -1 : 0);
            rows.espn.push(espn);
            rows.homeWon.push(homeWon);
            rows.slice.push(sliceOf(play.period, left));
        }

        // End-game fouling: trips and take fouls in the last 2:00 of a close Q4.
        fouling.games++;
        const atTwo = timeline.plays.filter((p) => p.period === 4 && p.secondsLeft >= 120).at(-1);
        const close = atTwo !== undefined && Math.abs(atTwo.homeScore - atTwo.awayScore) <= 6;
        if (close) fouling.closeGames++;
        for (const play of timeline.plays) {
            if (play.period > 4) continue;
            const trip = /^Free Throw - 1 of [23]$/.test(play.type) ? 1 : 0;
            const take = play.type === 'Personal Take Foul' ? 1 : 0;
            if (play.period === 4 && play.secondsLeft < 120) {
                if (close) {
                    fouling.lateTrips += trip;
                    fouling.lateTakes += take;
                }
            } else {
                fouling.restTrips += trip;
                fouling.restTakes += take;
            }
        }
    }
    return { rows, fouling, skipped };
};

const predict = (rows: Rows, i: number, p: WinModelParams): number => {
    if (rows.left[i] <= 0) {
        const margin = rows.base[i];
        return margin > 0 ? 1 : margin < 0 ? 0 : 0.5;
    }
    return normalCdf(
        (rows.base[i] + p.possessionPoints * rows.possession[i]) /
            (p.sigma * Math.sqrt(rows.tau[i] + p.floorSeconds / GAME_SECONDS)),
    );
};

const range = (from: number, to: number, step: number) =>
    Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

const GRID_B: WinModelParams[] = range(10, 18, 0.25).flatMap((sigma) =>
    range(0, 2, 0.25).map((possessionPoints) => ({ sigma, possessionPoints, floorSeconds: 0 })),
);
const GRID_C: WinModelParams[] = GRID_B.flatMap((p) => range(0, 180, 5).map((floorSeconds) => ({ ...p, floorSeconds })));

const fit = (rows: Rows, include: (i: number) => boolean, grid: WinModelParams[]): WinModelParams => {
    const index = rows.espn.map((_, i) => i).filter(include);
    let best = grid[0];
    let bestError = Infinity;
    for (const params of grid) {
        let error = 0;
        for (const i of index) {
            error += Math.abs(predict(rows, i, params) - rows.espn[i]);
            if (error >= bestError) break;
        }
        if (error < bestError) {
            bestError = error;
            best = params;
        }
    }
    return best;
};

interface Variant {
    name: string;
    folds: WinModelParams[];
    refit: WinModelParams;
    oof: number[];
}

const crossValidate = (rows: Rows, name: string, grid: WinModelParams[] | null): Variant => {
    const folds = [0, 1].map((fold) =>
        grid ? fit(rows, (i) => rows.fold[i] === fold, grid) : STERN_PARAMS,
    );
    // fold 0's params predict fold 1 and the other way round
    const oof = rows.espn.map((_, i) => predict(rows, i, folds[1 - rows.fold[i]]));
    const refit = grid ? fit(rows, () => true, grid) : STERN_PARAMS;
    return { name, folds, refit, oof };
};

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);
const pct = (value: number) => `${(value * 100).toFixed(2)}%`;
const fmtParams = (p: WinModelParams) => `sigma ${p.sigma}, possession ${p.possessionPoints}, floor ${p.floorSeconds} s`;

const sliceMae = (rows: Rows, predictions: number[], slices: string[]) =>
    mean(
        predictions
            .map((p, i) => [p, i] as const)
            .filter(([, i]) => slices.includes(rows.slice[i]))
            .map(([p, i]) => Math.abs(p - rows.espn[i])),
    );

const main = async () => {
    const games = await loadCorpus();
    const { rows, fouling, skipped } = await loadRows(games);
    const gameCount = new Set(rows.game).size;

    const variants = [
        crossValidate(rows, 'A: Stern, sigma 12', null),
        crossValidate(rows, 'B: sigma + possession', GRID_B),
        crossValidate(rows, 'C: B + late floor', GRID_C),
    ];
    const [, b, c] = variants;
    const chosen = sliceMae(rows, b.oof, LATE_SLICES) - sliceMae(rows, c.oof, LATE_SLICES) >= 0.005 ? c : b;

    if (jsonOnly) {
        console.log(JSON.stringify(chosen.refit));
        return;
    }

    const slices = ['>720', '720-300', '300-120', '120-60', '<=60', 'OT'];
    const espnBrier = mean(rows.espn.map((p, i) => (p - rows.homeWon[i]) ** 2));
    log(
        `# What-if win model calibration`,
        ``,
        `Corpus: ${games.length} games in corpus.json, ${gameCount} used, ${rows.espn.length} plays with an ESPN WP.`,
        skipped.length ? `Skipped: ${skipped.join(', ')}` : `Skipped: none`,
        `Validation: 2-fold cross-validation by game (even/odd corpus index); every number below is out of fold.`,
        ``,
        `## Params`,
        ``,
        `| Variant | Fold 0 fit | Fold 1 fit | All games |`,
        `|---|---|---|---|`,
        ...variants.map((v) => `| ${v.name} | ${fmtParams(v.folds[0])} | ${fmtParams(v.folds[1])} | ${fmtParams(v.refit)} |`),
        ``,
        `## Gap to ESPN (mean absolute, WP points)`,
        ``,
        `| Variant | Overall | ${slices.join(' | ')} | Last 2:00 + OT | p95 | Brier |`,
        `|---|---|${slices.map(() => '---').join('|')}|---|---|---|`,
        ...variants.map((v) => {
            const gaps = v.oof.map((p, i) => Math.abs(p - rows.espn[i])).sort((x, y) => x - y);
            const brier = mean(v.oof.map((p, i) => (p - rows.homeWon[i]) ** 2));
            return `| ${v.name} | ${pct(mean(gaps))} | ${slices.map((s) => pct(sliceMae(rows, v.oof, [s]))).join(' | ')} | ${pct(sliceMae(rows, v.oof, LATE_SLICES))} | ${pct(gaps[Math.floor(gaps.length * 0.95)])} | ${brier.toFixed(4)} |`;
        }),
        ``,
        `ESPN's own Brier score against the results: ${espnBrier.toFixed(4)}.`,
        `Rows per slice: ${slices.map((s) => `${s} ${rows.slice.filter((x) => x === s).length}`).join(', ')}.`,
        ``,
        `Chosen: ${chosen.name} (C needs a late-slice gain of 0.5 points over B), shipped as ${fmtParams(chosen.refit)}.`,
        ``,
        `## Calibration of the chosen variant (out of fold)`,
        ``,
        `| Our WP | Plays | Mean ours | Mean ESPN | Home won |`,
        `|---|---|---|---|---|`,
        ...Array.from({ length: 10 }, (_, bin) => {
            const members = chosen.oof
                .map((p, i) => [p, i] as const)
                .filter(([p]) => Math.min(9, Math.floor(p * 10)) === bin);
            return `| ${bin * 10}-${bin * 10 + 10}% | ${members.length} | ${pct(mean(members.map(([p]) => p)))} | ${pct(mean(members.map(([, i]) => rows.espn[i])))} | ${pct(mean(members.map(([, i]) => rows.homeWon[i])))} |`;
        }),
        ``,
        `## Tip-off WP of an 8-point favourite`,
        ``,
        ...variants.map((v) => `- ${v.name}: ${pct(normalCdf(8 / (v.refit.sigma * Math.sqrt(1 + v.refit.floorSeconds / GAME_SECONDS))))}`),
        ``,
        `## End-game fouling`,
        ``,
        `Close games (|margin| <= 6 at the 2:00 mark of Q4): ${fouling.closeGames} of ${fouling.games}.`,
        `- Last 2:00 of those: ${(fouling.lateTrips / (2 * fouling.closeGames)).toFixed(3)} free throw trips and ${(fouling.lateTakes / (2 * fouling.closeGames)).toFixed(3)} take fouls per minute.`,
        `- Rest of regulation, all games: ${(fouling.restTrips / (46 * fouling.games)).toFixed(3)} trips and ${(fouling.restTakes / (46 * fouling.games)).toFixed(3)} take fouls per minute.`,
        `(A trip is the first free throw of a 2- or 3-shot trip; and-ones, technicals and flagrants don't count.)`,
    );
};

await main();
