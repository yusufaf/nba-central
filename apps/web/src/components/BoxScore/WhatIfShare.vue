<script setup lang="ts">
import { computed } from 'vue';
import { Copy, Download, Share2 } from 'lucide-vue-next';
import { toast } from 'vue-sonner';
import { useI18n } from 'vue-i18n';
import { Button } from '@/components/ui/button';
import { usePreparedCard } from '@/composables/usePreparedCard';
import { track } from '@/lib/analytics';
import { slugFilename } from '@/utils/downloadFile';
import type { WhatIfCardData } from '@/utils/whatIfCard';

// Without a card only the link and text are shared. The parent keys this by edit, so card never changes in place.
const props = defineProps<{ card: WhatIfCardData | null; text: string; link: string }>();
const { t } = useI18n();

const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
const filename = computed(() =>
    props.card ? slugFilename(`what-if ${props.card.away.abbr} at ${props.card.home.abbr}`, 'png') : '',
);

const shared = (method: 'copy' | 'native' | 'download') => track('what_if_shared', { method });

const copy = async () => {
    try {
        await navigator.clipboard.writeText(props.link);
        shared('copy');
        toast.success(t('common.share.linkCopied'));
    } catch (err) {
        console.error('Copying the what-if link failed:', err);
        toast.error(t('common.share.copyFailed'));
    }
};

const { card } = props;
const prepared = card
    ? usePreparedCard(
          () => import('@/components/BoxScore/whatIfCard').then(({ renderWhatIfCard }) => renderWhatIfCard(card)),
          'what-if',
      )
    : null;
const downloading = computed(() => prepared?.downloading.value ?? false);

// The card goes along only once it's rendered: rendering on the tap could
// outlast its user activation on iOS. Without it, the link unfurls.
const shareData = (): ShareData => {
    const base = { text: props.text, url: props.link };
    const image = prepared?.card.value;
    if (!image) return base;
    const files = [new File([image], filename.value, { type: 'image/png' })];
    return navigator.canShare?.({ files }) ? { ...base, files } : base;
};

const shareNatively = async () => {
    try {
        await navigator.share(shareData());
        shared('native');
    } catch (err) {
        // Dismissing the sheet rejects with an AbortError: nothing to report.
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Sharing the what-if failed:', err);
        toast.error(t('common.share.shareSheetFailed'));
    }
};

const download = () => prepared?.download(filename.value, () => shared('download'));
</script>

<template>
    <div class="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" data-testid="what-if-copy-link" @click="copy">
            <Copy aria-hidden="true" />
            {{ t('common.share.copyLink') }}
        </Button>
        <Button v-if="canShareNatively" size="sm" variant="outline" data-testid="what-if-share" @click="shareNatively">
            <Share2 aria-hidden="true" />
            {{ t('common.share.share') }}
        </Button>
        <Button
            v-if="card"
            size="sm"
            variant="outline"
            data-testid="what-if-download"
            :disabled="downloading"
            @click="download"
        >
            <Download aria-hidden="true" />
            {{ t('common.share.downloadCard') }}
        </Button>
    </div>
</template>
