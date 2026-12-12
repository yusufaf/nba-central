import {
    BANNER_KINDS,
    BANNER_SUBTITLE_MAX,
    BANNER_TITLE_MAX,
    BANNERS_MAX,
    LIGHTING_PRESETS,
    RIBBON_TEXT_MAX,
    SCOREBOARD_TEXT_MAX,
    type BannerKindId,
    type LightingPresetId,
    type SeatPatternId,
    type VenueBanner,
    type VenueDesign,
    type VenueLighting,
} from '@/constants/venue';
import { i18n } from '@/i18n';
import type { Swatch } from '@/utils/appearanceOptions';

// Shared by the Seats tab and the 3D bowl, so it lives outside src/three. The
// colours are a physical arena's, so they don't follow the theme (#295).

// The bowl's size when an arena has no capacity.
export const DEFAULT_CAPACITY = 18000;
// Above this, an arena without a venue gets an upper deck.
export const UPPER_DECK_ABOVE = 12000;

export const defaultUpperDeck = (capacity: number | null): boolean => (capacity ?? DEFAULT_CAPACITY) > UPPER_DECK_ABOVE;

// The first is the scene's standard seat colour (SCENE_COLOURS.seat).
export const SEAT_SWATCHES: Swatch[] = [
    { value: '#2a3140', labelKey: 'teamBuilder.colours.slate' },
    { value: '#16181d', labelKey: 'teamBuilder.colours.black' },
    { value: '#b91c1c', labelKey: 'teamBuilder.colours.red' },
    { value: '#1d4ed8', labelKey: 'teamBuilder.colours.royal' },
    { value: '#1d2a44', labelKey: 'teamBuilder.colours.navy' },
    { value: '#0f6b3c', labelKey: 'teamBuilder.colours.green' },
    { value: '#4b2a7b', labelKey: 'teamBuilder.colours.purple' },
    { value: '#c9a227', labelKey: 'teamBuilder.colours.gold' },
];

// The label and hint maps hold message keys; the UI translates them.
export const SEAT_PATTERN_LABELS: Record<SeatPatternId, string> = {
    solid: 'teamBuilder.seatDesign.patterns.solid',
    sections: 'teamBuilder.seatDesign.patterns.sections',
    rows: 'teamBuilder.seatDesign.patterns.rows',
    gradient: 'teamBuilder.seatDesign.patterns.gradient',
};

export const SECONDARY_HINTS: Record<SeatPatternId, string> = {
    solid: 'teamBuilder.seatDesign.secondaryHints.solid',
    sections: 'teamBuilder.seatDesign.secondaryHints.sections',
    rows: 'teamBuilder.seatDesign.secondaryHints.rows',
    gradient: 'teamBuilder.seatDesign.secondaryHints.gradient',
};

// A venue whose Seats tab is designed: both seat keys are there.
export type SeatedVenue = VenueDesign & Required<Pick<VenueDesign, 'seats' | 'upperDeck'>>;

export const hasSeats = (venue: VenueDesign): venue is SeatedVenue =>
    venue.seats !== undefined && venue.upperDeck !== undefined;

// A venue with no part left is no venue: the arena keeps the standard bowl.
const orNull = (venue: VenueDesign): VenueDesign | null =>
    Object.keys(venue).some((key) => key !== 'version') ? venue : null;

// Starts from today's look, so nothing in the preview jumps when it's created.
export const withSeatDesign = (venue: VenueDesign | null, capacity: number | null): SeatedVenue => ({
    ...(venue ?? { version: 1 }),
    seats: { primary: SEAT_SWATCHES[0].value, secondary: '#b91c1c', pattern: 'solid' },
    upperDeck: defaultUpperDeck(capacity),
});

export const withoutSeatDesign = (venue: VenueDesign): VenueDesign | null => {
    const { seats: _seats, upperDeck: _upperDeck, ...rest } = venue;
    return orNull(rest);
};

// LED colours: bright, since they're lit screens on a black panel.
export const LED_SWATCHES: Swatch[] = [
    { value: '#ffffff', labelKey: 'teamBuilder.colours.white' },
    { value: '#f59e0b', labelKey: 'teamBuilder.colours.amber' },
    { value: '#ef4444', labelKey: 'teamBuilder.colours.red' },
    { value: '#22c55e', labelKey: 'teamBuilder.colours.green' },
    { value: '#06b6d4', labelKey: 'teamBuilder.colours.cyan' },
    { value: '#3b82f6', labelKey: 'teamBuilder.colours.blue' },
    { value: '#a855f7', labelKey: 'teamBuilder.colours.purple' },
    { value: '#c9a227', labelKey: 'teamBuilder.colours.gold' },
];

export const newScoreboard = (arenaName: string): NonNullable<VenueDesign['scoreboard']> => ({
    text: arenaName.trim().slice(0, SCOREBOARD_TEXT_MAX),
    accent: '#ef4444',
});

