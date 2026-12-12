import { ref, watch } from 'vue';
import { toast } from 'vue-sonner';
import { i18n } from '@/i18n';
import { customCoachApi } from '@/network/api';
import { getApiErrorMessage } from '@/composables/useApiErrorMessage';
import { useCurrentUser } from '@/composables/useCurrentUser';
import type { Coach } from '@/models/types';
import type { StaffAppearance } from '@/constants/appearance';

export function useCustomCoaches() {
    const { t } = i18n.global;
    const { currentUser } = useCurrentUser();
    const customCoaches = ref<Coach[]>([]);
    const loading = ref(false);
    const error = ref<string | null>(null);

    const fetchCustomCoaches = async () => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customCoachApi.list();
            if (response.success) {
                customCoaches.value = response.data.customCoaches || [];
            } else {
                const message = response.error || t('teamBuilder.custom.coach.loadFailed');
                error.value = message;
                toast.error(message);
            }
        } catch (err: any) {
            error.value = err.message || t('teamBuilder.custom.coach.loadFailed');
            toast.error(t('teamBuilder.custom.coach.loadFailed'));
            console.error('Error fetching custom coaches:', err);
        } finally {
            loading.value = false;
        }
    };

    const createCoach = async (data: { name: string; overallRating: number; specialty: string; appearance?: StaffAppearance }) => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customCoachApi.create(data);
            if (response.success) {
                await fetchCustomCoaches();
                toast.success(t('teamBuilder.custom.created', { name: data.name }));
                return response.data;
            } else {
                const message = response.error || t('teamBuilder.custom.coach.createFailed');
                error.value = message;
                toast.error(message);
                return null;
            }
        } catch (err: any) {
            const message = getApiErrorMessage(err, t('teamBuilder.custom.coach.createFailed'));
            error.value = message;
            toast.error(message);
            console.error('Error creating coach:', err);
            return null;
        } finally {
            loading.value = false;
        }
    };

    const updateCoach = async (
        coachUUID: string,
        data: { name: string; overallRating: number; specialty: string; appearance?: StaffAppearance },
    ) => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customCoachApi.update(coachUUID, data);
            if (response.success) {
                await fetchCustomCoaches();
                toast.success(t('teamBuilder.custom.updated', { name: data.name }));
                return response.data;
            } else {
                const message = response.error || t('teamBuilder.custom.coach.updateFailed');
                error.value = message;
                toast.error(message);
                return null;
            }
        } catch (err: any) {
            const message = getApiErrorMessage(err, t('teamBuilder.custom.coach.updateFailed'));
            error.value = message;
            toast.error(message);
            console.error('Error updating coach:', err);
            return null;
        } finally {
            loading.value = false;
        }
    };

    const deleteCoach = async (coachUUID: string, coachName: string) => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customCoachApi.delete(coachUUID);
            if (response.success) {
                await fetchCustomCoaches();
                toast.success(t('teamBuilder.custom.deleted', { name: coachName }));
                return true;
            } else {
                const message = response.error || t('teamBuilder.custom.coach.deleteFailed');
                error.value = message;
                toast.error(message);
                return false;
            }
        } catch (err: any) {
            const message = getApiErrorMessage(err, t('teamBuilder.custom.coach.deleteFailed'));
            error.value = message;
            toast.error(message);
            console.error('Error deleting coach:', err);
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
            if (userId) void fetchCustomCoaches();
            else customCoaches.value = [];
        },
        { immediate: true },
    );

    return {
        customCoaches,
        loading,
        error,
        fetchCustomCoaches,
        createCoach,
        updateCoach,
        deleteCoach,
    };
}
