/**
 * A cross-origin image as a data: URL for a share card, or null when it
 * can't be fetched. Fetched here, not by html-to-image: that one caches a
 * failed fetch as an empty image for the rest of the session. `no-store`
 * skips the copy the page's own <img> cached, which was loaded without CORS.
 */
export const imageAsDataUrl = async (url: string, what: string): Promise<string | null> => {
    try {
        const res = await fetch(url, { mode: 'cors', cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        return await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    } catch (err) {
        console.warn(`${what} card: image failed to load`, err);
        return null;
    }
};
