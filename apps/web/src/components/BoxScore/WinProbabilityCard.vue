<template>
    <Card v-if="visible" class="border-l-[0.1875rem] border-l-primary mb-2">
        <CardHeader class="pb-1 py-2">
            <div class="flex items-center justify-between gap-2">
                <h3 class="font-semibold text-sm">{{ t('game.winProbability.title') }}</h3>
                <p v-if="isLive && lastPoint" data-testid="wp-live" class="flex items-center gap-3 text-[0.75rem] font-semibold tabular-nums">
                    <span class="inline-flex items-center gap-1">
                        <span class="inline-block size-2 rounded-full" :style="{ background: colors.home.fill }" />
                        {{ teams.home }} {{ formatWp(lastPoint.homeWp) }}
                    </span>
                    <span class="inline-flex items-center gap-1">
                        <span class="inline-block size-2 rounded-full" :style="{ background: colors.away.fill }" />
                        {{ teams.away }} {{ formatWp(1 - lastPoint.homeWp) }}
                    </span>
                </p>
                <Button
                    v-else-if="active"
                    variant="ghost"
                    size="sm"
                    data-testid="wp-what-if-reset"
                    @click="emit('whatIfReset')"
                >
                    {{ t('game.whatIf.reset') }}
                </Button>
                <Button
                    v-else-if="whatIf?.available"
                    variant="outline"
                    size="sm"
                    data-testid="wp-what-if"
                    @click="onStart"
                >
                    {{ t('game.whatIf.start') }}
                </Button>
            </div>
        </CardHeader>
        <CardContent class="p-3">
            <WhatIfResult
                v-if="active && whatIf?.result && (wide || !sheetOpen)"
                class="mb-2"
                :result="whatIf.result"
                :teams="whatIf.teams"
            >
                <WhatIfShare
                    v-if="shareCard && whatIf.link"
                    :key="`${whatIf.playId}:${locale}`"
                    class="mt-2"
                    :card="shareCard"
                    :link="whatIf.link"
                />
            </WhatIfResult>
            <div class="grid gap-4" :class="{ 'lg:grid-cols-[minmax(0,1fr)_18rem]': sideColumn }">
                <div>
                    <WinProbabilityChart
                        :series="chartSeries"
                        :swings="chartSwings"
                        :colors="colors"
                        :teams="teams"
                        :periods="periods"
                        :active-play-id="activePlayId"
                        :compare="compare"
                        :marker-play-id="active ? whatIf?.playId : null"
                    />
                    <Button
                        v-if="active && !wide"
                        variant="outline"
                        size="sm"
                        class="mt-2"
                        data-testid="wp-open-flips"
                        @click="sheetOpen = true"
                    >
                        {{ t('game.whatIf.openFlips') }}
                    </Button>
                </div>
                <WhatIfFlips
                    v-if="active && wide && whatIf?.flips.length"
                    :flips="whatIf.flips"
                    :colors="colors"
                    :teams="teams"
                    :active-play-id="whatIf.playId"
                    @flip="emit('flip', $event, 'suggested')"
                />
                <BiggestPlays
                    v-else-if="!active && swings.length"
                    :swings="swings"
                    :colors="colors"
                    :teams="teams"
                    :active-play-id="activePlayId"
                    :flippable="whatIf?.flippable"
                    @select="activePlayId = $event"
                    @flip="emit('flip', $event, 'biggest_plays')"
                />
            </div>
            <p class="mt-2 text-[0.6875rem] text-muted-foreground">{{ credit }}</p>
        </CardContent>
        <Sheet v-if="active && !wide" v-model:open="sheetOpen">
            <SheetContent side="bottom" class="max-h-[85vh] overflow-y-auto">
                <SheetHeader>
                    <SheetTitle>{{ t('game.whatIf.start') }}</SheetTitle>
                    <SheetDescription>{{ t('game.whatIf.pick') }}</SheetDescription>
                </SheetHeader>
                <div class="space-y-3 px-4 pb-4">
                    <WhatIfResult v-if="whatIf?.result" :result="whatIf.result" :teams="whatIf.teams">
                        <WhatIfShare
                            v-if="shareCard && whatIf.link"
                            :key="`${whatIf.playId}:${locale}`"
                            class="mt-2"
                            :card="shareCard"
                            :link="whatIf.link"
                        />
                    </WhatIfResult>
                    <WhatIfFlips
                        v-if="whatIf?.flips.length"
                        :flips="whatIf.flips"
                        :colors="colors"
                        :teams="teams"
                        :active-play-id="whatIf.playId"
                        hide-hint
                        @flip="emit('flip', $event, 'suggested')"
                    />
                </div>
            </SheetContent>
        </Sheet>
    </Card>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMediaQuery } from '@vueuse/core';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useResolvedTheme } from '@/composables/useDisplayPreferences';
