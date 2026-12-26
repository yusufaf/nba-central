<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { VIEW_OPTIONS, DRAWER_OPTIONS } from '@/constants/constants';
import TeamCustomizationDialog from './TeamCustomizationDialog.vue';
import PublishDialog from './share/PublishDialog.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTeamBuilderPreferences } from '@/composables/useTeamBuilderPreferences';
import { MIN_PLAYERS } from '@/sim/exhibition';
import type { DrawerSide } from '@/models/types';
import type { CardStyle, TeamUniform } from '@/models/api';
import type { RosterNumbers, RosterRow } from '@/utils/rosterNumbers';
import {
    MoreVertical,
    RotateCcw,
    Save,
    Pencil,
    Globe,
    Link2,
    Share2,
    Download,
    History,
    Image,
    Play,
    CalendarDays,
} from 'lucide-vue-next';

/* 2-Way Bound Props */
// Declared without binding the ref: TeamBuilder.vue binds
// v-model:headerExpanded, but nothing in this component reads it.
defineModel<boolean>('headerExpanded');
const teamName = defineModel<string>('teamName');
const teamDescription = defineModel<string>('teamDescription');
const teamCity = defineModel<string>('teamCity');
const teamCountry = defineModel<string>('teamCountry');
const selectedView = defineModel<string>('selectedView');
const teamLogo = defineModel<string>('teamLogo');
const teamJersey = defineModel<string>('teamJersey');
const teamUniform = defineModel<TeamUniform | null>('teamUniform', { default: null });
const teamNumbers = defineModel<RosterNumbers>('teamNumbers', { default: () => ({}) });
const drawerSide = defineModel<DrawerSide>('drawerSide');

withDefaults(
    defineProps<{
        teamUuid: string | null;
        isPublic: boolean;
        publishing: boolean;
        cardUrl: string | null;
        cardStyle: CardStyle;
        roster?: RosterRow[];
        // Enough players on the roster to play a sim game.
        canPlay?: boolean;
    }>(),
    { roster: () => [] },
);

const emit = defineEmits<{
    reset: [];
    saveTeam: [];
    publish: [style: CardStyle];
    unpublish: [];
    share: [method: 'copy' | 'native'];
    downloadCard: [];
    realTeam: [];
    playGame: [];
    playSeason: [];
}>();

const { t } = useI18n();
const { shouldConfirm } = useTeamBuilderPreferences();

const showConfirm = ref<boolean>(false);
const showTeamCustomizationDialog = ref<boolean>(false);

// Publishing asks which link preview to use; so does changing it later.
const publishDialogOpen = ref(false);
const publishDialogMode = ref<'publish' | 'change'>('publish');
const openPublishDialog = (mode: 'publish' | 'change') => {
    publishDialogMode.value = mode;
    publishDialogOpen.value = true;
};

const publishClick = (isPublic: boolean) => {
    if (isPublic) emit('unpublish');
    else openPublishDialog('publish');
};

const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

// A reset can be undone (toast and Ctrl+Z), so with confirmations off in
// Settings it happens straight away.
const resetClick = () => {
    if (shouldConfirm({ undoable: true })) showConfirm.value = true;
    else emit('reset');
};

const resetConfirm = () => {
    emit('reset');
    showConfirm.value = false;
};

// Clicking the selected side again emits '' - keep that side.
const setDrawerSide = (value: unknown) => {
    if (value === 'left' || value === 'right') drawerSide.value = value;
};

const saveClick = () => {
    emit('saveTeam');
};

const toggleCustomizationDialog = () => {
    showTeamCustomizationDialog.value = !showTeamCustomizationDialog.value;
};
</script>

