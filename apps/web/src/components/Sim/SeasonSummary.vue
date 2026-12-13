<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Card, CardContent } from '@/components/ui/card';
import SectionHeading from '@/components/layout/SectionHeading.vue';
import { leaderRows, type SeasonSummaryData } from '@/sim/summary';
import { formatFixed, formatOrdinal } from '@/i18n/format';
import { finishText, leaderLabel, simPlayerName } from '@/utils/simText';

const props = defineProps<{ summary: SeasonSummaryData }>();
const { t } = useI18n();

const standing = computed(() =>
    [
        t('sim.rankOf', { rank: formatOrdinal(props.summary.rank), teams: props.summary.teams }),
        props.summary.seed === null ? null : t('sim.summary.seed', { seed: props.summary.seed }),
    ]
        .filter(Boolean)
        .join(' · '),
);

const leaders = computed(() => leaderRows(props.summary.leaders));
</script>

<template>
    <Card data-testid="season-summary">
        <CardContent class="p-4 grid gap-3">
            <SectionHeading>{{ t('sim.summary.title') }}</SectionHeading>
            <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span class="text-3xl font-bold tabular-nums" data-testid="season-summary-record">
                    {{ summary.wins }}-{{ summary.losses }}
                </span>
                <span
                    class="text-lg font-semibold"
                    :class="summary.finish.kind === 'champion' && 'text-primary-strong'"
                    data-testid="season-summary-finish"
                >
                    {{ finishText(summary.finish) }}
                </span>
            </div>
            <p class="text-sm text-foreground/80 tabular-nums">{{ standing }}</p>
            <ul v-if="leaders.length" class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <li v-for="leader in leaders" :key="leader.stat" data-testid="season-summary-leader">
                    <span class="text-foreground/60">{{ leaderLabel(leader.stat) }}</span>
                    <span class="font-semibold tabular-nums ml-1">{{ formatFixed(leader.perGame, 1) }}</span>
                    <span class="ml-1">{{ simPlayerName(leader.name) }}</span>
                </li>
            </ul>
            <div class="flex flex-wrap gap-2">
                <slot />
            </div>
        </CardContent>
    </Card>
</template>
