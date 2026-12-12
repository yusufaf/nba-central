<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ImagePlus } from 'lucide-vue-next';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CourtFloor from '@/components/court/CourtFloor.vue';
import DrawingCanvas from '@/components/drawing/DrawingCanvas.vue';
import CourtDesignFields from './CourtDesignFields.vue';
import BannerDesignFields from './BannerDesignFields.vue';
import LightingDesignFields from './LightingDesignFields.vue';
import ScoreboardDesignFields from './ScoreboardDesignFields.vue';
import SeatDesignFields from './SeatDesignFields.vue';
import { Scene3DUnavailable, TeamScene3DAsync } from '@/components/scene3d';
import type { CourtDesign, CustomArena, CustomArenaPayload, VenueDesign } from '@/models/api';
import type { ArenaImageChanges } from '@/composables/useCustomArenas';
import { DEFAULT_STROKE_WIDTH, dataUrlToBlob, useDrawing } from '@/composables/useDrawing';
import { useImageChoice } from '@/composables/useImageChoice';
import { parseCapacityInput } from '@/utils/arenaDetails';
import { formatNumber } from '@/i18n/format';
import { resizeArenaPhoto, resizeCourtLogo } from '@/utils/arenaImage';
import { copyVenue, hasSeats, submittedVenue, venueTextsValid, withSeatDesign, withoutSeatDesign } from '@/utils/venue';
import { isWebGLAvailable } from '@/utils/webgl';
import {
    COURT_DRAWING_SCALE,
    COURT_HEIGHT,
    COURT_WIDTH,
    MAX_COURT_DRAWING_BYTES,
    centreLogoUrl,
    courtModes,
    newCourt,
    type ApronMode,
    type LinesMode,
} from '@/utils/court';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();

const props = defineProps<{
    editingArena?: CustomArena | null;
    saving?: boolean;
    // The logo of the team being built, for a "Team logo" centre in the preview.
    teamLogo?: string;
}>();

const emit = defineEmits<{
    submit: [data: CustomArenaPayload, images: ArenaImageChanges];
}>();

const open = defineModel<boolean>('open');

const NAME_MAX = 60;
const LOCATION_MAX = 60;

const tab = ref<'details' | 'court' | 'drawing' | 'seats' | 'scoreboard' | 'banners' | 'lighting'>('details');
const name = ref('');
const location = ref('');
const capacity = ref('');
const openedYear = ref('');
const court = ref<CourtDesign | null>(null);
// null means the standard bowl; the Seats, Scoreboard, Banners and Lighting tabs add parts (#295-#298).
const venue = ref<VenueDesign | null>(null);
// Probed the first time a 3D tab opens: the probe costs a GPU context.
const webgl = ref<boolean | null>(null);
const SEAT_PRESETS = ['broadcast', 'courtside', 'rafters', 'banners'] as const;
// One preview spans these tabs, so switching between them keeps the scene.
const SCENE_TABS: readonly string[] = ['seats', 'scoreboard', 'banners', 'lighting'];
const onSceneTab = computed(() => SCENE_TABS.includes(tab.value));
const previewLabel = computed(() => {
    switch (tab.value) {
        case 'scoreboard':
            return t('teamBuilder.arenaEditor.preview.scoreboard');
        case 'banners':
            return t('teamBuilder.arenaEditor.preview.banners');
        case 'lighting':
            return t('teamBuilder.arenaEditor.preview.lighting');
        default:
            return t('teamBuilder.arenaEditor.preview.seats');
    }
});
// Kept here, not in the Court tab, which unmounts while Details shows.
const apronMode = ref<ApronMode>('match');
const linesMode = ref<LinesMode>('custom');
const photo = useImageChoice(resizeArenaPhoto, () => t('teamBuilder.arenaEditor.photo.unusable'));
const logo = useImageChoice(resizeCourtLogo, () => t('teamBuilder.courtDesign.logoUnusable'));

// The drawing lives here too, strokes and Undo included, so a tab switch
// doesn't lose it. The saved drawing is flattened under the new strokes;
// the court never is, so changing the court later keeps the ink.
const drawing = useDrawing({ strokeWidth: DEFAULT_STROKE_WIDTH * COURT_DRAWING_SCALE });
// The saved drawing still in effect: Start over and Clear drawing drop it.
const drawingBase = ref<string | null>(null);
// The last export that could be saved, and whether the strokes since can't
// be: over the size limit, or the saved drawing under them still loading.
const drawingExport = ref<string | null>(null);
const drawingBlocked = ref(false);
const drawingCanvas = ref<InstanceType<typeof DrawingCanvas> | null>(null);

