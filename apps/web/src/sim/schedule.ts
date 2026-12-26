import { seededRandom } from '../utils/seededRandom';

// A season's schedule from a seed: every team plays the same number of
// games, half of them at home when that number is even, packed into days on
// which nobody plays twice. Bump SCHEDULE_VERSION when the same seed would
// give a different schedule, so a stored season can tell.

export const SCHEDULE_VERSION = 1;
export const SEASON_LENGTHS = [82, 60, 40, 20] as const;
export const DEFAULT_SEASON_LENGTH = 82;

export interface ScheduledGame {
    // From 0, with no empty days.
    day: number;
    // Team indices.
    home: number;
    away: number;
}

const shuffle = <T>(items: T[], random: () => number): T[] => {
    for (let i = items.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
};

/**
 * Teams sit in a circle of slots. Every pair meets `full` times, and the
 * `d` games left over go to the nearest neighbours around the circle (plus
 * the team straight across when `d` is odd), which every slot has the same
 * number of. A pair's host alternates from meeting to meeting, starting
 * with the slot whose neighbour is less than halfway round clockwise, so
 * each slot hosts as many games as it visits.
 */
const pairings = (teamCount: number, gamesPerTeam: number, random: () => number) => {
    const order = shuffle(
        Array.from({ length: teamCount }, (_, i) => i),
        random,
    );
    const full = Math.floor(gamesPerTeam / (teamCount - 1));
    const d = gamesPerTeam % (teamCount - 1);
    const games: { home: number; away: number }[] = [];
    for (let a = 0; a < teamCount; a += 1) {
        for (let b = a + 1; b < teamCount; b += 1) {
            const k = b - a;
            const dist = Math.min(k, teamCount - k);
            const meetings =
                full + (dist <= Math.floor(d / 2) ? 1 : 0) + (d % 2 === 1 && dist === teamCount / 2 ? 1 : 0);
            const aHosts = k <= (teamCount - 1) / 2 || (k === teamCount / 2 && a < teamCount / 2);
            const [host, guest] = aHosts ? [order[a], order[b]] : [order[b], order[a]];
            for (let c = 0; c < meetings; c += 1) {
                games.push(c % 2 === 0 ? { home: host, away: guest } : { home: guest, away: host });
            }
        }
    }
    return games;
};

/** The season's games in day order. */
export const scheduleSeason = (teamCount: number, gamesPerTeam: number, seed: number): ScheduledGame[] => {
    if (!Number.isInteger(teamCount) || teamCount < 2) throw new RangeError(`A season needs 2 or more teams, not ${teamCount}`);
    if (!Number.isInteger(gamesPerTeam) || gamesPerTeam < 1) {
        throw new RangeError(`A season needs a whole number of games, not ${gamesPerTeam}`);
    }
    if ((teamCount * gamesPerTeam) % 2 !== 0) {
        throw new RangeError(`${teamCount} teams can't each play ${gamesPerTeam} games`);
    }
    const random = seededRandom(seed);
    let left = shuffle(pairings(teamCount, gamesPerTeam, random), random);
    const schedule: ScheduledGame[] = [];
    for (let day = 0; left.length > 0; day += 1) {
        const busy = new Set<number>();
        const later: typeof left = [];
        for (const game of left) {
            if (busy.has(game.home) || busy.has(game.away)) {
                later.push(game);
            } else {
                busy.add(game.home);
                busy.add(game.away);
                schedule.push({ day, ...game });
            }
        }
        left = later;
    }
    return schedule;
};
