<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Card, CardContent } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import SectionHeading from '@/components/layout/SectionHeading.vue';

export interface SeasonScheduleGame {
    // The game's place in the season's schedule.
    index: number;
    day: number;
    opponent: string;
    home: boolean;
    // The user's team's score first; null until played.
    score: [us: number, them: number] | null;
    // Shown in place of the day, e.g. a playoff game's short round and game number.
    label?: string;
    title?: string;
}

defineProps<{
    games: SeasonScheduleGame[];
    // Played games open their box score.
    canOpen: boolean;
}>();

const emit = defineEmits<{ open: [index: number] }>();
const { t } = useI18n();
</script>

<template>
    <Card>
        <CardContent class="p-3">
            <SectionHeading class="mb-2">{{ t('sim.schedule.title') }}</SectionHeading>
            <ScrollArea class="h-96">
                <ol class="text-sm tabular-nums pr-3">
                    <li v-for="game in games" :key="game.index" class="border-b border-border last:border-b-0">
                        <component
                            :is="game.score && canOpen ? 'button' : 'div'"
                            :type="game.score && canOpen ? 'button' : undefined"
                            :data-testid="game.score ? 'season-game' : 'season-game-unplayed'"
                            :aria-disabled="game.score && !canOpen ? 'true' : undefined"
                            class="flex w-full items-center gap-2 px-2 py-2 text-left"
                            :class="game.score && canOpen && 'hover:bg-muted cursor-pointer'"
                            @click="game.score && canOpen && emit('open', game.index)"
                        >
                            <span class="w-14 shrink-0 text-foreground/60" :title="game.title">
                                {{ game.label ?? t('sim.day', { n: game.day + 1 }) }}
                            </span>
                            <span class="flex-1 truncate">
                                {{ game.home ? t('sim.schedule.vs', { team: game.opponent }) : t('sim.schedule.at', { team: game.opponent }) }}
                            </span>
                            <span v-if="game.score" class="shrink-0 font-semibold">
                                <span :class="game.score[0] > game.score[1] && 'text-primary-strong'">
                                    {{ game.score[0] > game.score[1] ? t('sim.schedule.win') : t('sim.schedule.loss') }}
                                </span>
                                {{ game.score[0] }}-{{ game.score[1] }}
                            </span>
                            <span v-else class="shrink-0 text-foreground/40">—</span>
                        </component>
                    </li>
                </ol>
            </ScrollArea>
        </CardContent>
    </Card>
</template>
