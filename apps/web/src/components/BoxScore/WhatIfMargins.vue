<template>
    <div>
        <h4 class="text-[0.6875rem] font-bold uppercase tracking-[0.06em] text-foreground/60">{{ t('game.whatIf.replay.margins.title') }}</h4>
        <div class="mt-1 flex justify-between gap-2 text-[0.75rem]">
            <span v-for="side in SIDES" :key="side" class="inline-flex items-center gap-1">
                <span class="inline-block size-2 rounded-full" :style="{ background: colors[side].fill }" />
                {{ t('game.whatIf.replay.margins.winBy', { team: teams[side] }) }}
            </span>
        </div>
        <div role="img" :aria-label="summary" class="mt-1 flex h-24 items-end gap-0.5 border-b border-border">
            <div
                v-for="(bin, i) in bins"
                :key="i"
                data-testid="replay-bin"
                class="flex h-full min-w-0 flex-1 items-end"
                :class="{ 'border-l border-border': i === FIRST_HOME_BIN }"
                @pointerenter="pointed = i"
                @pointerleave="onLeave"
            >
                <div
                    v-if="bin.share > 0"
                    data-testid="replay-bar"
                    class="min-h-0.5 w-full rounded-t-sm"
                    :style="{ height: `${(bin.share / peak.share) * 100}%`, background: colors[bin.side].fill }"
                />
            </div>
        </div>
        <div aria-hidden="true" class="flex gap-0.5 text-[0.625rem] text-muted-foreground tabular-nums">
            <div v-for="(bin, i) in bins" :key="i" class="flex min-w-0 flex-1 justify-center">
                <span v-if="LABELLED.has(bin.label)" class="whitespace-nowrap">{{ bin.label }}</span>
            </div>
        </div>
        <p aria-hidden="true" data-testid="replay-readout" class="mt-1 text-[0.75rem] tabular-nums">{{ readout }}</p>
    </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { WhatIfTeams } from '@/utils/whatIf';
import { formatShare, marginBins, winShares, type MarginBin } from '@/utils/whatIfReplay';
import type { WpTeamColor } from '@/utils/winProbability';
import type { ReplayResult } from '@/whatIf/replay';

const props = defineProps<{
    result: ReplayResult;
    teams: WhatIfTeams;
    colors: { home: WpTeamColor; away: WpTeamColor };
}>();
const { t } = useI18n();

// away on the left, as in the score line
const SIDES = ['away', 'home'] as const;
// the two 1–3 labels would touch on a phone
const LABELLED = new Set(['10–12', '22+']);

const bins = computed(() => marginBins(props.result));
const FIRST_HOME_BIN = 8;
const peak = computed(() => bins.value.reduce((best, bin) => (bin.share > best.share ? bin : best)));

const valuesOf = (bin: MarginBin) => ({
    team: props.teams[bin.side],
    margin: bin.label,
    share: formatShare(bin.share),
});
const peakText = computed(() => t('game.whatIf.replay.margins.peak', valuesOf(peak.value)));
const summary = computed(() => {
    const shares = winShares(props.result);
    return t('game.whatIf.replay.margins.summary', {
        away: props.teams.away,
        awayShare: shares.away,
        home: props.teams.home,
        homeShare: shares.home,
        peak: peakText.value,
    });
});

const pointed = ref<number | null>(null);
// A finger leaves as it lifts, so a tapped bar keeps its numbers.
const onLeave = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') pointed.value = null;
};
const readout = computed(() =>
    pointed.value === null
        ? peakText.value
        : t('game.whatIf.replay.margins.bin', valuesOf(bins.value[pointed.value])),
);
</script>
