import {
    BANK_SHOT_CHIPS,
    BANK_SHOT_DAYS,
    BANK_SHOT_FIRST_DATE,
    BANK_SHOT_PAYOUT,
} from "@/constants/bankShot";
import { i18n } from "@/i18n";
import { addDays, daysBetween, parseIsoDate } from "@/utils/date";
import { seasonLabel } from "@/utils/dailyEra";

// The shape of bankShotPuzzles.json, written by apps/cdk's refresh-bank-shot.
// Seasons are end years.
export type BankShotQuestion = { options: string[]; answer: number } & (
    | { kind: "coach" | "player"; team: string; season: number }
    | { kind: "wins"; season: number; values: number[] }
    | { kind: "height"; values: number[] }
);

export interface BankShotDay {
    questions: BankShotQuestion[];
}

/** Chips on each of a question's answers, in order. */
export type Bets = number[];

/**
 * Whether a question's bets can be locked in: whole, non-negative stacks that
 * use all BANK_SHOT_CHIPS, with at least one answer left empty.
 */
export const canLock = (bets: Bets): boolean =>
    bets.every((chips) => Number.isInteger(chips) && chips >= 0) &&
    bets.reduce((sum, chips) => sum + chips, 0) === BANK_SHOT_CHIPS &&
    bets.includes(0);

/** The points a question's bets win: BANK_SHOT_PAYOUT for the right answer's stack. */
export const settleBets = (bets: Bets, correctIndex: number): number =>
    BANK_SHOT_PAYOUT[bets[correctIndex] ?? 0] ?? 0;

export const bankShotPuzzleNumber = (day: string): number => daysBetween(BANK_SHOT_FIRST_DATE, day) + 1;

export const hasBankShot = (day: string): boolean => {
    const number = bankShotPuzzleNumber(day);
    return number >= 1 && number <= BANK_SHOT_DAYS;
};

export const questionText = (q: BankShotQuestion): string => {
    const { t } = i18n.global;
    switch (q.kind) {
        case "coach":
            return t("daily.bankShot.ask.coach", { season: seasonLabel(q.season), team: q.team });
        case "player":
            return t("daily.bankShot.ask.player", { season: seasonLabel(q.season), team: q.team });
        case "wins":
            return t("daily.bankShot.ask.wins", { season: seasonLabel(q.season) });
        case "height":
            return t("daily.bankShot.ask.height");
    }
};

/** The number behind an option once it's revealed, or null when it has none. */
export const optionFact = (q: BankShotQuestion, index: number): string | null => {
    if (q.kind === "wins") return i18n.global.t("daily.bankShot.wins", { wins: q.values[index] });
    if (q.kind === "height") return `${Math.floor(q.values[index] / 12)}' ${q.values[index] % 12}"`;
    return null;
};

export interface StoredBankShotGame {
    /** One entry per locked question, in order. */
    bets: Bets[];
    points: number[];
    /** True when the last question was locked after the puzzle's own local day. */
    late: boolean;
}

export const BANK_SHOT_STORAGE_KEY = "nba-central:bank-shot";
export const BANK_SHOT_QUESTIONS = 5;
const STORAGE_VERSION = 1;

interface StoredBankShot {
    version: typeof STORAGE_VERSION;
    games: Record<string, StoredBankShotGame>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const isGame = (value: unknown): value is StoredBankShotGame =>
    isRecord(value) &&
    Array.isArray(value.bets) &&
    value.bets.length > 0 &&
    value.bets.length <= BANK_SHOT_QUESTIONS &&
    value.bets.every((bets) => Array.isArray(bets) && bets.every((chips) => typeof chips === "number")) &&
    Array.isArray(value.points) &&
    value.points.length === value.bets.length &&
    value.points.every((points) => typeof points === "number") &&
    typeof value.late === "boolean";

// "newer" is a store written by a later version of the app: never overwritten,
// as in utils/capFive.ts.
const readStore = (): StoredBankShot | "newer" | null => {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(BANK_SHOT_STORAGE_KEY) ?? "null");
        if (!isRecord(parsed) || typeof parsed.version !== "number") return null;
        if (parsed.version > STORAGE_VERSION) return "newer";
        if (parsed.version !== STORAGE_VERSION || !isRecord(parsed.games)) return null;
        return parsed as unknown as StoredBankShot;
    } catch {
        return null;
    }
};

