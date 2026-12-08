<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { SearchX } from 'lucide-vue-next';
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
            <SearchX class="size-8 text-foreground/60" aria-hidden="true" />
            <h1 class="text-[1.5rem] font-bold">{{ t('shell.notFound.title') }}</h1>
            <p>{{ t('shell.notFound.body') }}</p>
            <Button as-child class="self-start">
                <RouterLink to="/">{{ t('shell.goHome') }}</RouterLink>
            </Button>
        </Card>
    </PageShell>
</template>
