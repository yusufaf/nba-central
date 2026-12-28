<template>
    <div ref="root" data-testid="wp-what-if-panel" tabindex="-1" class="focus:outline-none">
        <WhatIfResult v-if="whatIf.result" :result="whatIf.result" :teams="whatIf.teams" @play-out="switchMode('playOut')">
            <WhatIfShare
                v-if="card && whatIf.link"
                :key="shareKey"
                class="mt-2"
                :card="card"
                :text="card.sentence"
                :link="whatIf.link"
            />
        </WhatIfResult>
        <WhatIfReplay
            v-else-if="whatIf.replay"
            :replay="whatIf.replay"
            :teams="whatIf.teams"
            :colors="colors"
            @keep-plays="switchMode('keepPlays')"
        >
            <WhatIfShare
                v-if="whatIf.replay.outcome && whatIf.link"
                :key="shareKey"
                class="mt-2"
                :card="null"
                :text="replaySentence(whatIf.replay.edit, whatIf.replay.outcome, whatIf.teams)"
                :link="whatIf.link"
            />
        </WhatIfReplay>
    </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import WhatIfReplay from '@/components/BoxScore/WhatIfReplay.vue';
import WhatIfResult from '@/components/BoxScore/WhatIfResult.vue';
import WhatIfShare from '@/components/BoxScore/WhatIfShare.vue';
import type { WhatIfState } from '@/composables/useWhatIf';
import type { WhatIfCardData } from '@/utils/whatIfCard';
import { replaySentence } from '@/utils/whatIfReplay';
import type { WpTeamColor } from '@/utils/winProbability';

const props = defineProps<{
    whatIf: WhatIfState;
    card: WhatIfCardData | null;
    colors: { home: WpTeamColor; away: WpTeamColor };
}>();
const emit = defineEmits<{ playOut: [playId: string]; keepPlays: [playId: string] }>();
const { locale } = useI18n();

// The share card reads the page language, so the share block is keyed by it too.
const shareKey = computed(() => `${props.whatIf.mode}:${props.whatIf.playId}:${locale.value}`);

// Switching between the flip and its replay removes the button that was
// pressed, so focus moves to the panel instead of falling back to the page.
const root = ref<HTMLElement | null>(null);
let refocus = false;
const switchMode = (event: 'playOut' | 'keepPlays') => {
    const { playId } = props.whatIf;
    if (!playId) return;
    refocus = true;
    if (event === 'playOut') emit('playOut', playId);
    else emit('keepPlays', playId);
};
watch(
    () => props.whatIf.mode,
    () => {
        if (refocus) root.value?.focus({ preventScroll: true });
        refocus = false;
    },
    { flush: 'post' },
);
</script>