const isEditMode = computed(() => !!props.editingArena);

const resetDrawing = (base: string | null) => {
    drawing.clear();
    drawingBase.value = base;
    drawingExport.value = null;
    drawingBlocked.value = false;
    drawingCanvas.value?.resetError();
};

const onDrawingCommit = (dataUrl: string | null) => {
    drawingBlocked.value = dataUrl === null;
    if (dataUrl) drawingExport.value = dataUrl;
};

const hasStrokes = computed(() => drawing.strokes.value.length > 0);
// What the court shows for the drawing right now, in the preview and the
// read-only view.
const drawingPreview = computed(() =>
    hasStrokes.value && drawingExport.value ? drawingExport.value : (drawingBase.value ?? undefined),
);
const drawingUnsaved = computed(() => drawingBlocked.value || (hasStrokes.value && !drawingExport.value));

// A new PNG when there are strokes, null when a saved drawing was cleared,
// and undefined when the saved drawing (or the lack of one) stands.
const drawingChange = (): Blob | null | undefined => {
    if (hasStrokes.value && drawingExport.value) return dataUrlToBlob(drawingExport.value);
    if (props.editingArena?.drawingUrl && !drawingBase.value) return null;
    return undefined;
};

const setCourt = (next: CourtDesign | null) => {
    court.value = next;
    if (next) ({ apron: apronMode.value, lines: linesMode.value } = courtModes(next));
};

const reset = () => {
    const arena = props.editingArena;
    tab.value = 'details';
    name.value = arena?.name ?? '';
    location.value = arena?.location ?? '';
    capacity.value = arena?.capacity != null ? String(arena.capacity) : '';
    openedYear.value = arena?.openedYear != null ? String(arena.openedYear) : '';
    setCourt(arena?.court ? { ...arena.court } : null);
    // A plain copy: the list's venue can hold reactive proxies, which structuredClone refuses.
    venue.value = arena?.venue ? copyVenue(arena.venue) : null;
    photo.reset();
    logo.reset();
    resetDrawing(arena?.drawingUrl ?? null);
};

watch(
    open,
    (isOpen) => {
        if (isOpen) reset();
    },
    { immediate: true },
);
watch(() => props.editingArena, () => {
    if (open.value) reset();
});
watch(onSceneTab, (onScene) => {
    if (onScene) webgl.value ??= isWebGLAvailable();
});

// null = left blank, NaN = not a number at all.
const parseOptional = (value: string) => (value.trim() === '' ? null : (parseCapacityInput(value.trim()) ?? Number.NaN));

const capacityValue = computed(() => parseOptional(capacity.value));
const openedYearValue = computed(() => (/^\s*\d*\s*$/.test(openedYear.value) ? parseOptional(openedYear.value) : Number.NaN));

const isWholeIn = (value: number | null, min: number, max: number) =>
    value === null || (Number.isInteger(value) && value >= min && value <= max);

const CAPACITY_MAX = 200_000;
const capacityInvalid = computed(() => !isWholeIn(capacityValue.value, 1, CAPACITY_MAX));
// The bowl is sized from the capacity as typed, once it's valid.
const previewCapacity = computed(() => (capacityInvalid.value ? null : capacityValue.value));
const openedYearInvalid = computed(() => !isWholeIn(openedYearValue.value, 1850, 2100));

const shownPhoto = computed(() => photo.shown(props.editingArena?.photoUrl));
const shownLogo = computed(() => logo.shown(props.editingArena?.logoUrl));
const previewLogo = computed(() =>
    centreLogoUrl(court.value, { teamLogo: props.teamLogo, uploadedLogo: shownLogo.value }),
);
// "Upload" with no image would save a court with an empty centre circle.
const logoMissing = computed(() => court.value?.centerLogo === 'upload' && !shownLogo.value);

const isFormValid = computed(
    () =>
        name.value.trim().length > 0 &&
        name.value.trim().length <= NAME_MAX &&
        location.value.trim().length <= LOCATION_MAX &&
        !capacityInvalid.value &&
        !openedYearInvalid.value &&
        !photo.preparing.value &&
        !logo.preparing.value &&
        !logoMissing.value &&
        !drawingUnsaved.value &&
        venueTextsValid(venue.value),
);

