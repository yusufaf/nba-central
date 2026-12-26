<script setup lang="ts">
import { computed } from 'vue';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import ColourField from './creator/ColourField.vue';
import { SEAT_PATTERNS, type SeatPatternId } from '@/constants/venue';
import { formatCapacity } from '@/utils/arenaDetails';
import {
    DEFAULT_CAPACITY,
    SEAT_PATTERN_LABELS,
    SEAT_SWATCHES,
    SECONDARY_HINTS,
    patternChip,
    type SeatedVenue,
} from '@/utils/venue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();

// The Seats tab's settings (#295). Every change replaces the venue, so the
// arena being edited is never changed in place.
const props = defineProps<{ capacity: number | null; disabled?: boolean }>();
const venue = defineModel<SeatedVenue>('venue', { required: true });

const setSeat = <K extends keyof SeatedVenue['seats']>(key: K, value: SeatedVenue['seats'][K]) => {
    venue.value = { ...venue.value, seats: { ...venue.value.seats, [key]: value } };
};
const setUpperDeck = (value: boolean) => {
    venue.value = { ...venue.value, upperDeck: value };
};
// A clear (clicking the selected toggle again) is ignored: a pattern is required.
const choosePattern = (pattern: unknown) => {
    if (pattern) setSeat('pattern', pattern as SeatPatternId);
};

const depthHint = computed(() =>
    props.capacity === null
        ? t('teamBuilder.seatDesign.depthDefault', { seats: formatCapacity(DEFAULT_CAPACITY) })
        : t('teamBuilder.seatDesign.depth', { seats: formatCapacity(props.capacity) }),
);
</script>

<template>
    <div class="grid gap-5">
        <div class="grid gap-2">
            <Label id="seat-pattern-label">{{ t('teamBuilder.seatDesign.pattern') }}</Label>
            <ToggleGroup
                type="single"
                variant="outline"
                class="grid grid-cols-2 gap-2 @min-[28rem]:grid-cols-4"
                aria-labelledby="seat-pattern-label"
                :model-value="venue.seats.pattern"
                :disabled="disabled"
                @update:model-value="choosePattern"
            >
                <ToggleGroupItem
                    v-for="pattern in SEAT_PATTERNS"
                    :key="pattern"
                    :value="pattern"
                    class="h-auto flex-col gap-1.5 py-2"
                >
                    <span
                        class="h-6 w-full rounded-sm border border-border"
                        :style="patternChip(pattern, venue.seats)"
                        aria-hidden="true"
                    />
                    {{ t(SEAT_PATTERN_LABELS[pattern]) }}
                </ToggleGroupItem>
            </ToggleGroup>
        </div>

        <ColourField
            :model-value="venue.seats.primary"
            :label="t('teamBuilder.seatDesign.primary')"
            :swatches="SEAT_SWATCHES"
            :disabled="disabled"
            @update:model-value="(colour) => setSeat('primary', colour)"
        />
        <div class="grid gap-2">
            <ColourField
                :model-value="venue.seats.secondary"
                :label="t('teamBuilder.seatDesign.secondary')"
                :swatches="SEAT_SWATCHES"
                :disabled="disabled"
                @update:model-value="(colour) => setSeat('secondary', colour)"
            />
            <p class="text-xs text-muted-foreground">{{ t(SECONDARY_HINTS[venue.seats.pattern]) }}</p>
        </div>

        <div class="grid gap-1">
            <div class="flex items-center gap-3">
                <Checkbox
                    id="seat-upper-deck"
                    :checked="venue.upperDeck"
                    :disabled="disabled"
                    aria-describedby="seat-upper-deck-hint"
                    @update:checked="setUpperDeck"
                />
                <Label for="seat-upper-deck">{{ t('teamBuilder.seatDesign.upperDeck') }}</Label>
            </div>
            <p id="seat-upper-deck-hint" class="text-xs text-muted-foreground">
                {{ t('teamBuilder.seatDesign.upperDeckHint', { depth: depthHint }) }}
            </p>
        </div>
    </div>
</template>