<template>
    <div class="header">
        <div class="header-content">
            <div class="header-left">
                <div class="team-info">
                    <Label for="team-name" class="text-sm text-muted-foreground font-medium">{{ t('teamBuilder.header.teamName') }}</Label>
                    <Input
                        id="team-name"
                        v-model="teamName"
                        :placeholder="t('teamBuilder.header.teamNamePlaceholder')"
                        class="team-name-input"
                    />
                </div>
                <Button
                    @click="toggleCustomizationDialog"
                    size="icon"
                    variant="ghost"
                    :title="t('teamBuilder.header.teamSettings')"
                    class="settings-btn"
                >
                    <Pencil class="h-4 w-4" />
                </Button>
            </div>

            <div class="header-center">
                <div class="score-display">
                    <span class="score-label">{{ t('teamBuilder.header.teamScore') }}</span>
                    <span class="score-value">{{ t('common.notAvailable') }}</span>
                </div>
            </div>

            <div class="header-right">
                <div class="action-buttons">
                    <DropdownMenu>
                        <DropdownMenuTrigger as-child>
                            <Button
                                size="sm"
                                variant="outline"
                                :title="t('teamBuilder.header.settings')"
                            >
                                <MoreVertical class="h-4 w-4 mr-2" />
                                {{ t('teamBuilder.header.settings') }}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" class="w-72 bg-surface-raised">
                            <div class="p-4 space-y-4">
                                <div>
                                    <Label class="text-sm font-medium mb-2 block">{{ t('teamBuilder.header.drawerSide') }}</Label>
                                    <ToggleGroup
                                        :model-value="drawerSide"
                                        type="single"
                                        class="toggle-group"
                                        @update:model-value="setDrawerSide"
                                    >
                                        <ToggleGroupItem
                                            v-for="option in DRAWER_OPTIONS"
                                            :key="option.value"
                                            :value="option.value"
                                            class="toggle-item"
                                        >
                                            {{ t(option.labelKey) }}
                                        </ToggleGroupItem>
                                    </ToggleGroup>
                                </div>
                                <div>
                                    <Label class="text-sm font-medium mb-2 block">{{ t('teamBuilder.header.viewMode') }}</Label>
                                    <ToggleGroup
                                        v-model="selectedView"
                                        type="single"
                                        class="toggle-group"
                                        @update:model-value="(value) => { if (!value) selectedView = 'Default' }"
                                    >
                                        <ToggleGroupItem
                                            v-for="option in VIEW_OPTIONS"
                                            :key="option.value"
                                            :value="option.value"
                                            class="toggle-item"
                                        >
                                            {{ t(option.labelKey) }}
                                        </ToggleGroupItem>
                                    </ToggleGroup>
                                </div>
                            </div>
                        </DropdownMenuContent>
                    </DropdownMenu>

                    <Button
                        data-testid="publish-button"
                        size="sm"
                        :variant="isPublic ? 'outline' : 'secondary'"
                        :disabled="!teamUuid || publishing"
                        :title="t(teamUuid ? (isPublic ? 'teamBuilder.header.unpublishTitle' : 'teamBuilder.header.publishTitle') : 'teamBuilder.header.saveFirst')"
                        @click="publishClick(isPublic)"
                    >
                        <Globe class="h-4 w-4 mr-2" />
                        {{ t(publishing ? 'teamBuilder.header.working' : isPublic ? 'teamBuilder.header.unpublish' : 'teamBuilder.header.publish') }}
                    </Button>
                    <DropdownMenu v-if="isPublic && teamUuid">
                        <DropdownMenuTrigger as-child>
                            <Button data-testid="share-button" size="sm" variant="outline" :title="t('teamBuilder.header.share')">
                                <Share2 class="h-4 w-4 mr-2" />
                                {{ t('teamBuilder.header.share') }}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" class="bg-surface-raised">
                            <DropdownMenuItem @click="emit('share', 'copy')">
                                <Link2 class="h-4 w-4 mr-2" /> {{ t('common.share.copyLink') }}
                            </DropdownMenuItem>
                            <DropdownMenuItem v-if="canShareNatively" @click="emit('share', 'native')">
                                <Share2 class="h-4 w-4 mr-2" /> {{ t('common.share.share') }}
                            </DropdownMenuItem>
                            <DropdownMenuItem :disabled="!cardUrl" @click="emit('downloadCard')">
                                <Download class="h-4 w-4 mr-2" /> {{ t('common.share.downloadCard') }}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                data-testid="change-preview"
                                :disabled="publishing"
                                @click="openPublishDialog('change')"
                            >
                                <Image class="h-4 w-4 mr-2" /> {{ t('teamBuilder.header.changePreview') }}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>

                    <Button
                        data-testid="real-team-button"
                        @click="emit('realTeam')"
                        size="sm"
                        variant="outline"
                        :title="t('teamBuilder.header.realTeamTitle')"
                    >
                        <History class="h-4 w-4 mr-2" />
                        {{ t('teamBuilder.header.realTeam') }}
                    </Button>
                    <Button
                        data-testid="play-game-button"
                        @click="emit('playGame')"
                        size="sm"
                        variant="outline"
                        :aria-disabled="!canPlay"
                        :class="!canPlay && 'opacity-50'"
                        :title="canPlay ? t('teamBuilder.header.playGameTitle') : t('teamBuilder.header.playGameNeeds', { count: MIN_PLAYERS })"
                    >
                        <Play class="h-4 w-4 mr-2" />
                        {{ t('teamBuilder.header.playGame') }}
                    </Button>
                    <Button
                        data-testid="play-season-button"
                        @click="emit('playSeason')"
                        size="sm"
                        variant="outline"
                        :aria-disabled="!canPlay"
                        :class="!canPlay && 'opacity-50'"
                        :title="canPlay ? t('teamBuilder.header.playSeasonTitle') : t('teamBuilder.header.playSeasonNeeds', { count: MIN_PLAYERS })"
                    >
                        <CalendarDays class="h-4 w-4 mr-2" />
                        {{ t('teamBuilder.header.playSeason') }}
                    </Button>
                    <div class="save-actions">
                        <Button
                            data-testid="reset-button"
                            @click="resetClick"
                            size="sm"
                            variant="outline"
                            :title="t('teamBuilder.header.resetTitle')"
                        >
                            <RotateCcw class="h-4 w-4 mr-2" />
                            {{ t('teamBuilder.header.reset') }}
                        </Button>
                        <Button
                            @click="saveClick"
                            size="sm"
                            variant="default"
                            :title="t('teamBuilder.header.saveTitle')"
                            class="shadow-md"
                        >
                            <Save class="h-4 w-4 mr-2" />
                            {{ t('teamBuilder.header.save') }}
                        </Button>
                    </div>
                </div>
            </div>
        </div>

        <PublishDialog
            v-model:open="publishDialogOpen"
            :card-style="cardStyle"
            :mode="publishDialogMode"
            @confirm="(style) => emit('publish', style)"
        />

        <!-- Confirm Dialog -->
        <ConfirmDialog
            v-model:open="showConfirm"
            :title="t('teamBuilder.header.resetDialog.title')"
            :description="t('teamBuilder.header.resetDialog.body')"
            :confirm-text="t('teamBuilder.header.resetDialog.confirm')"
            variant="destructive"
            @confirm="resetConfirm"
        />
    </div>
    <TeamCustomizationDialog
        v-model:showTeamCustomizationDialog="showTeamCustomizationDialog"
        v-model:teamDescription="teamDescription"
        v-model:teamCity="teamCity"
        v-model:teamCountry="teamCountry"
        v-model:teamLogo="teamLogo"
        v-model:teamJersey="teamJersey"
        v-model:teamUniform="teamUniform"
        v-model:teamNumbers="teamNumbers"
        :roster="roster"
    />