import type { FlipSource, WhatIfState } from '@/composables/useWhatIf';
import type { ESPNGameSummary } from '@/models/types';
import { REGULATION_PERIODS, biggestSwings, formatWp, pickWpColors, summaryWpSeries } from '@/utils/winProbability';
import WinProbabilityChart from '@/components/BoxScore/WinProbabilityChart.vue';
import BiggestPlays from '@/components/BoxScore/BiggestPlays.vue';
import WhatIfFlips from '@/components/BoxScore/WhatIfFlips.vue';
import WhatIfResult from '@/components/BoxScore/WhatIfResult.vue';
import WhatIfShare from '@/components/BoxScore/WhatIfShare.vue';
import { whatIfCardData } from '@/utils/whatIfCard';

const props = defineProps<{ gameSummary: ESPNGameSummary; whatIf?: WhatIfState }>();
const emit = defineEmits<{ whatIfStart: []; flip: [playId: string, source: FlipSource]; whatIfReset: [] }>();
const { t, locale } = useI18n();

const competition = computed(() => props.gameSummary.header?.competitions?.[0]);
const home = computed(() => competition.value?.competitors?.find((c) => c.homeAway === 'home'));
const away = computed(() => competition.value?.competitors?.find((c) => c.homeAway === 'away'));
const state = computed(() => competition.value?.status?.type?.state);
// useGameSummary's isLive is also true before tip-off, so read the state.
const isLive = computed(() => state.value === 'in');

const series = computed(() => summaryWpSeries(props.gameSummary));
const swings = computed(() => biggestSwings(series.value, 5));
const lastPoint = computed(() => series.value.at(-1));

// In the what-if both lines are our model's, and ESPN's line and swings step aside.
const active = computed(() => props.whatIf?.active === true);
const chartSeries = computed(() => {
    if (!active.value) return series.value;
    const { editedSeries, realSeries } = props.whatIf!;
    return editedSeries.length ? editedSeries : realSeries;
});
const compare = computed(() =>
    active.value && props.whatIf!.editedSeries.length ? props.whatIf!.realSeries : undefined,
);
const chartSwings = computed(() => (active.value ? [] : swings.value));
const periods = computed(() =>
    Math.max(REGULATION_PERIODS, (active.value ? props.whatIf!.realSeries : series.value).at(-1)?.period ?? 0),
);
// The share card reads the page language, so the share block is keyed by it too.
const shareCard = computed(() => {
    const whatIf = props.whatIf;
    if (!active.value || !whatIf?.result) return null;
    return whatIfCardData(props.gameSummary, whatIf.result, whatIf.teams, whatIf.realSeries, whatIf.editedSeries);
});
const credit = computed(() => {
    if (!active.value) return t('game.winProbability.source');
    return compare.value ? t('game.whatIf.source') : t('game.whatIf.sourceAlone');
});

// The card's side column moves under the chart below lg, so narrow screens
// pick flips from a sheet.
const wide = useMediaQuery('(min-width: 64rem)');
const sheetOpen = ref(false);
const sideColumn = computed(() =>
    active.value ? wide.value && (props.whatIf?.flips.length ?? 0) > 0 : swings.value.length > 0,
);

const onStart = () => {
    if (!wide.value) sheetOpen.value = true;
    emit('whatIfStart');
};

// Immediate: the card mounts with a flip already chosen when a link names
// one, or when a flip from play-by-play brings back the Box Score tab.
watch(
    () => props.whatIf?.playId,
    (id) => {
        if (id && !wide.value) sheetOpen.value = true;
    },
    { immediate: true },
);
watch(active, (on) => {
    if (!on) sheetOpen.value = false;
});

const theme = useResolvedTheme();
const NO_COLORS = { color: '', alternateColor: '' };
const colors = computed(() =>
    pickWpColors(home.value?.team ?? NO_COLORS, away.value?.team ?? NO_COLORS, theme.value),
);
const teams = computed(() => ({
    home: home.value?.team.abbreviation ?? '',
    away: away.value?.team.abbreviation ?? '',
}));

const visible = computed(() => !!home.value && !!away.value && state.value !== 'pre' && series.value.length >= 2);

// Keyed by play, not rank, so a live poll that reorders the top five keeps
// the same play selected.
const activePlayId = ref<string | null>(null);
watch(swings, (list) => {
    if (activePlayId.value && !list.some((s) => s.point.playId === activePlayId.value)) activePlayId.value = null;
});
</script>
