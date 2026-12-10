<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface Props {
    title: string;
    description: string;
    confirmText?: string;
    cancelText?: string;
    variant?: 'default' | 'destructive';
    loading?: boolean;
    /** Holds the confirm button off, e.g. until a typed confirmation matches. */
    confirmDisabled?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
    confirmText: undefined,
    cancelText: undefined,
    variant: 'default',
    loading: false,
    confirmDisabled: false,
});

const emit = defineEmits<{
    confirm: [];
    cancel: [];
}>();

const { t } = useI18n();

const open = defineModel<boolean>('open', { default: false });

const handleConfirm = () => {
    if (!props.loading && !props.confirmDisabled) {
        emit('confirm');
    }
};

const handleCancel = () => {
    if (!props.loading) {
        open.value = false;
        emit('cancel');
    }
};

const confirmVariant = computed(() => props.variant);
</script>

<template>
    <!-- A confirmation is a short question, so it takes the small dialog rather
         than the default reading width. -->
    <Dialog v-model:open="open">
        <DialogContent size="sm">
            <DialogHeader class="pb-2">
                <!-- Clear of the absolutely positioned close button. -->
                <DialogTitle class="pr-10">{{ title }}</DialogTitle>
                <DialogDescription>{{ description }}</DialogDescription>
            </DialogHeader>
            <slot />
            <DialogFooter class="mt-2 gap-4">
                <Button variant="outline" :disabled="loading" @click="handleCancel">
                    {{ cancelText ?? t('common.cancel') }}
                </Button>
                <Button
                    :variant="confirmVariant"
                    :disabled="loading || confirmDisabled"
                    @click="handleConfirm"
                >
                    {{ loading ? t('common.pleaseWait') : (confirmText ?? t('common.confirm')) }}
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
</template>
