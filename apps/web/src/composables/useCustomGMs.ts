import { ref, watch } from 'vue';
import { toast } from 'vue-sonner';
import { i18n } from '@/i18n';
import { customGMApi } from '@/network/api';
import { getApiErrorMessage } from '@/composables/useApiErrorMessage';
import { useCurrentUser } from '@/composables/useCurrentUser';
import type { GM } from '@/models/types';
import type { StaffAppearance } from '@/constants/appearance';

export function useCustomGMs() {
    const { t } = i18n.global;
    const { currentUser } = useCurrentUser();
    const customGMs = ref<GM[]>([]);
    const loading = ref(false);
    const error = ref<string | null>(null);

    const fetchCustomGMs = async () => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customGMApi.list();
            if (response.success) {
                customGMs.value = response.data.customGMs || [];
            } else {
                const message = response.error || t('teamBuilder.custom.gm.loadFailed');
                error.value = message;
                toast.error(message);
            }
        } catch (err: any) {
            error.value = err.message || t('teamBuilder.custom.gm.loadFailed');
            toast.error(t('teamBuilder.custom.gm.loadFailed'));
            console.error('Error fetching custom GMs:', err);
        } finally {
            loading.value = false;
        }
    };

    const createGM = async (data: { name: string; teams: string[]; appearance?: StaffAppearance }) => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customGMApi.create(data);
            if (response.success) {
                await fetchCustomGMs();
                toast.success(t('teamBuilder.custom.created', { name: data.name }));
                return response.data;
            } else {
                const message = response.error || t('teamBuilder.custom.gm.createFailed');
                error.value = message;
                toast.error(message);
                return null;
            }
        } catch (err: any) {
            const message = getApiErrorMessage(err, t('teamBuilder.custom.gm.createFailed'));
            error.value = message;
            toast.error(message);
            console.error('Error creating GM:', err);
            return null;
        } finally {
            loading.value = false;
        }
    };

    const updateGM = async (gmUUID: string, data: { name: string; teams: string[]; appearance?: StaffAppearance }) => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customGMApi.update(gmUUID, data);
            if (response.success) {
                await fetchCustomGMs();
                toast.success(t('teamBuilder.custom.updated', { name: data.name }));
                return response.data;
            } else {
                const message = response.error || t('teamBuilder.custom.gm.updateFailed');
                error.value = message;
                toast.error(message);
                return null;
            }
        } catch (err: any) {
            const message = getApiErrorMessage(err, t('teamBuilder.custom.gm.updateFailed'));
            error.value = message;
            toast.error(message);
            console.error('Error updating GM:', err);
            return null;
        } finally {
            loading.value = false;
        }
    };

    const deleteGM = async (gmUUID: string, gmName: string) => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customGMApi.delete(gmUUID);
            if (response.success) {
                await fetchCustomGMs();
                toast.success(t('teamBuilder.custom.deleted', { name: gmName }));
                return true;
            } else {
                const message = response.error || t('teamBuilder.custom.gm.deleteFailed');
                error.value = message;
                toast.error(message);
                return false;
            }
        } catch (err: any) {
            const message = getApiErrorMessage(err, t('teamBuilder.custom.gm.deleteFailed'));
            error.value = message;
            toast.error(message);
            console.error('Error deleting GM:', err);
            return false;
        } finally {
            loading.value = false;
        }
    };

    // Only signed in: a visitor with no account would get a 401 and a toast.
    // The session loads after mount, so this waits for it rather than
    // checking once.
    watch(
        () => currentUser.value?.id,
        (userId) => {
            if (userId) void fetchCustomGMs();
            else customGMs.value = [];
        },
        { immediate: true },
    );

    return {
        customGMs,
        loading,
        error,
        fetchCustomGMs,
        createGM,
        updateGM,
        deleteGM,
    };
}
