<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { CircleCheck } from 'lucide-vue-next';
import PageShell from '@/layouts/PageShell.vue';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAreaMessages } from '@/i18n';
import shellEn from '@/i18n/locales/en/shell.json';

const { t } = useAreaMessages(shellEn);
</script>

<template>
    <PageShell width="narrow">
        <Card class="mx-auto flex max-w-[40rem] flex-col gap-4 p-6 sm:p-8">
            <CircleCheck class="size-8 text-success" aria-hidden="true" />
            <h1 class="text-[1.5rem] font-bold">{{ t('shell.dataDeleted.title') }}</h1>
            <p>{{ t('shell.dataDeleted.body') }}</p>
            <p class="text-[0.8125rem] text-foreground/60">
                {{ t('shell.dataDeleted.signInNote') }}
            </p>
            <Button as-child class="self-start">
                <RouterLink to="/">{{ t('shell.goHome') }}</RouterLink>
            </Button>
        </Card>
    </PageShell>
</template>
