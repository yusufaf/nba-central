<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { useLogto } from "@logto/vue";
import { until } from "@vueuse/core";
import { toast } from "vue-sonner";
import PageTitle from "@/components/PageTitle.vue";
import PageShell from "@/layouts/PageShell.vue";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import ConfirmDialog from "@/components/ui/confirm-dialog/ConfirmDialog.vue";
import { Shield, Plus, Users, Trash2, Globe, Link2, LogIn } from "lucide-vue-next";
import { useUserTeamsStore } from "@/stores/userTeams";
import { shareUrlFor } from "@/utils/shareUrl";
import { track } from "@/lib/analytics";
import { useDateFormat } from "@/composables/useDateFormat";
import { getApiErrorMessage } from "@/composables/useApiErrorMessage";
import { DEFAULT_TEAM_DESCRIPTION } from "@/constants/constants";
import { useAreaMessages } from "@/i18n";
import teamsEn from "@/i18n/locales/en/teams.json";
import { IS_PREVIEW } from "@/utils/preview";
import type { TeamSummary } from "@/models/api";

const { t } = useAreaMessages(teamsEn);
const router = useRouter();
const userTeamsStore = useUserTeamsStore();
const { isAuthenticated, isLoading: authLoading } = useLogto();

// Teams live on the server, so signed out there is nothing to fetch: the
// list API would only answer 401. Logto reads the stored session
// asynchronously, and isAuthenticated is false for everyone until it has.
const checkingSession = ref(true);

const teamToDelete = ref<TeamSummary | null>(null);
const showDeleteDialog = ref(false);
const deleting = ref(false);

const { formatDate } = useDateFormat();
const formatUpdatedAt = (updatedAt: number) => formatDate(updatedAt, "medium");

// A saved default is a stored value, not the user's words.
const descriptionOf = (team: TeamSummary) =>
    team.description === DEFAULT_TEAM_DESCRIPTION ? t("teams.defaultDescription") : team.description;

const openTeam = (teamUUID: string) => {
    router.push({ path: "/teambuilder", query: { team: teamUUID } });
};

const confirmDelete = (team: TeamSummary) => {
    teamToDelete.value = team;
    showDeleteDialog.value = true;
};

const copyLink = async (team: TeamSummary) => {
    try {
        await navigator.clipboard.writeText(shareUrlFor(team.teamUUID));
        track("share_clicked", { method: "copy", page: "teams" });
        toast.success(t("common.share.linkCopied"));
    } catch (err) {
        console.error("Clipboard write failed:", err);
        toast.error(t("common.share.copyFailed"));
    }
};

const handleDelete = async () => {
    if (!teamToDelete.value) return;

    deleting.value = true;
    try {
        await userTeamsStore.remove(teamToDelete.value.teamUUID);
        toast.success(t("teams.delete.done", { name: teamToDelete.value.title }));
        showDeleteDialog.value = false;
        teamToDelete.value = null;
    } catch (err) {
        toast.error(getApiErrorMessage(err, t("teams.delete.failed")));
    } finally {
        deleting.value = false;
    }
};

onMounted(async () => {
    if (authLoading.value) await until(authLoading).toBe(false);
    checkingSession.value = false;
    if (isAuthenticated.value) userTeamsStore.fetch();
});
</script>

