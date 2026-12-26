<script setup lang="ts">
const SOURCE = 'Basketball Jersey Database';
</script>

<template>
    <i18n-t keypath="daily.era.credit" tag="p" class="text-xs text-muted-foreground">
        <template #source>
            <a
                href="https://www.bballjerseys.com"
                target="_blank"
                rel="noopener noreferrer"
                class="text-primary-strong underline underline-offset-2"
            >{{ SOURCE }}</a>
        </template>
    </i18n-t>
</template>
