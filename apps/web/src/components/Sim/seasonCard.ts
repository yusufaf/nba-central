import { toRaw } from 'vue';
import SeasonShareCard from '@/components/Sim/SeasonShareCard.vue';
import { renderCardPng } from '@/composables/renderCardPng';
import { dataUrlToBlob } from '@/composables/useDrawing';
import type { SeasonSummaryData } from '@/sim/summary';

/** The 1200x630 season summary card as a PNG. */
export const renderSeasonCard = async (summary: SeasonSummaryData): Promise<Blob> =>
    dataUrlToBlob(await renderCardPng(SeasonShareCard, { summary: toRaw(summary) }));
