import { describe, it, expect } from 'vitest';
import { PRESET_LABELS } from '@/constants/cameraPresets';
import { DAILY_GAMES, DRAWER_OPTIONS, ROUTES, VIEW_OPTIONS } from '@/constants/constants';
import { STAT_COLUMNS } from '@/constants/playerStats';
import { THEME_OPTIONS } from '@/constants/preferences';
import { ratingSourceKey } from '@/constants/ratings';
import { i18n } from '@/i18n';
import scene3dEn from '@/i18n/locales/en/scene3d.json';
import teamBuilderEn from '@/i18n/locales/en/teamBuilder.json';
import {
    ACCESSORY_COLOUR_LABELS,
    ACCESSORY_LABELS,
    AGE_LOOK_LABELS,
    BODY_PRESETS,
    FACIAL_HAIR_LABELS,
    FRAME_LABELS,
    GEAR_SWATCHES,
    HAIR_LABELS,
    HAIR_SWATCHES,
    OUTFIT_LABELS,
    OUTFIT_SWATCHES,
    POSE_LABELS,
    SKIN_SWATCHES,
} from '@/utils/appearanceOptions';
import { COURT_WOODS, LINE_PRESETS, PAINT_SWATCHES } from '@/utils/court';
import {
    BANNER_KIND_LABELS,
    BANNER_SWATCHES,
    LED_SWATCHES,
    LIGHT_SWATCHES,
    LIGHTING_PRESET_HINTS,
    LIGHTING_PRESET_LABELS,
    SEAT_PATTERN_LABELS,
    SEAT_SWATCHES,
    SECONDARY_HINTS,
} from '@/utils/venue';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(teamBuilderEn, scene3dEn);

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
    ...[FRAME_LABELS, HAIR_LABELS, FACIAL_HAIR_LABELS, POSE_LABELS, ACCESSORY_LABELS, ACCESSORY_COLOUR_LABELS, OUTFIT_LABELS, AGE_LOOK_LABELS].flatMap(
        (labels) => Object.values(labels),
    ),
    ...[SKIN_SWATCHES, HAIR_SWATCHES, GEAR_SWATCHES, OUTFIT_SWATCHES, SEAT_SWATCHES, LED_SWATCHES, BANNER_SWATCHES, LIGHT_SWATCHES].flatMap(
        (swatches) => swatches.map((swatch) => swatch.labelKey),
    ),
    ...Object.values(BODY_PRESETS).flatMap((presets) => presets.map((preset) => preset.labelKey)),
    ...[SEAT_PATTERN_LABELS, SECONDARY_HINTS, BANNER_KIND_LABELS, LIGHTING_PRESET_LABELS, LIGHTING_PRESET_HINTS].flatMap(
        (labels) => Object.values(labels),
    ),
    ...Object.values(COURT_WOODS).map((wood) => wood.labelKey),
    ...[...PAINT_SWATCHES, ...LINE_PRESETS].map((swatch) => swatch.labelKey),
    ...Object.values(PRESET_LABELS),
].filter((key): key is string => key !== undefined);

describe('keys held in constants', () => {
    it.each(keys)('%s has an English message', (key) => {
        expect(i18n.global.t(key)).not.toBe(key);
    });
});
