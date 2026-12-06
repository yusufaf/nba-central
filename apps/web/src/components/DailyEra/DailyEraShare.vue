<script setup lang="ts">
import { computed } from 'vue';
import { Copy, Download, Share2 } from 'lucide-vue-next';
import { toast } from 'vue-sonner';
import { Button } from '@/components/ui/button';
import { usePreparedCard } from '@/composables/usePreparedCard';
import { track } from '@/lib/analytics';
import type { DailyEraGuess } from '@/utils/dailyEra';
import { dailyEraShareResult, dailyEraShareText, dailyEraShareUrl } from '@/utils/dailyEraShare';

const props = defineProps<{
    puzzleNumber: number;
    guesses: DailyEraGuess[];
    imageUrl: string;
    /** The puzzle's local YYYY-MM-DD. */
    date: string;
    archive: boolean;
    /** Null leaves the streak out. */
    streak: number | null;
}>();

const result = computed(() =>
    dailyEraShareResult({ puzzleNumber: props.puzzleNumber, guesses: props.guesses }, props.streak),
);
const text = computed(() => dailyEraShareText(result.value, dailyEraShareUrl(props.date, props.archive)));
const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

const shared = (method: 'copy' | 'native' | 'download') =>
    track('daily_era_shared', { puzzleNumber: props.puzzleNumber, method, archive: props.archive });

const copy = async () => {
    try {
        await navigator.clipboard.writeText(text.value);
        shared('copy');
        toast.success('Result copied');
    } catch (err) {
        console.error('Copying the Daily Era result failed:', err);
        toast.error("Couldn't copy the result");
    }
};

// Text only: the link in it unfurls, and rendering a file first could
// outlast the tap's user activation on iOS.
const shareNatively = async () => {
    try {
        await navigator.share({ text: text.value });
        shared('native');
    } catch (err) {
        // Dismissing the sheet rejects with an AbortError: nothing to report.
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Sharing the Daily Era result failed:', err);
        toast.error("Couldn't open the share sheet");
    }
};

const { downloading, download: saveCard } = usePreparedCard(
    () =>
        import('@/components/DailyEra/dailyEraCard').then(({ renderDailyEraCard }) =>
            renderDailyEraCard(result.value, props.imageUrl),
        ),
    'Daily Era',
);
const download = () => saveCard(`which-era-${props.puzzleNumber}.png`, () => shared('download'));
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
        <Button
            size="sm"
            variant="outline"
            data-testid="share-download"
            :disabled="downloading"
            @click="download"
        >
            <Download aria-hidden="true" />
            Download image
        </Button>
    </div>
</template>
