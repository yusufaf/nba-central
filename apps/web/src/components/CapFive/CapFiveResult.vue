<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Button } from '@/components/ui/button';
import RatingChip from '@/components/RatingChip.vue';
import CapFiveCredit from '@/components/CapFive/CapFiveCredit.vue';
import { averageRating } from '@/constants/ratings';
import { capFiveGrade } from '@/utils/capFive';
import { formatCountdown, nextPuzzleAt } from '@/utils/dailyEra';
import { lineupBuilderLink } from '@/utils/builderLineup';
import { track } from '@/lib/analytics';
import type { CapFiveResult } from '@/models/api';

const props = defineProps<{ result: CapFiveResult }>();
const emit = defineEmits<{ next: [] }>();
const { t } = useI18n();

const grade = computed(() => capFiveGrade(props.result));
const gradeLabel = computed(() => {
    switch (grade.value) {
        case 'perfect':
            return t('daily.capFive.grade.perfect');
        case 'close':
            return t('daily.capFive.grade.close');
        case 'near':
            return t('daily.capFive.grade.near');
        case 'far':
            return t('daily.capFive.grade.far');
        case 'bust':
            return t('daily.capFive.grade.bust');
        default: {
            // A new CapFiveGrade without a case fails type-check here.
            const unhandled: never = grade.value;
            return unhandled;
        }
    }
});
const byId = computed(() => new Map(props.result.candidates.map((c) => [c.id, c])));
const optimalPlayers = computed(() => props.result.optimal.lineup.map((id) => byId.value.get(id)!).filter(Boolean));
const teamAverage = computed(() => averageRating(props.result.picks.map((id) => byId.value.get(id)?.rating)));
const scoreLine = computed(() =>
    [
        props.result.busted
            ? t('daily.capFive.result.overCap', { total: props.result.total, cap: props.result.cap })
            : t('daily.capFive.result.perfectIs', { total: props.result.optimal.total }),
        teamAverage.value !== null ? t('daily.capFive.result.average', { average: teamAverage.value }) : null,
    ]
        .filter(Boolean)
        .join(' · '),
);

// The perfect five gets its own link only when it isn't the visitor's own.
const perfectIsYours = computed(() => {
    const mine = new Set(props.result.picks);
    return props.result.optimal.lineup.every((id) => mine.has(id));
});
const onBuilderClick = (lineup: 'picks' | 'perfect') =>
    track('cap_five_builder_clicked', { puzzleNumber: props.result.puzzleNumber, lineup });

const target = computed(() => nextPuzzleAt(props.result.date).getTime());
const now = ref(Date.now());
const msLeft = computed(() => target.value - now.value);
let timer: ReturnType<typeof setInterval> | undefined;
const stopTimer = () => {
    clearInterval(timer);
    timer = undefined;
};
onMounted(() => {
    if (msLeft.value <= 0) return;
    timer = setInterval(() => {
        now.value = Date.now();
        if (msLeft.value <= 0) stopTimer();
    }, 1000);
});
onUnmounted(stopTimer);
</script>

<template>
    <section class="flex flex-col gap-4">
        <!-- Only the score is live: the countdown below ticks every second. -->
        <div class="flex flex-col gap-1" aria-live="polite" data-testid="cap-five-score">
            <p class="text-sm font-semibold uppercase tracking-wide" :class="grade === 'bust' ? 'text-destructive' : 'text-primary-strong'">
                {{ gradeLabel }}
            </p>
            <p class="text-[2.5rem] font-bold leading-none tabular-nums">{{ result.total }} / {{ result.optimal.total }}</p>
            <p class="text-sm text-foreground/80">{{ scoreLine }}</p>
        </div>
        <div class="flex flex-col gap-2">
            <h2 class="text-sm font-semibold">
                {{
                    t(
                        'daily.capFive.result.optimal',
                        { count: result.optimal.count, total: result.optimal.total },
                        result.optimal.count,
                    )
                }}
            </h2>
            <ul class="flex flex-col gap-1" data-testid="cap-five-optimal">
                <li v-for="player in optimalPlayers" :key="player.id" class="flex items-center justify-between gap-2 text-sm">
                    <span class="truncate">{{ player.name }}</span>
                    <RatingChip :rating="player.rating" />
                </li>
            </ul>
        </div>
        <div class="flex flex-col gap-2 sm:flex-row">
            <Button as-child class="w-full sm:w-auto">
                <RouterLink :to="lineupBuilderLink(result.picks)" data-testid="builder-link-picks" @click="onBuilderClick('picks')">
                    {{ t('daily.capFive.result.builderPicks') }}
                </RouterLink>
            </Button>
            <Button v-if="!perfectIsYours" as-child variant="outline" class="w-full sm:w-auto">
                <RouterLink :to="lineupBuilderLink(result.optimal.lineup)" data-testid="builder-link-perfect" @click="onBuilderClick('perfect')">
                    {{ t('daily.capFive.result.builderPerfect') }}
                </RouterLink>
            </Button>
        </div>
        <CapFiveCredit :game-version="result.gameVersion" />
        <i18n-t v-if="msLeft > 0" keypath="daily.nextPuzzleIn" tag="p" class="text-sm text-foreground/80">
            <template #time>
                <span class="font-bold tabular-nums">{{ formatCountdown(msLeft) }}</span>
            </template>
        </i18n-t>
        <Button v-else variant="outline" class="self-start" @click="emit('next')">
            {{ t('daily.playToday') }}
        </Button>
    </section>
</template>
