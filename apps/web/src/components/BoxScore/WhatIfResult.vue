<template>
    <div data-testid="wp-what-if-result" role="status" class="rounded-md border bg-primary/5 p-2">
        <p class="text-sm font-semibold">{{ sentence }}</p>
        <p class="text-[0.75rem] tabular-nums">{{ t('game.whatIf.realScore', { score: finalScore(result.original, teams) }) }}</p>
        <p class="text-[0.75rem] font-semibold tabular-nums">{{ t('game.whatIf.editedScore', { score: finalScore(result.edited, teams) }) }}</p>
        <p class="mt-1 text-[0.6875rem] text-muted-foreground">{{ t('game.whatIf.caveat') }}</p>
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { finalScore, whatIfSentence, type WhatIfTeams } from '@/utils/whatIf';
import type { RippleResult } from '@/whatIf/ripple';

const props = defineProps<{ result: RippleResult; teams: WhatIfTeams }>();
const { t } = useI18n();

const sentence = computed(() => whatIfSentence(props.result, props.teams));
</script>
