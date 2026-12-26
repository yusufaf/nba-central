<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Badge } from '@/components/ui/badge';
import { DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu';
import { useLanguageControl } from '@/composables/useLanguageControl';

const { t } = useI18n();
const { language, languages, setLanguage } = useLanguageControl();
</script>

<template>
    <DropdownMenuLabel>{{ t('common.language.label') }}</DropdownMenuLabel>
    <DropdownMenuRadioGroup :model-value="language" @update:model-value="setLanguage">
        <!-- Each name is in its own language, so it carries that lang; the
             Beta chip is UI text, in the UI's. -->
        <DropdownMenuRadioItem v-for="option in languages" :key="option.code" :value="option.code" :lang="option.code">
            {{ option.nativeName }}
            <Badge v-if="option.status === 'beta'" variant="outline" class="ml-auto" :lang="language">
                {{ t('common.language.beta') }}
            </Badge>
        </DropdownMenuRadioItem>
    </DropdownMenuRadioGroup>
</template>
