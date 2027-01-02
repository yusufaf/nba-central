<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Copy, Share2 } from 'lucide-vue-next';
import { toast } from 'vue-sonner';
import { Button } from '@/components/ui/button';
import { BANK_SHOT_CHIPS, BANK_SHOT_PAYOUT } from '@/constants/bankShot';
import { formatFixed } from '@/i18n/format';
import { track } from '@/lib/analytics';
import { appUrl } from '@/utils/appUrl';
import {
    BANK_SHOT_QUESTIONS,
    bankShotShareText,
    bankShotTile,
    hasBankShot,
    optionFact,
    questionText,
    totalPoints,
    type BankShotQuestion,
    type BankShotStats,
    type BankShotTile,
    type StoredBankShotGame,
} from '@/utils/bankShot';
import { formatCountdown, nextPuzzleAt } from '@/utils/dailyEra';
import { addDays } from '@/utils/date';

const props = defineProps<{
    questions: BankShotQuestion[];
    game: StoredBankShotGame;
    stats: BankShotStats;
    puzzleNumber: number;
    date: string;
    today: string;
}>();
const emit = defineEmits<{ next: [] }>();
const { t } = useI18n();

const MAX = BANK_SHOT_QUESTIONS * BANK_SHOT_PAYOUT[BANK_SHOT_CHIPS];
const TILE_CLASS = { full: 'bg-success', part: 'bg-warning', miss: 'bg-destructive' } satisfies Record<BankShotTile, string>;

const withFact = (q: BankShotQuestion, index: number) => {
    const fact = optionFact(q, index);
    return fact ? `${q.options[index]} (${fact})` : q.options[index];
};
const recap = computed(() =>
    props.questions.map((q, i) => ({
        text: questionText(q),
        // Most wins and taller only hold among the choices, so those are shown too.
        answer: withFact(q, q.answer),
        others:
            q.kind === 'wins' || q.kind === 'height'
                ? q.options.flatMap((_, o) => (o === q.answer ? [] : [withFact(q, o)]))
                : [],
        points: props.game.points[i],
        tile: TILE_CLASS[bankShotTile(props.game.points[i])],
    })),
);
const tiles = computed(() => [
    { label: t('daily.stats.played'), value: props.stats.played, testid: 'stat-played' },
    {
        label: t('daily.bankShot.average'),
        value: props.stats.average === null ? '-' : formatFixed(props.stats.average, 1),
        testid: 'stat-average',
    },
    { label: t('daily.stats.streak'), value: props.stats.currentStreak, testid: 'stat-streak' },
    { label: t('daily.stats.best'), value: props.stats.bestStreak, testid: 'stat-best' },
]);

// Only today's game, finished today, has a streak to share.
const shareText = computed(() =>
    bankShotShareText(
        props.puzzleNumber,
        props.game,
        !props.game.late && props.date === props.today ? props.stats.currentStreak : 0,
        appUrl('/bank-shot'),
    ),
);
const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
const shared = (method: 'copy' | 'native') => track('bank_shot_shared', { puzzleNumber: props.puzzleNumber, method });
const copy = async () => {
    try {
        await navigator.clipboard.writeText(shareText.value);
        shared('copy');
        toast.success(t('daily.share.copied'));
    } catch (err) {
        console.error('Copying the Bank Shot result failed:', err);
        toast.error(t('daily.share.copyFailed'));
    }
};
const shareNatively = async () => {
    try {
        await navigator.share({ text: shareText.value });
        shared('native');
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Sharing the Bank Shot result failed:', err);
        toast.error(t('common.share.shareSheetFailed'));
    }
};

const hasNext = computed(() => hasBankShot(addDays(props.date, 1)));
const now = ref(Date.now());
const msLeft = computed(() => nextPuzzleAt(props.date).getTime() - now.value);
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
    timer = setInterval(() => {
        now.value = Date.now();
        if (msLeft.value <= 0) clearInterval(timer);
    }, 1000);
});
onUnmounted(() => clearInterval(timer));
</script>

<template>
    <section class="flex flex-col gap-6">
        <div class="flex flex-col gap-1" aria-live="polite" data-testid="bank-shot-score">
            <h2 class="text-sm font-semibold">{{ t('daily.bankShot.yourScore') }}</h2>
            <p class="text-[2.5rem] font-extrabold leading-none tabular-nums">{{ totalPoints(game) }} / {{ MAX }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
            <Button size="sm" data-testid="share-copy" @click="copy">
                <Copy aria-hidden="true" />
                {{ t('daily.share.copyResult') }}
            </Button>
            <Button v-if="canShareNatively" size="sm" variant="outline" data-testid="share-native" @click="shareNatively">
                <Share2 aria-hidden="true" />
                {{ t('common.share.share') }}
            </Button>
        </div>
        <ol class="flex flex-col gap-3" :aria-label="t('daily.bankShot.answers')">
            <li v-for="row in recap" :key="row.text" class="flex items-start gap-3" data-testid="bank-shot-recap">
                <span class="mt-1 size-4 shrink-0 rounded-sm" :class="row.tile" aria-hidden="true" />
                <span class="flex min-w-0 flex-1 flex-col">
                    <span class="text-sm text-foreground/80">{{ row.text }}</span>
                    <span class="font-semibold">{{ row.answer }}</span>
                    <span v-for="other in row.others" :key="other" class="text-sm text-foreground/60">{{ other }}</span>
                </span>
                <span class="shrink-0 font-bold tabular-nums">{{ t('daily.bankShot.plus', { points: row.points }) }}</span>
            </li>
        </ol>
        <div class="flex flex-col gap-4">
            <h2 class="text-[1.125rem] font-semibold">{{ t('daily.stats.title') }}</h2>
            <dl class="grid grid-cols-4 gap-2 text-center">
                <div v-for="tile in tiles" :key="tile.testid" class="flex flex-col-reverse">
                    <dt class="text-xs text-muted-foreground">{{ tile.label }}</dt>
                    <dd class="text-[1.5rem] font-bold tabular-nums" :data-testid="tile.testid">{{ tile.value }}</dd>
                </div>
            </dl>
            <p v-if="game.late" class="text-sm text-foreground/80">{{ t('daily.bankShot.late') }}</p>
        </div>
        <i18n-t v-if="hasNext && msLeft > 0" keypath="daily.nextPuzzleIn" tag="p" class="text-sm text-foreground/80">
            <template #time>
                <span class="font-bold tabular-nums">{{ formatCountdown(msLeft) }}</span>
            </template>
        </i18n-t>
        <Button v-else-if="hasNext" variant="outline" class="self-start" data-testid="play-today" @click="emit('next')">
            {{ t('daily.playToday') }}
        </Button>
    </section>
</template>
