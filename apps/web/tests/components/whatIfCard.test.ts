import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('@/composables/renderCardPng', () => ({
    renderCardPng: vi.fn(async () => 'data:image/png;base64,QUJD'),
}));

import { renderCardPng } from '@/composables/renderCardPng';
import WhatIfShareCard from '@/components/BoxScore/WhatIfShareCard.vue';
import { renderWhatIfCard } from '@/components/BoxScore/whatIfCard';
import type { WhatIfCardData } from '@/utils/whatIfCard';

// Each test uses its own logo URLs: the module remembers the ones it fetched.
let n = 0;
const card = (): WhatIfCardData => {
    n += 1;
    return {
        home: { abbr: 'IND', name: 'Indiana Pacers', logo: `https://cdn.example/ind-${n}.png` },
        away: { abbr: 'NY', name: 'New York Knicks', logo: `https://cdn.example/ny-${n}.png` },
        date: 'Friday, November 13, 2026',
        sentence: 'If that 3 goes in, NY win by 1.',
        realScore: 'NY 104 – 106 IND',
        editedScore: 'NY 107 – 106 IND',
        chart: { width: 1040, height: 160, inset: 8, real: 'M0 0', edited: 'M0 0', midY: 80, marker: null },
    };
};
const okImage = () =>
    vi.fn(async () => new Response('img', { status: 200, headers: { 'Content-Type': 'image/png' } }));
const renderedCard = () => vi.mocked(renderCardPng).mock.lastCall![1] as { card: WhatIfCardData };

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('renderWhatIfCard', () => {
    it('renders the card as a PNG with both logos inlined', async () => {
        vi.stubGlobal('fetch', okImage());
        const data = card();
        const blob = await renderWhatIfCard(data);
        expect(blob.type).toBe('image/png');
        expect(vi.mocked(renderCardPng).mock.lastCall![0]).toBe(WhatIfShareCard);
        const { card: rendered } = renderedCard();
        expect(rendered.home.logo).toMatch(/^data:image\/png;base64,/);
        expect(rendered.away.logo).toMatch(/^data:image\/png;base64,/);
        expect(rendered.sentence).toBe(data.sentence);
    });

    it('renders without a logo that cannot be fetched', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 500 })));
        await renderWhatIfCard(card());
        expect(renderedCard().card.home.logo).toBeNull();
        vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
        await renderWhatIfCard(card());
        expect(renderedCard().card.away.logo).toBeNull();
    });

    it('fetches each logo once, and retries one that failed', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const data = card();
        const fetch = okImage();
        vi.stubGlobal('fetch', fetch);
        await renderWhatIfCard(data);
        await renderWhatIfCard(data);
        expect(fetch).toHaveBeenCalledTimes(2);

        const other = card();
        vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 500 })));
        await renderWhatIfCard(other);
        const retry = okImage();
        vi.stubGlobal('fetch', retry);
        await renderWhatIfCard(other);
        expect(retry).toHaveBeenCalledTimes(2);
        expect(renderedCard().card.home.logo).toMatch(/^data:/);
    });
});
