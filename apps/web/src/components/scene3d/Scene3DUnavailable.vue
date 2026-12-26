<script setup lang="ts">
import { computed } from 'vue';
import { Box } from 'lucide-vue-next';
import scene3dEn from '@/i18n/locales/en/scene3d.json';
import { useAreaMessages } from '@/i18n';

const props = defineProps<{ reason: 'load' | 'no-webgl' | 'context-lost' }>();

const { t } = useAreaMessages(scene3dEn);

const message = computed(() => {
    switch (props.reason) {
        case 'no-webgl':
            return t('scene3d.unavailable.noWebgl');
        case 'load':
            return t('scene3d.unavailable.load');
        case 'context-lost':
            return t('scene3d.unavailable.contextLost');
        default: {
            const unknown: never = props.reason;
            return unknown;
        }
    }
});
</script>

<template>
    <p class="flex items-center gap-3 rounded-lg border border-border bg-card p-4 text-sm text-foreground/80" role="status">
        <Box class="size-5 shrink-0 text-foreground/50" aria-hidden="true" />
        {{ message }}
    </p>
</template>
