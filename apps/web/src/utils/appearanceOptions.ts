// What the player creator offers, and the rules that keep a look valid for
// its body frame. Data and message keys, so the 3D code and the UI share it.
import {
    ACCESSORIES,
    MAX_ACCESSORIES,
    type AccessoryId,
    type AgeLookId,
    type AppearanceFrame,
    type FacialHairId,
    type HairStyleId,
    type OutfitStyleId,
    type PersonAppearance,
    type PoseId,
    type StaffAppearance,
} from '@/constants/appearance';
import { i18n } from '@/i18n';
import { formatList } from '@/i18n/format';

type Cut = Exclude<HairStyleId, 'none'>;
type Facial = Exclude<FacialHairId, 'none'>;

// Each cut is shaped for one head: on the other it leaves the crown bare or
// floats above the skull (checked with magenta skin, #292).
export const HAIR_FITS: Record<Cut, readonly AppearanceFrame[]> = {
    buzzed: ['m'],
    parted: ['m'],
    buzzedFemale: ['f'],
    long: ['f'],
    buns: ['f'],
};

export const FACIAL_HAIR_FITS: Record<Facial, readonly AppearanceFrame[]> = {
    beard: ['m'],
};

export const fits = (frame: AppearanceFrame, style: HairStyleId): boolean =>
    style === 'none' || HAIR_FITS[style].includes(frame);

export const facialHairFits = (frame: AppearanceFrame, style: FacialHairId): boolean =>
    style === 'none' || FACIAL_HAIR_FITS[style].includes(frame);

// The nearest cut on the other head.
export const HAIR_SWAP: Record<Cut, Cut> = {
    buzzed: 'buzzedFemale',
    buzzedFemale: 'buzzed',
    parted: 'long',
    long: 'parted',
    buns: 'parted',
};

const firstFitting = (frame: AppearanceFrame): HairStyleId =>
    (Object.keys(HAIR_FITS) as Cut[]).find((style) => fits(frame, style)) ?? 'none';

/** The same look on another frame, with hair that fits that head. */
export const forFrame = <Look extends PersonAppearance | StaffAppearance>(look: Look, frame: AppearanceFrame): Look => {
    const current = look.hair.style;
    let style: HairStyleId = current;
    if (!fits(frame, current)) {
        const swapped = HAIR_SWAP[current as Cut];
        style = fits(frame, swapped) ? swapped : firstFitting(frame);
    }
    return {
        ...look,
        frame,
        hair: { ...look.hair, style },
        facialHair: facialHairFits(frame, look.facialHair.style) ? { ...look.facialHair } : { ...look.facialHair, style: 'none' },
        build: { ...look.build },
        accessories: look.accessories.map((accessory) => ({ ...accessory })),
    };
};

// The label maps hold message keys; the UI translates them where it renders.
export const FRAME_LABELS: Record<AppearanceFrame, string> = {
    m: 'teamBuilder.creator.frames.m',
    f: 'teamBuilder.creator.frames.f',
};

export const HAIR_LABELS: Record<HairStyleId, string> = {
    none: 'teamBuilder.creator.hairStyles.none',
    buzzed: 'teamBuilder.creator.hairStyles.buzzed',
    parted: 'teamBuilder.creator.hairStyles.parted',
    buzzedFemale: 'teamBuilder.creator.hairStyles.buzzed',
    long: 'teamBuilder.creator.hairStyles.long',
    buns: 'teamBuilder.creator.hairStyles.buns',
};

export const FACIAL_HAIR_LABELS: Record<FacialHairId, string> = {
    none: 'teamBuilder.creator.facialHairStyles.none',
    beard: 'teamBuilder.creator.facialHairStyles.beard',
};

export const POSE_LABELS: Record<PoseId, string> = {
    relaxed: 'teamBuilder.creator.poses.relaxed',
    handsOnHips: 'teamBuilder.creator.poses.handsOnHips',
    armsCrossed: 'teamBuilder.creator.poses.armsCrossed',
    celebrate: 'teamBuilder.creator.poses.celebrate',
};