const onPhotoInput = (event: Event) => {
    const input = event.target as HTMLInputElement;
    void photo.choose(input.files?.[0]);
    // Choosing the same file again should still fire.
    input.value = '';
};

const onPhotoDrop = (event: DragEvent) => {
    void photo.choose(event.dataTransfer?.files?.[0]);
};

const addCourt = () => {
    setCourt(newCourt(name.value));
};

const handleSubmit = () => {
    if (!isFormValid.value) return;
    emit(
        'submit',
        {
            name: name.value.trim(),
            location: location.value.trim(),
            capacity: capacityValue.value,
            openedYear: openedYearValue.value,
            court: court.value
                ? {
                      ...court.value,
                      baselineText: court.value.baselineText.trim(),
                      sidelineText: court.value.sidelineText.trim(),
                  }
                : null,
            venue: submittedVenue(venue.value),
        },
        { photo: photo.change.value, logo: logo.change.value, drawing: drawingChange() },
    );
};
</script>

<template>
    <Dialog v-model:open="open">
        <DialogContent size="sheet">
            <form class="flex min-h-0 flex-1 flex-col" @submit.prevent="handleSubmit">
                <DialogHeader class="px-6 pt-6 pr-16 text-left">
                    <DialogTitle>{{ isEditMode ? t('teamBuilder.arenaEditor.edit') : t('teamBuilder.arenaEditor.create') }}</DialogTitle>
                    <DialogDescription>
                        {{ t('teamBuilder.arenaEditor.description') }}
                    </DialogDescription>
                </DialogHeader>

                <Tabs v-model="tab" class="flex min-h-0 flex-1 flex-col">
                    <!-- Wraps rather than scrolls sideways, as in the creators' sheet. -->
                    <TabsList class="mx-6 mt-4 grid h-auto grid-cols-3 gap-1 @min-[44rem]:grid-cols-4 @min-[52rem]:grid-cols-7">
                        <TabsTrigger value="details">{{ t('teamBuilder.arenaEditor.tabs.details') }}</TabsTrigger>
                        <TabsTrigger value="court">{{ t('teamBuilder.arenaEditor.tabs.court') }}</TabsTrigger>
                        <TabsTrigger value="drawing">{{ t('teamBuilder.arenaEditor.tabs.drawing') }}</TabsTrigger>
                        <TabsTrigger value="seats">{{ t('teamBuilder.arenaEditor.tabs.seats') }}</TabsTrigger>
                        <TabsTrigger value="scoreboard">{{ t('teamBuilder.arenaEditor.tabs.scoreboard') }}</TabsTrigger>
                        <TabsTrigger value="banners">{{ t('teamBuilder.arenaEditor.tabs.banners') }}</TabsTrigger>
                        <TabsTrigger value="lighting">{{ t('teamBuilder.arenaEditor.tabs.lighting') }}</TabsTrigger>
                    </TabsList>

                    <div class="min-h-0 flex-1 overflow-y-auto px-6 pb-6" :class="{ 'scene-scroller': onSceneTab }">
                        <!-- Pinned, so the arena stays in view while it changes. -->
                        <div v-if="onSceneTab" class="sticky top-0 z-[var(--z-sticky)] -mx-6 bg-card px-6 pt-4 pb-3">
                            <TeamScene3DAsync
                                v-if="webgl"
                                :court="court ?? null"
                                :logo-url="previewLogo"
                                :drawing-url="drawingPreview"
                                :capacity="previewCapacity"
                                :venue="venue"
                                initial-preset="broadcast"
                                :presets="SEAT_PRESETS"
                                viewport-class="h-[min(32dvh,15rem)]"
                                page="arena-editor"
                                :label="previewLabel"
                            />
                            <Scene3DUnavailable v-else-if="webgl === false" reason="no-webgl" />
                        </div>
                        <TabsContent value="details" class="mt-0 grid gap-5 pt-4">
                            <div class="grid gap-4 @min-[32rem]:grid-cols-2">
                                <div class="grid gap-2">
                                    <Label for="arena-name">
                                        {{ t('teamBuilder.arenaEditor.name') }} <span class="text-destructive-strong">*</span>
                                    </Label>
                                    <Input
                                        id="arena-name"
                                        v-model="name"
                                        :maxlength="NAME_MAX"
                                        :placeholder="t('teamBuilder.arenaEditor.namePlaceholder')"
                                        :disabled="saving"
                                        class="h-11"
                                    />
                                </div>
                                <div class="grid gap-2">
                                    <Label for="arena-location">{{ t('teamBuilder.arenaEditor.city') }}</Label>
                                    <Input
                                        id="arena-location"
                                        v-model="location"
                                        :maxlength="LOCATION_MAX"
                                        :placeholder="t('teamBuilder.arenaEditor.cityPlaceholder')"
                                        :disabled="saving"
                                        class="h-11"
                                    />
                                </div>
                                <div class="grid gap-2">
                                    <Label for="arena-capacity">{{ t('teamBuilder.arenaEditor.capacity') }}</Label>
                                    <Input
                                        id="arena-capacity"
                                        v-model="capacity"
                                        inputmode="numeric"
                                        :placeholder="formatNumber(18_600)"
                                        :disabled="saving"
                                        :aria-invalid="capacityInvalid"
                                        aria-describedby="arena-capacity-hint"
                                        class="h-11"
                                    />
                                    <p
                                        id="arena-capacity-hint"
                                        class="text-xs"
                                        :class="capacityInvalid ? 'text-destructive-strong' : 'text-muted-foreground'"
                                    >
                                        {{ capacityInvalid ? t('teamBuilder.arenaEditor.capacityInvalid', { max: formatNumber(CAPACITY_MAX) }) : t('teamBuilder.arenaEditor.capacityHint', { max: formatNumber(CAPACITY_MAX) }) }}
                                    </p>
                                </div>
                                <div class="grid gap-2">
                                    <Label for="arena-opened">{{ t('teamBuilder.arenaEditor.opened') }}</Label>
                                    <Input
                                        id="arena-opened"
                                        v-model="openedYear"
                                        inputmode="numeric"
                                        maxlength="4"
                                        placeholder="2026"
                                        :disabled="saving"
                                        :aria-invalid="openedYearInvalid"
                                        aria-describedby="arena-opened-hint"
                                        class="h-11"
                                    />
                                    <p
                                        id="arena-opened-hint"
                                        class="text-xs"
                                        :class="openedYearInvalid ? 'text-destructive-strong' : 'text-muted-foreground'"
                                    >
                                        {{ openedYearInvalid ? t('teamBuilder.arenaEditor.openedInvalid') : t('teamBuilder.arenaEditor.openedHint') }}
                                    </p>
                                </div>
                            </div>

                            <div class="grid gap-2">
                                <Label for="arena-photo">{{ t('teamBuilder.arenaEditor.photo.label') }}</Label>
                                <p class="text-xs text-muted-foreground">
                                    {{ t('teamBuilder.arenaEditor.photo.hint') }}
                                </p>

                                <div v-if="shownPhoto" class="grid gap-3 @min-[32rem]:grid-cols-[16rem_1fr] @min-[32rem]:items-end">
                                    <img
                                        :src="shownPhoto"
                                        :alt="t('teamBuilder.arenaEditor.photo.alt')"
                                        class="aspect-video w-full rounded-md border border-border object-cover"
                                    />
                                    <div class="flex flex-wrap gap-2">
                                        <Button as="label" for="arena-photo" variant="outline" :disabled="saving" class="cursor-pointer">
                                            {{ t('teamBuilder.arenaEditor.photo.replace') }}
                                        </Button>
                                        <Button type="button" variant="ghost" :disabled="saving" class="text-destructive-strong hover:bg-destructive/10 hover:text-destructive-strong" @click="photo.remove(!!editingArena?.photoUrl)">
                                            {{ t('teamBuilder.arenaEditor.photo.remove') }}
                                        </Button>
                                    </div>
                                </div>
                                <label
                                    v-else
                                    for="arena-photo"
                                    class="flex cursor-pointer flex-col items-center gap-1 rounded-md border border-dashed border-border px-4 py-6 text-center transition-colors hover:border-primary-strong hover:bg-primary/5"
                                    @dragover.prevent
                                    @drop.prevent="onPhotoDrop"
                                >
                                    <ImagePlus class="mb-1 h-6 w-6 text-muted-foreground" aria-hidden="true" />
                                    <span class="text-sm font-medium">
                                        {{ photo.preparing.value ? t('teamBuilder.arenaEditor.photo.preparing') : t('teamBuilder.arenaEditor.photo.drop') }}
                                    </span>
                                    <span class="text-sm text-muted-foreground">{{ t('teamBuilder.arenaEditor.photo.where') }}</span>
                                </label>
                                <input
                                    id="arena-photo"
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    class="sr-only"
                                    :disabled="saving"
                                    @change="onPhotoInput"
                                />
                                <p v-if="photo.error.value" role="alert" class="text-sm text-destructive-strong">{{ photo.error.value }}</p>
                            </div>
                        </TabsContent>

                        <TabsContent value="court" class="mt-0 pt-4">
                            <div v-if="court" class="grid gap-5">
                                <CourtDesignFields
                                    v-model:court="court"
                                    v-model:apron-mode="apronMode"
                                    v-model:lines-mode="linesMode"
                                    :logo-url="previewLogo"
                                    :drawing-url="drawingPreview"
                                    :uploaded-logo="shownLogo"
                                    :logo-preparing="logo.preparing.value"
                                    :logo-error="logo.error.value"
                                    :logo-missing="logoMissing"
                                    :disabled="saving"
                                    @choose-logo="logo.choose"
                                    @remove-logo="logo.remove(!!editingArena?.logoUrl)"
                                />
                                <div>
                                    <Button type="button" variant="ghost" size="sm" :disabled="saving" class="text-destructive-strong hover:bg-destructive/10 hover:text-destructive-strong" @click="court = null">
                                        {{ t('teamBuilder.arenaEditor.court.remove') }}
                                    </Button>
                                </div>
                            </div>
                            <div v-else class="grid justify-items-center gap-4 py-6 text-center">
                                <div class="aspect-[104/58] w-full max-w-sm overflow-hidden rounded-lg opacity-60" aria-hidden="true">
                                    <CourtFloor :court="newCourt('')" decorative />
                                </div>
                                <p class="max-w-sm text-sm text-muted-foreground">
                                    {{ t('teamBuilder.arenaEditor.court.empty') }}
                                </p>
                                <Button type="button" :disabled="saving" @click="addCourt">{{ t('teamBuilder.arenaEditor.court.design') }}</Button>
                            </div>
                        </TabsContent>

                        <TabsContent value="drawing" class="mt-0 pt-4">
                            <template v-if="court">
                                <!-- Too narrow to draw on (a container query, so it follows
                                     Text size): the drawing shows read-only, with Clear. -->
                                <div class="hidden @min-[40rem]:block" data-testid="drawing-editor">
                                    <DrawingCanvas
                                        ref="drawingCanvas"
                                        :drawing="drawing"
                                        :width="COURT_WIDTH * COURT_DRAWING_SCALE"
                                        :height="COURT_HEIGHT * COURT_DRAWING_SCALE"
                                        :template="drawingBase"
                                        :max-bytes="MAX_COURT_DRAWING_BYTES"
                                        :brush-scale="COURT_DRAWING_SCALE"
                                        :editing-saved="!!drawingBase"
                                        :label="t('teamBuilder.arenaEditor.drawing.label')"
                                        :too-large-message="t('teamBuilder.arenaEditor.drawing.tooLarge')"
                                        :template-error-message="t('teamBuilder.arenaEditor.drawing.templateError')"
                                        @commit="onDrawingCommit"
                                    >
                                        <template #backdrop>
                                            <CourtFloor :court="court" :logo-url="previewLogo" part="floor" decorative />
                                        </template>
                                        <template #overlay>
                                            <CourtFloor :court="court" part="text" decorative />
                                        </template>
                                        <template #actions>
                                            <Button
                                                v-if="drawingBase || hasStrokes"
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                :disabled="saving"
                                                @click="resetDrawing(null)"
                                            >
                                                {{ t('teamBuilder.drawing.startOver') }}
                                            </Button>
                                        </template>
                                    </DrawingCanvas>
                                </div>
                                <div class="grid gap-4 @min-[40rem]:hidden" data-testid="drawing-read-only">
                                    <div class="aspect-[104/58] overflow-hidden rounded-lg shadow-md">
                                        <CourtFloor :court="court" :logo-url="previewLogo" :drawing-url="drawingPreview" :label="t('teamBuilder.arenaEditor.drawing.label')" />
                                    </div>
                                    <p class="rounded-md bg-muted px-4 py-3 text-sm text-muted-foreground">
                                        {{ t('teamBuilder.arenaEditor.drawing.narrow') }}
                                        <template v-if="drawingPreview">{{ t('teamBuilder.arenaEditor.drawing.narrowSaved') }}</template>
                                    </p>
                                    <Button
                                        v-if="drawingPreview"
                                        type="button"
                                        variant="outline"
                                        class="h-11 w-full"
                                        :disabled="saving"
                                        @click="resetDrawing(null)"
                                    >
                                        {{ t('teamBuilder.arenaEditor.drawing.clear') }}
                                    </Button>
                                </div>
                            </template>
                            <div v-else class="grid justify-items-center gap-4 py-6 text-center">
                                <p class="max-w-sm text-sm text-muted-foreground">
                                    {{ t('teamBuilder.arenaEditor.drawing.needsCourt') }}
                                </p>
                                <Button type="button" variant="outline" :disabled="saving" @click="tab = 'court'">{{ t('teamBuilder.arenaEditor.drawing.goToCourt') }}</Button>
                            </div>
                        </TabsContent>

                        <TabsContent value="seats" class="mt-0">
                            <div v-if="venue && hasSeats(venue)" class="grid gap-5 pt-2">
                                <SeatDesignFields v-model:venue="venue" :capacity="previewCapacity" :disabled="saving" />
                                <div>
                                    <Button type="button" variant="ghost" size="sm" :disabled="saving" class="text-destructive-strong hover:bg-destructive/10 hover:text-destructive-strong" @click="venue = withoutSeatDesign(venue)">
                                        {{ t('teamBuilder.arenaEditor.seats.remove') }}
                                    </Button>
                                </div>
                            </div>
                            <div v-else class="grid justify-items-center gap-4 py-6 text-center">
                                <p class="max-w-sm text-sm text-muted-foreground">
                                    {{ t('teamBuilder.arenaEditor.seats.empty') }}
                                </p>
                                <Button type="button" :disabled="saving" @click="venue = withSeatDesign(venue, previewCapacity)">{{ t('teamBuilder.arenaEditor.seats.design') }}</Button>
                            </div>
                            <p class="pt-4 text-xs text-muted-foreground">{{ t('teamBuilder.arenaEditor.colourNote') }}</p>
                        </TabsContent>

                        <TabsContent value="scoreboard" class="mt-0">
                            <ScoreboardDesignFields v-model:venue="venue" :arena-name="name" :disabled="saving" class="pt-2" />
                            <p class="pt-4 text-xs text-muted-foreground">{{ t('teamBuilder.arenaEditor.colourNote') }}</p>
                        </TabsContent>
                        <TabsContent value="banners" class="mt-0">
                            <BannerDesignFields v-model:venue="venue" :disabled="saving" class="pt-2" />
                            <p class="pt-4 text-xs text-muted-foreground">{{ t('teamBuilder.arenaEditor.colourNote') }}</p>
                        </TabsContent>
                        <TabsContent value="lighting" class="mt-0">
                            <LightingDesignFields v-model:venue="venue" :disabled="saving" class="pt-2" />
                            <p class="pt-4 text-xs text-muted-foreground">{{ t('teamBuilder.arenaEditor.colourNote') }}</p>
                        </TabsContent>
                    </div>
                </Tabs>

                <DialogFooter class="flex-row justify-end gap-2 border-t border-border px-6 py-4 *:flex-1 @min-[32rem]:*:flex-none">
                    <Button type="button" variant="outline" :disabled="saving" @click="open = false">
                        {{ t('common.cancel') }}
                    </Button>
                    <Button type="submit" :disabled="!isFormValid || saving">
                        {{ saving ? t('teamBuilder.creator.saving') : isEditMode ? t('teamBuilder.arenaEditor.save') : t('teamBuilder.arenaEditor.create') }}
                    </Button>
                </DialogFooter>
            </form>
        </DialogContent>
    </Dialog>
</template>

<style scoped>
/* A focused control scrolls in below the pinned preview, not under it. */
.scene-scroller {
    scroll-padding-top: calc(min(32dvh, 15rem) + 5rem);
}
</style>
