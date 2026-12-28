<template>
    <Card>
        <CardHeader>
            <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="text-lg font-bold">{{ t('game.tabs.playByPlay') }}</h3>

                <!-- Filter Toggle Group -->
                <ToggleGroup v-model="selectedFilter" type="single" size="sm" class="flex-wrap justify-start">
                    <ToggleGroupItem value="all" :aria-label="t('game.playByPlay.filters.allLabel')">
                        {{ t('game.playByPlay.filters.all') }}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="shot" :aria-label="t('game.playByPlay.filters.shotLabel')">
                        {{ t('game.playByPlay.filters.shot') }}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="foul" :aria-label="t('game.playByPlay.filters.foulLabel')">
                        {{ t('game.playByPlay.filters.foul') }}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="turnover" :aria-label="t('game.playByPlay.filters.turnoverLabel')">
                        {{ t('game.playByPlay.filters.turnover') }}
                    </ToggleGroupItem>
                    <ToggleGroupItem v-if="hasBigSwings" value="swing" :aria-label="t('game.playByPlay.filters.swingLabel')">
                        {{ t('game.playByPlay.filters.swing') }}
                    </ToggleGroupItem>
                </ToggleGroup>
            </div>
        </CardHeader>
        <CardContent class="p-0">
            <!-- Quarter Navigation -->
            <div class="flex gap-2 p-4 border-b overflow-x-auto">
                <Button
                    v-for="period in periods"
                    :key="period"
                    @click="scrollToPeriod(period)"
                    variant="outline"
                    size="sm"
                >
                    {{ periodLabel(period) }}
                </Button>
            </div>

            <!-- Plays List -->
            <ScrollArea class="h-[37.5rem]">
                <Accordion type="multiple" class="w-full" :default-value="defaultOpenPeriods">
                    <AccordionItem
                        v-for="period in periods"
                        :key="period"
                        :value="`period-${period}`"
                        :ref="el => periodRefs[period] = el"
                    >
                        <AccordionTrigger class="px-4 py-3 hover:bg-muted/50">
                            <div class="flex items-center justify-between w-full pr-2">
                                <span class="font-semibold">{{ periodLabel(period) }}</span>
                                <span class="text-sm text-muted-foreground">
                                    {{ t('game.playByPlay.plays', { count: getFilteredPlaysForPeriod(period).length }, getFilteredPlaysForPeriod(period).length) }}
                                </span>
                            </div>
                        </AccordionTrigger>
                        <AccordionContent>
                            <div class="divide-y">
                                <div
                                    v-for="play in getFilteredPlaysForPeriod(period)"
                                    :key="play.id"
                                    class="px-4 py-3 hover:bg-muted/30 transition-colors"
                                    :class="{
                                        'bg-primary/5': play.scoringPlay,
                                        'border-l-4 border-l-primary': play.scoringPlay,
                                    }"
                                >
                                    <div class="flex items-start gap-4">
                                        <!-- Time -->
                                        <div class="text-xs font-mono text-muted-foreground min-w-[3.125rem]">
                                            {{ play.clock.displayValue }}
                                        </div>

                                        <!-- Play Text -->
                                        <div class="flex-1">
                                            <p class="text-sm" :class="{ 'font-semibold': play.scoringPlay }">
                                                {{ play.text }}
                                            </p>
                                            <p v-if="play.scoringPlay" class="text-xs text-muted-foreground mt-1">
                                                {{ t('game.playByPlay.scoringPlay') }}
                                            </p>
                                            <span
                                                v-if="bigSwing(play)"
                                                data-testid="wp-badge"
                                                class="mt-1 inline-block rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold tabular-nums"
                                                :class="swingOf(play)! > 0 ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive-strong'"
                                            >
                                                {{ t('game.playByPlay.swing', { delta: formatDelta(swingOf(play)!) }) }}
                                                <span class="sr-only">{{ t('game.playByPlay.swingFor') }}</span>
                                            </span>
                                        </div>

                                        <!-- Score -->
                                        <div v-if="play.awayScore !== undefined && play.homeScore !== undefined" class="text-sm font-semibold min-w-[3.75rem] text-right">
                                            {{ play.awayScore }} - {{ play.homeScore }}
                                        </div>

                                        <Button
                                            v-if="flippable?.has(play.id)"
                                            variant="ghost"
                                            size="icon-sm"
                                            class="-my-1.5"
                                            data-testid="pbp-flip"
                                            :aria-label="play.scoringPlay ? t('game.whatIf.flipToMiss') : t('game.whatIf.flipToMake')"
                                            :title="play.scoringPlay ? t('game.whatIf.flipToMiss') : t('game.whatIf.flipToMake')"
                                            :aria-pressed="play.id === flippedId"
                                            @click="emit('flip', play.id)"
                                        >
                                            <ArrowLeftRight class="size-4" />
                                        </Button>
                                        <Button
                                            v-else-if="removeLabel(play)"
                                            variant="ghost"
                                            size="icon-sm"
                                            class="-my-1.5"
                                            data-testid="pbp-replay"
                                            :aria-label="removeLabel(play)!"
                                            :title="removeLabel(play)!"
                                            :aria-pressed="play.id === replayedId"
                                            @click="emit('playOut', play.id)"
                                        >
                                            <Undo2 class="size-4" />
                                        </Button>
                                    </div>
                                </div>

                                <div v-if="getFilteredPlaysForPeriod(period).length === 0" class="px-4 py-8 text-center text-muted-foreground">
                                    {{ emptyText }}
                                </div>
                            </div>
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>
            </ScrollArea>
        </CardContent>
    </Card>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowLeftRight, Undo2 } from 'lucide-vue-next';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { ESPNPlay, ESPNCompetitor } from '@/models/types';