export interface Swatch {
    value: string;
    labelKey: string;
    params?: Record<string, number>;
}

export const SKIN_SWATCHES: Swatch[] = ['#382216', '#533422', '#724a2f', '#956543', '#b6825c', '#cfa17b', '#e2bd9a', '#f0d4ba'].map(
    (value, i) => ({ value, labelKey: 'teamBuilder.colours.skinTone', params: { n: i + 1 } }),
);

export const HAIR_SWATCHES: Swatch[] = [
    { value: '#1b1512', labelKey: 'teamBuilder.colours.black' },
    { value: '#3b2a1e', labelKey: 'teamBuilder.colours.darkBrown' },
    { value: '#6a4a32', labelKey: 'teamBuilder.colours.brown' },
    { value: '#8a3b1f', labelKey: 'teamBuilder.colours.auburn' },
    { value: '#c9a46a', labelKey: 'teamBuilder.colours.blonde' },
    { value: '#e6dcc8', labelKey: 'teamBuilder.colours.platinum' },
    { value: '#9a9a9a', labelKey: 'teamBuilder.colours.grey' },
    { value: '#2f5d9b', labelKey: 'teamBuilder.colours.blue' },
];

export type PresetId = 'guard' | 'wing' | 'big';

export interface BodyProfile {
    heightFeet: number;
    heightInches: number;
    weightPounds: number;
}

export interface BodyPreset extends BodyProfile {
    id: PresetId;
    labelKey: string;
    build: PersonAppearance['build'];
}

const preset = (id: PresetId, size: [number, number, number], build: [number, number, number]): BodyPreset => ({
    id,
    labelKey: `teamBuilder.creator.presets.${id}`,
    heightFeet: size[0],
    heightInches: size[1],
    weightPounds: size[2],
    build: { girth: build[0], shoulders: build[1], wingspan: build[2] },
});

export const BODY_PRESETS: Record<AppearanceFrame, BodyPreset[]> = {
    m: [
        preset('guard', [6, 3, 195], [-0.2, -0.1, 0]),
        preset('wing', [6, 6, 215], [0, 0, 0.3]),
        preset('big', [6, 11, 245], [0.3, 0.3, 0.2]),
    ],
    f: [
        preset('guard', [5, 9, 150], [-0.2, -0.1, 0]),
        preset('wing', [6, 0, 170], [0, 0, 0.3]),
        preset('big', [6, 4, 195], [0.3, 0.3, 0.2]),
    ],
};

export const presetMatching = (frame: AppearanceFrame, profile: BodyProfile, build: PersonAppearance['build']): PresetId | 'custom' =>
    BODY_PRESETS[frame].find(
        (p) =>
            p.heightFeet === profile.heightFeet &&
            p.heightInches === profile.heightInches &&
            p.weightPounds === profile.weightPounds &&
            p.build.girth === build.girth &&
            p.build.shoulders === build.shoulders &&
            p.build.wingspan === build.wingspan,
    )?.id ?? 'custom';

export const ACCESSORY_LABELS: Record<AccessoryId, string> = {
    headband: 'teamBuilder.creator.accessoryNames.headband',
    armSleeve: 'teamBuilder.creator.accessoryNames.armSleeve',
    goggles: 'teamBuilder.creator.accessoryNames.goggles',
    glasses: 'teamBuilder.creator.accessoryNames.glasses',
};

export const ACCESSORY_COLOUR_LABELS: Record<AccessoryId, string> = {
    headband: 'teamBuilder.creator.accessoryColours.headband',
    armSleeve: 'teamBuilder.creator.accessoryColours.armSleeve',
    goggles: 'teamBuilder.creator.accessoryColours.goggles',
    glasses: 'teamBuilder.creator.accessoryColours.glasses',
};

export const GEAR_SWATCHES: Swatch[] = [
    { value: '#f5f5f5', labelKey: 'teamBuilder.colours.white' },
    { value: '#1c1c1c', labelKey: 'teamBuilder.colours.black' },
    { value: '#c8102e', labelKey: 'teamBuilder.colours.red' },
    { value: '#1d428a', labelKey: 'teamBuilder.colours.royal' },
    { value: '#0c2340', labelKey: 'teamBuilder.colours.navy' },
    { value: '#fdb927', labelKey: 'teamBuilder.colours.gold' },
    { value: '#007a33', labelKey: 'teamBuilder.colours.green' },
    { value: '#552583', labelKey: 'teamBuilder.colours.purple' },
];

