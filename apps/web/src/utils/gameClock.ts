export const REGULATION_PERIODS = 4;
export const QUARTER_SECONDS = 720;
export const OVERTIME_SECONDS = 300;

/** ESPN's clock: "5:12" above a minute, "34.2" below it. */
export const parseClock = (clock: string): number | null => {
    const match = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(clock.trim());
    if (!match) return null;
    return Number(match[1] ?? 0) * 60 + Number(match[2]);
};

export const periodLength = (period: number) =>
    period <= REGULATION_PERIODS ? QUARTER_SECONDS : OVERTIME_SECONDS;

const secondsBefore = (period: number) =>
    Math.min(period - 1, REGULATION_PERIODS) * QUARTER_SECONDS +
    Math.max(0, period - 1 - REGULATION_PERIODS) * OVERTIME_SECONDS;

export const elapsedSeconds = (period: number, clock: string): number | null => {
    const remaining = parseClock(clock);
    if (remaining === null) return null;
    return secondsBefore(period) + periodLength(period) - remaining;
};

export const gameLength = (periods: number) => secondsBefore(Math.max(periods, REGULATION_PERIODS) + 1);
