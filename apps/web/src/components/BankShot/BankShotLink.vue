<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { hasBankShot } from '@/utils/bankShot';
import { toIsoDate } from '@/utils/date';

// Worked out once: a page left open past the last puzzle only links to the
// game's own "no puzzle" state.
const available = hasBankShot(toIsoDate(new Date()));
const { t } = useI18n();
</script>

<template>
    <p v-if="available" class="text-sm text-foreground/80" data-testid="bank-shot-link">
        {{ t('common.dailyGames.bankShot.blurb') }}:
        <RouterLink
            to="/bank-shot"
            class="rounded-sm font-semibold text-primary-strong underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >{{ t('common.dailyGames.bankShot.play') }}</RouterLink>
    </p>
</template>
