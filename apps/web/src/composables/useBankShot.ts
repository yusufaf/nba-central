import { computed, getCurrentScope, onScopeDispose, ref } from "vue";
import puzzles from "@/assets/data/bankShotPuzzles.json";
import { BANK_SHOT_CHIPS } from "@/constants/bankShot";
import { track } from "@/lib/analytics";
import {
    BANK_SHOT_QUESTIONS,
    BANK_SHOT_STORAGE_KEY,
    bankShotPuzzleNumber,
    bankShotStats,
    canLock,
    isFinished,
    readBankShotGames,
    settleBets,
    totalPoints,
    writeBankShotGame,
    type BankShotDay,
    type Bets,
    type StoredBankShotGame,
} from "@/utils/bankShot";
import { nextPuzzleAt } from "@/utils/dailyEra";
import { toIsoDate } from "@/utils/date";

export type BankShotStatus = "playing" | "finished" | "unavailable";

const emptyGame = (): StoredBankShotGame => ({ bets: [], points: [], late: false });

/**
 * One day's Bank Shot game. Every locked question is saved at once, so a
 * reload carries on from the next one and can't replay it.
 */
export const useBankShot = (days: BankShotDay[] = puzzles as BankShotDay[]) => {
    const status = ref<BankShotStatus>("unavailable");
    const date = ref("");
    // The local day, moved on at local midnight while the page is open.
    const today = ref(toIsoDate(new Date()));
    const game = ref<StoredBankShotGame>(emptyGame());
    const games = ref<Record<string, StoredBankShotGame>>({});
    // The question on screen: one already locked shows its result.
    const current = ref(0);
    const bets = ref<Bets>([]);

    const puzzleNumber = computed(() => (date.value ? bankShotPuzzleNumber(date.value) : 0));
    const questions = computed(() => days[puzzleNumber.value - 1]?.questions ?? []);
    const question = computed(() => questions.value[current.value]);
    const revealed = computed(() => current.value < game.value.bets.length);
    const left = computed(() => BANK_SHOT_CHIPS - bets.value.reduce((sum, chips) => sum + chips, 0));
    const score = computed(() => totalPoints(game.value));
    const stats = computed(() => bankShotStats(games.value, today.value));

    /** Shows question `index`: with its locked bets, or with none placed. */
    const show = (index: number) => {
        current.value = index;
        bets.value = game.value.bets[index] ?? questions.value[index]?.options.map(() => 0) ?? [];
    };

    // Shows a saved game at its next question, or its result.
    const resume = (stored: StoredBankShotGame) => {
        game.value = stored;
        status.value = isFinished(stored) ? "finished" : "playing";
        show(Math.min(stored.bets.length, BANK_SHOT_QUESTIONS - 1));
    };

    // Takes in what another tab saved. Returns true if it got further.
    const syncFromStorage = (): boolean => {
        games.value = { ...games.value, ...readBankShotGames() };
        const stored = games.value[date.value];
        if (status.value !== "playing" || !stored || stored.bets.length <= game.value.bets.length) return false;
        resume(stored);
        return true;
    };

    const load = (day: string) => {
        today.value = toIsoDate(new Date());
        date.value = day;
        games.value = { ...games.value, ...readBankShotGames() };
        if (!questions.value.length) {
            status.value = "unavailable";
            return;
        }
        resume(games.value[day] ?? emptyGame());
        track("bank_shot_viewed", {
            puzzleNumber: puzzleNumber.value,
            state: status.value === "finished" ? "finished" : game.value.bets.length ? "in-progress" : "new",
        });
    };

    // Outside an effect scope, as in most unit tests, nothing would clean
    // these up. See useDailyEra for why the wait is capped at a minute.
    if (getCurrentScope()) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const rollOver = () => {
            today.value = toIsoDate(new Date());
            clearTimeout(timer);
            timer = setTimeout(rollOver, Math.min(nextPuzzleAt(today.value).getTime() - Date.now(), 60_000));
        };
        rollOver();
        const onVisibilityChange = () => {
            rollOver();
            if (document.visibilityState === "visible") syncFromStorage();
        };
        const onStorage = (event: StorageEvent) => {
            if (event.key === BANK_SHOT_STORAGE_KEY) syncFromStorage();
        };
        document.addEventListener("visibilitychange", onVisibilityChange);
        window.addEventListener("storage", onStorage);
        onScopeDispose(() => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisibilityChange);
            window.removeEventListener("storage", onStorage);
        });
    }

    const betting = () => status.value === "playing" && !revealed.value;

    /** Whether answer `index` can take a chip: one answer always stays empty. */
    const canPlace = (index: number): boolean =>
        betting() &&
        left.value > 0 &&
        (bets.value[index] > 0 || bets.value.filter((chips) => chips === 0).length > 1);

    let startedDay = "";
    const setBets = (next: Bets) => {
        bets.value = next;
        if (game.value.bets.length || startedDay === date.value) return;
        startedDay = date.value;
        track("bank_shot_started", { puzzleNumber: puzzleNumber.value });
    };

    /**
     * Adds `chips` to an answer, or all that are left. With two answers every
     * chip has to go on one of them, so a tap moves the lot.
     */
    const place = (index: number, chips = 1) => {
        if (!betting()) return;
        if (bets.value.length === 2) {
            if (!bets.value[index]) setBets(bets.value.map((_, i) => (i === index ? BANK_SHOT_CHIPS : 0)));
            return;
        }
        if (!canPlace(index)) return;
        const added = Math.min(chips, left.value);
        setBets(bets.value.map((n, i) => (i === index ? n + added : n)));
    };

    const remove = (index: number) => {
        if (betting() && bets.value[index]) setBets(bets.value.map((n, i) => (i === index ? n - 1 : n)));
    };

    /** Locks the bets in and shows the answer. False if it couldn't. */
    const lock = (): boolean => {
        // Another tab may have played on: show its game instead.
        if (syncFromStorage() || !betting() || !question.value || !canLock(bets.value)) return false;
        today.value = toIsoDate(new Date());
        const points = settleBets(bets.value, question.value.answer);
        const next: StoredBankShotGame = {
            bets: [...game.value.bets, bets.value],
            points: [...game.value.points, points],
            late: date.value !== today.value,
        };
        game.value = writeBankShotGame(date.value, next);
        games.value = { ...games.value, [date.value]: game.value };
        track("bank_shot_locked", { puzzleNumber: puzzleNumber.value, question: current.value + 1, points });
        if (isFinished(game.value)) {
            track("bank_shot_finished", { puzzleNumber: puzzleNumber.value, score: score.value });
        }
        return true;
    };

    /** From a question's answer to the next question, or to the result. */
    const next = () => {
        if (status.value !== "playing" || !revealed.value) return;
        if (isFinished(game.value)) status.value = "finished";
        else show(game.value.bets.length);
    };

    return {
        status,
        date,
        today,
        puzzleNumber,
        questions,
        question,
        current,
        bets,
        left,
        revealed,
        game,
        score,
        stats,
        load,
        canPlace,
        place,
        remove,
        lock,
        next,
    };
};