export const ACCESSORY_DEFAULT_COLOURS: Record<AccessoryId, string> = {
    headband: '#f5f5f5',
    armSleeve: '#1c1c1c',
    goggles: '#1c1c1c',
    glasses: '#1c1c1c',
};

type Worn = PersonAppearance['accessories'];

/**
 * The gear a multiple toggle leaves on: always in `ACCESSORIES` order, so the
 * order they were pressed in never changes the 3D card's key. Goggles and
 * glasses cut into each other, so only one of them stays: the one just
 * pressed, or goggles when that can't be told.
 */
export const wearAccessories = (current: Worn, ids: readonly AccessoryId[]): Worn => {
    const wanted = new Set(ids.filter((id) => (ACCESSORIES as readonly string[]).includes(id)));
    if (wanted.has('goggles') && wanted.has('glasses')) {
        const had = new Set(current.map((a) => a.id));
        wanted.delete(!had.has('glasses') && had.has('goggles') ? 'goggles' : 'glasses');
    }
    return ACCESSORIES.filter((id) => wanted.has(id))
        .slice(0, MAX_ACCESSORIES)
        .map((id) => ({ id, color: current.find((a) => a.id === id)?.color ?? ACCESSORY_DEFAULT_COLOURS[id] }));
};

export const recolourAccessory = (current: Worn, id: AccessoryId, color: string): Worn =>
    current.map((a) => (a.id === id ? { ...a, color } : { ...a }));

/** What the 3D body wears: a hand-made look can carry both eyewear, and goggles win. */
export const shownAccessories = (worn: Worn): Worn =>
    worn.some((a) => a.id === 'goggles') ? worn.filter((a) => a.id !== 'glasses') : worn;

// Each part of the screen-reader sentence is its own phrase, so a language
// can word and order it its own way.
const FRAME_PHRASES: Record<AppearanceFrame, string> = {
    m: 'teamBuilder.creator.describe.frame.m',
    f: 'teamBuilder.creator.describe.frame.f',
};

const HAIR_PHRASES: Record<HairStyleId, string> = {
    none: 'teamBuilder.creator.describe.hair.none',
    buzzed: 'teamBuilder.creator.describe.hair.buzzed',
    parted: 'teamBuilder.creator.describe.hair.parted',
    buzzedFemale: 'teamBuilder.creator.describe.hair.buzzed',
    long: 'teamBuilder.creator.describe.hair.long',
    buns: 'teamBuilder.creator.describe.hair.buns',
};

const FACIAL_PHRASES: Record<FacialHairId, string> = {
    none: 'teamBuilder.creator.describe.facial.none',
    beard: 'teamBuilder.creator.describe.facial.beard',
};

const POSE_PHRASES: Record<PoseId, string> = {
    relaxed: 'teamBuilder.creator.describe.pose.relaxed',
    handsOnHips: 'teamBuilder.creator.describe.pose.handsOnHips',
    armsCrossed: 'teamBuilder.creator.describe.pose.armsCrossed',
    celebrate: 'teamBuilder.creator.describe.pose.celebrate',
};

const GEAR_PHRASES: Record<AccessoryId, string> = {
    headband: 'teamBuilder.creator.describe.gear.headband',
    armSleeve: 'teamBuilder.creator.describe.gear.armSleeve',
    goggles: 'teamBuilder.creator.describe.gear.goggles',
    glasses: 'teamBuilder.creator.describe.gear.glasses',
};

const AGE_PHRASES: Record<AgeLookId, string> = {
    young: 'teamBuilder.creator.describe.age.young',
    prime: 'teamBuilder.creator.describe.age.prime',
    veteran: 'teamBuilder.creator.describe.age.veteran',
};

