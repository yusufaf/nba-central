<template>
    <div data-testid="wp-what-if-result" class="rounded-md border bg-primary/5 p-2">
        <!-- Only the result is announced: the share buttons in the slot stay
             out of the live region, so they aren't read out with each flip. -->
        <div role="status">
            <p class="text-sm font-semibold">{{ sentence }}</p>
            <p class="text-[0.75rem] tabular-nums">{{ t('game.whatIf.realScore', { score: finalScore(result.original, teams) }) }}</p>
            <p class="text-[0.75rem] font-semibold tabular-nums">{{ t('game.whatIf.editedScore', { score: finalScore(result.edited, teams) }) }}</p>
            <p class="mt-1 text-[0.6875rem] text-muted-foreground">{{ t('game.whatIf.caveat') }}</p>
        </div>
        <Button size="sm" variant="outline" class="mt-2" data-testid="wp-play-out" @click="emit('playOut')">
            <Play aria-hidden="true" />
            {{ t('game.whatIf.replay.playOut') }}
        </Button>
        <slot />
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Play } from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { finalScore, whatIfSentence, type WhatIfTeams } from '@/utils/whatIf';
import type { RippleResult } from '@/whatIf/ripple';

const props = defineProps<{ result: RippleResult; teams: WhatIfTeams }>();
const emit = defineEmits<{ playOut: [] }>();
const { t } = useI18n();

const sentence = computed(() => whatIfSentence(props.result, props.teams));
</script>
