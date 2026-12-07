<script setup lang="ts">
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { replaySearchDate } from "@/utils/date";

/* 2-Way Bound Props */
const showReplayConfirm = defineModel<boolean>("showReplayConfirm");

const navigateToReplays = () => {
    const search = encodeURI(replaySearchDate(new Date()));
    const fullGameReplaysLink = `https://watchreplay.net/?s=${search}`;
    window.open(fullGameReplaysLink, "_blank");
    showReplayConfirm.value = false;
};
</script>

<template>
    <ConfirmDialog
        v-model:open="showReplayConfirm"
        title="External Website"
        description="This will take you to an external website to access full game replays for today's slate of games. View at your own risk 🙂"
        confirm-text="Continue"
        cancel-text="Cancel"
        @confirm="navigateToReplays"
    />
</template>