/** Every readable game, by date. */
export const readBankShotGames = (): Record<string, StoredBankShotGame> => {
    const store = readStore();
    if (!store || store === "newer") return {};
    return Object.fromEntries(
        Object.entries(store.games).filter(([day, game]) => parseIsoDate(day) !== null && isGame(game)),
    );
};

/**
 * Saves a day's game unless storage already holds it as far along: a locked
 * question is never replayed. Returns whichever game stands.
 */
export const writeBankShotGame = (day: string, game: StoredBankShotGame): StoredBankShotGame => {
    const read = readStore();
    if (read === "newer") return game;
    const store: StoredBankShot = read ?? { version: STORAGE_VERSION, games: {} };
    const stored = store.games[day];
    if (isGame(stored) && stored.bets.length >= game.bets.length) return stored;
    store.games[day] = game;
    try {
        localStorage.setItem(BANK_SHOT_STORAGE_KEY, JSON.stringify(store));
    } catch {
        // Private mode or a full quota: the game goes on, it just won't
        // survive a reload.
    }
    return game;
};

export const isFinished = (game: StoredBankShotGame | undefined): boolean =>
    game?.bets.length === BANK_SHOT_QUESTIONS;

export const totalPoints = (game: StoredBankShotGame): number => game.points.reduce((sum, p) => sum + p, 0);

export interface BankShotStats {
    played: number;
    /** Null until a game is finished. */
    average: number | null;
    /** Consecutive local days finished on their own day, whatever the score. */
    currentStreak: number;
    bestStreak: number;
}

export const bankShotStats = (games: Record<string, StoredBankShotGame>, today: string): BankShotStats => {
    const finished = Object.entries(games).filter(([day, game]) => parseIsoDate(day) && isFinished(game));
    const onTime = new Set(finished.filter(([, game]) => !game.late).map(([day]) => day));
    const runEndingOn = (day: string) => {
        let run = 0;
        for (let d = day; onTime.has(d); d = addDays(d, -1)) run++;
        return run;
    };
    const points = finished.reduce((sum, [, game]) => sum + totalPoints(game), 0);
    return {
        played: finished.length,
        average: finished.length ? points / finished.length : null,
        // An unplayed today doesn't break the streak yet.
        currentStreak: parseIsoDate(today) ? runEndingOn(onTime.has(today) ? today : addDays(today, -1)) : 0,
        bestStreak: Math.max(0, ...[...onTime].map(runEndingOn)),
    };
};

export type BankShotTile = "full" | "part" | "miss";

export const bankShotTile = (points: number): BankShotTile =>
    points === BANK_SHOT_PAYOUT[BANK_SHOT_CHIPS] ? "full" : points > 0 ? "part" : "miss";

const TILE_EMOJI = { full: "🟩", part: "🟨", miss: "🟥" } satisfies Record<BankShotTile, string>;

/**
 * One line, e.g. `Bank Shot #12 38/50 🟩🟨🟩🟨🟩 🔥3 https://…/bank-shot`. Scores
 * only, never an answer: a friend plays the same five questions.
 */
export const bankShotShareText = (
    puzzleNumber: number,
    game: StoredBankShotGame,
    streak: number,
    url: string,
): string => {
    const max = BANK_SHOT_QUESTIONS * BANK_SHOT_PAYOUT[BANK_SHOT_CHIPS];
    const tiles = game.points.map((points) => TILE_EMOJI[bankShotTile(points)]).join("");
    const flame = streak > 0 ? ` 🔥${streak}` : "";
    return `Bank Shot #${puzzleNumber} ${totalPoints(game)}/${max} ${tiles}${flame} ${url}`;
};