const OUTFIT_PHRASES: Record<OutfitStyleId, string> = {
    suit: 'teamBuilder.creator.describe.outfit.suit',
    polo: 'teamBuilder.creator.describe.outfit.polo',
    tracksuit: 'teamBuilder.creator.describe.outfit.tracksuit',
};

/** What the preview shows, for a screen reader. */
export const appearanceLabel = (name: string, look: PersonAppearance): string => {
    const { t } = i18n.global;
    const parts = {
        name,
        frame: t(FRAME_PHRASES[look.frame]),
        hair: t(HAIR_PHRASES[look.hair.style]),
        facial: t(FACIAL_PHRASES[look.facialHair.style]),
        pose: t(POSE_PHRASES[look.pose]),
    };
    const gear = shownAccessories(look.accessories).map((a) => t(GEAR_PHRASES[a.id]));
    return gear.length
        ? t('teamBuilder.creator.describe.playerWearing', { ...parts, gear: formatList(gear) })
        : t('teamBuilder.creator.describe.player', parts);
};

// Custom coaches and GMs (#294).
export const OUTFIT_LABELS: Record<OutfitStyleId, string> = {
    suit: 'teamBuilder.creator.outfits.suit',
    polo: 'teamBuilder.creator.outfits.polo',
    tracksuit: 'teamBuilder.creator.outfits.tracksuit',
};
export const AGE_LOOK_LABELS: Record<AgeLookId, string> = {
    young: 'teamBuilder.creator.ages.young',
    prime: 'teamBuilder.creator.ages.prime',
    veteran: 'teamBuilder.creator.ages.veteran',
};

export const OUTFIT_SWATCHES: Swatch[] = [
    { value: '#1d2a44', labelKey: 'teamBuilder.colours.navy' },
    { value: '#3a3d42', labelKey: 'teamBuilder.colours.charcoal' },
    { value: '#1c1c1c', labelKey: 'teamBuilder.colours.black' },
    { value: '#f5f5f5', labelKey: 'teamBuilder.colours.white' },
    { value: '#1d428a', labelKey: 'teamBuilder.colours.royal' },
    { value: '#c8102e', labelKey: 'teamBuilder.colours.red' },
    { value: '#c9a227', labelKey: 'teamBuilder.colours.gold' },
    { value: '#007a33', labelKey: 'teamBuilder.colours.green' },
];

// Added to the girth slider before shapeFor scales and clamps it.
export const AGE_GIRTH: Record<AgeLookId, number> = { young: 0, prime: 0, veteran: 0.4 };

// How far each age look greys the hair, and the grey it heads for.
const AGE_GREY: Record<AgeLookId, { amount: number; grey: [number, number, number] }> = {
    young: { amount: 0, grey: [0, 0, 0] },
    prime: { amount: 0.25, grey: [0xa8, 0xa8, 0xa8] },
    veteran: { amount: 0.7, grey: [0xc4, 0xc4, 0xc4] },
};

/** A hair colour greyed for the age look, as lowercase #rrggbb. */
export const agedColour = (hex: string, age: AgeLookId): string => {
    const { amount, grey } = AGE_GREY[age];
    if (amount === 0) return hex;
    const channels = [1, 3, 5].map((at, i) => {
        const value = parseInt(hex.slice(at, at + 2), 16);
        return Math.round(value + (grey[i] - value) * amount);
    });
    return `#${channels.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
};

export const agedBuild = (look: StaffAppearance): PersonAppearance['build'] => ({
    ...look.build,
    girth: look.build.girth + AGE_GIRTH[look.ageLook],
});

export const isStaffLook = (look: PersonAppearance | StaffAppearance | null | undefined): look is StaffAppearance =>
    !!look && 'outfit' in look && 'ageLook' in look;

export const staffAppearanceLabel = (name: string, look: StaffAppearance): string =>
    i18n.global.t('teamBuilder.creator.describe.staff', {
        look: appearanceLabel(name, look),
        age: i18n.global.t(AGE_PHRASES[look.ageLook]),
        outfit: i18n.global.t(OUTFIT_PHRASES[look.outfit.style]),
    });
