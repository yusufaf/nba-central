import { ref, watch } from 'vue';
import { toast } from 'vue-sonner';
import { i18n } from '@/i18n';
import { customPlayerApi } from '@/network/api';
import { getApiErrorMessage } from '@/composables/useApiErrorMessage';
import { useCurrentUser } from '@/composables/useCurrentUser';
import type { PersonAppearance } from '@/constants/appearance';
import type { Player } from '@/models/types';

export function useCustomPlayers() {
    const { t } = i18n.global;
    const { currentUser } = useCurrentUser();
    const customPlayers = ref<Player[]>([]);
    const loading = ref(false);
    const error = ref<string | null>(null);

    const fetchCustomPlayers = async () => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customPlayerApi.list();
            if (response.success) {
                customPlayers.value = response.data.customPlayers || [];
            } else {
                const message = response.error || t('teamBuilder.custom.player.loadFailed');
                error.value = message;
                toast.error(message);
            }
        } catch (err: any) {
            error.value = err.message || t('teamBuilder.custom.player.loadFailed');
            toast.error(t('teamBuilder.custom.player.loadFailed'));
            console.error('Error fetching custom players:', err);
        } finally {
            loading.value = false;
        }
    };

    const createPlayer = async (data: {
        name: string;
        position: string;
        heightFeet: number;
        heightInches: number;
        weightPounds: number;
        overallRating: number;
        appearance?: PersonAppearance | null;
    }) => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customPlayerApi.create(data);
            if (response.success) {
                await fetchCustomPlayers();
                toast.success(t('teamBuilder.custom.created', { name: data.name }));
                return response.data;
            } else {
                const message = response.error || t('teamBuilder.custom.player.createFailed');
                error.value = message;
                toast.error(message);
                return null;
            }
        } catch (err: any) {
            const message = getApiErrorMessage(err, t('teamBuilder.custom.player.createFailed'));
            error.value = message;
            toast.error(message);
            console.error('Error creating player:', err);
            return null;
        } finally {
            loading.value = false;
        }
    };

    const updatePlayer = async (playerUUID: string, data: {
        name: string;
        position: string;
        heightFeet: number;
        heightInches: number;
        weightPounds: number;
        overallRating: number;
        appearance?: PersonAppearance | null;
    }) => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customPlayerApi.update(playerUUID, data);
            if (response.success) {
                await fetchCustomPlayers();
                toast.success(t('teamBuilder.custom.updated', { name: data.name }));
                return response.data;
            } else {
                const message = response.error || t('teamBuilder.custom.player.updateFailed');
                error.value = message;
                toast.error(message);
                return null;
            }
        } catch (err: any) {
            const message = getApiErrorMessage(err, t('teamBuilder.custom.player.updateFailed'));
            error.value = message;
            toast.error(message);
            console.error('Error updating player:', err);
            return null;
        } finally {
            loading.value = false;
        }
    };

    const deletePlayer = async (playerUUID: string, playerName: string) => {
        loading.value = true;
        error.value = null;

        try {
            const response = await customPlayerApi.delete(playerUUID);
            if (response.success) {
                await fetchCustomPlayers();
                toast.success(t('teamBuilder.custom.deleted', { name: playerName }));
                return true;
            } else {
                const message = response.error || t('teamBuilder.custom.player.deleteFailed');
                error.value = message;
                toast.error(message);
                return false;
            }
        } catch (err: any) {
            const message = getApiErrorMessage(err, t('teamBuilder.custom.player.deleteFailed'));
            error.value = message;
            toast.error(message);
            console.error('Error deleting player:', err);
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
            if (userId) void fetchCustomPlayers();
            else customPlayers.value = [];
        },
        { immediate: true },
    );

    return {
        customPlayers,
        loading,
        error,
        fetchCustomPlayers,
        createPlayer,
        updatePlayer,
        deletePlayer,
    };
}
