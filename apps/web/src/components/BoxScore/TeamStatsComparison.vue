<template>
    <Card>
        <CardHeader class="pb-1 py-1.5">
            <SectionHeading>{{ t('game.teamStats.title') }}</SectionHeading>
        </CardHeader>
        <CardContent class="space-y-3 p-3">
            <div v-for="stat in comparisonStats" :key="stat.name" class="stat-row">
                <div class="flex items-center justify-between mb-1">
                    <div class="text-[0.6875rem] font-bold uppercase tracking-[0.06em] text-foreground/60">{{ stat.label }}</div>
                </div>

                <div class="grid grid-cols-[1fr_auto_1fr] gap-2 items-center">
                    <!-- Away Team -->
                    <div class="flex items-center justify-end gap-2">
                        <span class="text-[0.9375rem] font-semibold tabular-nums">{{ stat.awayValue }}</span>
                        <div class="flex-1 h-3 bg-muted rounded-full overflow-hidden flex justify-end">
                            <div
                                class="h-full rounded-full transition-all"
                                :class="stat.awayWins ? 'bg-primary' : 'bg-primary/40'"
                                :style="{ width: `${stat.awayPercent}%` }"
                            ></div>
                        </div>
                    </div>

                    <!-- Team Names -->
                    <div class="flex items-center gap-2 text-[0.7rem] font-bold uppercase tracking-[0.08em] text-foreground/60 min-w-[6rem]">
                        <span class="text-right flex-1">{{ awayTeam.team.abbreviation }}</span>
                        <span>{{ t('game.teamStats.vs') }}</span>
                        <span class="text-left flex-1">{{ homeTeam.team.abbreviation }}</span>
                    </div>

                    <!-- Home Team -->
                    <div class="flex items-center gap-2">
                        <div class="flex-1 h-3 bg-muted rounded-full overflow-hidden">
                            <div
                                class="h-full rounded-full transition-all"
                                :class="stat.homeWins ? 'bg-primary' : 'bg-primary/40'"
                                :style="{ width: `${stat.homePercent}%` }"
                            ></div>
                        </div>
                        <span class="text-[0.9375rem] font-semibold tabular-nums">{{ stat.homeValue }}</span>
                    </div>
                </div>
            </div>
        </CardContent>
    </Card>
</template>

<script setup lang="ts">
import { formatPercentValue } from '@/i18n/format';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import SectionHeading from '@/components/layout/SectionHeading.vue';
import type { ESPNBoxScoreTeam } from '@/models/types';

interface Props {
    teams: ESPNBoxScoreTeam[];
}

const props = defineProps<Props>();
const { t } = useI18n();

const awayTeam = computed(() => props.teams[0]);
const homeTeam = computed(() => props.teams[1]);

const comparisonStats = computed(() => {
    // No `benchPoints` entry: ESPN's boxscore.teams[].statistics[] never
    // sends that stat name, so a row for it used to sit here looking
    // configured while .filter() below silently dropped it every render.
    const stats = [
        { name: 'fieldGoalPct', label: t('game.teamStats.fieldGoalPct'), isPercentage: true },
        { name: 'threePointFieldGoalPct', label: t('game.teamStats.threePointPct'), isPercentage: true },
        { name: 'freeThrowPct', label: t('game.teamStats.freeThrowPct'), isPercentage: true },
        { name: 'totalRebounds', label: t('game.stats.rebounds') },
        { name: 'assists', label: t('game.stats.assists') },
        { name: 'turnovers', label: t('game.stats.turnovers'), lowerIsBetter: true },
        { name: 'steals', label: t('game.stats.steals') },
        { name: 'blocks', label: t('game.stats.blocks') },
        { name: 'fastBreakPoints', label: t('game.teamStats.fastBreakPoints') },
        { name: 'pointsInPaint', label: t('game.teamStats.pointsInPaint') },
    ];

    return stats
        .map(statConfig => {
            const awayStat = awayTeam.value.statistics.find(s => s.name === statConfig.name);
            const homeStat = homeTeam.value.statistics.find(s => s.name === statConfig.name);

            if (!awayStat || !homeStat) return null;

            const awayValue = parseFloat(awayStat.displayValue) || 0;
            const homeValue = parseFloat(homeStat.displayValue) || 0;

            const total = awayValue + homeValue;
            const awayPercent = total > 0 ? (awayValue / total) * 100 : 50;
            const homePercent = total > 0 ? (homeValue / total) * 100 : 50;

            let awayWins = awayValue > homeValue;
            let homeWins = homeValue > awayValue;

            if (statConfig.lowerIsBetter) {
                awayWins = awayValue < homeValue && awayValue > 0;
                homeWins = homeValue < awayValue && homeValue > 0;
            }

            return {
                name: statConfig.name,
                label: statConfig.label,
                awayValue: statConfig.isPercentage ? formatPercentValue(awayValue) : awayValue.toString(),
                homeValue: statConfig.isPercentage ? formatPercentValue(homeValue) : homeValue.toString(),
                awayPercent: Math.max(awayPercent, 5), // Minimum 5% for visibility
                homePercent: Math.max(homePercent, 5),
                awayWins,
                homeWins,
            };
        })
        .filter((stat): stat is NonNullable<typeof stat> => stat !== null);
});
</script>
