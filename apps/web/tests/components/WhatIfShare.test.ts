import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('@/utils/downloadFile', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/utils/downloadFile')>()),
    downloadBlobAsFile: vi.fn(),
}));
vi.mock('@/components/BoxScore/whatIfCard', () => ({
    renderWhatIfCard: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
}));

import { toast } from 'vue-sonner';
import { track } from '@/lib/analytics';
import { downloadBlobAsFile } from '@/utils/downloadFile';
import { renderWhatIfCard } from '@/components/BoxScore/whatIfCard';
import WhatIfShare from '@/components/BoxScore/WhatIfShare.vue';
import type { WhatIfCardData } from '@/utils/whatIfCard';

const LINK = 'https://nba.yusufaf.dev/game/401909296?whatif=401909296718';
const SENTENCE = 'If that 3 goes in, NY win by 1.';
const card: WhatIfCardData = {
    home: { abbr: 'IND', name: 'Indiana Pacers', logo: null },
    away: { abbr: 'NY', name: 'New York Knicks', logo: null },
    date: 'Friday, November 13, 2026',
    sentence: SENTENCE,
    realScore: 'NY 104 – 106 IND',
    editedScore: 'NY 107 – 106 IND',
    chart: { width: 1040, height: 160, inset: 8, real: 'M0 0', edited: 'M0 0', midY: 80, marker: null },
};
const props = { card, text: SENTENCE, link: LINK };

const writeText = vi.fn();
const render = vi.mocked(renderWhatIfCard);
const rendered = () => vi.waitFor(() => expect(render).toHaveBeenCalled()).then(flushPromises);

beforeEach(() => {
    vi.clearAllMocks();
    writeText.mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    vi.stubGlobal('requestIdleCallback', (cb: () => void) => {
        cb();
        return 1;
    });
    vi.stubGlobal('cancelIdleCallback', vi.fn());
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'canShare');
});

describe('WhatIfShare', () => {
    it('copies the link to the edit', async () => {
        const w = mount(WhatIfShare, { props });
        await w.get('[data-testid="what-if-copy-link"]').trigger('click');
        await flushPromises();
        expect(writeText).toHaveBeenCalledWith(LINK);
        expect(toast.success).toHaveBeenCalledWith('Link copied');
        expect(track).toHaveBeenCalledWith('what_if_shared', { method: 'copy' });
    });

    it('says so when the clipboard refuses, and counts no share', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        writeText.mockRejectedValueOnce(new Error('denied'));
        const w = mount(WhatIfShare, { props });
        await w.get('[data-testid="what-if-copy-link"]').trigger('click');
        await flushPromises();
        expect(toast.error).toHaveBeenCalledWith("Couldn't copy — copy it from your browser's address bar");
        expect(track).not.toHaveBeenCalled();
    });

    it('offers the share sheet only where there is one', () => {
        expect(mount(WhatIfShare, { props }).find('[data-testid="what-if-share"]').exists()).toBe(false);
        Object.assign(navigator, { share: vi.fn() });
        expect(mount(WhatIfShare, { props }).find('[data-testid="what-if-share"]').exists()).toBe(true);
    });

    it('shares the sentence and link where files cannot be shared', async () => {
        const share = vi.fn().mockResolvedValue(undefined);
        Object.assign(navigator, { share });
        const w = mount(WhatIfShare, { props });
        await rendered();
        await w.get('[data-testid="what-if-share"]').trigger('click');
        await flushPromises();
        expect(share).toHaveBeenCalledWith({ text: SENTENCE, url: LINK });
        expect(track).toHaveBeenCalledWith('what_if_shared', { method: 'native' });
    });

    it('attaches the card once it is rendered and files can be shared', async () => {
        const share = vi.fn().mockResolvedValue(undefined);
        const canShare = vi.fn(() => true);
        Object.assign(navigator, { share, canShare });
        const w = mount(WhatIfShare, { props });
        await rendered();
        await w.get('[data-testid="what-if-share"]').trigger('click');
        await flushPromises();
        const data = share.mock.calls[0][0] as ShareData;
        expect(data.text).toBe(SENTENCE);
        expect(data.url).toBe(LINK);
        expect(data.files).toHaveLength(1);
        expect(data.files![0].name).toBe('what-if-ny-at-ind.png');
        expect(data.files![0].type).toBe('image/png');
    });

    it('shares without the card while it is still rendering', async () => {
        vi.stubGlobal('requestIdleCallback', () => 1);
        const share = vi.fn().mockResolvedValue(undefined);
        Object.assign(navigator, { share, canShare: vi.fn(() => true) });
        const w = mount(WhatIfShare, { props });
        await w.get('[data-testid="what-if-share"]').trigger('click');
        await flushPromises();
        expect(share).toHaveBeenCalledWith({ text: SENTENCE, url: LINK });
    });

    it('says nothing about a dismissed share sheet, and counts no share', async () => {
        Object.assign(navigator, { share: vi.fn().mockRejectedValue(new DOMException('dismissed', 'AbortError')) });
        const w = mount(WhatIfShare, { props });
        await w.get('[data-testid="what-if-share"]').trigger('click');
        await flushPromises();
        expect(toast.error).not.toHaveBeenCalled();
        expect(track).not.toHaveBeenCalled();
    });

    it('reports a share sheet that failed to open', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        Object.assign(navigator, { share: vi.fn().mockRejectedValue(new DOMException('no gesture', 'NotAllowedError')) });
        const w = mount(WhatIfShare, { props });
        await w.get('[data-testid="what-if-share"]').trigger('click');
        await flushPromises();
        expect(toast.error).toHaveBeenCalledWith("Couldn't open the share sheet");
        expect(track).not.toHaveBeenCalled();
    });

    it('saves the card rendered ahead of time', async () => {
        const w = mount(WhatIfShare, { props });
        await rendered();
        expect(render).toHaveBeenCalledWith(card);
        (w.get('[data-testid="what-if-download"]').element as HTMLButtonElement).click();
        expect(downloadBlobAsFile).toHaveBeenCalledWith(expect.any(Blob), 'what-if-ny-at-ind.png');
        expect(track).toHaveBeenCalledWith('what_if_shared', { method: 'download' });
    });

    it('shares only the link and text without a card', async () => {
        const share = vi.fn().mockResolvedValue(undefined);
        Object.assign(navigator, { share, canShare: vi.fn(() => true) });
        const w = mount(WhatIfShare, { props: { ...props, card: null } });
        await flushPromises();
        expect(render).not.toHaveBeenCalled();
        expect(w.find('[data-testid="what-if-download"]').exists()).toBe(false);
        await w.get('[data-testid="what-if-share"]').trigger('click');
        await flushPromises();
        expect(share).toHaveBeenCalledWith({ text: SENTENCE, url: LINK });
    });
});
