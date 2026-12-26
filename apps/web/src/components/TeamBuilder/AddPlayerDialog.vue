<script setup lang="ts">
import { compareText } from '@/i18n/format';
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useDebounceFn } from '@vueuse/core';
import type { DrawerSide } from '@/models/types';
import type { PlayerRecord } from '@/models/api';
import { compareTeamNames, sizeLine, toBuilderPlayer } from '@/utils/builderPlayer';
import { dataApi } from '@/network/api';
import { ratingTier, ratingSourceKey } from '@/constants/ratings';
import { playsPosition } from '@/constants/positions';
import { useCustomPlayers } from '@/composables/useCustomPlayers';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Search,
  ArrowUp,
  ArrowDown,
  Plus,
  Edit2,
  Trash,
} from 'lucide-vue-next';
import CustomPlayerCreator from './creator/CustomPlayerCreator.vue';
import type { CustomPlayerPayload } from './creator/types';
import { track } from '@/lib/analytics';
import type { PersonAppearance } from '@/constants/appearance';
import ConfirmDialog from '@/components/ui/confirm-dialog/ConfirmDialog.vue';

interface Props {
  open: boolean;
  position?: string;
  slotIndex?: number;
  selectedDrawerSide: DrawerSide;
}

const props = withDefaults(defineProps<Props>(), {
  position: undefined,
  slotIndex: undefined,
});

const emit = defineEmits<{
  'update:open': [value: boolean];
  'select': [player: any];
  // An edited custom player's new look, so a team showing them can follow.
  'customPlayerSaved': [saved: { playerUUID: string; appearance: PersonAppearance }];
}>();

const { t } = useI18n();

const search = ref('');
const searchList = ref<PlayerRecord[]>([]);
const searchLoading = ref(false);
const selectedPosition = ref<string>('All');
const selectedSort = ref<string>('');
const sortDirection = ref<'asc' | 'desc'>('asc');

// Custom Players
const { customPlayers, createPlayer, updatePlayer, deletePlayer: deleteCustomPlayer } = useCustomPlayers();
const showCreatePlayerModal = ref<boolean>(false);
const editingPlayer = ref<any>(null);
const creatorSaving = ref(false);
const showDeleteDialog = ref<boolean>(false);
const playerToDelete = ref<any>(null);

const POSITION_FILTERS = ['All', 'PG', 'SG', 'SF', 'PF', 'C'];
const SORT_OPTIONS = [
  { value: 'Alphabetic', labelKey: 'teamBuilder.addPlayer.sort.alphabetic' },
  { value: 'Team Name', labelKey: 'teamBuilder.addPlayer.sort.teamName' },
  { value: 'Rating', labelKey: 'teamBuilder.addPlayer.sort.rating' },
];

// The pool is ~5.4k players; a name search that matches hundreds of them is a
// browsing action, not a lookup. Cap what we pull back per keystroke batch.
const SEARCH_RESULT_LIMIT = 100;

const sheetModel = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value),
});

const toggleSortDirection = () => {
  sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc';
};

const playerRating = (player: any): number | null =>
  player.rating ?? player.overallRating ?? null;

const searchListResults = computed(() => {
  // Map custom players to match the structure
  const customPlayersMapped = customPlayers.value.map((player: any) => ({
    ...player,
    fullName: player.name,
    heightAndWeight: sizeLine(player.heightFeet, player.heightInches, player.weightPounds),
    isCustom: true,
  }));

  const apiResults = searchList.value.map(toBuilderPlayer);

  // Merge custom players at the top
  let results = [...customPlayersMapped, ...apiResults];

  // Filter by position
  if (selectedPosition.value && selectedPosition.value !== 'All') {
    results = results.filter(p => playsPosition(p, selectedPosition.value));
  }

  // Sort
  const sortModifier: 1 | -1 = sortDirection.value === 'asc' ? 1 : -1;

  if (selectedSort.value === 'Alphabetic') {
    results.sort((a, b) => sortModifier * compareText(a.fullName, b.fullName));
  } else if (selectedSort.value === 'Team Name') {
    results.sort((a, b) => compareTeamNames(a, b, sortModifier));
  } else if (selectedSort.value === 'Rating') {
    // Unrated players sink in both directions - most of the pool has no 2K
    // rating, and an absent rating isn't a zero.
    results.sort((a, b) => {
      const aRating = playerRating(a);
      const bRating = playerRating(b);
      if (aRating === null && bRating === null) return 0;
      if (aRating === null) return 1;
      if (bRating === null) return -1;
      return sortModifier * (aRating - bRating);
    });
  }

  return results;
});

