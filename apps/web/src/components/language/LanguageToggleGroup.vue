<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Badge } from '@/components/ui/badge';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useLanguageControl } from '@/composables/useLanguageControl';

const { t } = useI18n();
const { language, languages, setLanguage } = useLanguageControl();
</script>

<template>
    <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        class="flex-wrap justify-start"
        :aria-label="t('common.language.label')"
        :model-value="language"
        @update:model-value="setLanguage"
    >
        <ToggleGroupItem v-for="option in languages" :key="option.code" :value="option.code" :lang="option.code">
            {{ option.nativeName }}
            <Badge v-if="option.status === 'beta'" variant="outline" :lang="language">
                {{ t('common.language.beta') }}
            </Badge>
        </ToggleGroupItem>
    </ToggleGroup>
</template>
