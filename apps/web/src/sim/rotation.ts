import type { SimPlayer, SimTeam } from './types';

export const PERIOD_MINUTES = 12;
export const REGULATION_MINUTES = 48;
export const OVERTIME_MINUTES = 5;
const FLOOR = 5;
const TEAM_MINUTES = FLOOR * REGULATION_MINUTES;

// A player can stretch a little past his own minutes, never far: five
// 38-minute legends still leave a bench to fill.
export const MINUTES_STRETCH = 1.1;
export const MAX_MINUTES = 42;

export interface RotationSlot extends SimPlayer {
    minutes: number;
    filler: boolean;
}

/**
 * Splits 240 minutes in roster order. Each player first gets his own minutes
 * a game (up to the cap), then up to 10% more if any are left, and
 * replacement-level fillers play the rest, at most 48 each.
 */
export const planMinutes = (team: SimTeam): RotationSlot[] => {
    let left = TEAM_MINUTES;
    const slots: RotationSlot[] = team.players.map((player) => {
        const mpg = Number.isFinite(player.profile.mpg) ? Math.max(player.profile.mpg, 0) : 0;
        const minutes = Math.min(mpg, MAX_MINUTES, left);
        left -= minutes;
        return { ...player, minutes, filler: false };
    });
    for (const slot of slots) {
        if (left <= 0) break;
        const mpg = Number.isFinite(slot.profile.mpg) ? slot.profile.mpg : 0;
        const cap = Math.min(mpg * MINUTES_STRETCH, MAX_MINUTES);
        const extra = Math.min(Math.max(cap - slot.minutes, 0), left);
        slot.minutes += extra;
        left -= extra;
    }
    for (let n = 1; left > 1e-9; n++) {
        const minutes = Math.min(left, REGULATION_MINUTES);
        slots.push({
            profile: { ...team.replacement, id: `${team.replacement.id}#${n}` },
            name: `Reserve ${n}`,
            minutes,
            filler: true,
        });
        left -= minutes;
    }
    return slots.filter((slot) => slot.minutes > 0);
};

/**
 * Who is on the floor in each regulation minute. Anyone who has to play
 * every minute left to reach his plan always does. Otherwise the first five
 * in roster order start, and after that it's the five furthest behind their
 * share of minutes so far, so everyone plays close to his plan.
 */
export const scheduleMinutes = (slots: RotationSlot[]): number[][] => {
    const played = slots.map(() => 0);
    const order = slots.map((_, i) => i);
    const schedule: number[][] = [];
    for (let minute = 0; minute < REGULATION_MINUTES; minute++) {
        const due = (i: number) => (slots[i].minutes * (minute + 1)) / REGULATION_MINUTES - played[i];
        // Whole minutes can overshoot a plan by up to one, so someone already
        // at his plan only plays when the floor can't be filled otherwise.
        const spent = (i: number) => (played[i] < slots[i].minutes ? 0 : 1);
        // Anyone who has to play every minute left to reach his plan plays.
        const mustPlay = (i: number) => (slots[i].minutes - played[i] > REGULATION_MINUTES - minute - 1 ? 0 : 1);
        const five = [...order]
            .sort((a, b) =>
                minute === 0
                    ? mustPlay(a) - mustPlay(b) || a - b
                    : mustPlay(a) - mustPlay(b) ||
                      spent(a) - spent(b) ||
                      due(b) - due(a) ||
                      slots[b].minutes - slots[a].minutes ||
                      a - b,
            )
            .slice(0, FLOOR);
        for (const i of five) played[i]++;
        schedule.push(five);
    }
    return schedule;
};

/** The five who close: the most minutes, in roster order on a tie. */
export const closingFive = (slots: RotationSlot[]): number[] =>
    slots
        .map((_, i) => i)
        .sort((a, b) => slots[b].minutes - slots[a].minutes || a - b)
        .slice(0, FLOOR);
