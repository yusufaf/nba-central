<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { WhatIfCardData } from '@/utils/whatIfCard';

defineProps<{ card: WhatIfCardData }>();
const { t } = useI18n();

const SITE = 'nba.yusufaf.dev';
</script>

<template>
    <div
        class="what-if-share-card dark flex flex-col gap-4 overflow-hidden bg-background p-12 text-foreground"
        style="width: 1200px; height: 630px; font-size: 16px"><!-- style-guard-allow: px-unit -->
        <!-- Pinned in px like SeasonShareCard: it's exported as a fixed
             1200x630 PNG, and .dark keeps one look whatever the viewer's
             theme. Rows budgeted at 48 + 28 + 80 + 32 + 200 + 28 px plus
             five 16 px gaps, inside the 534 px left by the padding. -->
        <div class="flex h-12 items-center gap-4" data-testid="share-teams">
            <img
                v-if="card.away.logo"
                :src="card.away.logo"
                :alt="card.away.name"
                class="h-12 w-12 object-contain"
                data-testid="share-logo"
            />
            <span class="text-3xl font-bold">{{ card.away.abbr }}</span>
            <span class="text-3xl text-muted-foreground">@</span>
            <span class="text-3xl font-bold">{{ card.home.abbr }}</span>
            <img
                v-if="card.home.logo"
                :src="card.home.logo"
                :alt="card.home.name"
                class="h-12 w-12 object-contain"
                data-testid="share-logo"
            />
            <span class="ml-auto text-xl text-muted-foreground">{{ card.date }}</span>
        </div>

        <div class="flex items-center justify-between text-xl">
            <span class="font-semibold text-primary">{{ t('game.whatIf.start') }}</span>
            <span class="flex items-center gap-6 text-muted-foreground">
                <span class="flex items-center gap-2">
                    <span class="w-8 border-t-2 border-dashed border-muted-foreground" aria-hidden="true" />
                    {{ t('game.whatIf.card.realLine') }}
                </span>
                <span class="flex items-center gap-2">
                    <span class="w-8 border-t-4 border-primary" aria-hidden="true" />
                    {{ t('game.whatIf.card.editedLine') }}
                </span>
            </span>
        </div>

        <p class="line-clamp-2 text-4xl font-bold" data-testid="share-sentence">{{ card.sentence }}</p>

        <div class="flex items-baseline gap-8 text-2xl tabular-nums">
            <span class="text-muted-foreground" data-testid="share-real-score">
                {{ t('game.whatIf.realScore', { score: card.realScore }) }}
            </span>
            <span class="font-bold" data-testid="share-edited-score">
                {{ t('game.whatIf.editedScore', { score: card.editedScore }) }}
            </span>
        </div>

        <div class="flex gap-4">
            <div class="flex w-12 flex-col justify-between text-base text-muted-foreground">
                <span>{{ card.home.abbr }}</span>
                <span>{{ card.away.abbr }}</span>
            </div>
            <!-- One layer per colour: html-to-image copies an <svg>'s own
                 computed style but clones what's inside it as plain markup,
                 so a class on a path never reaches the PNG. Each layer's
                 colour is its text colour, drawn with currentColor; and SVG's
                 defaults are a black fill and no stroke, so each element
                 sets both. -->
            <div class="relative" :style="{ width: `${card.chart.width}px`, height: `${card.chart.height}px` }">
                <svg :width="card.chart.width" :height="card.chart.height" class="absolute inset-0 text-border" aria-hidden="true">
                    <line
                        :x1="card.chart.inset"
                        :x2="card.chart.width - card.chart.inset"
                        :y1="card.chart.midY"
                        :y2="card.chart.midY"
                        stroke="currentColor"
                        stroke-width="1"
                        stroke-dasharray="4 4"
                    />
                </svg>
                <svg :width="card.chart.width" :height="card.chart.height" class="absolute inset-0 text-muted-foreground" aria-hidden="true">
                    <path
                        :d="card.chart.real"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-dasharray="8 6"
                        stroke-linejoin="round"
                        data-testid="share-chart-real"
                    />
                </svg>
                <svg :width="card.chart.width" :height="card.chart.height" class="absolute inset-0 text-primary" aria-hidden="true">
                    <path
                        :d="card.chart.edited"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="4"
                        stroke-linejoin="round"
                        data-testid="share-chart-edited"
                    />
                </svg>
                <svg
                    v-if="card.chart.marker"
                    :width="card.chart.width"
                    :height="card.chart.height"
                    class="absolute inset-0 text-foreground"
                    aria-hidden="true"
                >
                    <circle
                        :cx="card.chart.marker.x"
                        :cy="card.chart.marker.y"
                        r="6"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        data-testid="share-chart-marker"
                    />
                </svg>
            </div>
        </div>

        <div class="mt-auto flex items-end justify-between text-xl text-muted-foreground">
            <p>{{ SITE }}</p>
            <p>{{ t('game.whatIf.card.tagline') }}</p>
        </div>
    </div>
</template>

<style scoped>
/* The theme's rem sizes, in px, so Text size can't push the content out of
   the fixed 1200x630 frame (as in SeasonShareCard). Line heights are
   unitless ratios, so they follow. */
.what-if-share-card {
    --spacing: 4px; /* style-guard-allow: px-unit */
    --radius: 8px; /* style-guard-allow: px-unit */
    --text-base: 16px; /* style-guard-allow: px-unit */
    --text-xl: 20px; /* style-guard-allow: px-unit */
    --text-2xl: 24px; /* style-guard-allow: px-unit */
    --text-3xl: 30px; /* style-guard-allow: px-unit */
    --text-4xl: 36px; /* style-guard-allow: px-unit */
}
</style>