watch(
  search,
  useDebounceFn(async () => {
    const searchedPlayer = search.value;

    if (searchedPlayer) {
      searchLoading.value = true;
      searchList.value = [];

      try {
        const { data } = await dataApi.getPlayers({
          search: searchedPlayer,
          limit: SEARCH_RESULT_LIMIT,
        });
        // Drop the response if the user typed again while it was in flight.
        if (search.value !== searchedPlayer) return;
        searchList.value = data;
      } catch (error) {
        if (search.value !== searchedPlayer) return;
        console.error('Error searching players: ', error);
      } finally {
        if (search.value === searchedPlayer) searchLoading.value = false;
      }
    } else {
      searchList.value = [];
    }
  }, 600),
);

const handleSelect = (player: any) => {
  emit('select', player);
  sheetModel.value = false;
  search.value = '';
  searchList.value = [];
};

const getPlayerInitials = (player: any) => {
  if (player.isCustom) {
    const names = player.name.split(' ');
    return names.length > 1 ? `${names[0][0]}${names[names.length - 1][0]}` : player.name.substring(0, 2).toUpperCase();
  }
  return `${player.first_name[0]}${player.last_name[0]}`;
};

/* Custom Player Handlers */
const openCreateModal = () => {
  editingPlayer.value = null;
  showCreatePlayerModal.value = true;
};

const openEditModal = (player: any) => {
  editingPlayer.value = player;
  showCreatePlayerModal.value = true;
};

const onCreatorSubmit = async (data: CustomPlayerPayload) => {
  const playerUUID: string | undefined = editingPlayer.value?.playerUUID;
  creatorSaving.value = true;
  try {
    const result = playerUUID ? await updatePlayer(playerUUID, data) : await createPlayer(data);
    if (!result) return;
    // Only a save that went through counts.
    track('creator_saved', {
      kind: 'player',
      mode: playerUUID ? 'edit' : 'create',
      frame: data.appearance.frame,
      hair: data.appearance.hair.style,
      pose: data.appearance.pose,
      accessories: data.appearance.accessories.length,
    });
    if (playerUUID) emit('customPlayerSaved', { playerUUID, appearance: data.appearance });
    showCreatePlayerModal.value = false;
    editingPlayer.value = null;
  } finally {
    creatorSaving.value = false;
  }
};

const openDeleteDialog = (player: any) => {
  playerToDelete.value = player;
  showDeleteDialog.value = true;
};

const handleDeletePlayer = async () => {
  if (!playerToDelete.value?.playerUUID) return;

  const playerUUID = playerToDelete.value.playerUUID;
  const playerName = playerToDelete.value.name;

  const result = await deleteCustomPlayer(playerUUID, playerName);
  if (result) {
    showDeleteDialog.value = false;
    playerToDelete.value = null;
  }
};
</script>

