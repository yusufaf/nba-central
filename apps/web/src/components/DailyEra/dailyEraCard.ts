import DailyEraShareCard from '@/components/DailyEra/DailyEraShareCard.vue';
import { renderCardPng } from '@/composables/renderCardPng';
import type { DailyEraShareResult } from '@/utils/dailyEraShare';
import { imageAsDataUrl } from '@/utils/imageAsDataUrl';

export const dataUrlToBlob = (dataUrl: string): Blob => {
    const [header, base64] = dataUrl.split(',', 2);
    const type = /^data:([^;]+)/.exec(header)?.[1] ?? 'application/octet-stream';
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return new Blob([bytes], { type });
};

/** The 1200x630 result card as a PNG. */
export const renderDailyEraCard = async (result: DailyEraShareResult, imageUrl: string): Promise<Blob> => {
    const crop = await imageAsDataUrl(imageUrl, 'Daily Era');
    return dataUrlToBlob(await renderCardPng(DailyEraShareCard, { result, imageUrl: crop }));
};
