import { i18n } from '@/i18n';
import { formatOrdinal } from '@/i18n/format';
import { CUSTOM_PLAYER_NAME, DEFAULT_TEAM_NAME } from '@/sim/exhibition';
import { FIRST_ROUND, PLAY_IN, type Finish, type RoundName } from '@/sim/playoffs';
import type { LeaderStat, SeasonSummaryData } from '@/sim/summary';
import { periodLabel, REGULATION_PERIODS } from '@/utils/winProbability';

// The sim stores and plays English ids for its default names (links, saved
// seasons, the engine's results); these turn them into the app language
// where they're shown, so a season saved in English reads in Spanish.

// src/sim/rotation.ts names the fillers `Reserve ${n}`.
const RESERVE_NAME = /^Reserve (\d+)$/;

export const simTeamName = (name: string): string =>
    name === DEFAULT_TEAM_NAME ? i18n.global.t('sim.defaultTeamName') : name;

export const simPlayerName = (name: string): string => {
    if (name === CUSTOM_PLAYER_NAME) return i18n.global.t('sim.customPlayer');
    const reserve = RESERVE_NAME.exec(name);
    return reserve ? i18n.global.t('sim.reserve', { n: Number(reserve[1]) }) : name;
};

export const finalScoreLabel = (overtimes: number): string =>
    overtimes === 0
        ? i18n.global.t('sim.final')
        : i18n.global.t('sim.finalOvertime', { period: periodLabel(REGULATION_PERIODS + overtimes) });

export const roundName = (round: RoundName): string => {
    switch (round) {
        case PLAY_IN:
            return i18n.global.t('sim.round.playIn');
        case FIRST_ROUND:
            return i18n.global.t('sim.round.firstRound');
        case 'Quarterfinals':
            return i18n.global.t('sim.round.quarterfinals');
        case 'Semifinals':
            return i18n.global.t('sim.round.semifinals');
        case 'Finals':
            return i18n.global.t('sim.round.finals');
        default: {
            const unknown: never = round;
            return unknown;
        }
    }
};

export const shortRoundName = (round: RoundName): string => {
    switch (round) {
        case PLAY_IN:
            return i18n.global.t('sim.roundShort.playIn');
        case FIRST_ROUND:
            return i18n.global.t('sim.roundShort.firstRound');
        case 'Quarterfinals':
            return i18n.global.t('sim.roundShort.quarterfinals');
        case 'Semifinals':
            return i18n.global.t('sim.roundShort.semifinals');
        case 'Finals':
            return i18n.global.t('sim.roundShort.finals');
        default: {
            const unknown: never = round;
            return unknown;
        }
    }
};

const lostIn = (round: RoundName): string => {
    switch (round) {
        case PLAY_IN:
            return i18n.global.t('sim.finish.playIn');
        case FIRST_ROUND:
            return i18n.global.t('sim.finish.lost.firstRound');
        case 'Quarterfinals':
            return i18n.global.t('sim.finish.lost.quarterfinals');
        case 'Semifinals':
            return i18n.global.t('sim.finish.lost.semifinals');
        case 'Finals':
            return i18n.global.t('sim.finish.lost.finals');
        default: {
            const unknown: never = round;
            return unknown;
        }
    }
};

export const finishText = (finish: Finish): string => {
    switch (finish.kind) {
        case 'champion':
            return i18n.global.t('sim.finish.champion');
        case 'lost':
            return lostIn(finish.round);
        case 'playIn':
            return i18n.global.t('sim.finish.playIn');
        case 'missed':
            return i18n.global.t('sim.finish.missed');
        case 'none':
            return i18n.global.t('sim.finish.none');
        default: {
            const unknown: never = finish;
            return unknown;
        }
    }
};

export const leaderLabel = (stat: LeaderStat): string => {
    switch (stat) {
        case 'points':
            return i18n.global.t('sim.leaders.points');
        case 'rebounds':
            return i18n.global.t('sim.leaders.rebounds');
        case 'assists':
            return i18n.global.t('sim.leaders.assists');
        default: {
            const unknown: never = stat;
            return unknown;
        }
    }
};

/** "4th of 6 · No. 4 seed", shared by the summary and the downloadable card. */
export const standingText = ({ rank, teams, seed }: Pick<SeasonSummaryData, 'rank' | 'teams' | 'seed'>): string =>
    [
        i18n.global.t('sim.rankOf', { rank: formatOrdinal(rank), teams }),
        seed === null ? null : i18n.global.t('sim.summary.seed', { seed }),
    ]
        .filter(Boolean)
        .join(' · ');
