<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useGameNotifications } from "@/composables/useGameNotifications";
import { X } from "lucide-vue-next";

const { t } = useI18n();

/* 2-Way Bound Props */
const notificationsMenuOpen = defineModel<boolean>("notificationsMenuOpen");

const {
    followedGames,
    notificationPermission,
    notificationsSupported,
    requestPermission,
    unfollowGame,
} = useGameNotifications();

const followedGamesList = computed(() => Object.values(followedGames.value));

const permissionBadge = computed(() => {
    switch (notificationPermission.value) {
        case "granted":
            return { label: t("scores.notifications.enabled"), variant: "default" as const };
        case "denied":
            return { label: t("scores.notifications.blocked"), variant: "destructive" as const };
        default:
            return { label: t("scores.notifications.notEnabled"), variant: "secondary" as const };
    }
});
</script>

<template>
    <Dialog v-model:open="notificationsMenuOpen">
        <DialogContent class="notifications-dialog">
            <DialogHeader>
                <DialogTitle class="pr-10">{{ t("scores.manageNotifications") }}</DialogTitle>
            </DialogHeader>
            <div class="content-area">
                <p class="description-text">
                    {{ t("scores.notifications.description") }}
                </p>

                <div class="permission-row">
                    <div class="permission-status">
                        <span>{{ t("scores.notifications.browser") }}</span>
                        <Badge :variant="permissionBadge.variant">{{ permissionBadge.label }}</Badge>
                    </div>
                    <Button
                        v-if="notificationPermission === 'default'"
                        size="sm"
                        @click="requestPermission"
                    >
                        {{ t("scores.notifications.enable") }}
                    </Button>
                </div>
                <p v-if="!notificationsSupported" class="unsupported-text">
                    {{ t("scores.notifications.unsupported") }}
                </p>
                <p v-else-if="notificationPermission === 'denied'" class="unsupported-text">
                    {{ t("scores.notifications.blockedHelp") }}
                </p>

                <div class="followed-games">
                    <template v-if="followedGamesList.length">
                        <div
                            v-for="game in followedGamesList"
                            :key="game.uid"
                            class="followed-game-row"
                        >
                            <span>{{ game.label }}</span>
                            <Button
                                variant="ghost"
                                size="icon"
                                :title="t('scores.card.unfollow')"
                                @click="unfollowGame(game.uid)"
                            >
                                <X class="h-4 w-4" />
                            </Button>
                        </div>
                    </template>
                    <p v-else class="empty-text">
                        {{ t("scores.notifications.empty") }}
                    </p>
                </div>
            </div>
            <DialogFooter>
                <Button @click="notificationsMenuOpen = false">
                    {{ t("common.close") }}
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
</template>

<style scoped>
.content-area {
    padding: 1.5rem 0;
}

.description-text {
    font-size: 1.0625rem;
    font-weight: 400;
    color: hsl(var(--foreground) / 0.8);
    line-height: 1.65;
    margin-bottom: 1.5rem;
}

.permission-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1rem;
}

.permission-status {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    font-weight: 500;
}

.unsupported-text {
    font-size: 0.875rem;
    color: hsl(var(--foreground) / 0.65);
    margin-bottom: 1rem;
}

.followed-games {
    border-top: 0.0625rem solid hsl(var(--border));
    padding-top: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.followed-game-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
}

.empty-text {
    font-size: 0.875rem;
    color: hsl(var(--foreground) / 0.65);
}
</style>
