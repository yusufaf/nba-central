import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';

vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

import { useBankShot } from '@/composables/useBankShot';
import { track } from '@/lib/analytics';
import { BANK_SHOT_FIRST_DATE } from '@/constants/bankShot';
import { BANK_SHOT_STORAGE_KEY, readBankShotGames, writeBankShotGame, type BankShotDay } from '@/utils/bankShot';

const DAY = BANK_SHOT_FIRST_DATE;
const [y, m, d] = DAY.split('-').map(Number);
const options = (n: number) => Array.from({ length: n }, (_, i) => `Option ${i}`);
const days: BankShotDay[] = [
    {
        questions: [
            { kind: 'coach', team: 'Bulls', season: 1996, options: options(4), answer: 0 },
            { kind: 'player', team: 'Bulls', season: 1996, options: options(4), answer: 1 },
            { kind: 'wins', season: 1996, options: options(3), answer: 2, values: [1, 2, 9] },
            { kind: 'player', team: 'Heat', season: 2006, options: options(3), answer: 0 },
            { kind: 'height', options: options(2), answer: 1, values: [80, 83] },
        ],
    },
];

const start = () => {
    const game = useBankShot(days);
    game.load(DAY);
    return game;
};
const answer = (game: ReturnType<typeof start>, index: number) => {
    game.place(index, game.left.value);
    expect(game.lock()).toBe(true);
    game.next();
};

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date(y, m - 1, d, 12) });
});
afterEach(() => vi.useRealTimers());

describe('useBankShot', () => {
    it('places, removes and rests chips, always leaving an answer empty', () => {
        const game = start();
        game.place(0);
        game.place(1);
        game.place(2);
        expect(game.bets.value).toEqual([1, 1, 1, 0]);
        expect(game.canPlace(3)).toBe(false);
        game.place(3);
        expect(game.bets.value).toEqual([1, 1, 1, 0]);
        expect(game.lock()).toBe(false);
        game.remove(2);
        game.remove(3);
        game.place(0, 99);
        expect(game.bets.value).toEqual([9, 1, 0, 0]);
        expect(game.left.value).toBe(0);
        for (const index of [0, 1]) while (game.bets.value[index]) game.remove(index);
        game.place(0);
        expect(vi.mocked(track).mock.calls.filter(([name]) => name === 'bank_shot_started')).toHaveLength(1);
    });

    it('plays a day through: score, stats and events', () => {
        const game = start();
        for (const index of [0, 0, 2, 0]) answer(game, index);
        // Two answers left: a tap moves all ten chips.
        game.place(0);
        game.place(1);
        expect(game.bets.value).toEqual([0, 10]);
        game.lock();
        expect(game.status.value).toBe('playing');
        expect(game.revealed.value).toBe(true);
        game.next();
        expect(game.status.value).toBe('finished');
        expect(game.score.value).toBe(40);
        expect(game.stats.value).toEqual({ played: 1, average: 40, currentStreak: 1, bestStreak: 1 });
        expect(track).toHaveBeenCalledWith('bank_shot_locked', { puzzleNumber: 1, question: 2, points: 0 });
        expect(track).toHaveBeenCalledWith('bank_shot_finished', { puzzleNumber: 1, score: 40 });
    });

    it('resumes after a reload at the next question', () => {
        const game = start();
        game.place(0, 10);
        game.lock();
        const reloaded = start();
        expect(reloaded.current.value).toBe(1);
        expect(reloaded.score.value).toBe(10);
        expect(reloaded.revealed.value).toBe(false);
    });

    it("can't lock a question twice", () => {
        const game = start();
        game.place(0, 10);
        expect(game.lock()).toBe(true);
        expect(game.lock()).toBe(false);
        expect(readBankShotGames()[DAY].points).toEqual([10]);
    });

    it('marks a game finished after midnight as late', () => {
        const game = start();
        for (const index of [0, 1, 2, 0]) answer(game, index);
        vi.setSystemTime(new Date(y, m - 1, d + 1, 0, 5));
        answer(game, 1);
        expect(game.game.value.late).toBe(true);
        expect(game.stats.value.currentStreak).toBe(0);
    });

    it('has no puzzle before the first day or after the last', () => {
        const game = useBankShot(days);
        for (const day of ['2020-01-01', '2099-01-01']) {
            game.load(day);
            expect(game.status.value).toBe('unavailable');
        }
        expect(track).not.toHaveBeenCalled();
    });

    it("follows another tab's game, and moves the day on at midnight", () => {
        const scope = effectScope();
        const game = scope.run(start)!;
        game.place(3);
        writeBankShotGame(DAY, { bets: [[10, 0, 0, 0]], points: [10], late: false });
        window.dispatchEvent(new StorageEvent('storage', { key: BANK_SHOT_STORAGE_KEY }));
        expect(game.current.value).toBe(1);
        expect(game.bets.value).toEqual([0, 0, 0, 0]);

        const before = game.today.value;
        vi.advanceTimersByTime(13 * 3_600_000);
        expect(game.today.value).not.toBe(before);
        scope.stop();
    });

    it('shows another tab’s game instead of locking over it', () => {
        const game = start();
        game.place(3, 10);
        writeBankShotGame(DAY, { bets: [[10, 0, 0, 0]], points: [10], late: false });
        expect(game.lock()).toBe(false);
        expect(game.score.value).toBe(10);
        expect(game.current.value).toBe(1);
    });
});
