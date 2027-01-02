<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import PageShell from '@/layouts/PageShell.vue';
import { Card } from '@/components/ui/card';
import BankShotQuestion from '@/components/BankShot/BankShotQuestion.vue';
import BankShotResult from '@/components/BankShot/BankShotResult.vue';
import { useBankShot } from '@/composables/useBankShot';
import { useAreaMessages } from '@/i18n';
import dailyEn from '@/i18n/locales/en/daily.json';
import { BANK_SHOT_FIRST_DATE } from '@/constants/bankShot';
import { DAILY_GAMES } from '@/constants/constants';
import { BANK_SHOT_QUESTIONS } from '@/utils/bankShot';
import { addDays, toIsoDate } from '@/utils/date';

const { t } = useAreaMessages(dailyEn);
const {
    status,
    date,
    today,
    puzzleNumber,
    questions,
    question,
    current,
    bets,
    left,
    revealed,
    game,
    score,
    stats,
    load,
    canPlace,
    place,
    remove,
    lock,
    next,
} = useBankShot();

const SOURCE = 'Basketball-Reference';
const heading = ref<HTMLHeadingElement | null>(null);
const otherGames = DAILY_GAMES.filter((g) => g.id !== 'bankShot');

// The dev server can open any puzzle (/bank-shot?day=3), to try a batch
// before its dates come round. Dropped from production builds.
const route = useRoute();
const devDay = import.meta.env.DEV ? Number(route.query.day) : 0;
const playToday = () => load(devDay ? addDays(BANK_SHOT_FIRST_DATE, devDay - 1) : toIsoDate(new Date()));
playToday();

const subtitle = computed(() =>
    status.value === 'unavailable'
        ? t('daily.bankShot.tagline')
        : `${t('daily.number', { n: puzzleNumber.value })} · ${t('daily.bankShot.tagline')}`,
);

// The button that was pressed goes away with its question, so focus moves to
// the top of the game instead of being dropped.
const toTop = async () => {
    await nextTick();
    window.scrollTo({ top: 0 });
    heading.value?.focus({ preventScroll: true });
};
const onNext = () => {
    next();
    toTop();
};
const onPlayToday = () => {
    playToday();
    toTop();
};
</script>

<template>
    <PageShell width="narrow">
        <!-- A narrow game column inside the narrow shell, as in DailyEra.vue. -->
        <Card class="mx-auto flex w-full max-w-[40rem] flex-col gap-5 p-4 sm:p-8">
            <header class="flex flex-col gap-1">
                <h1 ref="heading" tabindex="-1" class="text-[2rem] font-bold">{{ t('common.dailyGames.bankShot.name') }}</h1>
                <p class="text-sm text-foreground/60">{{ subtitle }}</p>
            </header>

            <div v-if="status === 'unavailable'" class="flex flex-col gap-3" data-testid="bank-shot-unavailable">
                <p>{{ t('daily.bankShot.unavailable') }}</p>
                <ul class="flex flex-col gap-2">
                    <li v-for="other in otherGames" :key="other.id">
                        <RouterLink
                            :to="other.path"
                            class="rounded-sm text-primary-strong underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >{{ t(other.nameKey) }}</RouterLink>
                    </li>
                </ul>
            </div>

            <template v-else-if="status === 'playing' && question">
                <p class="flex justify-between text-sm font-semibold tabular-nums">
                    <span>{{ t('daily.bankShot.progress', { n: current + 1, total: BANK_SHOT_QUESTIONS }) }}</span>
                    <span data-testid="bank-shot-points">{{ t('daily.bankShot.points', { points: score }) }}</span>
                </p>
                <BankShotQuestion
                    :key="`${date}:${current}`"
                    :question="question"
                    :bets="bets"
                    :left="left"
                    :revealed="revealed"
                    :last="current === BANK_SHOT_QUESTIONS - 1"
                    :can-place="canPlace"
                    @place="place"
                    @remove="remove"
                    @lock="lock"
                    @next="onNext"
                />
                <p class="text-sm text-foreground/60">{{ t('daily.bankShot.rules') }}</p>
            </template>

            <BankShotResult
                v-else-if="status === 'finished'"
                :key="date"
                :questions="questions"
                :game="game"
                :stats="stats"
                :puzzle-number="puzzleNumber"
                :date="date"
                :today="today"
                @next="onPlayToday"
            />
            <p class="text-xs text-muted-foreground">{{ t('daily.bankShot.credit', { source: SOURCE }) }}</p>
        </Card>
    </PageShell>
</template>
