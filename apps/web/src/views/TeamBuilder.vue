<script setup lang="ts">
import { ref, shallowRef, computed, watch, toRaw, provide, onMounted, onBeforeUnmount, type Ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { toast } from 'vue-sonner';
import axios from 'axios';
import { until, useDebounceFn, useEventListener } from "@vueuse/core";
import { useLogto } from "@logto/vue";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import PageTitle from "@/components/PageTitle.vue";
import PageShell from "@/layouts/PageShell.vue";
import TeamBuilderHeader from "@/components/TeamBuilder/TeamBuilderHeader.vue";
import BankShotLink from "@/components/BankShot/BankShotLink.vue";
import RosterSection from "@/components/TeamBuilder/RosterSection.vue";
import TeamScene3DDialog from "@/components/TeamBuilder/TeamScene3DDialog.vue";
import { scenePeople } from "@/components/scene3d/people";
import { parseCapacity } from "@/utils/arenaDetails";
import { swapNumbers, withNumber, type RosterNumbers } from "@/utils/rosterNumbers";
import AddPlayerDialog from "@/components/TeamBuilder/AddPlayerDialog.vue";
import PlayerStatsDialog from "@/components/TeamBuilder/PlayerStatsDialog.vue";
import CoachSection from "@/components/TeamBuilder/CoachSection.vue";
import ArenaSection from "@/components/TeamBuilder/ArenaSection.vue";
import GMSection from "@/components/TeamBuilder/GMSection.vue";
import PlayerComparison from "@/components/TeamBuilder/PlayerComparison.vue";
import RealTeamPicker from "@/components/TeamBuilder/RealTeamPicker.vue";
import {
    useRosterDragDrop,
    swapMapEntries,
    swapSetMembers,
} from "@/composables/useRosterDragDrop";
import {
    serializeTeam,
    hydrateTeam,
    refreshCustomAppearances,
    remixStaff,
    remixTitle,
    withStaffLook,
    type HydratedTeam,
} from "@/composables/useTeamPersistence";
import {
    RESUME_SAVE_QUERY,
    discardPendingSave,
    stashPendingSave,
    readPendingSave,
} from "@/composables/usePendingSave";
import {
    clearDraft,
    draftKeyFor,
    readDraft,
    resolveDraftKey,
    saveDraft,
    waitForDraftKey,
} from "@/composables/useBuilderDraft";
import { useCurrentUser } from "@/composables/useCurrentUser";
import type { SaveTeamPayload } from "@/models/api";
import {
    useTeamHistory,
    snapshotBuilder,
    restoreBuilder,
    type BuilderState,
    type HistoryAction,
} from "@/composables/useTeamHistory";
import { useUndoShortcut } from "@/composables/useUndoShortcut";
import { useUndoToast } from "@/composables/useUndoToast";
import { useTeamBuilderPreferences } from "@/composables/useTeamBuilderPreferences";
import { useDetailEdits, type DetailField } from "@/composables/useDetailEdits";
import { usePendingPlayers } from "@/composables/usePendingPlayers";
import { customPlayerApi, dataApi, teamApi } from "@/network/api";
import { useUserTeamsStore } from "@/stores/userTeams";
import { toShareCardProps } from "@/composables/useShareCard";
import { renderTeamCard } from "@/composables/teamCard";
import type { TeamPhotoInput } from "@/components/scene3d/teamPhotoInput";
import { customArenasKey, findLiveArena, useCustomArenas } from "@/composables/useCustomArenas";
import { centreLogoUrl } from "@/utils/court";
import { shareUrlFor } from "@/utils/shareUrl";
import { downloadUrlAsFile, slugFilename } from "@/utils/downloadFile";
import { findHistoricalJersey } from "@/utils/historicalJersey";
import { getCurrentTeamSeason, getTeamSeasonFile, getTeamSeasonsIndex } from "@/network/teamSeasons";
import { findSeasonChoice, parseRealParam, realTeamDetails, rosterSlots, seasonChoices } from "@/utils/realTeam";
import { toBuilderPlayer } from "@/utils/builderPlayer";
import { parsePlayersParam, starterSlots } from "@/utils/builderLineup";
import {
    CUSTOM_TOKEN as SIM_CUSTOM_TOKEN,
    DEFAULT_TEAM_NAME as SIM_DEFAULT_TEAM_NAME,
    MAX_NAME_LENGTH as SIM_MAX_NAME_LENGTH,
    MAX_PLAYERS as SIM_MAX_PLAYERS,
    MIN_PLAYERS as SIM_MIN_PLAYERS,
    randomSeed,
    simQuery,
} from "@/sim/exhibition";
import { ENGINE_VERSION } from "@/sim/engine";
import { DEFAULT_SEASON_LENGTH } from "@/sim/schedule";
import { seasonQuery } from "@/sim/seasonLink";
import { parseAppearance } from "@/utils/appearance";
import type { PersonAppearance, StaffAppearance } from "@/constants/appearance";
import { DEFAULT_TEAM_DESCRIPTION } from "@/constants/constants";
import { useAreaMessages } from "@/i18n";
import teamBuilderEn from "@/i18n/locales/en/teamBuilder.json";
import { track } from "@/lib/analytics";
import { landingSource } from "@/lib/attribution";
import type { DrawerSide, NBA2KRating, Player } from "@/models/types";
import type { CardStyle, TeamUniform } from "@/models/api";

const { t } = useAreaMessages(teamBuilderEn);

const route = useRoute();
const router = useRouter();
const userTeamsStore = useUserTeamsStore();
const { isAuthenticated, isLoading: authLoading } = useLogto();
const { currentUser } = useCurrentUser();
const currentUserId = computed(() => currentUser.value?.id ?? null);

// An unsaved team is kept in localStorage (useBuilderDraft) so leaving the
// builder doesn't lose it. Only a user's own edits make it worth keeping:
// set by recordChange, which every edit goes through, and cleared by
// forgetHistory, which every load goes through. So opening a remix or a real
// team never overwrites the team kept from before.
let draftDirty = false;

// Save needs an account. Signed out, it asks first rather than sending a
// request the API would refuse.
const showSignInToSave = ref(false);

// Set once a team is loaded from /teams (route query `team`) or freshly
// saved. Present means saveTeam() updates that team in place; absent means
// it creates a new one.
const loadedTeamUUID = ref<string | null>(null);

// Share state for the loaded team. `teamOwner` is the Logto username the
// API stamps on a saved team; the card and the public page attribute to it.
const isPublic = ref(false);
const cardUrl = ref<string | null>(null);
const publishing = ref(false);
const cardStyle = ref<CardStyle>("2d");
const teamOwner = ref("");

/* Team Metadata */
const teamName = ref<string>("");
const teamDescription = ref<string>("");
const teamCity = ref<string>("");
const teamCountry = ref<string>("");
const teamLogo = ref<string>("");
const teamJersey = ref<string>("");

const teamCoach = ref<any>(null);
const teamArena = ref<any>(null);

// One list of your arenas for the drawer and the court behind the starters,
// so an edit in the arena dialog shows on both without a refetch. Only an
// arena in that list has a court here: a remixed team's arena belongs to
// someone else, and saving drops its link.
const customArenaList = useCustomArenas();
provide(customArenasKey, customArenaList);
const liveArena = computed(() => findLiveArena(teamArena.value, customArenaList.customArenas.value));
const courtLogoUrl = computed(() =>
    centreLogoUrl(liveArena.value?.court, { teamLogo: teamLogo.value, uploadedLogo: liveArena.value?.logoUrl }),
);
const teamGM = ref<any>(null);
// The 3D uniform override (null: colours sampled from the jersey) and the
// owner's jersey numbers by slot. Shallow, so saves and the 3D view get plain
// objects; each edit replaces the whole value.
const teamUniform = shallowRef<TeamUniform | null>(null);
const teamNumbers = shallowRef<RosterNumbers>({});

const detailRefs: Record<DetailField, Ref<unknown>> = {
    name: teamName,
    description: teamDescription,
    city: teamCity,
    country: teamCountry,
    logo: teamLogo,
    jersey: teamJersey,
    coach: teamCoach,
    arena: teamArena,
    gm: teamGM,
    uniform: teamUniform,
    numbers: teamNumbers,
};

const showPlayerDialog = ref<boolean>(false);
const showCoachDrawer = ref<boolean>(false);
const showArenaDrawer = ref<boolean>(false);
const showGMDrawer = ref<boolean>(false);

const selectedPlayerIndex = ref<number | null>(null);
const selectedPlayersData = ref<Map<any, any>>(new Map());
const selectedPlayerStats = ref<any>([]);
const selectedPlayerRatingHistory = ref<NBA2KRating[]>([]);
const selectedPlayerName = ref<string>("");

const { preferences: teamBuilderPreferences } = useTeamBuilderPreferences();

const cardsFlipped = ref<Map<any, boolean>>(new Map());

const statsLoads = usePendingPlayers<Player>();

// A player is in their slot from the moment they're added, but the card only
// shows once their stats have landed; until then the slot shows who is being
// fetched into it. Keyed by slot so several can be filling at once.
const pendingPlayers = computed(() => {
    const pending = new Map<number, string>();
    for (const [slot, player] of selectedPlayersData.value) {
        if (statsLoads.isPending(player)) pending.set(slot, player.fullName ?? "");
    }
    return pending;
});
const landedPlayers = computed(() => {
    const landed = new Map(selectedPlayersData.value);
    for (const slot of pendingPlayers.value.keys()) landed.delete(slot);
    return landed;
});
// "View in 3D" (#288) shows the team as it is being edited, unsaved changes
// included: the starters on the board in slot order, then the staff.
const STARTER_SLOTS = [1, 2, 3, 4, 5];
const people3d = computed(() =>
    scenePeople(
        STARTER_SLOTS.flatMap((slot) => {
            const player = landedPlayers.value.get(slot);
            return player ? [{ slot, player, number: teamNumbers.value[slot] }] : [];
        }),
        { coach: teamCoach.value, gm: teamGM.value },
    ),
);
// The whole arena falls back, as the arena card does, so a cleared capacity
// on your own arena shows none in both.
const sceneCapacity = computed(() => parseCapacity((liveArena.value ?? teamArena.value)?.capacity) ?? null);
// What the 3D view and the share card's 3D team photo are drawn from.
const photoInput = computed<TeamPhotoInput>(() => ({
    court: liveArena.value?.court ?? null,
    logoUrl: courtLogoUrl.value,
    drawingUrl: liveArena.value?.drawingUrl,
    capacity: sceneCapacity.value,
    // Only from your own arena list: a remix's arena carries its owner's
    // venue, which the remix must not inherit (#295).
    venue: liveArena.value?.venue ?? null,
    people: people3d.value,
    jerseyUrl: teamJersey.value || undefined,
    teamName: teamName.value,
    uniform: teamUniform.value,
}));
// Who can be given a number in the customization dialog, in slot order.
const rosterForNumbers = computed(() =>
    [...selectedPlayersData.value.entries()]
        .sort(([a], [b]) => a - b)
        .map(([slot, player]) => ({ slot, label: slot <= 5 ? slotLabel(slot) : t("teamBuilder.roster.bench"), name: player.fullName ?? "" })),
);
const showPlayerStatsDialog = ref<boolean>(false);

const selectedView = ref<string>("Default");
// The builder's own drawer side toggle and Settings share one preference.
const selectedDrawerSide = computed<DrawerSide>({
    get: () => teamBuilderPreferences.value.drawerSide,
    set: (side) => {
        teamBuilderPreferences.value.drawerSide = side;
    },
});
const headerExpanded = ref<boolean>(false);

const selectedPlayersForComparison = ref<Set<any>>(new Set());
const showPlayerComparison = ref<boolean>(false);

const selectedComparePlayers = computed(() => {
    const comparePlayers = [...selectedPlayersForComparison.value];
    return comparePlayers.slice(0, 2);
});

// The full player objects - each carries its own playerStats array, which is
// what the comparison averages. Indexing anything by slot number here is a bug.
const comparisonPlayers = computed(() =>
    selectedComparePlayers.value.map((slotIndex) =>
        selectedPlayersData.value.get(slotIndex),
    ),
);


const playerStatsData = computed(() => {
    return selectedPlayerStats.value.map((item: any, index: number) => {
        return {
            ...item,
            id: index,
        };
    });
});

// One request for the player's whole career (most recent season first) plus
// their NBA 2K rating history, which only this endpoint returns. A failure
// leaves ratingHistory out, so a failed retry keeps what the player had.
const fetchStatsDetails = async (
    playerId?: string,
): Promise<Pick<Player, "playerStats" | "ratingHistory" | "statsStatus">> => {
    if (!playerId) return { playerStats: [] };

    try {
        const res = await dataApi.getPlayerStats(playerId);
        // CloudFront answers an /api 403/404 with index.html as a 200, so
        // the body can be a string.
        if (!res || typeof res !== "object" || !Array.isArray(res.data)) {
            console.error("Unexpected player stats response: ", res);
            return { playerStats: [], statsStatus: "failed" };
        }
        const { data, ratingHistory, available } = res;
        return {
            playerStats: data,
            ratingHistory,
            statsStatus: available === false ? "unavailable" : "ready",
        };
    } catch (err) {
        console.error("Error fetching player stats: ", err);
        return { playerStats: [], statsStatus: "failed" };
    }
};

const addPlayer = (index: number) => {
    selectedPlayerIndex.value = index;
    showPlayerDialog.value = true;
};

// Puts the player in the slot and fetches their career stats/rating history
// into them. Shared by adding a new player from the dialog and hydrating a
// loaded team - both start from a full player object and only need the
// stats round trip. The response fills in the player wherever they are by
// then, never the slot, so an add that's undone or cleared while it loads
// stays gone (usePendingPlayers).
const loadPlayerIntoSlot = (slot: number, player: any) => {
    const loading = statsLoads.load(player, () => fetchStatsDetails(player.id));
    selectedPlayersData.value.set(slot, loading.player);
    cardsFlipped.value.set(slot, false);
    return loading;
};

// Refetches into the same player object rather than going through
// statsLoads: the card stays on the board, and undo snapshots and
// restoreBuilder, which compare players by identity, see no roster change.
const retryPlayerStats = async (slot: number) => {
    const player = selectedPlayersData.value.get(slot);
    if (player?.statsStatus !== "failed") return;
    player.statsStatus = "retrying";
    Object.assign(player, await fetchStatsDetails(player.id));
};

// A custom player edited in the add-player dialog wears the new look here
// at once. In place, like retryPlayerStats: it's the player's current look
// (the rule refresh-on-open follows), not a roster change to undo.
const applyCustomLook = ({ playerUUID, appearance }: { playerUUID: string; appearance: PersonAppearance }) => {
    const look = parseAppearance(appearance);
    for (const player of selectedPlayersData.value.values()) {
        if (player?.isCustom !== true || player.playerUUID !== playerUUID) continue;
        if (look) player.appearance = look;
        else delete player.appearance;
    }
};

// The same for a custom coach or GM edited in their creator: the team's one
// wears the new name and look at once, outside undo history.
const applyStaffLook = (role: 'coach' | 'gm', saved: { uuid: string; name: string; appearance: StaffAppearance }) => {
    const entity = role === 'coach' ? teamCoach : teamGM;
    entity.value = withStaffLook(entity.value, saved);
};

const isInRoster = (player: Player) =>
    [...selectedPlayersData.value.values()].some((p) => toRaw(p) === toRaw(player));

const addPlayerFromDialog = (player: any) => {
    const playerIndex = selectedPlayerIndex.value;
    // The dialog is only opened from a slot, so this is set - but the ref is
    // nullable and there is no slot to report progress against without it.
    if (playerIndex === null) return;

    // A custom player has only a fullName.
    const playerName = player.fullName ?? `${player.first_name} ${player.last_name}`;
    const where = slotLabel(playerIndex);

    recordChange({
        undoLabel: t("teamBuilder.history.removedPlayer", { player: playerName, slot: where }),
        redoLabel: t("teamBuilder.history.addedPlayer", { player: playerName, slot: where }),
    });
    const { player: added, done } = loadPlayerIntoSlot(playerIndex, player);
    // A number belongs to the player who had the slot, not to whoever replaces them.
    teamNumbers.value = withNumber(teamNumbers.value, playerIndex, null);
    track("player_added", {
        from: player.isCustom ? "custom" : "search",
        slot: playerIndex <= 5 ? "starter" : "bench",
    });
    // Only a player added here, not every card of a team being opened.
    cardsFlipped.value.set(playerIndex, teamBuilderPreferences.value.flipNewCards);

    // The toast lives in the corner, far from the slot the player is landing
    // in - the card shows the same wait in place. An add undone meanwhile
    // already got its own toast, so this one just goes away.
    const toastId = toast.loading(t("teamBuilder.toast.adding", { player: playerName, slot: where }));
    done.then(
        () => {
            if (isInRoster(added)) {
                toast.success(t("teamBuilder.toast.added", { player: playerName, slot: where }), { id: toastId });
            } else toast.dismiss(toastId);
        },
        () => toast.error(t("teamBuilder.toast.addFailed", { player: playerName, slot: where }), { id: toastId }),
    );
};

const builderState = (): BuilderState => ({
    players: selectedPlayersData.value,
    cardsFlipped: cardsFlipped.value,
    comparison: selectedPlayersForComparison.value,
    details: {
        name: teamName.value,
        description: teamDescription.value,
        city: teamCity.value,
        country: teamCountry.value,
        logo: teamLogo.value,
        jersey: teamJersey.value,
        coach: teamCoach.value,
        arena: teamArena.value,
        gm: teamGM.value,
        uniform: teamUniform.value,
        numbers: teamNumbers.value,
    },
    loadedTeam: {
        uuid: loadedTeamUUID.value,
        isPublic: isPublic.value,
        cardUrl: cardUrl.value,
        cardStyle: cardStyle.value,
        owner: teamOwner.value,
    },
});

const history = useTeamHistory<BuilderState>({
    capture: () => snapshotBuilder(builderState()),
    restore: (snapshot) => {
        const next = restoreBuilder(builderState(), snapshot);
        selectedPlayersData.value = next.players;
        cardsFlipped.value = next.cardsFlipped;
        selectedPlayersForComparison.value = next.comparison;
        teamName.value = next.details.name;
        teamDescription.value = next.details.description;
        teamCity.value = next.details.city;
        teamCountry.value = next.details.country;
        teamLogo.value = next.details.logo;
        teamJersey.value = next.details.jersey;
        teamCoach.value = next.details.coach;
        teamArena.value = next.details.arena;
        teamGM.value = next.details.gm;
        teamUniform.value = next.details.uniform;
        teamNumbers.value = next.details.numbers;
        loadedTeamUUID.value = next.loadedTeam.uuid;
        isPublic.value = next.loadedTeam.isPublic;
        cardUrl.value = next.loadedTeam.cardUrl;
        cardStyle.value = next.loadedTeam.cardStyle;
        teamOwner.value = next.loadedTeam.owner;
    },
});

// How long it stays up is a team builder setting.
const { show: showUndoToast, dismiss: dismissUndoToast } = useUndoToast((entryId) => {
    if (history.isLatest(entryId)) undoLastChange();
});

// Called just before every undoable change.
const recordChange = (action: HistoryAction) => {
    dismissUndoToast();
    draftDirty = true;
    // Debounced, so it runs after the change is applied, and once per burst.
    scheduleDraftWrite();
    return history.push(action);
};

// For moving to a different team (loading, remixing, the first Save):
// undoing into the previous one would mix the two, or detach the builder
// from the team it now edits.
const forgetHistory = () => {
    // The team being left goes to storage first, or an edit made inside the
    // debounce window would be lost.
    writeDraft();
    draftDirty = false;
    history.clear();
    dismissUndoToast();
};

// A held card may not be in that slot any more once the roster rewinds.
const undoLastChange = () => {
    const entry = history.undo();
    if (!entry) return;
    cancelPickup();
    dismissUndoToast();
    toast.success(entry.undoLabel);
};

const redoLastChange = () => {
    const entry = history.redo();
    if (!entry) return;
    cancelPickup();
    dismissUndoToast();
    toast.success(entry.redoLabel);
};

useUndoShortcut(undoLastChange, redoLastChange);

// Every edit to the team's details from the template goes through here;
// loading a team or restoring history writes the refs directly instead, so
// it is never recorded.
const { edit: editDetail } = useDetailEdits({
    details: () => builderState().details,
    apply: (field, value) => {
        detailRefs[field].value = value;
    },
    record: recordChange,
    baseFor: (mergeKey) => history.mergeTarget(mergeKey)?.snapshot.details,
});

// Typing and drawing emit on every keystroke or stroke, so a field is
// reported once per builder visit - and only its name, never the value.
const customizedFields = new Set<DetailField>();
const customize = (field: DetailField, value: unknown) => {
    if (Object.is(detailRefs[field].value, value)) return;
    editDetail(field, value);
    if (customizedFields.has(field)) return;
    customizedFields.add(field);
    track("team_customized", { field });
};

const deletePlayer = (index: number) => {
    const player = selectedPlayersData.value.get(index);
    if (!player) return;
    // A held card that's just been removed has nothing left to drop.
    if (pickedUpSlot.value === index) cancelPickup();

    const entryId = recordChange({
        undoLabel: t("teamBuilder.history.restoredPlayer", { player: player.fullName, slot: slotLabel(index) }),
        redoLabel: t("teamBuilder.history.removedPlayer", { player: player.fullName, slot: slotLabel(index) }),
    });
    selectedPlayersData.value.delete(index);
    cardsFlipped.value.delete(index);
    selectedPlayersForComparison.value.delete(index);
    teamNumbers.value = withNumber(teamNumbers.value, index, null);

    showUndoToast(t("teamBuilder.toast.removed", { player: player.fullName }), entryId);
};

const swapAction = (from: number, to: number): HistoryAction => {
    const players = selectedPlayersData.value;
    const [moving, displaced] = [players.get(from), players.get(to)];
    if (moving && displaced) {
        const names = { player: moving.fullName, other: displaced.fullName };
        return {
            undoLabel: t("teamBuilder.history.swappedBack", names),
            redoLabel: t("teamBuilder.history.swapped", names),
        };
    }
    // Only one side is filled: a move into an empty slot, dragged either way.
    const [player, origin, destination] = moving ? [moving, from, to] : [displaced, to, from];
    return {
        undoLabel: t("teamBuilder.history.movedBack", { player: player.fullName, slot: slotLabel(origin) }),
        redoLabel: t("teamBuilder.history.moved", { player: player.fullName, slot: slotLabel(destination) }),
    };
};

// Slots are fixed positions, not a list, so a drag is a swap: the two cards
// trade places and nothing else in the roster shifts. Flip state and comparison
// picks are keyed by slot as well, so they have to travel with the card or
// they'd end up attached to whoever landed in that slot.
const swapSlots = (from: number, to: number) => {
    if (from === to) return;

    const players = selectedPlayersData.value;
    if (!players.has(from) && !players.has(to)) return;

    recordChange(swapAction(from, to));
    swapMapEntries(players, from, to);
    swapMapEntries(cardsFlipped.value, from, to);
    swapSetMembers(selectedPlayersForComparison.value, from, to);
    teamNumbers.value = swapNumbers(teamNumbers.value, from, to);
};

const slotLabel = (slot: number) =>
    slot <= 5 ? ["PG", "SG", "SF", "PF", "C"][slot - 1] : t("teamBuilder.slot.inline", { n: slot });

const describeSlot = (slot: number) => {
    const player = selectedPlayersData.value.get(slot);
    return player
        ? t("teamBuilder.slot.filled", { player: player.fullName, slot: slotLabel(slot) })
        : t("teamBuilder.slot.empty", { slot: slotLabel(slot) });
};

const {
    draggingSlot,
    dropTargetSlot,
    pickedUpSlot,
    liveMessage,
    startDrag,
    endDrag,
    dragOverSlot,
    leaveSlot,
    dropOnSlot,
    togglePickup,
    cancelPickup,
} = useRosterDragDrop({
    onSwap: swapSlots,
    isOccupied: (slot) => selectedPlayersData.value.has(slot),
    isPending: (slot) => pendingPlayers.value.has(slot),
    describeSlot,
});

const flipCard = (n: number) => {
    const isFlipped = cardsFlipped.value.get(n);
    cardsFlipped.value.set(n, !isFlipped);
};

const viewPlayerStats = (index: number) => {
    selectedPlayerIndex.value = index;
    const player = selectedPlayersData.value.get(index);
    const modifiedPlayerStats = player.playerStats.map(
        (item: any, idx: number) => {
            return {
                ...item,
                id: idx,
            };
        },
    );

    selectedPlayerStats.value = modifiedPlayerStats;
    selectedPlayerRatingHistory.value = player.ratingHistory ?? [];
    selectedPlayerName.value = player.fullName ?? "";
    showPlayerStatsDialog.value = true;
};

const togglePlayerInComparison = (n: number) => {
    const isSelected = selectedPlayersForComparison.value.has(n);

    if (selectedPlayersForComparison.value.size === 2 && !isSelected) {
        toast.warning(t("teamBuilder.comparison.onlyTwo"));
        return;
    }

    const playerName = selectedPlayersData.value.get(n).fullName;
    if (isSelected) {
        selectedPlayersForComparison.value.delete(n);
        toast.info(t("teamBuilder.comparison.removed", { player: playerName }));
    } else {
        selectedPlayersForComparison.value.add(n);
        toast.info(t("teamBuilder.comparison.added", { player: playerName }));
    }

    // Two picked is the whole gesture - open the comparison rather than making
    // the user hunt for another control.
    if (selectedPlayersForComparison.value.size === 2) {
        showPlayerComparison.value = true;
    }
};

// Clear the picks on close, otherwise the pair is still selected and the dialog
// reopens the moment anything re-evaluates.
watch(showPlayerComparison, (open) => {
    if (!open) selectedPlayersForComparison.value.clear();
});

// Shared by the user-facing "Clear Team" button and route-driven resets
// (navigating from a loaded team to a bare /teambuilder). Resetting
// loadedTeamUUID here matters: without it, Save after a clear would still
// update the previously loaded team instead of creating a new one.
const wipeBuilder = () => {
    cancelPickup();
    selectedPlayersData.value.clear();
    cardsFlipped.value.clear();
    selectedPlayersForComparison.value.clear();
    teamCoach.value = null;
    teamArena.value = null;
    teamGM.value = null;
    teamName.value = "";
    teamDescription.value = "";
    teamCity.value = "";
    teamCountry.value = "";
    teamLogo.value = "";
    teamJersey.value = "";
    teamUniform.value = null;
    teamNumbers.value = {};
    loadedTeamUUID.value = null;
    isPublic.value = false;
    cardUrl.value = null;
    cardStyle.value = "2d";
    teamOwner.value = "";
};

// A route-driven reset is a different team, so its history goes too.
const clearBuilderState = () => {
    forgetHistory();
    wipeBuilder();
};

// Undoing the clear brings back the roster, every detail and the loaded
// team, so the next Save updates that team rather than creating a copy.
const resetTeam = () => {
    const entryId = recordChange({
        undoLabel: t("teamBuilder.history.restoredTeam"),
        redoLabel: t("teamBuilder.history.clearedTeam"),
    });
    wipeBuilder();
    showUndoToast(t("teamBuilder.toast.cleared"), entryId);
};

const buildSavePayload = (defaultDescription = DEFAULT_TEAM_DESCRIPTION) =>
    serializeTeam({
        teamName: teamName.value,
        teamDescription: teamDescription.value || defaultDescription,
        teamCity: teamCity.value,
        teamCountry: teamCountry.value,
        teamLogo: teamLogo.value,
        teamJersey: teamJersey.value,
        selectedPlayersData: selectedPlayersData.value,
        teamCoach: teamCoach.value,
        teamArena: teamArena.value,
        teamGM: teamGM.value,
        teamUniform: teamUniform.value,
        teamNumbers: teamNumbers.value,
    });

const isBlankTeam = () =>
    selectedPlayersData.value.size === 0 &&
    !teamName.value &&
    !teamDescription.value &&
    !teamCity.value &&
    !teamCountry.value &&
    !teamLogo.value &&
    !teamJersey.value &&
    !teamCoach.value &&
    !teamArena.value &&
    !teamGM.value &&
    !teamUniform.value;

// Keeps the unsaved team in localStorage, or drops it once the builder is
// blank (Clear Team). Saved teams live on the server and are never kept.
// Skipped while it can't be told whose team this is: a signed-in user's
// draft must never land under the guest key.
const writeDraft = () => {
    if (!draftDirty || loadedTeamUUID.value !== null) return;
    const key = resolveDraftKey({
        isLoading: authLoading.value,
        isAuthenticated: isAuthenticated.value,
        userId: currentUserId.value,
    });
    if (!key) return;
    if (isBlankTeam()) clearDraft(key);
    else saveDraft(key, buildSavePayload(""));
};
const scheduleDraftWrite = useDebounceFn(writeDraft, 500);
// Leaving the builder or the page doesn't wait for the debounce. Not dirty
// afterwards, so a debounced write still pending can't fire on this instance
// later, over whatever the next visit has done to the draft since.
const writeDraftNow = () => {
    writeDraft();
    draftDirty = false;
};
onBeforeUnmount(writeDraftNow);
useEventListener(window, "pagehide", writeDraft);
// An edit made before a signed-in user's id arrived couldn't be written then.
watch(currentUserId, (id) => {
    if (id) writeDraft();
});

const saveTeam = async () => {
    // Before the session has loaded, isAuthenticated is false for everyone.
    if (authLoading.value) await until(authLoading).toBe(false);
    if (!isAuthenticated.value) {
        showSignInToSave.value = true;
        track("save_sign_in_prompted", { playerCount: selectedPlayersData.value.size });
        return;
    }

    const payload = buildSavePayload();

    const existingUUID = loadedTeamUUID.value;
    // A new team saved from the user's own edits is the kept draft; so is
    // one restored after the sign-in to save it, which was built signed out.
    const savesDraft = !existingUUID && draftDirty;
    const resumed = route.query.resume === RESUME_SAVE_QUERY;

    // The share card is refreshed only once the save has gone through, and
    // outside the toast: a 3D card can take seconds and must never hold the
    // save up or fail it.
    const saving = (async (): Promise<boolean> => {
            const saved = existingUUID
                ? await userTeamsStore.update({ ...payload, teamUUID: existingUUID })
                : await userTeamsStore.save(payload);
            loadedTeamUUID.value = saved.teamUUID;
            // Saved: whatever was kept for a sign-in has done its job.
            discardPendingSave();
            if (savesDraft || resumed) clearSavedDraft(savesDraft, resumed);
            // Every snapshot predates the team existing; undoing to one
            // would detach the builder and the next Save would duplicate it.
            if (!existingUUID) forgetHistory();
            teamOwner.value = saved.username ?? teamOwner.value;
            track("team_saved", { isNew: !existingUUID, playerCount: payload.roster.length });
            // Puts the team's uuid in the URL after the first save so a
            // refresh still knows to update this team rather than create
            // a duplicate on the next save.
            if (!existingUUID) {
                router.replace({
                    query: {
                        ...route.query,
                        remix: undefined,
                        resume: undefined,
                        jersey: undefined,
                        real: undefined,
                        players: undefined,
                        team: saved.teamUUID,
                    },
                });
            }
            return isPublic.value;
    })();
    toast.promise(() => saving, {
        loading: t(existingUUID ? "teamBuilder.toast.saving" : "teamBuilder.toast.creating"),
        success: t(existingUUID ? "teamBuilder.toast.saved" : "teamBuilder.toast.created"),
        error: t(existingUUID ? "teamBuilder.toast.saveFailed" : "teamBuilder.toast.createFailed"),
    });
    // The toast reports a failed save.
    saving.then(
        (republish) => {
            if (republish) void setPublished(true, { silent: true });
        },
        () => {},
    );
};

const currentCardProps = () =>
    toShareCardProps({
        title: teamName.value,
        city: teamCity.value,
        country: teamCountry.value,
        logoUrl: teamLogo.value,
        jerseyUrl: teamJersey.value,
        username: teamOwner.value,
        roster: Array.from(selectedPlayersData.value.entries()).map(([slot, player]) => ({
            slot,
            player: { ...player, fullName: player.fullName },
        })),
        arena: liveArena.value,
    });

const copyShareLink = async (): Promise<boolean> => {
    if (!loadedTeamUUID.value) return false;
    try {
        await navigator.clipboard.writeText(shareUrlFor(loadedTeamUUID.value));
        return true;
    } catch (err) {
        console.error("Clipboard write failed:", err);
        return false;
    }
};

// Publishing, per team. A 3D card can take seconds to render, so calls can
// overlap: a save's refresh, an Unpublish, a new link preview. Renders run
// side by side, but each team's requests go out one at a time, and a request
// is sent only if its call is still the newest for that team when its turn
// comes. So the server always ends on what was asked for last.
let publishSeq = 0;
let userPublishes = 0;
const latestPublish = new Map<string, { seq: number; public: boolean; style: CardStyle }>();
const publishTail = new Map<string, Promise<unknown>>();

// `silent` is the re-publish after a save of an already-public team: the
// card is refreshed so unfurls never show a stale roster, without toasting
// twice. A failed render never blocks publishing: a 3D card falls back to the
// 2D one, and with no card at all the page falls back to the site poster for
// og:image.
const setPublished = async (
    nextPublic: boolean,
    { silent = false, style }: { silent?: boolean; style?: CardStyle } = {},
) => {
    const teamUUID = loadedTeamUUID.value;
    if (!teamUUID) throw new Error("Cannot publish an unsaved team");
    const pending = latestPublish.get(teamUUID);
    // A save that lands while this team is being unpublished must not
    // publish it again.
    if (silent && pending?.public === false) return;
    // A save during a new link preview's render publishes the new choice.
    const chosen = style ?? pending?.style ?? cardStyle.value;
    const seq = ++publishSeq;
    latestPublish.set(teamUUID, { seq, public: nextPublic, style: chosen });
    const isLatest = () => latestPublish.get(teamUUID)?.seq === seq;
    // Clear Team, another team loaded, undo: the builder holds another team
    // now, so this one's result must not land in it.
    const stillLoaded = () => loadedTeamUUID.value === teamUUID;
    // A silent refresh never disables the header's Publish button.
    if (!silent) publishing.value = ++userPublishes > 0;
    const card = currentCardProps();
    const photo = toRaw(photoInput.value);
    try {
        const { png: cardPng, rendered } = nextPublic
            ? await renderTeamCard(chosen, card, photo)
            : { png: null, rendered: null };
        const request = (publishTail.get(teamUUID) ?? Promise.resolve())
            .catch(() => undefined)
            .then(() =>
                isLatest()
                    ? userTeamsStore.publish({
                          teamUUID,
                          public: nextPublic,
                          cardPng,
                          ...(nextPublic && { cardStyle: chosen }),
                      })
                    : null,
            );
        publishTail.set(teamUUID, request);
        const saved = await request;
        // Superseded before it was sent: the newer call owns the outcome.
        if (saved === null) return;
        track("team_published", {
            public: nextPublic,
            hasCard: cardPng !== null,
            silent,
            cardStyle: chosen,
            cardRendered: rendered ?? "none",
        });
        if (!stillLoaded()) return;
        // Requests settle in order, so the last write-back is the server's
        // final state.
        isPublic.value = saved.public;
        cardUrl.value = saved.cardUrl ?? null;
        cardStyle.value = saved.cardStyle ?? chosen;
        if (silent) return;
        if (nextPublic) {
            const copied = await copyShareLink();
            const fellBack = chosen === "3d" && rendered === "2d";
            const outcome = !cardPng ? "noImage" : fellBack ? "flat" : "done";
            toast.success(t(`teamBuilder.published.${outcome}.${copied ? "copied" : "notCopied"}`));
        } else {
            toast.success(t("teamBuilder.published.private"));
        }
    } catch (err) {
        console.error("Publish failed:", err);
        if (!stillLoaded()) return;
        if (silent) {
            toast.warning(t("teamBuilder.published.refreshFailed"));
        } else {
            toast.error(t(nextPublic ? "teamBuilder.published.publishFailed" : "teamBuilder.published.unpublishFailed"));
        }
    } finally {
        if (!silent) publishing.value = --userPublishes > 0;
        // Nothing of this team is on the wire any more.
        if (isLatest()) {
            latestPublish.delete(teamUUID);
            publishTail.delete(teamUUID);
        }
    }
};

const shareTeam = async (method: "copy" | "native") => {
    if (!loadedTeamUUID.value) return;
    const url = shareUrlFor(loadedTeamUUID.value);
    track("share_clicked", { method, page: "builder" });
    if (method === "native" && typeof navigator.share === "function") {
        try {
            await navigator.share({ title: teamName.value, url });
        } catch {
            // User dismissed the sheet - not an error.
        }
        return;
    }
    const copied = await copyShareLink();
    toast[copied ? "success" : "error"](t(copied ? "common.share.linkCopied" : "common.share.copyFailed"));
};

const downloadCard = async () => {
    if (!cardUrl.value) return;
    track("card_downloaded", { page: "builder" });
    try {
        await downloadUrlAsFile(cardUrl.value, slugFilename(teamName.value, "png"));
    } catch (err) {
        console.error("Card download failed:", err);
        toast.error(t("common.share.downloadFailed"));
    }
};

// Loading an existing team via ?team=<uuid> (e.g. from /teams). Metadata
// A hydrated team's details into the builder. Its roster is separate: each
// slot streams its career stats in through loadPlayerIntoSlot.
const applyHydratedTeam = (hydrated: HydratedTeam, name = hydrated.teamName) => {
    teamName.value = name;
    teamDescription.value = hydrated.teamDescription;
    teamCity.value = hydrated.teamCity;
    teamCountry.value = hydrated.teamCountry;
    teamLogo.value = hydrated.teamLogo;
    teamJersey.value = hydrated.teamJersey;
    teamCoach.value = hydrated.teamCoach;
    teamArena.value = hydrated.teamArena;
    teamGM.value = hydrated.teamGM;
    teamUniform.value = hydrated.teamUniform;
    teamNumbers.value = hydrated.teamNumbers;
};

// restores synchronously; each roster slot then streams its career stats in
// through loadPlayerIntoSlot, same as adding a player fresh.
// The owner's custom players, for their current looks. A team still opens,
// with the looks it was saved with, if this fails.
const listMyCustomPlayers = async (): Promise<{ playerUUID?: string; appearance?: unknown }[]> => {
    try {
        const response = await customPlayerApi.list();
        return response?.success ? response.data?.customPlayers ?? [] : [];
    } catch {
        return [];
    }
};

const loadTeamFromRoute = async (teamUUID: string) => {
    forgetHistory();
    try {
        const [response, mine] = await Promise.all([teamApi.getTeam(teamUUID), listMyCustomPlayers()]);
        if (!response.success) {
            toast.error(response.error || t("teamBuilder.toast.loadFailed"));
            return;
        }

        const hydrated = hydrateTeam({
            ...response.data,
            roster: refreshCustomAppearances(response.data.roster ?? [], mine),
        });
        // Anything done while the team was on its way is overwritten here.
        forgetHistory();
        loadedTeamUUID.value = response.data.teamUUID;
        isPublic.value = response.data.public ?? false;
        cardUrl.value = response.data.cardUrl ?? null;
        cardStyle.value = response.data.cardStyle ?? "2d";
        teamOwner.value = response.data.username ?? "";
        applyHydratedTeam(hydrated);

        await Promise.all(
            Array.from(hydrated.players.entries()).map(([slot, player]) =>
                loadPlayerIntoSlot(slot, player).done,
            ),
        );
    } catch (err) {
        console.error("Error loading team:", err);
        toast.error(t("teamBuilder.toast.loadFailed"));
    }
};

// Remixing a public team (/teambuilder?remix=<uuid>): same hydration as
// loading your own, but loadedTeamUUID stays null so the first Save
// creates a new team under the remixer. Works signed out; Save asks the
// visitor to sign in first and finishes the save when they are back.
const loadRemixFromRoute = async (teamUUID: string) => {
    // Cleared before the fetch, not just on failure: the axios instance's
    // default validateStatus makes a 404 reject rather than resolve with
    // success: false, so it lands in the catch below - if the builder still
    // held a previously loaded team at that point, Save would overwrite it.
    clearBuilderState();
    try {
        const response = await teamApi.getPublicTeam(teamUUID);
        if (!response.success) {
            toast.error(t("teamBuilder.toast.notPublic"));
            return;
        }
        const hydrated = hydrateTeam(response.data);
        // The original owner's coach and GM look stays theirs: the remix shows
        // figurines, and the server decides on save whether a link is kept.
        hydrated.teamCoach = remixStaff(hydrated.teamCoach);
        hydrated.teamGM = remixStaff(hydrated.teamGM);
        forgetHistory();
        applyHydratedTeam(hydrated, remixTitle(hydrated.teamName));
        await Promise.all(
            Array.from(hydrated.players.entries()).map(([slot, player]) =>
                loadPlayerIntoSlot(slot, player).done,
            ),
        );
        track("remix_loaded", { sourceTeamUUID: teamUUID, source: landingSource() });
    } catch (err) {
        console.error("Error remixing team:", err);
        if (axios.isAxiosError(err) && err.response?.status === 404) {
            toast.error(t("teamBuilder.toast.notPublic"));
        } else {
            toast.error(t("teamBuilder.toast.loadThatFailed"));
        }
    }
};

// /teambuilder?real=CHI-1996: a new team prefilled from a real team-season,
// the picker's shareable link. Like a remix, loadedTeamUUID stays null so the
// first Save creates a team. Three fetches stand between the click and the
// roster, so after each one it checks the URL still asks for this team: the
// visitor may have picked another, or left.
const loadRealTeamFromRoute = async (param: string) => {
    clearBuilderState();
    const stillWanted = () =>
        route.name === "teamBuilder" && route.query.real === param && builderEntry() === "real";
    const ref = parseRealParam(param);
    if (!ref) {
        toast.error(t("teamBuilder.toast.badSeasonLink"));
        return;
    }
    try {
        const [index, current] = await Promise.all([getTeamSeasonsIndex(), getCurrentTeamSeason()]);
        if (!stillWanted()) return;
        const choice = findSeasonChoice(seasonChoices(index, current), ref);
        const file = choice && (choice.path ? await getTeamSeasonFile(choice.path) : current);
        if (!stillWanted()) return;
        const team = file?.teams.find((t) => t.code === ref.code);
        if (!file || !team) {
            toast.error(t("teamBuilder.toast.noSeason"));
            return;
        }
        const ids = [...team.roster, ...team.alternates];
        const response = await dataApi.getPlayers({ ids: ids.join(",") });
        if (!stillWanted()) return;
        // Only ids that were asked for: an older getPlayers that ignores `ids`
        // answers with its first page of everyone.
        const records = new Map(
            response.data.filter((p) => ids.includes(p.id)).map((p) => [p.id, p]),
        );
        const slots = rosterSlots(team, new Set(records.keys()));
        if (!slots.size) {
            toast.error(t("teamBuilder.toast.teamPlayersFailed"));
            return;
        }
        const details = realTeamDetails(team, file);
        teamName.value = details.teamName;
        teamCity.value = details.teamCity;
        teamCountry.value = details.teamCountry;
        teamLogo.value = details.teamLogo;
        teamJersey.value = details.teamJersey;
        teamCoach.value = details.teamCoach;
        teamGM.value = details.teamGM;
        teamArena.value = details.teamArena;
        forgetHistory();
        track("real_team_loaded", { team: ref.code, season: ref.year, source: landingSource() });
        if (slots.size < team.roster.length) {
            toast.info(t("teamBuilder.toast.teamPlayersPartial", { count: slots.size }));
        }
        await Promise.all(
            Array.from(slots, ([slot, id]) => loadPlayerIntoSlot(slot, toBuilderPlayer(records.get(id)!)).done),
        );
    } catch (err) {
        console.error("Error loading real team:", err);
        if (stillWanted()) toast.error(t("teamBuilder.toast.loadThatFailed"));
    }
};

// /teambuilder?players=a,b,c,d,e: the Cap Five reveal's way in. A new team
// starting those players; like ?real=, the first Save creates a team. An id
// getPlayers doesn't know is dropped.
const loadPlayersFromRoute = async (param: string) => {
    clearBuilderState();
    const stillWanted = () =>
        route.name === "teamBuilder" && route.query.players === param && builderEntry() === "players";
    const ids = parsePlayersParam(param);
    try {
        const response = await dataApi.getPlayers({ ids: ids.join(",") });
        if (!stillWanted()) return;
        const byId = new Map(response.data.map((p) => [p.id, p]));
        const records = ids.flatMap((id) => byId.get(id) ?? []);
        if (!records.length) {
            toast.error(t("teamBuilder.toast.playersFailed"));
            return;
        }
        forgetHistory();
        track("players_loaded", { requested: ids.length, loaded: records.length, source: landingSource() });
        if (records.length < ids.length) {
            toast.info(t("teamBuilder.toast.playersPartial", { count: records.length, total: ids.length }));
        }
        await Promise.all(
            Array.from(starterSlots(records), ([slot, record]) =>
                loadPlayerIntoSlot(slot, toBuilderPlayer(record)).done,
            ),
        );
    } catch (err) {
        console.error("Error loading players:", err);
        if (stillWanted()) toast.error(t("teamBuilder.toast.playersLoadFailed"));
    }
};

const showRealTeamPicker = ref(false);
const showOpponentPicker = ref(false);
const showSeasonPicker = ref(false);

// The roster as a sim game's players: slot order, so the first five start,
// with a custom player as a stand-in token (the sim has no stats for one).
const simTokens = computed(() =>
    [...selectedPlayersData.value]
        .sort(([a], [b]) => a - b)
        .flatMap(([, player]) => (player?.isCustom === true ? [SIM_CUSTOM_TOKEN] : player?.id ? [player.id] : []))
        .slice(0, SIM_MAX_PLAYERS),
);

const openOpponentPicker = () => {
    if (simTokens.value.length < SIM_MIN_PLAYERS) {
        toast.info(t("teamBuilder.header.playGameNeeds", { count: SIM_MIN_PLAYERS }));
        return;
    }
    showOpponentPicker.value = true;
};

const openSeasonPicker = () => {
    if (simTokens.value.length < SIM_MIN_PLAYERS) {
        toast.info(t("teamBuilder.header.playSeasonNeeds", { count: SIM_MIN_PLAYERS }));
        return;
    }
    showSeasonPicker.value = true;
};

const simTeamName = () => teamName.value.trim().slice(0, SIM_MAX_NAME_LENGTH) || SIM_DEFAULT_TEAM_NAME;

// Coming back from a sim page remounts the builder, which would reload a
// ?real= or ?players= team from its URL and drop the edits, so an unsaved
// team is kept as the draft first; the sim page's way back opens the bare
// builder, which restores it. A saved team reloads from the server.
const keepDraftForSim = () => {
    if (loadedTeamUUID.value === null) {
        draftDirty = true;
        writeDraftNow();
    }
};

// A game against the picked team-season. The link carries the roster, so the
// team doesn't have to be saved first.
const playGame = (opp: string) => {
    track("sim_game_started", { opp, players: simTokens.value.length });
    keepDraftForSim();
    const game = {
        players: simTokens.value,
        team: null,
        opp,
        seed: randomSeed(),
        court: "home" as const,
        version: null,
        name: simTeamName(),
    };
    router.push({ path: "/sim/game", query: simQuery(game, ENGINE_VERSION) });
};

// A season in the picked team-season's place, carried by its link like a game.
const playSeason = (season: string) => {
    track("sim_season_started", { season, players: simTokens.value.length });
    keepDraftForSim();
    const link = {
        season,
        players: simTokens.value,
        seed: randomSeed(),
        games: DEFAULT_SEASON_LENGTH,
        version: null,
        name: simTeamName(),
        days: null,
        rounds: null,
    };
    router.push({ path: "/sim/season", query: seasonQuery(link, ENGINE_VERSION) });
};

// The picker's choice goes through the URL so the link can be shared. Picking
// the team already in the URL changes nothing there, so it reloads directly.
const pickRealTeam = (param: string) => {
    track("real_team_clicked", { team: param });
    if (route.query.real === param && builderEntry() === "real") {
        void loadRealTeamFromRoute(param);
    } else {
        router.push({ path: "/teambuilder", query: { real: param } });
    }
};

// Sign-in is a full-page trip to Logto, which wipes the builder, so the team
// is stashed first. If it can't be, say so rather than lose it silently.
const signInToSave = (destination: "/login" | "/sign-up") => {
    if (!stashPendingSave(buildSavePayload())) {
        toast.error(t("teamBuilder.signInToSave.storageBlocked"));
        return;
    }
    showSignInToSave.value = false;
    router.push(destination);
};

// A team from browser storage into the builder: details at once, then each
// slot streaming its career stats in, same as adding a player fresh.
const restoreTeamPayload = async (team: SaveTeamPayload) => {
    const hydrated = hydrateTeam(team);
    applyHydratedTeam(hydrated);
    await Promise.all(
        Array.from(hydrated.players.entries()).map(([slot, player]) =>
            loadPlayerIntoSlot(slot, player).done,
        ),
    );
};

const clearSavedDraft = (savesDraft: boolean, resumed: boolean) => {
    const key = resolveDraftKey({
        isLoading: authLoading.value,
        isAuthenticated: isAuthenticated.value,
        userId: currentUserId.value,
    });
    if (savesDraft && key) clearDraft(key);
    // The way back from signing in to save: the team was built signed out.
    if (resumed) clearDraft(draftKeyFor(null));
};

// A bare /teambuilder visit: bring back the team kept from last time, if any.
// The user may move on, or start a new team, while the session loads; either
// wins, and the kept team stays for the next visit.
const restoreDraft = async () => {
    const stillRestoring = () =>
        route.name === "teamBuilder" && builderEntry() === "new" && !draftDirty;
    const key = await waitForDraftKey({ isLoading: authLoading, isAuthenticated }, currentUserId);
    if (!key || !stillRestoring()) return;
    const team = readDraft(key);
    if (!team) return;
    try {
        await restoreTeamPayload(team);
    } catch (err) {
        console.error("Error restoring the unsaved team:", err);
        return;
    }
    // Edited or left while the players streamed in: that is theirs now.
    if (!stillRestoring()) return;
    // Undo must not reach back to the blank builder under the restored team.
    forgetHistory();
    // It is the user's own team, so saving it clears the kept copy.
    draftDirty = true;
    track("draft_restored", { playerCount: team.roster.length });
    toast.success(t("teamBuilder.toast.draftRestored"), {
        action: {
            label: t("teamBuilder.toast.startOver"),
            onClick: () => {
                // In this order: clearing the builder writes the team it leaves.
                clearBuilderState();
                clearDraft(key);
            },
        },
    });
};

// The other half of signing in to save: Callback.vue sends the user back here
// with ?resume=save. The team they were building is read from storage, put
// into the builder and saved. The draft stays until the save succeeds, so a
// failed save is one click, or one refresh, from another try.
const resumePendingSave = async () => {
    // The user can move on while the session or the players load; whatever
    // they moved to has the builder now.
    const stillResuming = () => route.query.resume === RESUME_SAVE_QUERY;
    clearBuilderState();
    if (authLoading.value) await until(authLoading).toBe(false);
    if (!stillResuming()) return;
    // Landed here signed out (a refreshed or shared link): drop the flag. The
    // route change below clears the builder and discards the draft.
    if (!isAuthenticated.value) {
        router.replace({ query: { ...route.query, resume: undefined } });
        return;
    }
    const draft = readPendingSave();
    if (!draft) {
        router.replace({ query: { ...route.query, resume: undefined } });
        toast.info(t("teamBuilder.toast.nothingToResume"));
        return;
    }
    try {
        await restoreTeamPayload(draft);
    } catch (err) {
        console.error("Error restoring team after sign-in:", err);
        toast.error(t("teamBuilder.toast.resumeFailed"));
        return;
    }
    if (!stillResuming()) return;
    track("save_resumed", { playerCount: draft.roster.length });
    void saveTeam();
};

// Watches route.query.team/remix rather than onMounted alone: navigating
// between /teambuilder?team=A and a bare /teambuilder (e.g. the nav bar's
// "Team Builder" link) matches the same route record, so Vue Router reuses
// this component instance and onMounted never fires again. Without this
// watcher the builder kept showing team A - and Save would silently
// overwrite it. `team` wins if both are present. Passed as an array of
// getters (not a single getter returning a tuple) so Vue diffs each source
// independently - a single getter would return a new array identity on
// every navigation and fire the callback even when neither param changed.
// Mirrors the precedence of the watcher below, which decides what the builder
// loads: team > resume > remix > real > players > jersey > new.
const builderEntry = (): "team" | "resume" | "remix" | "real" | "players" | "jersey" | "new" => {
    const { team, remix, resume, real, players, jersey } = route.query;
    if (typeof team === "string" && team) return "team";
    if (resume === RESUME_SAVE_QUERY) return "resume";
    if (typeof remix === "string" && remix) return "remix";
    if (typeof real === "string" && real) return "real";
    if (parsePlayersParam(players).length) return "players";
    if (typeof jersey === "string" && jersey) return "jersey";
    return "new";
};

// /teambuilder?jersey=<mediaId>: the Daily Era reveal's way in. A blank team
// with that historical jersey; an unknown id is just a blank team. Set
// directly rather than through customize(), so it is no undo step.
// Kept even for an unknown id, so Back to the same ?jersey= (resolved or
// not) is recognised as the visit that started the team on screen.
let seededJerseyId: string | null = null;
const applyJerseyFromRoute = (mediaId: unknown) => {
    seededJerseyId = typeof mediaId === "string" && mediaId ? mediaId : null;
    if (!seededJerseyId) return;
    const row = findHistoricalJersey(seededJerseyId);
    if (row) teamJersey.value = row.jersey;
};

// The instance is reused across query changes, so this is a visit, not a load.
onMounted(() => track("builder_opened", { entry: builderEntry() }));

watch(
    [
        () => route.query.team,
        () => route.query.remix,
        () => route.query.resume,
        () => route.query.real,
        () => route.query.players,
        () => route.query.jersey,
    ],
    ([teamUUID, remixUUID, resume, realTeam, playerIds, jerseyId], previous) => {
        // Leaving the builder changes the query too (to /login, say); that is
        // not a visit to discard anything for.
        if (route.name !== "teamBuilder") return;
        // ?jersey= only seeds a new team, so with team/remix/resume unchanged
        // only a *different* jersey on a plain builder is a new visit.
        // Dropping it (the nav bar's bare link), Back to the same one, or
        // adding it to a saved team's URL keeps the team on screen. The
        // immediate first run gets [] as `previous`.
        const [prevTeam, prevRemix, prevResume, prevReal, prevPlayers] = previous ?? [];
        const sameEntry =
            previous?.length &&
            teamUUID === prevTeam &&
            remixUUID === prevRemix &&
            resume === prevResume &&
            realTeam === prevReal &&
            playerIds === prevPlayers;
        // builderEntry() holds the precedence, so this agrees with the dispatch below.
        if (sameEntry && (builderEntry() !== "jersey" || jerseyId === seededJerseyId)) {
            return;
        }
        // Anything but the way back from sign-in leaves a stashed draft stale: it
        // must not be saved by a later, unrelated sign-in.
        if (resume !== RESUME_SAVE_QUERY) discardPendingSave();
        if (typeof teamUUID === "string" && teamUUID) {
            loadTeamFromRoute(teamUUID);
        } else if (resume === RESUME_SAVE_QUERY) {
            resumePendingSave();
        } else if (typeof remixUUID === "string" && remixUUID) {
            loadRemixFromRoute(remixUUID);
        } else if (typeof realTeam === "string" && realTeam) {
            loadRealTeamFromRoute(realTeam);
        } else if (typeof playerIds === "string" && parsePlayersParam(playerIds).length) {
            loadPlayersFromRoute(playerIds);
        } else {
            clearBuilderState();
            applyJerseyFromRoute(jerseyId);
            // ?jersey= starts a new team on purpose; the kept one waits.
            if (!seededJerseyId) void restoreDraft();
        }
    },
    { immediate: true },
);
</script>

<template>
    <main class="team-builder-page">
        <PageTitle />

        <PageShell class="page-container">
            <!-- Team Builder Header -->
            <div class="header-card">
                <TeamBuilderHeader
                    v-model:headerExpanded="headerExpanded"
                    :teamName="teamName"
                    @update:teamName="customize('name', $event)"
                    :teamDescription="teamDescription"
                    @update:teamDescription="customize('description', $event)"
                    :teamCity="teamCity"
                    @update:teamCity="customize('city', $event)"
                    :teamCountry="teamCountry"
                    @update:teamCountry="customize('country', $event)"
                    :teamLogo="teamLogo"
                    @update:teamLogo="customize('logo', $event)"
                    :teamJersey="teamJersey"
                    @update:teamJersey="customize('jersey', $event)"
                    :teamUniform="teamUniform"
                    @update:teamUniform="customize('uniform', $event)"
                    :teamNumbers="teamNumbers"
                    @update:teamNumbers="customize('numbers', $event)"
                    :roster="rosterForNumbers"
                    v-model:drawerSide="selectedDrawerSide"
                    v-model:selectedView="selectedView"
                    :team-uuid="loadedTeamUUID"
                    :is-public="isPublic"
                    :publishing="publishing"
                    :card-url="cardUrl"
                    :card-style="cardStyle"
                    @saveTeam="saveTeam"
                    @reset="resetTeam"
                    @publish="(style: CardStyle) => setPublished(true, { style })"
                    @unpublish="setPublished(false)"
                    @share="shareTeam"
                    @downloadCard="downloadCard"
                    @realTeam="showRealTeamPicker = true"
                    :can-play="simTokens.length >= SIM_MIN_PLAYERS"
                    @playGame="openOpponentPicker"
                    @playSeason="openSeasonPicker"
                />
                <RealTeamPicker
                    v-model:open="showRealTeamPicker"
                    :has-roster="selectedPlayersData.size > 0"
                    @pick="pickRealTeam"
                />
                <RealTeamPicker
                    v-model:open="showOpponentPicker"
                    mode="play"
                    :has-roster="false"
                    @pick="playGame"
                />
                <RealTeamPicker
                    v-model:open="showSeasonPicker"
                    mode="season"
                    :has-roster="false"
                    @pick="playSeason"
                />
            </div>

            <!-- Roster Section -->
            <RosterSection
                :selected-players="landedPlayers"
                :cards-flipped="cardsFlipped"
                :pending-players="pendingPlayers"
                :dragging-slot="draggingSlot"
                :drop-target-slot="dropTargetSlot"
                :picked-up-slot="pickedUpSlot"
                :live-message="liveMessage"
                :court="liveArena?.court"
                :court-logo-url="courtLogoUrl"
                :court-drawing-url="liveArena?.drawingUrl"
                @add-player="addPlayer"
                @remove-player="deletePlayer"
                @flip-card="flipCard"
                @view-stats="viewPlayerStats"
                @retry-stats="retryPlayerStats"
                @compare="togglePlayerInComparison"
                @drag-start="startDrag"
                @drag-end="endDrag"
                @drag-over="dragOverSlot"
                @drag-leave="leaveSlot"
                @drop-slot="dropOnSlot"
                @pickup="togglePickup"
                @cancel-pickup="cancelPickup"
            >
                <template #lineup-actions>
                    <TeamScene3DDialog v-bind="photoInput" />
                </template>
            </RosterSection>

            <!-- Team Staff Section -->
            <div class="staff-section">
                <h2 class="section-title">{{ t('teamBuilder.staffTitle') }}</h2>
                <div class="staff-grid">
                    <CoachSection
                        :teamCoach="teamCoach"
                        @update:teamCoach="customize('coach', $event)"
                        v-model:showCoachDrawer="showCoachDrawer"
                        @custom-staff-saved="applyStaffLook('coach', $event)"
                        :selectedDrawerSide="selectedDrawerSide"
                    />
                    <ArenaSection
                        :teamArena="teamArena"
                        @update:teamArena="customize('arena', $event)"
                        :teamLogo="teamLogo"
                        v-model:showArenaDrawer="showArenaDrawer"
                        :selectedDrawerSide="selectedDrawerSide"
                    />
                    <GMSection
                        :teamGM="teamGM"
                        @update:teamGM="customize('gm', $event)"
                        v-model:showGMDrawer="showGMDrawer"
                        @custom-staff-saved="applyStaffLook('gm', $event)"
                        :selectedDrawerSide="selectedDrawerSide"
                    />
                </div>
            </div>
            <BankShotLink class="mt-6" />
        </PageShell>

        <ConfirmDialog
            v-model:open="showSignInToSave"
            :title="t('teamBuilder.signInToSave.title')"
            :description="t('teamBuilder.signInToSave.body')"
            :confirm-text="t('teamBuilder.signInToSave.signIn')"
            @confirm="signInToSave('/login')"
        >
            <p class="text-sm text-muted-foreground">
                {{ t('teamBuilder.signInToSave.newHere') }}
                <Button
                    variant="link"
                    class="h-auto p-0"
                    data-testid="sign-up-to-save"
                    @click="signInToSave('/sign-up')"
                >
                    {{ t('teamBuilder.signInToSave.createAccount') }}
                </Button>
            </p>
        </ConfirmDialog>

        <!-- Add Player Dialog -->
        <AddPlayerDialog
            v-model:open="showPlayerDialog"
            :position="selectedPlayerIndex !== null && selectedPlayerIndex <= 5 ? ['PG', 'SG', 'SF', 'PF', 'C'][selectedPlayerIndex - 1] : undefined"
            :slot-index="selectedPlayerIndex ?? undefined"
            :selectedDrawerSide="selectedDrawerSide"
            @select="addPlayerFromDialog"
            @custom-player-saved="applyCustomLook"
        />

        <!-- Player Stats Dialog -->
        <PlayerStatsDialog
            v-model:visible="showPlayerStatsDialog"
            :data="playerStatsData"
            :rating-history="selectedPlayerRatingHistory"
            :player-name="selectedPlayerName"
        />

        <!-- Player Comparison -->
        <PlayerComparison
            v-model:visible="showPlayerComparison"
            :player1="comparisonPlayers[0]"
            :player2="comparisonPlayers[1]"
        />
    </main>
</template>

<style scoped>
.team-builder-page {
    min-height: 100vh;
    background-color: hsl(var(--background));
}

/* Width, gutters and vertical padding come from PageShell; this only adds the
   stacking rhythm between the header, roster and staff sections. */
.page-container {
    display: flex;
    flex-direction: column;
    gap: 2rem;
}

.header-card {
    border-radius: 0.5rem;
    border: 0.125rem solid;
    border-color: hsl(var(--primary) / 0.5);
    background-color: hsl(var(--card));
    transition: all 0.2s ease;
    overflow: hidden;
}

.header-card:hover {
    border-color: hsl(var(--primary-strong));
    box-shadow: 0 0 0.5rem hsl(var(--primary) / 0.3);
}

.staff-section {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
}

.section-title {
    font-size: 1.5rem;
    font-weight: 700;
    color: hsl(var(--foreground));
    letter-spacing: -0.025em;
    margin: 0;
}

.staff-grid {
    display: grid;
    grid-template-columns: repeat(1, 1fr);
    gap: 1rem;
}

@media (min-width: 768px) {
    .staff-grid {
        grid-template-columns: repeat(3, 1fr);
    }
}

</style>
