<script setup lang="ts">
import { compareText, formatPercent, formatPercentValue } from '@/i18n/format';
import { ref, computed } from 'vue';
import type { Coach, SortDirection, DrawerSide } from '@/models/types';
import { currentSeasonEndYear } from '@/utils/season';
import coachesData from '@/assets/data/coaches.json';
import { getRandomIndex, getWikipediaUrl } from '@/constants/utilities';
import ExternalLinksMenu from '@/components/ExternalLinksMenu.vue';
import { useCustomCoaches } from '@/composables/useCustomCoaches';
import { staffUUID } from '@/composables/useTeamPersistence';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuCheckboxItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    Plus,
    UserCircle2,
    Trash2,
    Search,
    ArrowUp,
    ArrowDown,
    Shuffle,
    Star,
    Trophy,
    Calendar,
    Edit2,
    Trash,
} from 'lucide-vue-next';
import CustomStaffCreator from './creator/CustomStaffCreator.vue';
import type { CustomCoachPayload } from './creator/types';
import type { StaffAppearance } from '@/constants/appearance';
import { track } from '@/lib/analytics';
import ConfirmDialog from '@/components/ui/confirm-dialog/ConfirmDialog.vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();

const props = defineProps<{
    selectedDrawerSide: DrawerSide;
}>();

const teamCoach = defineModel<Coach | null>('teamCoach');
const emit = defineEmits<{ customStaffSaved: [saved: { uuid: string; name: string; appearance: StaffAppearance }] }>();
const showCoachDrawer = defineModel<boolean>('showCoachDrawer');

const typedCoachesData = coachesData as Coach[];

const search = ref<string>('');

// Custom Coaches
const { customCoaches, createCoach, updateCoach, deleteCoach: deleteCustomCoach } = useCustomCoaches();
const showCreateCoachModal = ref<boolean>(false);
const editingCoach = ref<Coach | null>(null);
const creatorSaving = ref(false);
const showDeleteDialog = ref<boolean>(false);
const coachToDelete = ref<Coach | null>(null);

// The values are ids: the sort below and the selection keep them in any language.
const sortOptions = computed(() => [
    { value: 'Alphabetic', label: t('teamBuilder.drawer.sort.alphabetic') },
    { value: 'Win Percentage', label: t('teamBuilder.drawer.sort.winPct') },
    { value: 'Playoff Win Percentage', label: t('teamBuilder.drawer.sort.playoffWinPct') },
    { value: 'Championships', label: t('teamBuilder.drawer.sort.championships') },
    { value: 'Years Coached', label: t('teamBuilder.drawer.sort.yearsCoached') },
    { value: 'Year Started Coaching', label: t('teamBuilder.drawer.sort.yearStarted') },
]);

/* Sorting and Filtering */
const selectedSort = ref<string | null>(null);
const selectedFilters = ref<string[]>([]);
const coachFilters = computed(() => [
    { value: 'Current Season Only', label: t('teamBuilder.coach.filter.currentSeason') },
    { value: 'Hall of Famer', label: t('teamBuilder.coach.filter.hallOfFamer') },
]);

const sortDirection = ref<SortDirection>('asc');

/* Computed Props */
const allCoaches = computed(() => {
    const custom = customCoaches.value.map(coach => ({ ...coach, isCustom: true }));
    const predefined = typedCoachesData;
    return [...custom, ...predefined];
});

