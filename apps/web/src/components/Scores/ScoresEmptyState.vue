<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { CalendarX2, Eye, Filter } from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import type { ScoresEmptyReason } from "@/utils/scoresEmptyState";

const props = defineProps<{
    reason: Exclude<ScoresEmptyReason, "none">;
    conferenceFilter: string;
    dateLabel: string;
}>();

const emit = defineEmits<{
    showFinished: [];
    showAllConferences: [];
}>();

const { t } = useI18n();

const conferenceTitle = () => {
    switch (props.conferenceFilter) {
        case "EAST":
            return t("scores.empty.conference.east");
        case "WEST":
            return t("scores.empty.conference.west");
        case "CROSS":
            return t("scores.empty.conference.cross");
        default:
            return t("scores.empty.conference.other");
    }
};

const content = computed(() => {
    switch (props.reason) {
        case "no-games":
            return {
                icon: CalendarX2,
                title: t("scores.empty.noGames.title"),
                copy: t("scores.empty.noGames.body", { date: props.dateLabel }),
                action: null,
            };
        case "conference":
            return {
                icon: Filter,
                title: conferenceTitle(),
                copy: t("scores.empty.conference.body"),
                action: { label: t("scores.empty.conference.action"), emit: () => emit("showAllConferences") },
            };
        default:
            return {
                icon: Eye,
                title: t("scores.empty.finished.title"),
                copy: t("scores.empty.finished.body"),
                action: { label: t("scores.empty.finished.action"), emit: () => emit("showFinished") },
            };
    }
});
</script>

<template>
    <div class="empty-state" role="status">
        <div class="empty-state-icon">
            <component :is="content.icon" class="h-10 w-10 text-primary-strong" />
        </div>
        <p class="empty-state-title">{{ content.title }}</p>
        <p class="empty-state-copy">{{ content.copy }}</p>
        <Button v-if="content.action" @click="content.action.emit">
            {{ content.action.label }}
        </Button>
    </div>
</template>

<style scoped>
.empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: 4rem 1.5rem;
}

.empty-state-icon {
    background-color: hsl(var(--primary) / 0.1);
    border-radius: 9999px;
    padding: 1.25rem;
    margin-bottom: 1rem;
}

.empty-state-title {
    font-size: 1.125rem;
    font-weight: 600;
    color: hsl(var(--foreground));
}

.empty-state-copy {
    font-size: 0.875rem;
    color: hsl(var(--muted-foreground));
    margin: 0.25rem 0 1.5rem;
    max-width: 24rem;
}
</style>
