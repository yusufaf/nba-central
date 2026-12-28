<template>
    <div
        data-testid="wp-what-if-replay"
        class="rounded-md border bg-primary/5 p-2"
        :class="{ 'min-h-72': replay.status === 'running' }"
    >
        <p class="text-[0.75rem] text-muted-foreground tabular-nums">
            {{ periodLabel(replay.edit.period) }} · {{ replay.edit.clock }} · {{ replay.edit.text }}
        </p>
        <!-- Only the sentence is announced; the table and chart are there to be read at will. -->
        <div role="status">
            <p v-if="replay.status === 'running'" class="text-sm">{{ t('game.whatIf.replay.running', { runs }) }}</p>
            <p v-else-if="replay.status === 'failed'" class="text-sm text-destructive-strong">{{ t('game.whatIf.replay.failed') }}</p>
            <p v-else class="text-sm font-semibold">{{ sentence }}</p>
        </div>
        <template v-if="replay.outcome">
            <table data-testid="replay-table" class="mt-2 w-full max-w-md text-[0.8125rem] tabular-nums">
                <caption class="sr-only">{{ t('game.whatIf.replay.table.caption') }}</caption>
                <thead>
                    <tr class="text-[0.6875rem] text-foreground/60">
                        <td />
                        <th scope="col" class="px-1 text-right font-semibold">{{ teams.away }}</th>
                        <th scope="col" class="px-1 text-right font-semibold">{{ teams.home }}</th>
                        <th scope="col" class="pl-1 text-right font-semibold">{{ t('game.whatIf.replay.table.error') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="row in rows" :key="row.label" :class="{ 'font-semibold': row.edited }">
                        <th scope="row" class="pr-1 text-left" :class="row.edited ? 'font-semibold' : 'font-normal'">{{ row.label }}</th>
                        <td class="px-1 text-right">{{ row.shares.away }}</td>
                        <td class="px-1 text-right">{{ row.shares.home }}</td>
                        <td class="pl-1 text-right">{{ row.error }}</td>
                    </tr>
                </tbody>
            </table>
            <p data-testid="replay-overtime" class="mt-1 text-[0.75rem]">{{ overtime }}</p>
            <WhatIfMargins class="mt-2 max-w-md" :result="replay.outcome.edited" :teams="teams" :colors="colors" />
        </template>
        <p v-if="replay.otherVersion" data-testid="replay-other-version" class="mt-1 text-[0.6875rem] text-muted-foreground">
            {{ t('game.whatIf.replay.otherVersion') }}
        </p>
        <p class="mt-1 text-[0.6875rem] text-muted-foreground">
            {{ replay.spreadKnown ? t('game.whatIf.replay.caveat', { runs }) : t('game.whatIf.replay.caveatNoLine', { runs }) }}
        </p>
        <Button
            v-if="replay.edit.kind === 'shot'"
            size="sm"
            variant="outline"
            class="mt-2 h-auto min-h-9 whitespace-normal"
            data-testid="wp-keep-plays"
            @click="emit('keepPlays')"
        >
            {{ t('game.whatIf.replay.keepPlays') }}
        </Button>
        <slot v-if="replay.status === 'done'" />
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import WhatIfMargins from '@/components/BoxScore/WhatIfMargins.vue';
import { Button } from '@/components/ui/button';
import type { ReplayView } from '@/composables/useWhatIf';
import { formatNumber } from '@/i18n/format';
import type { WhatIfTeams } from '@/utils/whatIf';
import { formatError, formatShare, replaySentence, winShares } from '@/utils/whatIfReplay';
import { REGULATION_PERIODS, periodLabel, type WpTeamColor } from '@/utils/winProbability';
import { REPLAY_RUNS } from '@/whatIf/replay';

const props = defineProps<{
    replay: ReplayView;
    teams: WhatIfTeams;
    colors: { home: WpTeamColor; away: WpTeamColor };
}>();
const emit = defineEmits<{ keepPlays: [] }>();
const { t } = useI18n();

const runs = computed(() => formatNumber(REPLAY_RUNS));
const sentence = computed(() =>
    props.replay.outcome ? replaySentence(props.replay.edit, props.replay.outcome, props.teams) : '',
);
const rows = computed(() => {
    const { outcome } = props.replay;
    if (!outcome) return [];
    return [
        { label: t('game.whatIf.replay.table.real'), result: outcome.real, edited: false },
        { label: t('game.whatIf.replay.table.edited'), result: outcome.edited, edited: true },
    ].map(({ result, ...row }) => ({ ...row, shares: winShares(result), error: formatError(result.standardError) }));
});
const overtime = computed(() => {
    const { outcome, edit } = props.replay;
    if (!outcome) return '';
    const share = formatShare(outcome.edited.overtimes / outcome.edited.runs);
    return edit.period > REGULATION_PERIODS
        ? t('game.whatIf.replay.moreOvertime', { share })
        : t('game.whatIf.replay.overtime', { share });
});
</script>
