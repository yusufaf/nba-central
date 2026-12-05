<script setup lang="ts">
import { Download } from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { usePreparedCard } from '@/composables/usePreparedCard';
import { track } from '@/lib/analytics';
import type { SeasonSummaryData } from '@/sim/summary';
import { slugFilename } from '@/utils/downloadFile';

const props = defineProps<{ summary: SeasonSummaryData }>();

// The view keys this component by the summary, so the card never goes stale.
const { downloading, download: saveCard } = usePreparedCard(
    () =>
        import('@/components/Sim/seasonCard').then(({ renderSeasonCard }) => renderSeasonCard(props.summary)),
    'season',
);
const download = () =>
    saveCard(slugFilename(`${props.summary.name} ${props.summary.label}`, 'png'), () =>
        track('sim_season_shared', { method: 'download' }),
    );
</script>

<template>
    <Button size="sm" variant="outline" data-testid="share-download" :disabled="downloading" @click="download">
        <Download class="h-4 w-4 mr-2" aria-hidden="true" />
        Download image
    </Button>
</template>
