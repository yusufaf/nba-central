<script setup lang="ts">
import { compareText } from "@/i18n/format";
import { ref, computed } from "vue";
import type { GM, NBATeam, SortDirection, DrawerSide } from "@/models/types";
import { CONFERENCE_FILTER_TEAMS } from "@/constants/constants";
import gmData from "@/assets/data/execs.json";
import nbaTeamsData from "@/assets/data/nbaTeams.json";
import { getRandomIndex, getWikipediaUrl } from "@/constants/utilities";
import ExternalLinksMenu from "@/components/ExternalLinksMenu.vue";
import { useCustomGMs } from "@/composables/useCustomGMs";
import { staffUUID } from "@/composables/useTeamPersistence";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuCheckboxItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
    Plus,
    UserCircle2,
    Trash2,
    Search,
    ArrowUp,
    ArrowDown,
    Shuffle,
    Edit2,
    Trash,
} from "lucide-vue-next";
import CustomStaffCreator from "./creator/CustomStaffCreator.vue";
import type { CustomGMPayload } from "./creator/types";
import type { StaffAppearance } from "@/constants/appearance";
import { track } from "@/lib/analytics";
import ConfirmDialog from "@/components/ui/confirm-dialog/ConfirmDialog.vue";
import { useI18n } from "vue-i18n";

const { t } = useI18n();

const props = defineProps<{
    selectedDrawerSide: DrawerSide;
}>();

const teamGM = defineModel<any>("teamGM");
const emit = defineEmits<{ customStaffSaved: [saved: { uuid: string; name: string; appearance: StaffAppearance }] }>();
const showGMDrawer = defineModel<boolean>("showGMDrawer");

const typedGMData = gmData as GM[];

const search = ref<string>("");

// Custom GMs
const { customGMs, createGM, updateGM, deleteGM: deleteCustomGM } = useCustomGMs();
const showCreateGMModal = ref<boolean>(false);
const editingGM = ref<GM | null>(null);
const creatorSaving = ref(false);
const showDeleteDialog = ref<boolean>(false);
const gmToDelete = ref<GM | null>(null);

// The values are ids: the sort and the filters keep them in any language.
const sortOptions = computed(() => [{ value: "Alphabetic", label: t("teamBuilder.drawer.sort.alphabetic") }]);

/* Sorting and Filtering */
const selectedSort = ref<string | null>(null);
const selectedFilters = ref<string[]>([]);
const gmFilters = computed(() => [
    { value: "Western Conference", label: t("teamBuilder.drawer.filter.west") },
    { value: "Eastern Conference", label: t("teamBuilder.drawer.filter.east") },
]);
// A GM matches a selected conference if any team on their resume is in it;
// multiple selected filters are OR-ed, same reasoning as ArenaSection.

// GM.teams entries aren't full team names like Arena's - execs.json gives
// "BOS (2003-21)" (Basketball-Reference abbreviation + year range) and
// the staff creator stores a bare abbreviation ("BOS"). Both need
// resolving to a full name before they mean anything against
// WESTERN_TEAMS/EASTERN_TEAMS.
const ABBR_TO_FULL_NAME: Record<string, string> = Object.fromEntries(
    (nbaTeamsData as NBATeam[]).map((team) => [team.abbr, team.name])
);
const teamAbbrToFullName = (entry: string): string | undefined =>
    ABBR_TO_FULL_NAME[entry.match(/^[A-Z]+/)?.[0] ?? ""];

const sortDirection = ref<SortDirection>("asc");

/* Computed Props */
const allGMs = computed(() => {
    const custom = customGMs.value.map(gm => ({ ...gm, isCustom: true }));
    const predefined = typedGMData;
    return [...custom, ...predefined];
});

const sortedGMData = computed(() => {
    const copyGMData = [...allGMs.value];

    const sortModifier = sortDirection.value === "asc" ? 1 : -1;

    switch (selectedSort.value) {
        case "Alphabetic":
            return copyGMData.sort((a: any, b: any) => {
                return sortModifier * compareText(a.name, b.name);
            });
        default:
            return allGMs.value;
    }
});

const filteredGMData = computed(() => {
    let copyGMData = [...sortedGMData.value];

    /* Apply search filter */
    if (search.value.trim()) {
        const searchLower = search.value.toLowerCase().trim();
        copyGMData = copyGMData.filter((gm: any) =>
            gm.name.toLowerCase().includes(searchLower)
        );
    }

    /* Apply checkbox filters - a GM matches if any of their teams is in a
       selected conference. */
    if (selectedFilters.value.length > 0) {
        copyGMData = copyGMData.filter((gm: GM) =>
            selectedFilters.value.some((filter) =>
                gm.teams?.some((entry) => {
                    const fullName = teamAbbrToFullName(entry);
                    return !!fullName && CONFERENCE_FILTER_TEAMS[filter]?.includes(fullName);
                })
            )
        );
    }

    return copyGMData;
});

const toggleSortDirection = () => {
    sortDirection.value = sortDirection.value === "asc" ? "desc" : "asc";
};