import { useReducedMotion } from '@/composables/useDisplayPreferences';
import { formatDelta, isBigSwing, periodLabel } from '@/utils/winProbability';
import type { ReplayEditKind } from '@/whatIf/replayEdits';

interface Props {
    plays: ESPNPlay[];
    competitors: ESPNCompetitor[];
    // Each actor play's WP swing for the team that made it.
    wpByPlayId?: Map<string, number>;
    // shots the what-if can flip, and the one it has flipped
    flippable?: Set<string>;
    flippedId?: string | null;
    // plays a replay can start from, and the one it has started from
    replayable?: Map<string, ReplayEditKind>;
    replayedId?: string | null;
}

const props = defineProps<Props>();
const emit = defineEmits<{ flip: [playId: string]; playOut: [playId: string] }>();
const { t } = useI18n();

const selectedFilter = ref<string>('all');

// One whole message per filter, so each language words its own sentence.
const emptyText = computed(() => {
    switch (selectedFilter.value) {
        case 'shot':
            return t('game.playByPlay.empty.shot');
        case 'foul':
            return t('game.playByPlay.empty.foul');
        case 'turnover':
            return t('game.playByPlay.empty.turnover');
        case 'swing':
            return t('game.playByPlay.empty.swing');
        default:
            return t('game.playByPlay.empty.all');
    }
});

// Only turnovers and fouls: a shot is flipped first, and played out from its result.
const removeLabel = (play: ESPNPlay) => {
    const kind = props.replayable?.get(play.id);
    if (kind === 'turnover') return t('game.whatIf.replay.noTurnover');
    return kind === 'foul' ? t('game.whatIf.replay.noFoul') : null;
};

const swingOf = (play: ESPNPlay) => props.wpByPlayId?.get(play.id);
const bigSwing = (play: ESPNPlay) => isBigSwing(swingOf(play) ?? 0);
const hasBigSwings = computed(() => props.plays.some(bigSwing));
// A live poll can take away the last big swing, and with it the toggle that
// would clear the filter.
watch(hasBigSwings, (has) => {
    if (!has && selectedFilter.value === 'swing') selectedFilter.value = 'all';
});
const periodRefs = ref<Record<number, any>>({});

const periods = computed(() => {
    const periodSet = new Set(props.plays.map(p => p.period.number));
    return Array.from(periodSet).sort((a, b) => a - b);
});

const defaultOpenPeriods = computed(() => {
    // Open most recent period by default
    const latestPeriod = Math.max(...periods.value);
    return [`period-${latestPeriod}`];
});

const filteredPlays = computed(() => {
    if (selectedFilter.value === 'all') return props.plays;

    return props.plays.filter(play => {
        const typeText = play.type.text.toLowerCase();

        if (selectedFilter.value === 'shot') {
            return typeText.includes('made') || typeText.includes('miss') || typeText.includes('dunk') || typeText.includes('layup');
        } else if (selectedFilter.value === 'foul') {
            return typeText.includes('foul');
        } else if (selectedFilter.value === 'turnover') {
            return typeText.includes('turnover');
        } else if (selectedFilter.value === 'swing') {
            return bigSwing(play);
        }

        return false;
    });
});

const getFilteredPlaysForPeriod = (period: number) => {
    return filteredPlays.value
        .filter(p => p.period.number === period)
        .sort((a, b) => parseInt(b.sequenceNumber) - parseInt(a.sequenceNumber));
};

const reduceMotion = useReducedMotion();
const scrollToPeriod = (period: number) => {
    const ref = periodRefs.value[period];
    if (ref?.$el) {
        ref.$el.scrollIntoView({
            behavior: reduceMotion.value ? 'instant' : 'smooth',
            block: 'start',
        });
    }
};
</script>