<template>
    <main>
        <PageTitle />
        <PageShell width="narrow">
            <div v-if="checkingSession" class="status-state">
                <p class="status-copy">{{ t("teams.loading") }}</p>
            </div>

            <div v-else-if="!isAuthenticated" class="empty-state">
                <div class="empty-state-icon">
                    <Shield class="h-10 w-10 text-primary-strong" />
                </div>
                <p class="empty-state-title">{{ t("teams.signedOut.title") }}</p>
                <p class="empty-state-copy">
                    {{ t("teams.signedOut.body") }}
                </p>
                <div class="empty-state-actions">
                    <Button v-if="!IS_PREVIEW" @click="router.push('/login')">
                        <LogIn class="h-4 w-4 mr-2" />
                        {{ t("teams.signedOut.signIn") }}
                    </Button>
                    <Button
                        :variant="IS_PREVIEW ? 'default' : 'outline'"
                        @click="router.push('/teambuilder')"
                    >
                        <Plus class="h-4 w-4 mr-2" />
                        {{ t("teams.build") }}
                    </Button>
                </div>
            </div>

            <div v-else-if="userTeamsStore.loading" class="status-state">
                <p class="status-copy">{{ t("teams.loading") }}</p>
            </div>

            <div v-else-if="userTeamsStore.error" class="status-state">
                <p class="status-copy error-copy">{{ userTeamsStore.error }}</p>
                <Button variant="outline" @click="userTeamsStore.fetch()">
                    {{ t("common.tryAgain") }}
                </Button>
            </div>

            <div v-else-if="userTeamsStore.teams.length === 0" class="empty-state">
                <div class="empty-state-icon">
                    <Shield class="h-10 w-10 text-primary-strong" />
                </div>
                <p class="empty-state-title">{{ t("teams.empty.title") }}</p>
                <p class="empty-state-copy">
                    {{ t("teams.empty.body") }}
                </p>
                <Button @click="router.push('/teambuilder')">
                    <Plus class="h-4 w-4 mr-2" />
                    {{ t("teams.build") }}
                </Button>
            </div>

            <div v-else class="teams-grid">
                <Card
                    v-for="team in userTeamsStore.teams"
                    :key="team.teamUUID"
                    class="team-card"
                >
                    <CardHeader>
                        <CardTitle class="team-card-title">{{ team.title }}</CardTitle>
                    </CardHeader>
                    <CardContent class="team-card-content">
                        <p v-if="team.description" class="team-description">
                            {{ descriptionOf(team) }}
                        </p>
                        <div class="team-meta">
                            <Badge variant="secondary" class="player-count-badge">
                                <Users class="h-3 w-3 mr-1" />
                                {{ t("teams.playerCount", { count: team.playerCount ?? 0 }, team.playerCount ?? 0) }}
                            </Badge>
                            <Badge v-if="team.public" variant="outline" class="public-badge">
                                <Globe class="h-3 w-3 mr-1" />
                                {{ t("teams.public") }}
                            </Badge>
                            <span class="updated-at">
                                {{ t("teams.updated", { date: formatUpdatedAt(team.updatedAt) }) }}
                            </span>
                        </div>
                        <div class="team-actions">
                            <Button
                                class="open-button"
                                @click="openTeam(team.teamUUID)"
                            >
                                {{ t("teams.open") }}
                            </Button>
                            <Button
                                v-if="team.public"
                                variant="outline"
                                size="icon"
                                :aria-label="t('teams.copyPublicLink')"
                                @click="copyLink(team)"
                            >
                                <Link2 class="h-4 w-4" />
                            </Button>
                            <Button
                                variant="outline"
                                size="icon"
                                :aria-label="t('teams.delete.label')"
                                @click="confirmDelete(team)"
                            >
                                <Trash2 class="h-4 w-4" />
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </PageShell>

        <ConfirmDialog
            v-model:open="showDeleteDialog"
            :title="t('teams.delete.title')"
            :description="t('teams.delete.body', { name: teamToDelete?.title ?? '' })"
            :confirm-text="t('common.delete')"
            variant="destructive"
            :loading="deleting"
            @confirm="handleDelete"
        />
    </main>
</template>

<style scoped>
.status-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    padding: 4rem 1.5rem;
    text-align: center;
}

.status-copy {
    font-size: 0.875rem;
    color: hsl(var(--muted-foreground));
}

.error-copy {
    color: hsl(var(--destructive-strong));
}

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

.empty-state-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.75rem;
}

.teams-grid {
    display: grid;
    grid-template-columns: repeat(1, 1fr);
    gap: 1.25rem;
    padding: 1rem 0 3rem;
}

@media (min-width: 640px) {
    .teams-grid {
        grid-template-columns: repeat(2, 1fr);
    }
}

@media (min-width: 1024px) {
    .teams-grid {
        grid-template-columns: repeat(3, 1fr);
    }
}

.team-card {
    border-radius: 0.5rem;
    border: 0.125rem solid;
    border-color: hsl(var(--primary) / 0.5);
    transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.team-card:hover {
    border-color: hsl(var(--primary-strong));
    box-shadow: 0 0 0.5rem hsl(var(--primary) / 0.3);
}

.team-card-title {
    font-size: 1.125rem;
}

.team-card-content {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.team-description {
    font-size: 0.875rem;
    color: hsl(var(--muted-foreground));
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
}

.team-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.player-count-badge {
    display: inline-flex;
    align-items: center;
}

.updated-at {
    font-size: 0.75rem;
    color: hsl(var(--muted-foreground));
}

.team-actions {
    display: flex;
    gap: 0.5rem;
}

.open-button {
    flex: 1;
}
</style>
