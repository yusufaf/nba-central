import { beforeEach, describe, expect, it, vi } from 'vitest';
import puzzles from '@/assets/data/bankShotPuzzles.json';
import { BANK_SHOT_DAYS, BANK_SHOT_FIRST_DATE, BANK_SHOT_PAYOUT } from '@/constants/bankShot';
import dailyEn from '@/i18n/locales/en/daily.json';
import {
    BANK_SHOT_STORAGE_KEY,
    bankShotPuzzleNumber,
    bankShotShareText,
    bankShotStats,
    canLock,
    hasBankShot,
    optionFact,
    questionText,
    readBankShotGames,
    settleBets,
    writeBankShotGame,
    type StoredBankShotGame,
} from '@/utils/bankShot';
import { addDays } from '@/utils/date';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(dailyEn);

const game = (points: number[], late = false): StoredBankShotGame => ({
    bets: points.map(() => [10, 0]),
    points,
    late,
});
const DAY = '2027-01-10';

beforeEach(() => localStorage.clear());

describe('canLock', () => {
    it('needs all ten chips placed', () => {
        expect(canLock([10, 0, 0, 0])).toBe(true);
        expect(canLock([4, 3, 3, 0])).toBe(true);
        expect(canLock([5, 4, 0, 0])).toBe(false);
        expect(canLock([6, 5, 0, 0])).toBe(false);
    });

    it('needs an answer left empty', () => {
        expect(canLock([4, 3, 2, 1])).toBe(false);
        expect(canLock([5, 5])).toBe(false);
        expect(canLock([0, 10])).toBe(true);
    });

    it('refuses chips no one could place', () => {
        expect(canLock([11, -1, 0])).toBe(false);
        expect(canLock([9.5, 0.5, 0])).toBe(false);
    });
});

describe('settleBets', () => {
    it('pays by the chips on the right answer', () => {
        expect(settleBets([7, 3, 0, 0], 0)).toBe(8);
        expect(settleBets([7, 3, 0, 0], 1)).toBe(5);
        expect(settleBets([7, 3, 0, 0], 2)).toBe(0);
        expect(settleBets([0, 10], 1)).toBe(10);
    });
});

describe('the payout', () => {
    it('makes splitting right when unsure and all-in right when sure', () => {
        const split = (BANK_SHOT_PAYOUT[5] + BANK_SHOT_PAYOUT[5]) / 2;
        expect(split).toBeGreaterThan(BANK_SHOT_PAYOUT[10] / 2);
        for (let chips = 0; chips < 10; chips++) {
            expect(0.8 * BANK_SHOT_PAYOUT[chips] + 0.2 * BANK_SHOT_PAYOUT[10 - chips]).toBeLessThanOrEqual(8);
        }
    });
});

describe('puzzle days', () => {
    it('matches the number of days in the puzzle file', () => {
        expect(puzzles).toHaveLength(BANK_SHOT_DAYS);
    });

    it('runs from the first date to the last puzzle', () => {
        expect(bankShotPuzzleNumber(BANK_SHOT_FIRST_DATE)).toBe(1);
        expect(hasBankShot(addDays(BANK_SHOT_FIRST_DATE, -1))).toBe(false);
        expect(hasBankShot(BANK_SHOT_FIRST_DATE)).toBe(true);
        expect(hasBankShot(addDays(BANK_SHOT_FIRST_DATE, BANK_SHOT_DAYS - 1))).toBe(true);
        expect(hasBankShot(addDays(BANK_SHOT_FIRST_DATE, BANK_SHOT_DAYS))).toBe(false);
    });
});

describe('question text', () => {
    it('words each kind, with the season as people write it', () => {
        const base = { options: ['A', 'B'], answer: 0 };
        expect(questionText({ ...base, kind: 'coach', team: 'Chicago Bulls', season: 1996 })).toBe(
            'Who coached the 1995-96 Chicago Bulls?',
        );
        expect(questionText({ ...base, kind: 'player', team: 'Miami Heat', season: 2000 })).toBe(
            'Who played for the 1999-00 Miami Heat?',
        );
        expect(optionFact({ ...base, kind: 'wins', season: 1996, values: [72, 60] }, 0)).toBe('Wins: 72');
        expect(optionFact({ ...base, kind: 'height', values: [84, 81] }, 1)).toBe(`6' 9"`);
        expect(optionFact({ ...base, kind: 'coach', team: 'X', season: 1996 }, 0)).toBeNull();
    });
});

describe('storage', () => {
    it('never goes back to an earlier question', () => {
        const further = game([8, 5]);
        writeBankShotGame(DAY, further);
        expect(writeBankShotGame(DAY, game([10]))).toEqual(further);
        expect(writeBankShotGame(DAY, game([10, 10]))).toEqual(further);
        writeBankShotGame(DAY, game([8, 5, 10]));
        expect(readBankShotGames()[DAY].points).toEqual([8, 5, 10]);
    });

    it("leaves a newer version's store alone and skips a broken game", () => {
        const newer = JSON.stringify({ version: 2, games: {} });
        localStorage.setItem(BANK_SHOT_STORAGE_KEY, newer);
        writeBankShotGame(DAY, game([10]));
        expect(localStorage.getItem(BANK_SHOT_STORAGE_KEY)).toBe(newer);

        localStorage.setItem(
            BANK_SHOT_STORAGE_KEY,
            JSON.stringify({ version: 1, games: { [DAY]: { bets: 'x' }, '2027-01-11': game([10]) } }),
        );
        expect(Object.keys(readBankShotGames())).toEqual(['2027-01-11']);
    });

    it('plays on when storage is full', () => {
        const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('full', 'QuotaExceededError');
        });
        expect(writeBankShotGame(DAY, game([10])).points).toEqual([10]);
        spy.mockRestore();
    });
});

describe('bankShotStats', () => {
    it('counts finished days, and a streak whatever the score', () => {
        const games = {
            '2027-01-08': game([0, 0, 0, 0, 0]),
            '2027-01-09': game([10, 10, 10, 10, 10]),
            '2027-01-10': game([10, 10]),
        };
        const stats = bankShotStats(games, DAY);
        expect(stats).toEqual({ played: 2, average: 25, currentStreak: 2, bestStreak: 2 });
        expect(bankShotStats(games, '2027-01-12').currentStreak).toBe(0);
    });

    it('leaves a late finish out of the streak', () => {
        const games = { '2027-01-09': game([5, 5, 5, 5, 5], true), '2027-01-10': game([5, 5, 5, 5, 5]) };
        expect(bankShotStats(games, DAY)).toMatchObject({ played: 2, currentStreak: 1, bestStreak: 1 });
        expect(bankShotStats({}, DAY)).toEqual({ played: 0, average: null, currentStreak: 0, bestStreak: 0 });
    });
});

describe('bankShotShareText', () => {
    it('shows scores only', () => {
        expect(bankShotShareText(12, game([10, 8, 0, 3, 10]), 3, 'https://x.test/bank-shot')).toBe(
            'Bank Shot #12 31/50 🟩🟨🟥🟨🟩 🔥3 https://x.test/bank-shot',
        );
        expect(bankShotShareText(1, game([0, 0, 0, 0, 0]), 0, 'u')).toBe('Bank Shot #1 0/50 🟥🟥🟥🟥🟥 u');
    });
});
