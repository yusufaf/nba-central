<template>
    <div>
        <h4 class="text-[0.6875rem] font-bold uppercase tracking-[0.06em] text-foreground/60">{{ t('game.whatIf.flips') }}</h4>
        <p v-if="!hideHint" class="mb-1 text-[0.6875rem] text-muted-foreground">{{ t('game.whatIf.pick') }}</p>
        <ol class="space-y-0.5">
            <li v-for="(flip, i) in flips" :key="flip.playId">
                <button
                    type="button"
                    data-testid="wp-flip-suggestion"
                    class="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left hover:bg-muted/60"
                    :class="{ 'bg-primary/10': flip.playId === activePlayId }"
                    :aria-pressed="flip.playId === activePlayId"
                    @click="emit('flip', flip.playId)"
                >
                    <span
                        class="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[0.625rem] font-bold"
                        :style="chipStyle(flip)"
                    >{{ i + 1 }}</span>
                    <span class="min-w-0 flex-1">
                        <span class="line-clamp-2 text-[0.8125rem] leading-snug">{{ flip.text }}</span>
                        <span class="block text-[0.6875rem] text-foreground/60 tabular-nums">
                            {{ periodLabel(flip.period) }} · {{ flip.clock }} · {{ flip.made ? t('game.whatIf.flipToMiss') : t('game.whatIf.flipToMake') }}
                        </span>
                    </span>
                    <span
                        class="mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold tabular-nums"
                        :style="chipStyle(flip)"
                    >
                        <span class="sr-only">{{ teams[flip.side] }} {{ t('game.whatIf.flipFor') }}</span>
                        {{ formatDelta(flip.swing) }}
                    </span>
                </button>
            </li>
        </ol>
        <p class="mt-1 text-[0.6875rem] text-muted-foreground">{{ t('game.whatIf.replay.hint') }}</p>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { FlipRow } from '@/composables/useWhatIf';
import { formatDelta, periodLabel, type WpTeamColor } from '@/utils/winProbability';

const { t } = useI18n();

const props = defineProps<{
    flips: FlipRow[];
    colors: { home: WpTeamColor; away: WpTeamColor };
    teams: { home: string; away: string };
    activePlayId: string | null;
    // when the surrounding sheet already says how to pick
    hideHint?: boolean;
}>();

const emit = defineEmits<{ flip: [playId: string] }>();

const chipStyle = (flip: FlipRow) => {
    const color = props.colors[flip.side];
    return { background: color.fill, color: color.ink };
};
</script>
