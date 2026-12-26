<script setup lang="ts">
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useI18n } from "vue-i18n";
import { replaySearchDate } from "@/utils/date";

const { t } = useI18n();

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
        :title="t('scores.replays.title')"
        :description="t('scores.replays.body')"
        :confirm-text="t('scores.replays.continue')"
        :cancel-text="t('common.cancel')"
        @confirm="navigateToReplays"
    />
</template>