<template>
  <Sheet v-model:open="sheetModel">
    <SheetContent
      :side="props.selectedDrawerSide"
      class="w-[28rem] flex flex-col"
    >
      <SheetHeader>
        <SheetTitle class="text-foreground text-xl">{{ t('teamBuilder.addPlayer.title') }}</SheetTitle>
      </SheetHeader>

      <!-- Create Custom Player Button -->
      <Button
        @click="openCreateModal"
        class="mt-4 mx-1 w-auto"
        variant="default"
      >
        <Plus class="h-4 w-4 mr-2" />
        {{ t('teamBuilder.addPlayer.createCustom') }}
      </Button>

      <div class="drawer-header-controls">
        <div class="relative group mb-6">
          <Input
            v-model="search"
            :placeholder="t('teamBuilder.addPlayer.searchPlaceholder')"
            type="search"
            class="pr-10 h-12 border-2 border-primary/30 bg-background/50 focus:border-primary-strong focus-visible:ring-2 focus-visible:ring-primary-strong/30 placeholder:text-muted-foreground/60"
          />
          <Search class="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-primary-strong group-focus-within:text-primary-strong transition-colors" />
        </div>

        <div class="flex items-center gap-3 p-3 rounded-lg bg-background/30 border border-border/30">
          <Button
            @click="toggleSortDirection"
            size="icon"
            variant="outline"
            class="shrink-0 h-11 w-11 border-2 border-primary/50 bg-primary/10 hover:bg-primary/25 hover:border-primary-strong shadow-sm transition-all"
          >
            <ArrowUp v-if="sortDirection === 'asc'" class="h-5 w-5 text-primary-strong" />
            <ArrowDown v-else class="h-5 w-5 text-primary-strong" />
          </Button>
          <div class="flex-1">
            <Select v-model="selectedSort">
              <SelectTrigger class="border-2 border-primary/40 bg-background/50 focus:border-primary-strong focus:ring-2 focus:ring-primary-strong/30 hover:border-primary/60 transition-colors">
                <SelectValue :placeholder="t('teamBuilder.addPlayer.sortBy')" />
              </SelectTrigger>
              <SelectContent class="bg-background/98 backdrop-blur-md border-2 border-primary-strong shadow-lg shadow-primary/20">
                <SelectItem
                  v-for="option in SORT_OPTIONS"
                  :key="option.value"
                  :value="option.value"
                  class="focus:bg-primary/20 focus:text-primary-strong hover:bg-primary/15 cursor-pointer data-[highlighted]:bg-primary/20 data-[highlighted]:text-primary-strong"
                >
                  {{ t(option.labelKey) }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div class="p-3 rounded-lg bg-background/30 border border-border/30">
          <Select v-model="selectedPosition">
            <SelectTrigger class="border-2 border-primary/40 bg-background/50 focus:border-primary-strong focus:ring-2 focus:ring-primary-strong/30 hover:border-primary/60 transition-colors">
              <SelectValue :placeholder="t('teamBuilder.addPlayer.filterByPosition')" />
            </SelectTrigger>
            <SelectContent class="bg-background/98 backdrop-blur-md border-2 border-primary-strong shadow-lg shadow-primary/20">
              <SelectItem
                v-for="pos in POSITION_FILTERS"
                :key="pos"
                :value="pos"
                class="focus:bg-primary/20 focus:text-primary-strong hover:bg-primary/15 cursor-pointer data-[highlighted]:bg-primary/20 data-[highlighted]:text-primary-strong"
              >
                {{ pos === 'All' ? t('teamBuilder.addPlayer.allPositions') : pos }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Separator class="my-4 flex-shrink-0" />

      <ScrollArea class="flex-1 overflow-auto">
        <div v-if="searchLoading" class="flex items-center justify-center py-16 px-6">
          <div class="text-center">
            <div class="relative inline-block mb-3">
              <div class="animate-spin rounded-full h-10 w-10 border-4 border-primary/30 border-t-primary-strong"></div>
            </div>
            <p class="text-sm text-muted-foreground font-medium">{{ t('teamBuilder.addPlayer.searching') }}</p>
          </div>
        </div>

        <div v-else-if="!search" class="flex flex-col items-center justify-center py-16 px-6 text-center">
          <div class="rounded-full bg-primary/10 p-5 mb-3">
            <Search class="h-10 w-10 text-primary-strong" />
          </div>
          <p class="text-base text-foreground font-semibold leading-none">{{ t('teamBuilder.addPlayer.start.title') }}</p>
          <p class="text-xs text-muted-foreground/70 mt-0.5">{{ t('teamBuilder.addPlayer.start.body') }}</p>
        </div>

        <div v-else-if="searchListResults.length === 0" class="flex flex-col items-center justify-center py-16 px-6 text-center">
          <div class="rounded-full bg-primary/10 p-5 mb-3">
            <Search class="h-10 w-10 text-primary-strong" />
          </div>
          <p class="text-base text-foreground font-semibold leading-none">{{ t('teamBuilder.addPlayer.none.title') }}</p>
          <p class="text-xs text-muted-foreground/70 mt-0.5">{{ t('teamBuilder.addPlayer.none.body') }}</p>
        </div>

        <div v-else class="space-y-3 pb-6 px-1">
          <div
            v-for="player in searchListResults"
            :key="player.playerUUID || player.id"
            class="player-item p-4 rounded-xl transition-all flex items-center gap-4 hover:bg-primary/15 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/10 active:scale-[0.98] relative group"
          >
            <div @click="handleSelect(player)" class="flex items-center gap-4 flex-1 cursor-pointer">
              <Avatar class="h-14 w-14 border-2 border-primary-strong shrink-0 shadow-md">
                <AvatarFallback class="bg-gradient-to-br from-primary to-primary/80 text-primary-foreground font-bold text-lg">
                  {{ getPlayerInitials(player) }}
                </AvatarFallback>
              </Avatar>

              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2 mb-0.5">
                  <h4 class="font-bold text-base truncate text-foreground">
                    {{ player.fullName }}
                  </h4>
                  <Badge v-if="player.isCustom" variant="secondary" class="text-xs">
                    {{ t('teamBuilder.addPlayer.customBadge') }}
                  </Badge>
                </div>
                <p class="text-sm text-muted-foreground truncate mb-2">
                  {{ player.team?.full_name || (player.isCustom ? t('teamBuilder.addPlayer.customPlayer') : t('teamBuilder.addPlayer.noTeam')) }}
                </p>
                <div class="flex items-center gap-2">
                  <Badge variant="secondary" class="text-xs font-semibold bg-primary/25 text-primary-strong border border-primary/40 px-2 py-0.5">
                    {{ player.position }}
                  </Badge>
                  <span
                    v-if="playerRating(player) !== null"
                    class="rating-chip"
                    :class="`rating-${ratingTier(playerRating(player)!)}`"
                    :title="t(ratingSourceKey(player.isCustom ? undefined : player.ratingSource))"
                  >
                    {{ playerRating(player) }}
                  </span>
                  <span class="text-xs text-muted-foreground font-medium">
                    {{ player.heightAndWeight }}
                  </span>
                </div>
              </div>
            </div>

            <!-- Edit/Delete buttons for custom players -->
            <div
              v-if="player.isCustom"
              class="flex items-center gap-1 opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
              @click.stop
            >
              <!-- Hidden until hover only where hovering is possible: touch
                   and keyboard users always need to reach them. -->
              <Button
                size="icon"
                variant="ghost"
                class="h-8 w-8 hover:bg-primary/20"
                :aria-label="t('teamBuilder.addPlayer.edit', { name: player.name })"
                @click="openEditModal(player)"
              >
                <Edit2 class="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                class="h-8 w-8 hover:bg-destructive/20 hover:text-destructive-strong"
                :aria-label="t('teamBuilder.addPlayer.delete', { name: player.name })"
                @click="openDeleteDialog(player)"
              >
                <Trash class="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      </ScrollArea>
    </SheetContent>
  </Sheet>

  <!-- Create/Edit Player Modal -->
  <CustomPlayerCreator
    v-model:open="showCreatePlayerModal"
    :editing-player="editingPlayer"
    :saving="creatorSaving"
    @submit="onCreatorSubmit"
  />

  <!-- Delete Confirmation Dialog -->
  <ConfirmDialog
    v-model:open="showDeleteDialog"
    :title="t('teamBuilder.addPlayer.deleteDialog.title')"
    :description="t('teamBuilder.addPlayer.deleteDialog.body', { name: playerToDelete?.name ?? '' })"
    :confirm-text="t('common.delete')"
    variant="destructive"
    @confirm="handleDeletePlayer"
  />
</template>

<style scoped>
/* Drawer controls spacing */
.drawer-header-controls {
  margin-top: 1.5rem;
  padding: 0 0.25rem;
}

.player-item {
  border: 0.125rem solid hsl(var(--border) / 0.4);
  background: linear-gradient(to right, hsl(var(--background) / 0.6), hsl(var(--background) / 0.3));
}

.player-item:hover {
  transform: translateX(0.25rem);
}

/* NBA 2K rating chip - bands match PlayerSlot's card badge */
.rating-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.75rem;
  padding: 0.0625rem 0.3125rem;
  border-radius: 0.25rem;
  border: 0.0625rem solid;
  font-size: 0.75rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  cursor: default;
}

.rating-elite {
  color: hsl(var(--rating-elite));
  border-color: hsl(var(--rating-elite) / 0.5);
  background-color: hsl(var(--rating-elite) / 0.12);
}

.rating-great {
  color: hsl(var(--rating-great));
  border-color: hsl(var(--rating-great) / 0.5);
  background-color: hsl(var(--rating-great) / 0.12);
}

.rating-good {
  color: hsl(var(--rating-good));
  border-color: hsl(var(--rating-good) / 0.5);
  background-color: hsl(var(--rating-good) / 0.12);
}

.rating-average {
  color: hsl(var(--muted-foreground));
  border-color: hsl(var(--muted-foreground) / 0.4);
  background-color: hsl(var(--muted-foreground) / 0.1);
}
</style>