const sortedCoachesData = computed(() => {
    const copyCoachData = [...allCoaches.value];

    const sortModifier = sortDirection.value === 'asc' ? 1 : -1;

    switch (selectedSort.value) {
        case 'Alphabetic':
            return copyCoachData.sort((a: Coach, b: Coach) => {
                return sortModifier * compareText(a.name, b.name);
            });
        case 'Win Percentage':
            return copyCoachData.sort((a: Coach, b: Coach) => {
                const result =
                    parseFloat(a.wlPercent) - parseFloat(b.wlPercent);
                return sortModifier * result;
            });
        case 'Playoff Win Percentage':
            return copyCoachData.sort((a: Coach, b: Coach) => {
                const result =
                    parseFloat(a.playoffWLPercent) -
                    parseFloat(b.playoffWLPercent);
                return sortModifier * result;
            });
        case 'Championships':
            return copyCoachData.sort((a: Coach, b: Coach) => {
                const result = a.championships - b.championships;
                return sortModifier * result;
            });
        case 'Years Coached':
            return copyCoachData.sort((a: Coach, b: Coach) => {
                const aDiff = a.to - a.from;
                const bDIff = b.to - b.from;
                return sortModifier * (aDiff - bDIff);
            });
        case 'Year Started Coaching':
            return copyCoachData.sort((a: Coach, b: Coach) => {
                return sortModifier * (a.from - b.from);
            });
        default:
            return allCoaches.value;
    }
});

const filteredCoachesData = computed(() => {
    let copyCoachData = [...sortedCoachesData.value];

    /* Apply search filter */
    if (search.value.trim()) {
        const searchLower = search.value.toLowerCase().trim();
        copyCoachData = copyCoachData.filter((coach: Coach) =>
            coach.name.toLowerCase().includes(searchLower),
        );
    }

    /* Apply checkbox filters - both are AND-ed: they're independent facets
       (still coaching vs. career honor), not mutually-exclusive categories
       like ArenaSection/GMSection's conference filters, so a coach ticking
       both wants the intersection, not the union. */
    if (selectedFilters.value.length > 0) {
        const seasonEndYear = currentSeasonEndYear();
        copyCoachData = copyCoachData.filter((coach: Coach) => {
            const { name, to } = coach;
            const isHallOfFamer = name.endsWith('*');
            // coaches.json's `to` is a season-end year (the 2026-27 season
            // is `to: 2027`), so compare against the current season's end year.
            const isCurrentSeason = to === seasonEndYear;

            if (selectedFilters.value.includes('Hall of Famer')) {
                if (!isHallOfFamer) {
                    return false;
                }
            }

            if (selectedFilters.value.includes('Current Season Only')) {
                if (!isCurrentSeason) {
                    return false;
                }
            }
            return true;
        });
    }

    return copyCoachData;
});

const toggleSortDirection = () => {
    sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc';
};

/* Coach Select Logic */
const setCoach = (coach: any) => {
    teamCoach.value = coach;
    showCoachDrawer.value = false;
};

const deleteCoach = () => {
    teamCoach.value = null;
};

function coachWinPercent(wlPercent: string | number) {
    if (typeof wlPercent === 'number') {
        return formatPercentValue(0);
    }

    return formatPercent(parseFloat(wlPercent), 1);
}

const selectRandomCoach = () => {
    const copyCoachData = filteredCoachesData.value;
    const randomIndex = getRandomIndex(copyCoachData);
    teamCoach.value = copyCoachData[randomIndex];
};

const toggleFilter = (filter: string) => {
    const index = selectedFilters.value.indexOf(filter);
    if (index > -1) {
        selectedFilters.value.splice(index, 1);
    } else {
        selectedFilters.value.push(filter);
    }
};

/* Custom Coach Handlers */
const openCreateModal = () => {
    editingCoach.value = null;
    showCreateCoachModal.value = true;
};

const openEditModal = (coach: Coach) => {
    editingCoach.value = coach;
    showCreateCoachModal.value = true;
};

const onCreatorSubmit = async (data: CustomCoachPayload) => {
    const coachUUID = editingCoach.value?.coachUUID;
    creatorSaving.value = true;
    try {
        const result = coachUUID ? await updateCoach(coachUUID, data) : await createCoach(data);
        if (!result) return;
        // Only a save that went through counts.
        track('creator_saved', {
            kind: 'coach',
            mode: coachUUID ? 'edit' : 'create',
            frame: data.appearance.frame,
            outfit: data.appearance.outfit.style,
            age: data.appearance.ageLook,
        });
        if (coachUUID) emit('customStaffSaved', { uuid: coachUUID, name: data.name, appearance: data.appearance });
        showCreateCoachModal.value = false;
        editingCoach.value = null;
    } finally {
        creatorSaving.value = false;
    }
};

