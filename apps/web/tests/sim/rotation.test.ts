import { describe, expect, it } from 'vitest';
import { MAX_MINUTES, closingFive, planMinutes, scheduleMinutes } from '../../src/sim/rotation';
import { team } from './fixtures';

const total = (minutes: number[]) => minutes.reduce((sum, m) => sum + m, 0);

describe('planMinutes', () => {
    it('gives a full rotation its own minutes', () => {
        const slots = planMinutes(team('A'));
        expect(slots.map((s) => s.minutes)).toEqual([34, 33, 32, 31, 30, 22, 18, 16, 14, 10]);
        expect(slots.some((s) => s.filler)).toBe(false);
    });

    it('cuts a deep roster off at 240, in roster order', () => {
        const slots = planMinutes(team('A', {}, [36, 36, 36, 36, 36, 36, 36, 36]));
        expect(slots.map((s) => s.minutes)).toEqual([36, 36, 36, 36, 36, 36, 24]);
    });

    it('stretches a short roster 10% and fills the rest with reserves', () => {
        const slots = planMinutes(team('A', {}, [38, 38, 38, 38, 38]));
        for (const slot of slots.slice(0, 5)) expect(slot.minutes).toBeCloseTo(41.8, 9);
        expect(slots.slice(5)).toMatchObject([{ filler: true, name: 'Reserve 1', minutes: expect.closeTo(31, 6) }]);
        expect(total(slots.map((s) => s.minutes))).toBeCloseTo(240, 6);
    });

    it('caps a player who averaged more than the cap', () => {
        const slots = planMinutes(team('A', {}, [46, 30]));
        expect(slots[0].minutes).toBe(MAX_MINUTES);
    });

    it('never gives one reserve more than a game', () => {
        const slots = planMinutes(team('A', {}, [20, 20]));
        const reserves = slots.filter((s) => s.filler);
        expect(reserves.map((s) => s.minutes)).toEqual([48, 48, 48, 48, 4]);
        expect(new Set(reserves.map((s) => s.profile.id)).size).toBe(5);
    });
});

describe('scheduleMinutes', () => {
    it('puts five different players on the floor every minute, each close to his plan', () => {
        for (const minutes of [undefined, [38, 38, 38, 38, 38], [20, 20], [36, 36, 36, 36, 36, 36, 36, 36]]) {
            const slots = planMinutes(team('A', {}, minutes));
            const schedule = scheduleMinutes(slots);
            expect(schedule).toHaveLength(48);
            for (const five of schedule) expect(new Set(five).size).toBe(5);
            slots.forEach((slot, i) => {
                const played = schedule.filter((five) => five.includes(i)).length;
                expect(Math.abs(played - slot.minutes)).toBeLessThan(1);
            });
        }
    });

    it('never sits someone who has to play every minute left', () => {
        const minutes = [16.28, 0.11, 3.85, 25.52, 0.77, 28.82, 30.8, 4.07, 48, 48, 33.78];
        const slots = minutes.map((m, i) => ({ ...planMinutes(team('A', {}, [m]))[0], minutes: m, name: `p${i}` }));
        const schedule = scheduleMinutes(slots);
        slots.forEach((slot, i) => {
            const played = schedule.filter((five) => five.includes(i)).length;
            expect(Math.abs(played - slot.minutes)).toBeLessThan(1);
        });
    });

    it('starts the first five in roster order and closes with the biggest minutes', () => {
        const slots = planMinutes(team('A', {}, [30, 28, 27, 26, 24, 34, 20, 18, 17, 16]));
        expect(scheduleMinutes(slots)[0]).toEqual([0, 1, 2, 3, 4]);
        expect(closingFive(slots).sort()).toEqual([0, 1, 2, 3, 5]);
    });

    it('starts the biggest minutes when the roster lists them first', () => {
        const slots = planMinutes(team('A'));
        expect(scheduleMinutes(slots)[0].sort()).toEqual([0, 1, 2, 3, 4]);
        expect(closingFive(slots).sort()).toEqual([0, 1, 2, 3, 4]);
    });
});
