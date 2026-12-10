import { describe, it, expect } from 'vitest';
import { DAILY_GAMES, DRAWER_OPTIONS, ROUTES, VIEW_OPTIONS } from '@/constants/constants';
import { STAT_COLUMNS } from '@/constants/playerStats';
import { THEME_OPTIONS } from '@/constants/preferences';
import { ratingSourceKey } from '@/constants/ratings';
import { i18n } from '@/i18n';
import teamBuilderEn from '@/i18n/locales/en/teamBuilder.json';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(teamBuilderEn);

// Keys held in constants are invisible to no-missing-keys, which only sees
// literal t() arguments.
const keys = [
    ...ROUTES.flatMap((route) => ['titleKey' in route ? route.titleKey : undefined, route.labelKey]),
    ...DAILY_GAMES.flatMap((game) => [game.nameKey, game.blurbKey]),
    ...THEME_OPTIONS.map((option) => option.labelKey),
    ...VIEW_OPTIONS.map((option) => option.labelKey),
    ...DRAWER_OPTIONS.map((option) => option.labelKey),
    ...STAT_COLUMNS.flatMap((column) => [column.labelKey, column.titleKey]),
    ...(['current', 'all-time', 'classic-peak', undefined] as const).map(ratingSourceKey),
].filter((key): key is string => key !== undefined);

describe('keys held in constants', () => {
    it.each(keys)('%s has an English message', (key) => {
        expect(i18n.global.t(key)).not.toBe(key);
    });
});