const openDeleteDialog = (coach: Coach) => {
    coachToDelete.value = coach;
    showDeleteDialog.value = true;
};

const handleDeleteCoach = async () => {
    if (!coachToDelete.value?.coachUUID) return;

    const coachUUID = coachToDelete.value.coachUUID;
    const coachName = coachToDelete.value.name;

    const result = await deleteCustomCoach(coachUUID, coachName);
    if (result) {
        showDeleteDialog.value = false;
        coachToDelete.value = null;

        // Clear from team if currently selected
        if (staffUUID(teamCoach.value) === coachUUID) {
            teamCoach.value = null;
        }
    }
};

const isHallOfFamer = (coachName: string) => coachName.endsWith('*');

const honours = (coach: Coach) =>
    t('teamBuilder.coach.honours', {
        championships: t('teamBuilder.coach.championships', { count: coach.championships }, coach.championships),
        confTitles: t('teamBuilder.coach.confTitles', { count: coach.confTitles }, coach.confTitles),
    });

// A custom coach stores its specialty as an id ('Offensive'…).
const specialtyLabel = (specialty: string | undefined) => {
    switch (specialty) {
        case 'Offensive':
            return t('teamBuilder.coach.specialty.offensive');
        case 'Defensive':
            return t('teamBuilder.coach.specialty.defensive');
        case 'Balanced':
            return t('teamBuilder.coach.specialty.balanced');
        default:
            return specialty ?? '';
    }
};

const getCleanName = (coachName: string) => coachName.replace(/\*$/, '').trim();
</script>