/* GM Select Logic */
const setGM = (gm: any) => {
    teamGM.value = gm;
    showGMDrawer.value = false;
};

const deleteGM = () => {
    teamGM.value = null;
};

const selectRandomGM = () => {
    const copyGMData = filteredGMData.value;
    const randomIndex = getRandomIndex(copyGMData);
    teamGM.value = copyGMData[randomIndex];
};

const toggleFilter = (filter: string) => {
    const index = selectedFilters.value.indexOf(filter);
    if (index > -1) {
        selectedFilters.value.splice(index, 1);
    } else {
        selectedFilters.value.push(filter);
    }
};

/* Custom GM Handlers */
const openCreateModal = () => {
    editingGM.value = null;
    showCreateGMModal.value = true;
};

const openEditModal = (gm: GM) => {
    editingGM.value = gm;
    showCreateGMModal.value = true;
};

const onCreatorSubmit = async (data: CustomGMPayload) => {
    const gmUUID = editingGM.value?.gmUUID;
    creatorSaving.value = true;
    try {
        const result = gmUUID ? await updateGM(gmUUID, data) : await createGM(data);
        if (!result) return;
        // Only a save that went through counts.
        track("creator_saved", {
            kind: "gm",
            mode: gmUUID ? "edit" : "create",
            frame: data.appearance.frame,
            outfit: data.appearance.outfit.style,
            age: data.appearance.ageLook,
        });
        if (gmUUID) emit("customStaffSaved", { uuid: gmUUID, name: data.name, appearance: data.appearance });
        showCreateGMModal.value = false;
        editingGM.value = null;
    } finally {
        creatorSaving.value = false;
    }
};

const openDeleteDialog = (gm: GM) => {
    gmToDelete.value = gm;
    showDeleteDialog.value = true;
};

const handleDeleteGM = async () => {
    if (!gmToDelete.value?.gmUUID) return;

    const gmUUID = gmToDelete.value.gmUUID;
    const gmName = gmToDelete.value.name;

    const result = await deleteCustomGM(gmUUID, gmName);
    if (result) {
        showDeleteDialog.value = false;
        gmToDelete.value = null;

        // Clear from team if currently selected
        if (staffUUID(teamGM.value) === gmUUID) {
            teamGM.value = null;
        }
    }
};
</script>

