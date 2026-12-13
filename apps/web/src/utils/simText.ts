import { i18n } from '@/i18n';
import { CUSTOM_PLAYER_NAME, DEFAULT_TEAM_NAME } from '@/sim/exhibition';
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