<template>
    <div>
        <div class="card-wrapper">
            <Card class="section-card border-0">
                <CardContent class="pt-6">
                    <div class="card-title-section">
                        <h3 class="card-title">{{ t('teamBuilder.coach.title') }}</h3>
                    </div>
                    <Separator class="mb-4" />
                    <div class="main-card-section">
                        <Button
                            v-if="!teamCoach"
                            size="icon"
                            variant="outline"
                            class="rounded-full h-16 w-16"
                            @click="showCoachDrawer = true"
                            :aria-label="t('teamBuilder.coach.add')"
                        >
                            <Plus class="h-8 w-8" aria-hidden="true" />
                        </Button>
                        <template v-else>
                            <UserCircle2
                                class="h-16 w-16 text-muted-foreground"
                            />
                            <div class="flex items-center gap-2 mt-3">
                                <div class="coach-card-name">
                                    {{ getCleanName(teamCoach.name ?? '') }}
                                </div>
                                <Star
                                    v-if="isHallOfFamer(teamCoach.name ?? '')"
                                    class="h-4 w-4 text-yellow-500 fill-yellow-500 self-center"
                                    :title="t('teamBuilder.coach.hallOfFame')"
                                />
                                <ExternalLinksMenu
                                    v-if="!teamCoach.isCustom"
                                    :links="[{ label: 'Wikipedia', url: getWikipediaUrl(getCleanName(teamCoach.name ?? '')) }]"
                                />
                            </div>
                        </template>
                    </div>
                    <Separator class="my-4" />
                    <div class="flex justify-end">
                        <Button
                            @click="deleteCoach"
                            variant="ghost"
                            size="icon"
                            :class="[
                                'text-destructive-strong hover:text-destructive-strong hover:bg-destructive/10',
                                { 'invisible pointer-events-none': !teamCoach }
                            ]"
                        >
                            <Trash2 class="h-4 w-4" />
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </div>

        <Sheet v-model:open="showCoachDrawer">
            <SheetContent
                :side="props.selectedDrawerSide"
                class="w-[28rem] flex flex-col"
            >
                <SheetHeader>
                    <SheetTitle class="text-foreground text-xl"
                        >{{ t('teamBuilder.coach.drawerTitle') }}</SheetTitle
                    >
                </SheetHeader>

                <!-- Create Custom Coach Button -->
                <Button
                    @click="openCreateModal"
                    class="mt-4 mx-1 w-auto"
                    variant="default"
                >
                    <Plus class="h-4 w-4 mr-2" />
                    {{ t('teamBuilder.coach.createCustom') }}
                </Button>

                <div class="drawer-header-controls">
                    <!-- Search -->
                    <div class="relative search-wrapper">
                        <Input
                            v-model="search"
                            :placeholder="t('teamBuilder.coach.search')"
                            type="search"
                            class="pr-10 h-11 focus-visible:ring-offset-0 outline-offset-[-0.125rem]"
                        />
                        <Search
                            class="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
                        />
                    </div>

                    <!-- Sort Controls -->
                    <div class="control-row">
                        <div class="sort-button-group">
                            <Button
                                @click="toggleSortDirection"
                                size="icon"
                                variant="outline"
                                class="sort-direction-btn"
                                :title="
                                    sortDirection === 'asc'
                                        ? t('teamBuilder.drawer.ascending')
                                        : t('teamBuilder.drawer.descending')
                                "
                            >
                                <ArrowUp
                                    v-if="sortDirection === 'asc'"
                                    class="h-4 w-4"
                                />
                                <ArrowDown v-else class="h-4 w-4" />
                            </Button>
                            <Select v-model="selectedSort">
                                <SelectTrigger class="sort-select-trigger">
                                    <SelectValue :placeholder="t('teamBuilder.drawer.sortBy')" />
                                </SelectTrigger>
                                <SelectContent
                                    class="bg-surface-raised border-2 shadow-xl"
                                    position="popper"
                                    :side-offset="8"
                                >
                                    <SelectItem
                                        v-for="option in sortOptions"
                                        :key="option.value"
                                        :value="option.value"
                                        class="cursor-pointer hover:!bg-accent focus:!bg-accent"
                                    >
                                        {{ option.label }}
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <!-- Filter Controls -->
                    <div class="flex items-center gap-3 control-row">
                        <DropdownMenu>
                            <DropdownMenuTrigger as-child>
                                <Button variant="default" class="flex-1 h-11">
                                    {{ t('teamBuilder.drawer.filters') }}
                                    <span
                                        v-if="selectedFilters.length > 0"
                                        class="ml-2 text-xs bg-primary-foreground text-primary rounded-full px-2 py-0.5"
                                    >
                                        {{ selectedFilters.length }}
                                    </span>
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                class="bg-surface-raised border-2 shadow-xl"
                                :side-offset="8"
                            >
                                <DropdownMenuCheckboxItem
                                    v-for="filter in coachFilters"
                                    :key="filter.value"
                                    :model-value="selectedFilters.includes(filter.value)"
                                    @update:model-value="() => toggleFilter(filter.value)"
                                    class="cursor-pointer focus:!bg-accent"
                                >
                                    {{ filter.label }}
                                </DropdownMenuCheckboxItem>
                            </DropdownMenuContent>
                        </DropdownMenu>

                        <Button
                            size="icon"
                            variant="default"
                            :title="t('teamBuilder.coach.random')"
                            @click="selectRandomCoach"
                            class="rounded-full shrink-0 w-11 h-11"
                        >
                            <Shuffle class="h-4 w-4" />
                        </Button>
                    </div>

                    <!-- Hall of Fame Legend -->
                    <div class="flex items-center justify-center gap-2 pt-2">
                        <Star class="h-4 w-4 text-yellow-500 fill-yellow-500" />
                        <span class="text-sm font-medium text-muted-foreground"
                            >{{ t('teamBuilder.coach.legend') }}</span
                        >
                    </div>
                </div>

                <Separator class="my-4 flex-shrink-0" />

                <ScrollArea class="flex-1 overflow-auto">
                    <!-- Empty State -->
                    <div
                        v-if="filteredCoachesData.length === 0"
                        class="flex flex-col items-center justify-center py-12 px-4 text-center"
                    >
                        <UserCircle2
                            class="h-16 w-16 text-muted-foreground/50 mb-4"
                        />
                        <h3 class="text-lg font-semibold text-foreground mb-2">
                            {{ t('teamBuilder.coach.none') }}
                        </h3>
                        <p class="text-sm text-muted-foreground">
                            {{ t('teamBuilder.drawer.emptyHint') }}
                        </p>
                    </div>

                    <!-- Coach List -->
                    <div v-else class="coach-list pr-2">
                        <div
                            v-for="coach in filteredCoachesData"
                            :key="coach.coachUUID || coach.rank"
                            class="coach-item p-4 rounded-lg transition-all relative group"
                        >
                            <div
                                @click="() => setCoach(coach)"
                                class="cursor-pointer"
                            >
                                <!-- Coach Header -->
                                <div class="flex items-center justify-between gap-2 mb-3">
                                    <div class="flex items-center gap-2 flex-1">
                                        <h3 class="coach-list-item-name">
                                            {{ getCleanName(coach.name) }}
                                        </h3>
                                        <Badge v-if="coach.isCustom" variant="secondary" class="text-xs">
                                            {{ t('teamBuilder.drawer.custom') }}
                                        </Badge>
                                        <Star
                                            v-if="isHallOfFamer(coach.name)"
                                            class="h-4 w-4 text-yellow-500 fill-yellow-500 flex-shrink-0 self-center"
                                            :title="t('teamBuilder.coach.hallOfFame')"
                                        />
                                    </div>

                                    <!-- Edit/Delete buttons for custom coaches -->
                                    <div
                                        v-if="coach.isCustom"
                                        class="flex items-center gap-1 opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
                                        @click.stop
                                    >
                                        <!-- Hidden until hover only where hovering is possible: touch
                                             and keyboard users always need to reach them. -->
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            class="h-8 w-8 hover:bg-primary/20"
                                            :aria-label="t('teamBuilder.drawer.edit', { name: coach.name })"
                                            @click="openEditModal(coach)"
                                        >
                                            <Edit2 class="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            class="h-8 w-8 hover:bg-destructive/20 hover:text-destructive-strong"
                                            :aria-label="t('teamBuilder.drawer.delete', { name: coach.name })"
                                            @click="openDeleteDialog(coach)"
                                        >
                                            <Trash class="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            <!-- Custom Coach Stats -->
                            <div v-if="coach.isCustom" class="grid grid-cols-1 gap-2">
                                <div class="stats-row">
                                    <span class="stats-label">{{ t('teamBuilder.coach.overallRating') }}</span>
                                    <span class="stats-value font-bold text-primary-strong">{{ coach.overallRating }}</span>
                                </div>
                                <div class="stats-row">
                                    <span class="stats-label">{{ t('teamBuilder.coach.specialtyLabel') }}</span>
                                    <span class="stats-value">{{ specialtyLabel(coach.specialty) }}</span>
                                </div>
                            </div>

                            <!-- Predefined Coach Stats -->
                            <div v-else class="grid grid-cols-1 gap-2">
                                <!-- Regular Season -->
                                <div class="stats-row">
                                    <span class="stats-label"
                                        >{{ t('teamBuilder.coach.regularSeason') }}</span
                                    >
                                    <span class="stats-value"
                                        >{{ coach.w }} - {{ coach.l }} ({{
                                            coachWinPercent(coach.wlPercent)
                                        }})</span
                                    >
                                </div>

                                <!-- Playoffs -->
                                <div class="stats-row">
                                    <span class="stats-label">{{ t('teamBuilder.coach.playoffs') }}</span>
                                    <span class="stats-value"
                                        >{{ coach.playoffW }} -
                                        {{ coach.playoffL }} ({{
                                            coachWinPercent(
                                                coach.playoffWLPercent,
                                            )
                                        }})</span
                                    >
                                </div>

                                <!-- Championships -->
                                <div class="stats-row items-center gap-1.5">
                                    <Trophy
                                        class="h-3.5 w-3.5 text-yellow-500"
                                    />
                                    <span class="stats-value">{{ honours(coach) }}</span>
                                </div>

                                <!-- Years -->
                                <div class="stats-row items-center gap-1.5">
                                    <Calendar
                                        class="h-3.5 w-3.5 text-muted-foreground"
                                    />
                                    <span class="stats-value"
                                        >{{ coach.from }} - {{ coach.to }}</span
                                    >
                                </div>
                            </div>
                        </div>
                    </div>
                </ScrollArea>
            </SheetContent>
        </Sheet>

        <!-- Create/Edit Coach: the creator in staff mode -->
        <CustomStaffCreator
            v-model:open="showCreateCoachModal"
            kind="coach"
            :editing="editingCoach"
            :saving="creatorSaving"
            @submit="(data) => onCreatorSubmit(data as CustomCoachPayload)"
        />

        <!-- Delete Confirmation Dialog -->
        <ConfirmDialog
            v-model:open="showDeleteDialog"
            :title="t('teamBuilder.coach.deleteDialog.title')"
            :description="t('teamBuilder.coach.deleteDialog.body', { name: coachToDelete?.name ?? '' })"
            :confirm-text="t('common.delete')"
            variant="destructive"
            @confirm="handleDeleteCoach"
        />
    </div>
