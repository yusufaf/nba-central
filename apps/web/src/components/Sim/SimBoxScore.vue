<script setup lang="ts">
import { computed } from 'vue';
import QuarterScores from '@/components/BoxScore/QuarterScores.vue';
import PlayerStatsTable from '@/components/BoxScore/PlayerStatsTable.vue';
import type { GameInput, GameResult } from '@/sim/types';
import { competitors, playerStatistics, teamInfo, type SimTeamDisplay } from '@/utils/simBoxScore';

const props = defineProps<{
    input: Omit<GameInput, 'seed'>;
    result: GameResult;
    display: { home: SimTeamDisplay; away: SimTeamDisplay };
}>();

const lineScore = computed(() => competitors(props.result.home, props.result.away, props.display));

// ESPN lists the away team first; so does this box score.
const boxScores = computed(() =>
    (['away', 'home'] as const).map((side) => ({
        side,
        team: teamInfo(props.display[side]),
        statistics: playerStatistics(props.input[side], props.result[side]),
    })),
);
</script>

<template>
    <QuarterScores :competitors="lineScore" class="mb-2" />

    <div class="space-y-2">
        <PlayerStatsTable v-for="box in boxScores" :key="box.side" :team="box.team" :statistics="box.statistics" />
    </div>
</template>