<template>
    <div>
        <div class="card-wrapper">
            <Card class="section-card border-0">
                <CardContent class="pt-6">
                <div class="card-title-section">
                    <h3 class="card-title">{{ t('teamBuilder.gm.title') }}</h3>
                </div>
                <Separator class="mb-4" />
                <div class="main-card-section">
                    <Button
                        v-if="!teamGM"
                        size="icon"
                        variant="outline"
                        class="rounded-full h-16 w-16"
                        @click="showGMDrawer = true"
                        :aria-label="t('teamBuilder.gm.add')"
                    >
                        <Plus class="h-8 w-8" aria-hidden="true" />
                    </Button>
                    <template v-else>
                        <UserCircle2 class="h-16 w-16 text-muted-foreground" />
                        <div class="flex items-center gap-2 mt-3">
                            <div class="gm-name !mt-0">{{ teamGM.name }}</div>
                            <ExternalLinksMenu
                                v-if="!teamGM.isCustom"
                                :links="[{ label: 'Wikipedia', url: getWikipediaUrl(teamGM.name) }]"
                            />
                        </div>
                    </template>
                </div>
                <Separator class="my-4" />
                <div class="flex justify-end">
                    <Button
                        @click="deleteGM"
                        variant="ghost"
                        size="icon"
                        :class="[
                            'text-destructive-strong hover:text-destructive-strong hover:bg-destructive/10',
                            { 'invisible pointer-events-none': !teamGM }
                        ]"
                    >
                        <Trash2 class="h-4 w-4" />
                    </Button>
                </div>
            </CardContent>
        </Card>
        </div>

        <Sheet v-model:open="showGMDrawer">
            <SheetContent
                :side="props.selectedDrawerSide"
                class="w-[28rem] flex flex-col"
            >
                <SheetHeader>
                    <SheetTitle class="text-foreground text-xl">{{ t('teamBuilder.gm.drawerTitle') }}</SheetTitle>
                </SheetHeader>

                <!-- Create Custom GM Button -->
                <Button
                    @click="openCreateModal"
                    class="mt-4 mx-1 w-auto"
                    variant="default"
                >
                    <Plus class="h-4 w-4 mr-2" />
                    {{ t('teamBuilder.gm.createCustom') }}
                </Button>

                <div class="drawer-header-controls">
                    <!-- Search -->
                    <div class="relative search-wrapper">
                        <Input
                            v-model="search"
                            :placeholder="t('teamBuilder.gm.search')"
                            type="search"
                            class="pr-10 h-11 focus-visible:ring-offset-0 outline-offset-[-0.125rem]"
                        />
                        <Search class="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    </div>

                    <!-- Sort Controls -->
                    <div class="control-row">
                        <div class="sort-button-group">
                            <Button
                                @click="toggleSortDirection"
                                size="icon"
                                variant="outline"
                                class="sort-direction-btn"
                                :title="sortDirection === 'asc' ? t('teamBuilder.drawer.ascending') : t('teamBuilder.drawer.descending')"
                            >
                                <ArrowUp v-if="sortDirection === 'asc'" class="h-4 w-4" />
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
                                    <span v-if="selectedFilters.length > 0" class="ml-2 text-xs bg-primary-foreground text-primary rounded-full px-2 py-0.5">
                                        {{ selectedFilters.length }}
                                    </span>
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                class="bg-surface-raised border-2 shadow-xl"
                                :side-offset="8"
                            >
                                <DropdownMenuCheckboxItem
                                    v-for="filter in gmFilters"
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
                            :title="t('teamBuilder.gm.random')"
                            @click="selectRandomGM"
                            class="rounded-full shrink-0 w-11 h-11"
                        >
                            <Shuffle class="h-4 w-4" />
                        </Button>
                    </div>
                </div>

                <Separator class="my-4 flex-shrink-0" />

                <ScrollArea class="flex-1 overflow-auto">
                    <!-- Empty State -->
                    <div v-if="filteredGMData.length === 0" class="flex flex-col items-center justify-center py-12 px-4 text-center">
                        <UserCircle2 class="h-16 w-16 text-muted-foreground/50 mb-4" />
                        <h3 class="text-lg font-semibold text-foreground mb-2">{{ t('teamBuilder.gm.none') }}</h3>
                        <p class="text-sm text-muted-foreground">
                            {{ t('teamBuilder.drawer.emptyHint') }}
                        </p>
                    </div>

                    <!-- GM List -->
                    <div v-else class="gm-list pr-2">
                        <div
                            v-for="(gm, index) in filteredGMData"
                            :key="index"
                            class="gm-item p-4 rounded-lg transition-all relative group"
                        >
                            <div
                                @click="() => setGM(gm)"
                                class="cursor-pointer flex items-center justify-between gap-2"
                            >
                                <div class="flex items-center gap-2 flex-1">
                                    <div class="gm-name-improved font-bold text-base">{{ gm.name }}</div>
                                    <Badge v-if="gm.isCustom" variant="secondary" class="text-xs">
                                        {{ t('teamBuilder.drawer.custom') }}
                                    </Badge>
                                </div>

                                <!-- Edit/Delete buttons for custom GMs -->
                                <div
                                    v-if="gm.isCustom"
                                    class="flex items-center gap-1 opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
                                    @click.stop
                                >
                                    <!-- Hidden until hover only where hovering is possible: touch
                                         and keyboard users always need to reach them. -->
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        class="h-8 w-8 hover:bg-primary/20"
                                        :aria-label="t('teamBuilder.drawer.edit', { name: gm.name })"
                                        @click="openEditModal(gm)"
                                    >
                                        <Edit2 class="h-4 w-4" aria-hidden="true" />
                                    </Button>
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        class="h-8 w-8 hover:bg-destructive/20 hover:text-destructive-strong"
                                        :aria-label="t('teamBuilder.drawer.delete', { name: gm.name })"
                                        @click="openDeleteDialog(gm)"
                                    >
                                        <Trash class="h-4 w-4" aria-hidden="true" />
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                </ScrollArea>
            </SheetContent>
        </Sheet>

        <!-- Create/Edit GM: the creator in staff mode -->
        <CustomStaffCreator
            v-model:open="showCreateGMModal"
            kind="gm"
            :editing="editingGM"
            :saving="creatorSaving"
            @submit="(data) => onCreatorSubmit(data as CustomGMPayload)"
        />

        <!-- Delete Confirmation Dialog -->
        <ConfirmDialog
            v-model:open="showDeleteDialog"
            :title="t('teamBuilder.gm.deleteDialog.title')"
            :description="t('teamBuilder.gm.deleteDialog.body', { name: gmToDelete?.name ?? '' })"
            :confirm-text="t('common.delete')"
            variant="destructive"
            @confirm="handleDeleteGM"
        />
    </div>
</template>

<style scoped>
.card-wrapper {
    border-radius: 0.5rem;
    border: 0.125rem solid;
    border-color: hsl(var(--primary) / 0.5);
    transition: border-color 0.2s ease, box-shadow 0.2s ease;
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

.gm-name {
    margin-top: 0.75rem;
    font-size: 1rem;
    font-weight: 500;
    text-align: center;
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

/* GM list spacing */
.gm-list {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
}

.gm-item {
    background-color: hsl(var(--card));
    border: 0.0625rem solid hsl(var(--border));
    transition: all 0.2s ease;
}

.gm-item:hover {
    background-color: hsl(var(--accent) / 0.15);
    border-color: hsl(var(--primary) / 0.5);
    box-shadow: 0 0.125rem 0.5rem hsl(var(--shadow-color) / 0.15);
}

.gm-name-improved {
    color: hsl(var(--foreground));
    line-height: 1.3;
}
</style>
