<script setup lang="ts">
import { computed } from 'vue';
import { Copy, Download, Share2 } from 'lucide-vue-next';
import { toast } from 'vue-sonner';
import { Button } from '@/components/ui/button';
import { usePreparedCard } from '@/composables/usePreparedCard';
import { track } from '@/lib/analytics';
import { capFiveShareText, capFiveShareUrl } from '@/utils/capFive';
import type { CapFiveResult } from '@/models/api';

const props = defineProps<{
    result: CapFiveResult;
    /** Null leaves the streak out. */
    streak: number | null;
    /** An archive game, whose link names its day. */
    archive: boolean;
}>();

const text = computed(() =>
    capFiveShareText(props.result, props.streak, capFiveShareUrl(props.result.date, props.archive)),
);
const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

const shared = (method: 'copy' | 'native' | 'download') =>
    track('cap_five_shared', { puzzleNumber: props.result.puzzleNumber, method });

const copy = async () => {
    try {
        await navigator.clipboard.writeText(text.value);
        shared('copy');
        toast.success('Result copied');
    } catch (err) {
        console.error('Copying the Cap Five result failed:', err);
        toast.error("Couldn't copy the result");
    }
};

// Text only, as in DailyEraShare: the link unfurls, and rendering a file
// first could outlast the tap's user activation on iOS.
const shareNatively = async () => {
    try {
        await navigator.share({ text: text.value });
        shared('native');
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Sharing the Cap Five result failed:', err);
        toast.error("Couldn't open the share sheet");
    }
};

const { downloading, download: saveCard } = usePreparedCard(
    () =>
        import('@/components/CapFive/capFiveCard').then(({ renderCapFiveCard }) =>
            renderCapFiveCard(props.result, props.streak),
        ),
    'Cap Five',
);
const download = () => saveCard(`cap-five-${props.result.puzzleNumber}.png`, () => shared('download'));
</script>

<template>
    <div class="flex flex-wrap gap-2">
        <Button size="sm" data-testid="share-copy" @click="copy">
            <Copy aria-hidden="true" />
            Copy result
        </Button>
        <Button v-if="canShareNatively" size="sm" variant="outline" data-testid="share-native" @click="shareNatively">
            <Share2 aria-hidden="true" />
            Share…
        </Button>
        <Button size="sm" variant="outline" data-testid="share-download" :disabled="downloading" @click="download">
            <Download aria-hidden="true" />
            Download image
        </Button>
    </div>
</template>
