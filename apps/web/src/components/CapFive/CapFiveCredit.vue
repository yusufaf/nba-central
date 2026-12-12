<script setup lang="ts">
defineProps<{ gameVersion: string }>();

const SITE = '2kratings.com';
</script>

<template>
    <i18n-t keypath="daily.capFive.credit" tag="p" class="text-xs text-muted-foreground">
        <template #version>{{ gameVersion }}</template>
        <template #site>
            <a
                href="https://www.2kratings.com"
                target="_blank"
                rel="noopener noreferrer"
                class="text-primary-strong underline underline-offset-2"
            >{{ SITE }}</a>
        </template>
    </i18n-t>
</template>
