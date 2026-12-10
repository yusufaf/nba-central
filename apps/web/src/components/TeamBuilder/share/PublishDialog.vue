<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { CardStyle } from '@/models/api';

const props = defineProps<{
    // The team's stored choice, picked whenever the dialog opens.
    cardStyle: CardStyle;
    mode: 'publish' | 'change';
}>();
const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ confirm: [style: CardStyle] }>();

const { t } = useI18n();

const OPTIONS: { value: CardStyle; labelKey: string; hintKey: string }[] = [
    { value: '2d', labelKey: 'teamBuilder.publishDialog.flat.label', hintKey: 'teamBuilder.publishDialog.flat.hint' },
    { value: '3d', labelKey: 'teamBuilder.publishDialog.photo.label', hintKey: 'teamBuilder.publishDialog.photo.hint' },
];

const choice = ref<CardStyle>(props.cardStyle);
watch(open, (isOpen) => {
    if (isOpen) choice.value = props.cardStyle;
});

// A single ToggleGroup emits '' when its pressed item is clicked again; a
// style must stay picked.
const pick = (value: unknown) => {
    if (value === '2d' || value === '3d') choice.value = value;
};

const confirm = () => {
    open.value = false;
    emit('confirm', choice.value);
};
</script>

<template>
    <Dialog v-model:open="open">
        <DialogContent size="sm">
            <DialogHeader>
                <DialogTitle>{{ t(mode === 'publish' ? 'teamBuilder.publishDialog.publishTitle' : 'teamBuilder.publishDialog.changeTitle') }}</DialogTitle>
                <DialogDescription>
                    {{ t(mode === 'publish' ? 'teamBuilder.publishDialog.publishBody' : 'teamBuilder.publishDialog.changeBody') }}
                </DialogDescription>
            </DialogHeader>

            <ToggleGroup
                :model-value="choice"
                type="single"
                variant="outline"
                class="grid grid-cols-1 gap-2"
                :aria-label="t('teamBuilder.publishDialog.optionsLabel')"
                @update:model-value="pick"
            >
                <ToggleGroupItem
                    v-for="option in OPTIONS"
                    :key="option.value"
                    :value="option.value"
                    :data-testid="`card-style-${option.value}`"
                    class="h-auto flex-col items-start gap-1 whitespace-normal p-4 text-left"
                >
                    <span class="font-semibold">{{ t(option.labelKey) }}</span>
                    <span class="text-sm font-normal text-muted-foreground">{{ t(option.hintKey) }}</span>
                </ToggleGroupItem>
            </ToggleGroup>

            <DialogFooter>
                <Button variant="outline" @click="open = false">{{ t('common.cancel') }}</Button>
                <Button data-testid="publish-confirm" @click="confirm">
                    {{ t(mode === 'publish' ? 'teamBuilder.publishDialog.publish' : 'teamBuilder.publishDialog.update') }}
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
</template>