// Written in the app language when the ribbon is added; from then on it's the
// user's own text.
export const newRibbon = (arenaName: string): NonNullable<VenueDesign['ribbon']> => {
    const name = arenaName.trim();
    const text = name
        ? i18n.global.t('teamBuilder.scoreboardDesign.welcomeTo', { name })
        : i18n.global.t('teamBuilder.scoreboardDesign.welcome');
    return { text: text.slice(0, RIBBON_TEXT_MAX), color: '#f59e0b' };
};

// Banner fabric colours (#297).
export const BANNER_SWATCHES: Swatch[] = [
    { value: '#1d2a44', labelKey: 'teamBuilder.colours.navy' },
    { value: '#b91c1c', labelKey: 'teamBuilder.colours.red' },
    { value: '#1d4ed8', labelKey: 'teamBuilder.colours.royal' },
    { value: '#0f6b3c', labelKey: 'teamBuilder.colours.green' },
    { value: '#4b2a7b', labelKey: 'teamBuilder.colours.purple' },
    { value: '#c9a227', labelKey: 'teamBuilder.colours.gold' },
    { value: '#16181d', labelKey: 'teamBuilder.colours.black' },
    { value: '#f5f5f4', labelKey: 'teamBuilder.colours.white' },
];

export const BANNER_KIND_LABELS: Record<BannerKindId, string> = {
    title: 'teamBuilder.bannerDesign.kinds.title',
    number: 'teamBuilder.bannerDesign.kinds.number',
};

export const newBanner = (): VenueBanner => ({
    kind: 'title',
    title: i18n.global.t('teamBuilder.bannerDesign.defaultTitle'),
    subtitle: '',
    color: BANNER_SWATCHES[0].value,
});

// Lighting (#298). Standard lighting is broadcast in white: what an arena
// without a lighting part, or an NBA arena, gets.
export const DEFAULT_LIGHTING: VenueLighting = { preset: 'broadcast', tint: '#ffffff' };

// House-light tints; the first is no tint.
export const LIGHT_SWATCHES: Swatch[] = [
    { value: '#ffffff', labelKey: 'teamBuilder.colours.white' },
    { value: '#ffd6a5', labelKey: 'teamBuilder.colours.warm' },
    { value: '#cfe0ff', labelKey: 'teamBuilder.colours.cool' },
    { value: '#ef4444', labelKey: 'teamBuilder.colours.red' },
    { value: '#3b82f6', labelKey: 'teamBuilder.colours.blue' },
    { value: '#a855f7', labelKey: 'teamBuilder.colours.purple' },
    { value: '#22c55e', labelKey: 'teamBuilder.colours.green' },
    { value: '#f5c542', labelKey: 'teamBuilder.colours.gold' },
];

export const LIGHTING_PRESET_LABELS: Record<LightingPresetId, string> = {
    broadcast: 'teamBuilder.lightingDesign.presets.broadcast',
    theater: 'teamBuilder.lightingDesign.presets.theater',
};

export const LIGHTING_PRESET_HINTS: Record<LightingPresetId, string> = {
    broadcast: 'teamBuilder.lightingDesign.hints.broadcast',
    theater: 'teamBuilder.lightingDesign.hints.theater',
};

const HEX = /^#[0-9a-f]{6}$/i;

export type BannerDesign = VenueBanner;

/** The venue's well-formed banners, texts and count cut to their limits. */
export const bannersDesign = (venue: VenueDesign | null | undefined): BannerDesign[] => {
    const banners: unknown = venue?.banners;
    if (!Array.isArray(banners)) return [];
    return banners
        .filter(
            (banner): banner is VenueBanner =>
                typeof banner === 'object' &&
                banner !== null &&
                (BANNER_KINDS as readonly unknown[]).includes(banner.kind) &&
                typeof banner.title === 'string' &&
                typeof banner.subtitle === 'string' &&
                typeof banner.color === 'string' &&
                HEX.test(banner.color),
        )
        .slice(0, BANNERS_MAX)
        .map(({ kind, title, subtitle, color }) => ({
            kind,
            title: title.slice(0, BANNER_TITLE_MAX),
            subtitle: subtitle.slice(0, BANNER_SUBTITLE_MAX),
            color,
        }));
};

/**
 * The venue's lighting, or the default when it has none or a malformed one.
 * Lives here, not in src/three, so the Lighting tab can use it without
 * pulling three into the entry chunk.
 */
export const lightingDesign = (venue: VenueDesign | null | undefined): VenueLighting => {
    const lighting: unknown = venue?.lighting;
    if (typeof lighting !== 'object' || lighting === null) return { ...DEFAULT_LIGHTING };
    const { preset, tint } = lighting as Record<string, unknown>;
    if (!(LIGHTING_PRESETS as readonly unknown[]).includes(preset) || typeof tint !== 'string' || !HEX.test(tint)) {
        return { ...DEFAULT_LIGHTING };
    }
    return { preset: preset as LightingPresetId, tint };
};

