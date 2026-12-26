import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { toast } from 'vue-sonner';
import { i18n } from '@/i18n';
import { downloadBlobAsFile } from '@/utils/downloadFile';

/**
 * A share card rendered ahead of time, in idle time after mount, so a
 * Download tap saves it straight away: iOS Safari may refuse a download that
 * starts after an await. `render` should load the card module on demand,
 * which keeps html-to-image out of the page's first load. Callers key their
 * component by whatever the card shows, so the card never goes stale.
 *
 * Must be called in setup: it schedules the render on mount and cancels it
 * on unmount.
 */
export const usePreparedCard = (render: () => Promise<Blob>, what: string) => {
    const card = shallowRef<Blob | null>(null);
    let pending: Promise<Blob> | null = null;
    const prepare = () =>
        (pending ??= render().then(
            (blob) => (card.value = blob),
            (err: unknown) => {
                // Forget the failure, so the next tap tries again.
                pending = null;
                throw err;
            },
        ));

    let scheduled: { kind: 'idle' | 'timeout'; id: number } | null = null;
    onMounted(() => {
        const run = () => {
            scheduled = null;
            prepare().catch((err: unknown) => console.warn(`${what} card pre-render failed:`, err));
        };
        scheduled =
            typeof window.requestIdleCallback === 'function'
                ? { kind: 'idle', id: window.requestIdleCallback(run) }
                : { kind: 'timeout', id: window.setTimeout(run, 200) };
    });
    onBeforeUnmount(() => {
        if (scheduled?.kind === 'idle') window.cancelIdleCallback(scheduled.id);
        else if (scheduled) window.clearTimeout(scheduled.id);
    });

    const downloading = ref(false);
    const download = async (filename: string, onSaved: () => void) => {
        if (card.value) {
            downloadBlobAsFile(card.value, filename);
            onSaved();
            return;
        }
        downloading.value = true;
        try {
            downloadBlobAsFile(await prepare(), filename);
            onSaved();
        } catch (err) {
            console.error(`Making the ${what} card failed:`, err);
            toast.error(i18n.global.t('common.share.imageFailed'));
        } finally {
            downloading.value = false;
        }
    };

    return { card, downloading, download };
};
