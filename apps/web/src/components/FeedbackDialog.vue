<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useLogto } from '@logto/vue';
import { toast } from 'vue-sonner';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { feedbackApi } from '@/network/api';
import { getApiErrorMessage } from '@/composables/useApiErrorMessage';
import { formatNumber } from '@/i18n/format';
import type { SendFeedbackPayload } from '@/models/api';

// Same caps sendFeedback enforces server-side; mirrored here so the counter
// and the disabled state agree with what the API will accept.
const MAX_MESSAGE_LENGTH = 5000;
const MAX_SUBJECT_LENGTH = 200;

const open = defineModel<boolean>('open', { default: false });

const { isAuthenticated } = useLogto();
const { t } = useI18n();

const subject = ref('');
const message = ref('');
const sending = ref(false);

const trimmedMessage = computed(() => message.value.trim());
const isFormValid = computed(
    () =>
        trimmedMessage.value.length > 0 &&
        trimmedMessage.value.length <= MAX_MESSAGE_LENGTH &&
        subject.value.trim().length <= MAX_SUBJECT_LENGTH,
);

// Bumped on every submit and on reset, so a request whose dialog was closed
// (Escape / overlay / X still work while sending) can't come back and close
// or toast over a fresh draft.
let requestSeq = 0;

const resetForm = () => {
    requestSeq++;
    subject.value = '';
    message.value = '';
    sending.value = false;
};

watch(open, (isOpen) => {
    if (!isOpen) resetForm();
});

const handleSubmit = async () => {
    if (!isFormValid.value || sending.value) return;

    const payload: SendFeedbackPayload = { message: trimmedMessage.value };
    const trimmedSubject = subject.value.trim();
    if (trimmedSubject) payload.subject = trimmedSubject;

    const seq = ++requestSeq;
    sending.value = true;
    try {
        const response = await feedbackApi.send(payload);
        if (seq !== requestSeq) return;
        if (!response.success) {
            toast.error(response.error || t('common.feedback.failed'));
            return;
        }
        toast.success(t('common.feedback.sent'));
        open.value = false;
    } catch (err) {
        if (seq !== requestSeq) return;
        toast.error(getApiErrorMessage(err, t('common.feedback.failed')));
    } finally {
        if (seq === requestSeq) sending.value = false;
    }
};
</script>

<template>
    <Dialog v-model:open="open">
        <DialogContent size="sm">
            <DialogHeader>
                <DialogTitle>{{ t('common.feedback.title') }}</DialogTitle>
                <DialogDescription>{{ t('common.feedback.description') }}</DialogDescription>
            </DialogHeader>

            <div v-if="!isAuthenticated" class="grid gap-4 py-4">
                <p class="text-sm text-muted-foreground">{{ t('common.feedback.signedOut') }}</p>
                <Button as-child class="justify-self-start">
                    <RouterLink to="/login" @click="open = false">{{ t('common.feedback.logIn') }}</RouterLink>
                </Button>
            </div>

            <template v-else>
                <div class="grid gap-4 py-4">
                    <div class="grid gap-2">
                        <Label for="feedback-subject">{{ t('common.feedback.subjectLabel') }}</Label>
                        <Input
                            id="feedback-subject"
                            v-model="subject"
                            :placeholder="t('common.feedback.subjectPlaceholder')"
                            :maxlength="MAX_SUBJECT_LENGTH"
                            :disabled="sending"
                        />
                    </div>
                    <div class="grid gap-2">
                        <Label for="feedback-message">
                            {{ t('common.feedback.messageLabel') }}
                            <span class="text-destructive-strong">*</span>
                        </Label>
                        <Textarea
                            id="feedback-message"
                            v-model="message"
                            :placeholder="t('common.feedback.messagePlaceholder')"
                            :maxlength="MAX_MESSAGE_LENGTH"
                            :disabled="sending"
                            rows="6"
                        />
                        <p class="text-xs text-muted-foreground">
                            {{
                                t('common.feedback.characters', {
                                    count: formatNumber(message.length),
                                    max: formatNumber(MAX_MESSAGE_LENGTH),
                                })
                            }}
                        </p>
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" :disabled="sending" @click="open = false">
                        {{ t('common.feedback.cancel') }}
                    </Button>
                    <Button :disabled="!isFormValid || sending" @click="handleSubmit">
                        {{ sending ? t('common.feedback.sending') : t('common.feedback.send') }}
                    </Button>
                </DialogFooter>
            </template>
        </DialogContent>
    </Dialog>
</template>
