<script setup lang="ts">
import { computed } from 'vue';
import { finishText, leaderRows, type SeasonSummaryData } from '@/sim/summary';
import { formatFixed, formatOrdinal } from '@/i18n/format';

const props = defineProps<{ summary: SeasonSummaryData }>();

const standing = computed(() => {
    const { rank, teams, seed } = props.summary;
    return `${formatOrdinal(rank)} of ${teams}${seed === null ? '' : ` · No. ${seed} seed`}`;
});

const leaders = computed(() => leaderRows(props.summary.leaders));
</script>

<template>
    <div
        class="season-share-card dark flex flex-col justify-between overflow-hidden bg-background p-12 text-foreground"
        style="width: 1200px; height: 630px; font-size: 16px"><!-- style-guard-allow: px-unit -->
        <!-- Pinned in px like CapFiveShareCard: it's exported as a fixed
             1200x630 PNG, and .dark keeps one look whatever the player's
             theme. Only the sim's own results: no ratings, logos or real
             records. -->
        <div class="flex flex-col gap-2">
            <h1 class="truncate text-6xl font-bold leading-tight">{{ summary.name }}</h1>
            <p class="truncate text-3xl text-muted-foreground">
                {{ summary.label }} season · in place of the {{ summary.replacedName }}
            </p>
        </div>

        <div class="flex flex-col gap-3">
            <div class="flex items-end gap-8">
                <span class="text-8xl font-bold leading-none tabular-nums" data-testid="share-record">
                    {{ summary.wins }}-{{ summary.losses }}
                </span>
                <span
                    class="pb-2 text-5xl font-bold"
                    :class="summary.finish.kind === 'champion' && 'text-primary'"
                    data-testid="share-finish"
                >
                    {{ finishText(summary.finish) }}
                </span>
            </div>
            <p class="text-3xl text-muted-foreground">{{ standing }}</p>
        </div>

        <ul v-if="leaders.length" class="flex gap-12">
            <li v-for="leader in leaders" :key="leader.stat" class="flex min-w-0 flex-col" data-testid="share-leader">
                <span class="text-xl text-muted-foreground">{{ leader.stat }}</span>
                <span class="text-5xl font-bold tabular-nums">{{ formatFixed(leader.perGame, 1) }}</span>
                <span class="truncate text-xl">{{ leader.name }}</span>
            </li>
        </ul>

        <div class="flex items-end justify-between">
            <p class="text-xl text-muted-foreground">nba.yusufaf.dev</p>
            <p class="text-sm text-muted-foreground">A simulated season</p>
        </div>
    </div>
</template>

<style scoped>
/* The theme's rem sizes, in px, so Text size can't push the content out of
   the fixed 1200x630 frame (as in CapFiveShareCard). */
.season-share-card {
    --spacing: 4px; /* style-guard-allow: px-unit */
    --radius: 8px; /* style-guard-allow: px-unit */
    --text-sm: 14px; /* style-guard-allow: px-unit */
    --text-xl: 20px; /* style-guard-allow: px-unit */
    --text-3xl: 30px; /* style-guard-allow: px-unit */
    --text-5xl: 48px; /* style-guard-allow: px-unit */
    --text-6xl: 60px; /* style-guard-allow: px-unit */
    --text-8xl: 96px; /* style-guard-allow: px-unit */
}
</style>
