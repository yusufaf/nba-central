/** Puzzle #1's date. Once puzzles are live it must never change. */
export const BANK_SHOT_FIRST_DATE = '2027-01-08';
/**
 * How many days bankShotPuzzles.json holds, so the links to the game can hide
 * on a day without one and not pull the whole list into their page. A test
 * fails if it and the file disagree.
 */
export const BANK_SHOT_DAYS = 30;
/** Fresh chips for every question. */
export const BANK_SHOT_CHIPS = 10;
/**
 * Points for 0 to 10 chips on the right answer: 10 * sqrt(chips / 10), rounded.
 * One point a chip would make all-in on your favourite always at least as good
 * as splitting, which would leave no reason to split.
 */
export const BANK_SHOT_PAYOUT = [0, 3, 4, 5, 6, 7, 8, 8, 9, 9, 10] as const;
