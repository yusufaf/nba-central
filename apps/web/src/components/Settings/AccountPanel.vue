<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLogto } from '@logto/vue';
import { Download, ExternalLink, LogOut, Trash2 } from 'lucide-vue-next';
import SectionHeading from '@/components/layout/SectionHeading.vue';
import SettingRow from '@/components/Settings/SettingRow.vue';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCurrentUser } from '@/composables/useCurrentUser';
import { matchesDeleteConfirmation, useAccountData } from '@/composables/useAccountData';

const { t } = useI18n();
const { signOut } = useLogto();
const { currentUser } = useCurrentUser();
const { exporting, exportError, exportData, deleting, deleteFailed, deleteData } = useAccountData();

// Logto owns the sign-in itself. Its Account Center (enabled on
// auth.yusufaf.dev with email and password editable) takes `redirect` as
// the way back here.
const accountCenterLink = (page: 'email' | 'password') => {
    const endpoint = import.meta.env.VITE_LOGTO_ENDPOINT;
    if (!endpoint) return null;
    const back = `${window.location.origin}/settings?tab=account`;
    return `${endpoint.replace(/\/+$/, '')}/account/${page}?redirect=${encodeURIComponent(back)}`;
};
const emailLink = accountCenterLink('email');
const passwordLink = accountCenterLink('password');

const deleteOpen = ref(false);
const typedConfirmation = ref('');
const phrase = computed(() => t('settings.account.delete.phrase'));
const confirmed = computed(() => matchesDeleteConfirmation(typedConfirmation.value, phrase.value));

const openDeleteDialog = () => {
    typedConfirmation.value = '';
    deleteFailed.value = false;
    deleteOpen.value = true;
};

const handleSignOut = () => {
    signOut(window.location.origin);
};
</script>

<template>
    <div class="flex flex-col gap-8">
        <section class="flex flex-col gap-3">
            <SectionHeading>{{ t('settings.account.signIn.title') }}</SectionHeading>
            <Card class="px-6 py-2">
                <SettingRow
                    :label="
                        currentUser?.username
                            ? t('settings.account.signIn.signedInAs', { username: currentUser.username })
                            : t('settings.account.signIn.signedIn')
                    "
                    :description="t('settings.account.signIn.description')"
                >
                    <Button variant="outline" size="sm" @click="handleSignOut">
                        <LogOut />
                        {{ t('common.nav.logout') }}
                    </Button>
                </SettingRow>
                <SettingRow
                    v-if="emailLink"
                    :label="t('settings.account.email.label')"
                    :description="t('settings.account.email.description')"
                >
                    <Button as="a" :href="emailLink" variant="outline" size="sm">
                        {{ t('settings.account.email.change') }}
                        <ExternalLink />
                    </Button>
                </SettingRow>
                <SettingRow
                    v-if="passwordLink"
                    :label="t('settings.account.password.label')"
                    :description="t('settings.account.password.description')"
                >
                    <Button as="a" :href="passwordLink" variant="outline" size="sm">
                        {{ t('settings.account.password.change') }}
                        <ExternalLink />
                    </Button>
                </SettingRow>
            </Card>
        </section>

        <section class="flex flex-col gap-3">
            <SectionHeading>{{ t('settings.account.dataTitle') }}</SectionHeading>
            <Card class="px-6 py-2">
                <SettingRow
                    :label="t('settings.account.export.label')"
                    :description="t('settings.account.export.description')"
                >
                    <div class="flex flex-col items-start gap-2 sm:items-end">
                        <Button variant="outline" size="sm" :disabled="exporting" @click="exportData">
                            <Download />
                            {{ exporting ? t('settings.account.export.preparing') : t('settings.account.export.button') }}
                        </Button>
                        <p
                            v-if="exportError"
                            data-testid="export-error"
                            role="alert"
                            class="max-w-[20rem] text-[0.8125rem] text-destructive-strong sm:text-right"
                        >
                            {{ t('settings.account.export.failed', { reason: exportError }) }}
                        </p>
                    </div>
                </SettingRow>
                <SettingRow
                    :label="t('settings.account.delete.label')"
                    :description="t('settings.account.delete.description')"
                >
                    <Button variant="destructive" size="sm" @click="openDeleteDialog">
                        <Trash2 />
                        {{ t('settings.account.delete.button') }}
                    </Button>
                </SettingRow>
            </Card>
        </section>

        <ConfirmDialog
            v-model:open="deleteOpen"
            :title="t('settings.account.delete.title')"
            :description="t('settings.account.delete.body')"
            :confirm-text="t('settings.account.delete.confirm')"
            variant="destructive"
            :loading="deleting"
            :confirm-disabled="!confirmed"
            @confirm="deleteData"
        >
            <div class="flex flex-col gap-2">
                <Label for="delete-data-confirmation" class="text-[0.8125rem] font-normal text-foreground/80">
                    <i18n-t keypath="settings.account.delete.typeToConfirm" tag="span">
                        <template #phrase>
                            <span class="font-semibold text-foreground">{{ phrase }}</span>
                        </template>
                    </i18n-t>
                </Label>
                <Input
                    id="delete-data-confirmation"
                    v-model="typedConfirmation"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    :disabled="deleting"
                />
                <p
                    v-if="deleteFailed"
                    data-testid="delete-error"
                    role="alert"
                    class="text-[0.8125rem] text-destructive-strong"
                >
                    {{ t('settings.account.delete.failed') }}
                </p>
            </div>
        </ConfirmDialog>
    </div>
</template>
