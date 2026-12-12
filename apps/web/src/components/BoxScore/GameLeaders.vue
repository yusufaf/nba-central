<template>
    <Card class="border-l-[0.1875rem] border-l-primary">
        <CardHeader class="pb-1 py-2">
            <h3 class="font-semibold text-sm">{{ t('game.leaders.title') }}</h3>
        </CardHeader>
        <CardContent class="p-3">
            <div class="grid grid-cols-3 gap-4">
                <!-- Points Leaders -->
                <div v-if="pointsLeaders.length > 0">
                    <h4
                        class="uppercase tracking-wide text-xs font-semibold text-foreground/60 mb-1"
                    >{{ t('game.stats.points') }}</h4>
                    <div class="space-y-1.5">
                        <div
                            v-for="leader in pointsLeaders.slice(0, 3)"
                            :key="leader.athlete.id"
                            class="flex items-center gap-1.5"
                        >
                            <img
                                v-if="leader.athlete.headshot?.href"
                                :src="leader.athlete.headshot.href"
                                :alt="leader.athlete.displayName"
                                class="rounded-full object-cover shrink-0 w-7 h-7"
                            />
                            <div class="flex-1 min-w-0">
                                <p class="font-medium truncate leading-tight text-[0.8rem]">{{ leader.athlete.displayName }}</p>
                                <p class="leading-tight text-[0.7rem] text-foreground/50">
                                    {{ getTeamAbbr(leader.team.id) }}
                                </p>
                            </div>
                            <div class="text-primary-strong shrink-0 font-bold text-sm">
                                {{ leader.displayValue }}
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Rebounds Leaders -->
                <div v-if="reboundsLeaders.length > 0">
                    <h4
                        class="uppercase tracking-wide text-xs font-semibold text-foreground/60 mb-1"
                    >{{ t('game.stats.rebounds') }}</h4>
                    <div class="space-y-1.5">
                        <div
                            v-for="leader in reboundsLeaders.slice(0, 3)"
                            :key="leader.athlete.id"
                            class="flex items-center gap-1.5"
                        >
                            <img
                                v-if="leader.athlete.headshot?.href"
                                :src="leader.athlete.headshot.href"
                                :alt="leader.athlete.displayName"
                                class="rounded-full object-cover shrink-0 w-7 h-7"
                            />
                            <div class="flex-1 min-w-0">
                                <p class="font-medium truncate leading-tight text-[0.8rem]">{{ leader.athlete.displayName }}</p>
                                <p class="leading-tight text-[0.7rem] text-foreground/50">
                                    {{ getTeamAbbr(leader.team.id) }}
                                </p>
                            </div>
                            <div class="text-primary-strong shrink-0 font-bold text-sm">
                                {{ leader.displayValue }}
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Assists Leaders -->
                <div v-if="assistsLeaders.length > 0">
                    <h4
                        class="uppercase tracking-wide text-xs font-semibold text-foreground/60 mb-1"
                    >{{ t('game.stats.assists') }}</h4>
                    <div class="space-y-1.5">
                        <div
                            v-for="leader in assistsLeaders.slice(0, 3)"
                            :key="leader.athlete.id"
                            class="flex items-center gap-1.5"
                        >
                            <img
                                v-if="leader.athlete.headshot?.href"
                                :src="leader.athlete.headshot.href"
                                :alt="leader.athlete.displayName"
                                class="rounded-full object-cover shrink-0 w-7 h-7"
                            />
                            <div class="flex-1 min-w-0">
                                <p class="font-medium truncate leading-tight text-[0.8rem]">{{ leader.athlete.displayName }}</p>
                                <p class="leading-tight text-[0.7rem] text-foreground/50">
                                    {{ getTeamAbbr(leader.team.id) }}
                                </p>
                            </div>
                            <div class="text-primary-strong shrink-0 font-bold text-sm">
                                {{ leader.displayValue }}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </CardContent>
    </Card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import type { ESPNTeamPlayers, ESPNLeader, ESPNLeaderItem } from '@/models/types';

interface Props {
    players: ESPNTeamPlayers[];
    leaders?: ESPNLeader[][];
}

const props = defineProps<Props>();
const { t } = useI18n();

// Extract leaders from boxscore players data
const pointsLeaders = computed(() => {
    return getLeadersByStatIndex(1); // PTS is typically index 1
});

const reboundsLeaders = computed(() => {
    return getLeadersByStatIndex(5); // REB is typically index 5
});

const assistsLeaders = computed(() => {
    return getLeadersByStatIndex(6); // AST is typically index 6
});

const getLeadersByStatIndex = (statIndex: number): ESPNLeaderItem[] => {
    const leaders: ESPNLeaderItem[] = [];

    props.players.forEach(teamPlayers => {
        if (!teamPlayers.statistics?.[0]?.athletes) return;

        teamPlayers.statistics[0].athletes
            .filter(p => !p.didNotPlay)
            .forEach(player => {
                const statValue = player.stats[statIndex];
                if (!statValue || statValue === '-' || statValue === '0') return;

                leaders.push({
                    athlete: player.athlete,
                    team: { id: teamPlayers.team.id },
                    displayValue: statValue,
                    value: parseFloat(statValue) || 0,
                });
            });
    });

    return leaders.sort((a, b) => b.value - a.value);
};

const getTeamAbbr = (teamId: string): string => {
    const team = props.players.find(tp => tp.team.id === teamId);
    return team?.team.abbreviation || '';
};
</script>
