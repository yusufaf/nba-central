<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Card, CardContent } from '@/components/ui/card';
import SectionHeading from '@/components/layout/SectionHeading.vue';

export interface PlayoffSide {
    seed: number;
    name: string;
    code: string;
    logo: string;
    won: boolean;
}

export interface PlayoffSeriesView {
    id: number;
    bestOf: number;
    // The better-ranked team first; null until known.
    top: PlayoffSide | null;
    bottom: PlayoffSide | null;
    wins: [number, number];
    done: boolean;
    // The user's team plays in it.
    user: boolean;
}

defineProps<{ rounds: { name: string; series: PlayoffSeriesView[] }[] }>();
const { t } = useI18n();
</script>

<template>
    <Card data-testid="season-playoffs">
        <CardContent class="p-3">
            <SectionHeading class="mb-2">{{ t('sim.playoffs.title') }}</SectionHeading>
            <div class="flex flex-wrap gap-4">
                <section v-for="round in rounds" :key="round.name" class="min-w-[12rem] flex-1">
                    <h3 class="text-xs font-semibold uppercase text-foreground/60 mb-1">{{ round.name }}</h3>
                    <ol class="grid gap-2 text-sm tabular-nums">
                        <li
                            v-for="series in round.series"
                            :key="series.id"
                            :data-testid="series.user ? 'season-series-user' : 'season-series'"
                            class="rounded-md border border-border px-2 py-1"
                            :class="series.user && 'bg-primary/15'"
                        >
                            <div
                                v-for="(side, k) in [series.top, series.bottom]"
                                :key="k"
                                class="flex items-center gap-2 py-0.5"
                                :class="side?.won && 'font-semibold'"
                            >
                                <template v-if="side">
                                    <span class="w-6 shrink-0 text-right text-foreground/60">{{ side.seed }}</span>
                                    <img v-if="side.logo" :src="side.logo" alt="" class="object-contain shrink-0 w-5 h-5" />
                                    <span class="flex-1 truncate" :title="side.name">{{ side.code }}</span>
                                    <span class="shrink-0">{{ series.wins[k] }}</span>
                                </template>
                                <span v-else class="flex-1 text-foreground/40">{{ t('sim.playoffs.tbd') }}</span>
                            </div>
                            <p class="text-xs text-foreground/60">
                                {{ series.bestOf === 1 ? t('sim.playoffs.oneGame') : t('sim.playoffs.bestOf', { n: series.bestOf }) }}
                            </p>
                        </li>
                    </ol>
                </section>
            </div>
        </CardContent>
    </Card>
</template>