</template>

<style scoped>
.header {
    padding: 1.25rem 1.5rem;
    background-color: hsl(var(--card));
}

/* The buttons get all the leftover width, and minmax(0, ...) lets them wrap
   instead of pushing past the card, which clips what overflows it. */
.header-content {
    display: grid;
    grid-template-columns: auto min-content minmax(0, 1fr);
    align-items: center;
    gap: 1.5rem 1rem;
}

.header-left {
    display: flex;
    align-items: flex-end;
    gap: 0.75rem;
    justify-self: start;
}

.team-info {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.team-name-input {
    width: 18rem;
    font-size: 1rem;
}

.settings-btn {
    margin-bottom: 0.125rem;
}

.header-center {
    display: flex;
    justify-content: center;
}

.score-display {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
}

.score-label {
    font-size: 0.75rem;
    font-weight: 500;
    color: hsl(var(--muted-foreground));
    text-transform: uppercase;
    letter-spacing: 0.05em;
    /* The column is as narrow as its content allows, and Chinese and Japanese
       can break between any two characters; keep their words whole. */
    word-break: keep-all;
}

.score-value {
    font-size: 1.875rem;
    font-weight: 700;
    color: hsl(var(--foreground));
    line-height: 1;
    white-space: nowrap;
}

.header-right {
    display: flex;
    align-items: center;
    justify-self: end;
}

.action-buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
}

.save-actions {
    display: flex;
    gap: 0.5rem;
}

.toggle-group {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
    gap: 0.25rem;
    background-color: hsl(var(--muted) / 0.3);
    border: 0.0625rem solid hsl(var(--border));
    border-radius: 0.375rem;
    padding: 0.25rem;
}

.toggle-item {
    font-size: 0.875rem;
    font-weight: 600;
    padding: 0.5rem 1rem;
}

:deep(.toggle-item[data-state="on"]) {
    background-color: hsl(var(--primary));
    color: hsl(var(--primary-foreground));
    box-shadow: 0 0.0625rem 0.1875rem 0 hsl(var(--shadow-color) / 0.3);
}

/* Responsive */
@media (max-width: 1200px) {
    .header-content {
        grid-template-columns: 1fr;
    }

    .header-left,
    .header-center,
    .header-right {
        justify-self: center;
    }

    .header-left {
        width: 100%;
        max-width: 32rem;
    }

    .team-info {
        flex: 1;
        min-width: 0;
    }

    .team-name-input {
        width: 100%;
    }

    .action-buttons {
        justify-content: center;
    }
}

@media (max-width: 640px) {
    .header {
        padding: 1rem;
    }

    .score-value {
        font-size: 1.5rem;
    }

    .header-left {
        flex-direction: column;
        align-items: stretch;
    }

    .team-info {
        width: 100%;
    }

    .team-name-input {
        width: 100%;
    }

    .settings-btn {
        align-self: center;
        margin-bottom: 0;
    }

    .action-buttons {
        flex-direction: column;
        width: 100%;
    }

    .action-buttons > * {
        width: 100%;
    }

    .save-actions {
        flex-direction: column;
    }
}
</style>
