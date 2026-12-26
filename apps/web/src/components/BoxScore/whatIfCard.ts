import { toRaw } from 'vue';
import WhatIfShareCard from '@/components/BoxScore/WhatIfShareCard.vue';
import { renderCardPng } from '@/composables/renderCardPng';
import { dataUrlToBlob } from '@/composables/useDrawing';
import { imageAsDataUrl } from '@/utils/imageAsDataUrl';
import type { WhatIfCardData, WhatIfCardTeam } from '@/utils/whatIfCard';

// Successes only, so a logo that failed is tried again on the next render.
// Each flip, and each time the narrow-screen sheet opens, renders afresh.
const logos = new Map<string, string>();

const logoDataUrl = async (url: string | null): Promise<string | null> => {
    if (!url) return null;
    const known = logos.get(url);
    if (known) return known;
    const data = await imageAsDataUrl(url, 'What-if');
    if (data) logos.set(url, data);
    return data;
};

const withLogo = async (team: WhatIfCardTeam): Promise<WhatIfCardTeam> => ({
    ...team,
    logo: await logoDataUrl(team.logo),
});

/** The 1200x630 what-if result card as a PNG. */
export const renderWhatIfCard = async (card: WhatIfCardData): Promise<Blob> => {
    const plain = toRaw(card);
    const [home, away] = await Promise.all([withLogo(plain.home), withLogo(plain.away)]);
    return dataUrlToBlob(await renderCardPng(WhatIfShareCard, { card: { ...plain, home, away } }));
};