</template>

<style scoped>
.card-wrapper {
    border-radius: 0.5rem;
    border: 0.125rem solid;
    border-color: hsl(var(--primary) / 0.5);
    transition:
        border-color 0.2s ease,
        box-shadow 0.2s ease;
}

.card-wrapper:hover {
    border-color: hsl(var(--primary-strong));
    box-shadow: 0 0 0.5rem hsl(var(--primary) / 0.3);
}


.card-title-section {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1rem;
}

.card-title {
    font-size: 1.125rem;
    font-weight: 600;
    color: hsl(var(--foreground));
}

.main-card-section {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    min-height: 10rem;
}

.coach-item {
    background-color: hsl(var(--card));
    border: 0.0625rem solid hsl(var(--border));
    transition: all 0.2s ease;
}

.coach-item:hover {
    background-color: hsl(var(--accent) / 0.15);
    border-color: hsl(var(--primary) / 0.5);
    box-shadow: 0 0.125rem 0.5rem hsl(var(--shadow-color) / 0.15);
}

/* Coach name displayed on the main card after selection */
.coach-card-name {
    font-size: 1rem;
    font-weight: 500;
    text-align: center;
    color: hsl(var(--foreground));
    line-height: 1.3;
}

/* Coach names in the drawer selection list */
.coach-list-item-name {
    font-size: 1rem;
    font-weight: 700;
    color: hsl(var(--foreground));
    line-height: 1.3;
}

.stats-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.875rem;
}

.stats-label {
    font-weight: 600;
    color: hsl(var(--muted-foreground));
    min-width: fit-content;
}

.stats-value {
    color: hsl(var(--foreground) / 0.9);
}

/* Drawer controls spacing */
.drawer-header-controls {
    margin-top: 1.5rem;
    padding: 0 0.25rem;
}

.search-wrapper {
    margin-bottom: 1.25rem;
    isolation: isolate;
}

.search-wrapper :deep(input:focus) {
    outline-offset: -0.125rem;
}

.control-row {
    margin-bottom: 1.5rem;
}

/* Coach list spacing */
.coach-list {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
}

/* Sort button group */
.sort-button-group {
    display: flex;
    gap: 0.5rem;
    width: 100%;
}

.sort-direction-btn {
    flex-shrink: 0;
    width: 2.75rem;
    height: 2.75rem;
}

.sort-select-trigger {
    flex: 1;
    height: 2.75rem;
}
</style>