/** A new venue with one part set, or removed with undefined. */
export const setVenuePart = <K extends 'scoreboard' | 'ribbon' | 'banners' | 'lighting'>(
    venue: VenueDesign | null,
    key: K,
    value: VenueDesign[K] | undefined,
): VenueDesign | null => {
    const next: VenueDesign = { ...(venue ?? { version: 1 }) };
    if (value === undefined) delete next[key];
    else next[key] = value;
    return orNull(next);
};

// Standard lighting is no part, so a venue left with only that is no venue.
export const setLighting = (venue: VenueDesign | null, change: Partial<VenueLighting>): VenueDesign | null => {
    const next = { ...(venue?.lighting ?? DEFAULT_LIGHTING), ...change };
    const standard = next.preset === DEFAULT_LIGHTING.preset && next.tint.toLowerCase() === DEFAULT_LIGHTING.tint;
    return setVenuePart(venue, 'lighting', standard ? undefined : next);
};

const withBanners = (venue: VenueDesign | null, banners: VenueBanner[]): VenueDesign | null =>
    setVenuePart(venue, 'banners', banners.length > 0 ? banners : undefined);

export const addBanner = (venue: VenueDesign | null): VenueDesign => {
    const banners = venue?.banners ?? [];
    if (venue && banners.length >= BANNERS_MAX) return venue;
    return { ...(venue ?? { version: 1 }), banners: [...banners, newBanner()] };
};

export const setBanner = (
    venue: VenueDesign | null,
    index: number,
    change: Partial<VenueBanner>,
): VenueDesign | null => {
    const banners = venue?.banners;
    if (!banners?.[index]) return venue;
    return withBanners(
        venue,
        banners.map((banner, i) => (i === index ? { ...banner, ...change } : banner)),
    );
};

export const moveBanner = (venue: VenueDesign | null, from: number, to: number): VenueDesign | null => {
    const banners = venue?.banners;
    if (!banners?.[from] || !banners[to]) return venue;
    const next = [...banners];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return withBanners(venue, next);
};

export const removeBanner = (venue: VenueDesign | null, index: number): VenueDesign | null => {
    const banners = venue?.banners;
    if (!banners?.[index]) return venue;
    return withBanners(
        venue,
        banners.filter((_, i) => i !== index),
    );
};

// A plain copy two levels deep: a loaded venue can hold reactive proxies,
// which structuredClone (and so the 3D scene's inputs) can't take.
export const copyVenue = (venue: VenueDesign): VenueDesign => ({
    version: 1,
    ...(venue.seats && { seats: { ...venue.seats } }),
    ...(venue.upperDeck !== undefined && { upperDeck: venue.upperDeck }),
    ...(venue.scoreboard && { scoreboard: { ...venue.scoreboard } }),
    ...(venue.ribbon && { ribbon: { ...venue.ribbon } }),
    ...(venue.banners && { banners: venue.banners.map((banner) => ({ ...banner })) }),
    ...(venue.lighting && { lighting: { ...venue.lighting } }),
});

export const submittedVenue = (venue: VenueDesign | null): VenueDesign | null => {
    if (!venue) return null;
    const copy = copyVenue(venue);
    if (copy.scoreboard) copy.scoreboard.text = copy.scoreboard.text.trim();
    if (copy.ribbon) copy.ribbon.text = copy.ribbon.text.trim();
    for (const banner of copy.banners ?? []) {
        banner.title = banner.title.trim();
        banner.subtitle = banner.subtitle.trim();
    }
    return orNull(copy);
};

// Behind the inputs' maxlength, which a paste or a script can get past.
export const venueTextsValid = (venue: VenueDesign | null): boolean =>
    (venue?.scoreboard?.text.length ?? 0) <= SCOREBOARD_TEXT_MAX &&
    (venue?.ribbon?.text.length ?? 0) <= RIBBON_TEXT_MAX &&
    (venue?.banners ?? []).length <= BANNERS_MAX &&
    (venue?.banners ?? []).every(
        (banner) => banner.title.length <= BANNER_TITLE_MAX && banner.subtitle.length <= BANNER_SUBTITLE_MAX,
    );

// The pattern buttons' little preview of each pattern in the current colours.
export const patternChip = (
    pattern: SeatPatternId,
    { primary, secondary }: { primary: string; secondary: string },
): { background: string } => {
    switch (pattern) {
        case 'solid':
            return { background: primary };
        case 'sections':
            return { background: `linear-gradient(90deg, ${primary} 50%, ${secondary} 50%)` };
        case 'rows':
            return { background: `repeating-linear-gradient(180deg, ${primary} 0 25%, ${secondary} 25% 50%)` };
        case 'gradient':
            return { background: `linear-gradient(0deg, ${primary}, ${secondary})` };
    }
};
