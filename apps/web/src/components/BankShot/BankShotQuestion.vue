<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Minus, Plus } from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { BANK_SHOT_CHIPS, BANK_SHOT_PAYOUT } from '@/constants/bankShot';
import { canLock, optionFact, questionText, type BankShotQuestion, type Bets } from '@/utils/bankShot';

const props = defineProps<{
    question: BankShotQuestion;
    bets: Bets;
    left: number;
    /** Locked in: shows the answer instead of the chip controls. */
    revealed: boolean;
    last: boolean;
    canPlace: (index: number) => boolean;
}>();
defineEmits<{ place: [index: number, chips?: number]; remove: [index: number]; lock: []; next: [] }>();
const { t } = useI18n();

const text = computed(() => questionText(props.question));
// With two answers every chip has to go on one, so a tap moves all ten.
const allIn = computed(() => props.question.options.length === 2);
const won = computed(() => BANK_SHOT_PAYOUT[props.bets[props.question.answer] ?? 0]);
const isAnswer = (index: number) => props.revealed && index === props.question.answer;
const pickable = (index: number) => !props.revealed && (allIn.value || props.canPlace(index));
const note = computed(() => {
    if (allIn.value) return t('daily.bankShot.allIn');
    return props.left > 0 ? t('daily.bankShot.left', { left: props.left }) : t('daily.bankShot.ready');
});
// A label replaces the button's text, so it has to carry the revealed fact too.
const label = (option: string, i: number) =>
    [
        t('daily.bankShot.optionLabel', { option, chips: props.bets[i], total: BANK_SHOT_CHIPS }),
        props.revealed && optionFact(props.question, i),
    ]
        .filter(Boolean)
        .join(', ');

// Rest here and Lock in go away once pressed, which drops keyboard focus:
// hand it to the button that comes next.
const bar = ref<HTMLElement | null>(null);
watch(
    () => [props.left, props.revealed],
    () => {
        if (document.activeElement === document.body) bar.value?.querySelector('button')?.focus({ preventScroll: true });
    },
    { flush: 'post' },
);
</script>

<template>
    <section class="flex flex-col gap-4" aria-labelledby="bank-shot-question">
        <h2 id="bank-shot-question" class="text-[1.125rem] font-semibold" data-testid="bank-shot-question">{{ text }}</h2>
        <!-- The scroll margin keeps a focused button clear of the bar below. -->
        <ul class="flex flex-col gap-2 [&_button]:scroll-mb-28">
            <li
                v-for="(option, i) in question.options"
                :key="option"
                data-testid="bank-shot-option"
                class="flex flex-col rounded-md border px-2 py-1"
                :class="
                    isAnswer(i)
                        ? 'border-success bg-success/10'
                        : bets[i]
                          ? 'border-primary-strong'
                          : 'border-border'
                "
            >
                <div class="flex items-center gap-2">
                    <!-- The name is the main tap target: one chip a tap. -->
                    <button
                        type="button"
                        class="flex min-h-[2.75rem] min-w-0 flex-1 items-center gap-2 rounded-sm px-2 text-left font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        :class="pickable(i) ? 'cursor-pointer' : 'cursor-default'"
                        :aria-disabled="!pickable(i)"
                        :aria-label="label(option, i)"
                        :data-testid="`bank-shot-place-${i}`"
                        @click="pickable(i) && $emit('place', i)"
                    >
                        <Check v-if="isAnswer(i)" class="size-4 shrink-0 text-success" aria-hidden="true" />
                        <span class="min-w-0 break-words">{{ option }}</span>
                        <span v-if="revealed && optionFact(question, i)" class="ml-auto shrink-0 text-sm font-normal tabular-nums text-foreground/80">
                            {{ optionFact(question, i) }}
                        </span>
                    </button>
                    <template v-if="!revealed && !allIn">
                        <Button
                            size="icon"
                            variant="outline"
                            :disabled="!bets[i]"
                            :aria-label="t('daily.bankShot.remove', { option })"
                            :data-testid="`bank-shot-remove-${i}`"
                            @click="$emit('remove', i)"
                        >
                            <Minus aria-hidden="true" />
                        </Button>
                        <Button
                            size="icon"
                            variant="outline"
                            :disabled="!canPlace(i)"
                            :aria-label="t('daily.bankShot.add', { option })"
                            @click="$emit('place', i)"
                        >
                            <Plus aria-hidden="true" />
                        </Button>
                    </template>
                </div>
                <!-- A fixed height, so placing a chip never moves the next answer
                     out from under a finger. -->
                <div class="flex min-h-[2rem] items-center gap-2 px-2">
                    <span class="flex flex-wrap gap-1" aria-hidden="true">
                        <span
                            v-for="chip in bets[i]"
                            :key="chip"
                            class="size-3 rounded-full"
                            :class="revealed && !isAnswer(i) ? 'bg-muted-foreground/40' : 'bg-primary'"
                        />
                    </span>
                    <span v-if="bets[i] && !revealed" class="text-sm tabular-nums text-foreground/80">
                        {{ t('daily.bankShot.pays', { points: BANK_SHOT_PAYOUT[bets[i]] }) }}
                    </span>
                    <Button
                        v-if="!revealed && !allIn && left > 1 && canPlace(i)"
                        size="sm"
                        variant="ghost"
                        class="ml-auto"
                        :aria-label="t('daily.bankShot.restLabel', { option })"
                        :data-testid="`bank-shot-rest-${i}`"
                        @click="$emit('place', i, left)"
                    >
                        {{ t('daily.bankShot.rest') }}
                    </Button>
                </div>
            </li>
        </ul>
        <!-- Stays on screen while the answers scroll, so locking in never takes a scroll. -->
        <div ref="bar" class="sticky bottom-0 flex flex-col gap-2 bg-card py-3">
            <!-- One live line for both states, so a screen reader hears each change. -->
            <p class="text-sm" :class="revealed ? 'font-semibold' : 'text-foreground/80'" aria-live="polite" data-testid="bank-shot-note">
                {{ revealed ? t('daily.bankShot.reveal', { answer: question.options[question.answer], points: won }) : note }}
            </p>
            <Button v-if="revealed" class="w-full" data-testid="bank-shot-next" @click="$emit('next')">
                {{ last ? t('daily.bankShot.seeScore') : t('daily.bankShot.next') }}
            </Button>
            <Button v-else class="w-full" :disabled="!canLock(bets)" data-testid="bank-shot-lock" @click="$emit('lock')">
                {{ t('daily.bankShot.lockIn') }}
            </Button>
        </div>
    </section>
</template>
