import { describe, it, expect, vi, afterEach } from 'vitest';
import { imageAsDataUrl } from '@/utils/imageAsDataUrl';

const IMAGE_URL = 'https://cdn.example/daily-era/abc.webp';

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('imageAsDataUrl', () => {
    it('fetches the image with CORS, bypassing the cache, as a data URL', async () => {
        const fetch = vi.fn(async () => new Response('img', { status: 200, headers: { 'Content-Type': 'image/jpeg' } }));
        vi.stubGlobal('fetch', fetch);
        await expect(imageAsDataUrl(IMAGE_URL, 'Test')).resolves.toMatch(/^data:image\/jpeg;base64,/);
        expect(fetch).toHaveBeenCalledWith(IMAGE_URL, { mode: 'cors', cache: 'no-store' });
    });

    it('gives null for a failed response or a network error, naming the card', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
        await expect(imageAsDataUrl(IMAGE_URL, 'Test')).resolves.toBeNull();
        vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
        await expect(imageAsDataUrl(IMAGE_URL, 'Test')).resolves.toBeNull();
        expect(warn).toHaveBeenCalledWith('Test card: image failed to load', expect.any(Error));
    });
});
