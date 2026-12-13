import type { Arena, Coach, GM, Player } from "@/models/types";
import { i18n } from "@/i18n";
import { resolveSavedLogoUrl } from "@/utils/savedLogoUrl";
import { backfillArena, parseCapacity } from "@/utils/arenaDetails";
import { parseAppearance, parseStaffAppearance } from "@/utils/appearance";
import { parseUniform } from "@/utils/jerseyColours";
import { rosterNumbers, type RosterNumbers } from "@/utils/rosterNumbers";
import type {
    CustomArena,
    EntityRef,
    PlayerSnapshot,
    PublicTeam,
    ResolvedArena,
    ResolvedEntity,
    SaveTeamPayload,
    TeamArenaRef,
    TeamRosterEntry,
    TeamUniform,
} from "@/models/api";

// What the builder can hold as its arena: a row from arenas.json, one of the
// user's custom arenas from the drawer, or the resolved arena a load returned.
export type BuilderArena = Arena | CustomArena | ResolvedArena;

interface BuilderState {
    teamName: string;
    teamDescription: string;
    teamCity: string;
    teamCountry: string;
    teamLogo: string;
    teamJersey: string;
    selectedPlayersData: Map<number, Player>;
    teamCoach: Coach | EntityRef | null;
    teamArena: BuilderArena | null;
    teamGM: GM | EntityRef | null;
    teamUniform?: TeamUniform | null;
    teamNumbers?: RosterNumbers;
}

// Career stats/rating history are fetched per slot (fetchStatsDetails)
// rather than saved on the team - they're derived from the player's id, not
// part of the roster choice, and re-fetching keeps a saved team from going
// stale the moment a player's career continues. The fetch's status goes
// with them, so a failed load is never saved as an empty career.
const toSnapshot = (player: Player): PlayerSnapshot => {
    const {
        playerStats: _playerStats,
        ratingHistory: _ratingHistory,
        heightAndWeight: _heightAndWeight,
        statsStatus: _statsStatus,
        appearance,
        ...snapshot
    } = player;
    // Only a custom player keeps a look, and only a well-formed one, so a
    // save is never rejected for it.
    const look = snapshot.isCustom === true ? parseAppearance(appearance) : null;
    return (look ? { ...snapshot, appearance: look } : snapshot) as PlayerSnapshot;
};

/**
 * The roster with each of the owner's custom players wearing the look their
 * item has now, so the next save stores it. Only the look changes: name,
 * size and rating stay as saved. A player whose item is gone keeps theirs.
 */
export const refreshCustomAppearances = (
    roster: TeamRosterEntry[],
    mine: readonly { playerUUID?: string; appearance?: unknown }[],
): TeamRosterEntry[] => {
    const byUUID = new Map(mine.flatMap((item) => (item.playerUUID ? [[item.playerUUID, item] as const] : [])));
    return roster.map((entry) => {
        const player = entry.player;
        const item = player?.isCustom === true && player.playerUUID ? byUUID.get(player.playerUUID) : undefined;
        if (!item) return entry;
        const { appearance: _old, ...rest } = player;
        const look = parseAppearance(item.appearance);
        return { ...entry, player: (look ? { ...rest, appearance: look } : rest) as PlayerSnapshot };
    });
};

const nonEmpty = (value: unknown): string | undefined =>
    typeof value === "string" && value.length > 0 ? value : undefined;

/**
 * A custom coach's or GM's link id, whichever name it travels under: a list
 * item carries coachUUID/gmUUID, a loaded team's ref carries uuid.
 */
export const staffUUID = (entity: unknown): string | undefined => {
    if (typeof entity !== "object" || entity === null) return undefined;
    const record = entity as Record<string, unknown>;
    return nonEmpty(record.coachUUID) ?? nonEmpty(record.gmUUID) ?? nonEmpty(record.uuid);
};

/**
 * The team's coach or GM after its creator saved: the same entity wearing the
 * saved name and look when it's the one edited, otherwise unchanged.
 */
export const withStaffLook = <Entity extends object>(
    entity: Entity | null,
    saved: { uuid: string; name: string; appearance: unknown },
): Entity | null => {
    if (!entity || (entity as { isCustom?: unknown }).isCustom !== true || staffUUID(entity) !== saved.uuid) return entity;
    const look = parseStaffAppearance(saved.appearance);
    const { appearance: _old, ...rest } = entity as Entity & { appearance?: unknown };
    return { ...rest, name: saved.name, ...(look && { appearance: look }) } as unknown as Entity;
};

// Only the stored fields: a custom one's look is read live on every load.
const toEntityRef = (entity: Coach | GM | EntityRef | null): EntityRef | null => {
    if (!entity) return null;
    return {
        name: entity.name,
        isCustom: !!entity.isCustom,
        uuid: entity.isCustom ? staffUUID(entity) : undefined,
    };
};

/**
 * A remixed team's coach or GM, without the original owner's look. The link
 * id stays: the server keeps it only when the remixer owns the item.
 */
export const remixStaff = (entity: EntityRef | ResolvedEntity | null | undefined): EntityRef | null => {
    if (!entity) return null;
    const uuid = entity.isCustom ? staffUUID(entity) : undefined;
    return { name: entity.name, isCustom: !!entity.isCustom, ...(uuid && { uuid }) };
};

// Only the stored fields. A resolved arena's court, image URLs and `missing`
// flag are read live on every load, so they're never sent back.
const toArenaRef = (arena: BuilderArena | null): TeamArenaRef | null => {
    if (!arena) return null;
    const details = {
        name: arena.name,
        location: arena.location || undefined,
        capacity: parseCapacity(arena.capacity),
        openedYear: arena.openedYear ?? undefined,
    };
    if ("arenaUUID" in arena && arena.arenaUUID) {
        return { ...details, isCustom: true, arenaUUID: arena.arenaUUID };
    }
    // A custom arena without a link: deleted, or from someone else's team.
    if ("isCustom" in arena && arena.isCustom) {
        return { ...details, isCustom: true };
    }
    return { ...details, imgLink: "imgLink" in arena ? arena.imgLink : undefined };
};

/**
 * Builds the save/update payload from the builder's live refs. Roster is
 * sorted by slot - Map iteration is insertion order, which would save a
 * reordered roster in the order the players happened to be added.
 */
export const serializeTeam = (state: BuilderState): SaveTeamPayload => {
    const numbers = state.teamNumbers ?? {};
    const roster: TeamRosterEntry[] = Array.from(
        state.selectedPlayersData.entries(),
    )
        .sort(([a], [b]) => a - b)
        .map(([slot, player]) => ({
            slot,
            player: toSnapshot(player),
            ...(numbers[slot] && { number: numbers[slot] }),
        }));

    return {
        title: state.teamName,
        description: state.teamDescription,
        city: state.teamCity,
        country: state.teamCountry,
        logoUrl: state.teamLogo,
        jerseyUrl: state.teamJersey,
        roster,
        coach: toEntityRef(state.teamCoach),
        gm: toEntityRef(state.teamGM),
        arena: toArenaRef(state.teamArena),
        // Always sent, so resetting to the sampled colours removes the override.
        uniform: state.teamUniform ?? null,
    };
};

export interface HydratedTeam {
    teamName: string;
    teamDescription: string;
    teamCity: string;
    teamCountry: string;
    teamLogo: string;
    teamJersey: string;
    players: Map<number, Player>;
    teamCoach: ResolvedEntity | null;
    teamArena: ResolvedArena | null;
    teamGM: ResolvedEntity | null;
    teamUniform: TeamUniform | null;
    teamNumbers: RosterNumbers;
}

// What hydrateTeam reads: a loaded team, or the payload a signed-out Save
// stashed (its arena is the stored ref, which a resolved arena extends).
export type HydrateSource = SaveTeamPayload | PublicTeam;

/** Inverse of serializeTeam - tolerates a null coach/GM/arena and an empty roster. */
export const hydrateTeam = (saved: HydrateSource): HydratedTeam => {
    const players = new Map<number, Player>();
    for (const entry of saved.roster ?? []) {
        players.set(entry.slot, entry.player);
    }

    return {
        teamName: saved.title ?? "",
        teamDescription: saved.description ?? "",
        teamCity: saved.city ?? "",
        teamCountry: saved.country ?? "",
        teamLogo: resolveSavedLogoUrl(saved.logoUrl ?? ""),
        teamJersey: saved.jerseyUrl ?? "",
        players,
        teamCoach: saved.coach ?? null,
        teamArena: backfillArena(saved.arena ?? null),
        teamGM: saved.gm ?? null,
        teamUniform: parseUniform(saved.uniform),
        teamNumbers: rosterNumbers(saved.roster ?? []),
    };
};

// A title keeps the language it was made in, so a remix of a remix has to
// recognise every language's prefix, not only the one on screen.
const REMIX_PREFIXES = ["Remix of ", "Remix de ", "リミックス：", "改编："];

// A remix starts life as a new team owned by whoever is remixing; the
// title says where it came from, once.
export const remixTitle = (title: string): string => {
    const trimmed = title.trim();
    if (!trimmed) return i18n.global.t("teamBuilder.remix.untitled");
    if (REMIX_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) return trimmed;
    return i18n.global.t("teamBuilder.remix.title", { team: trimmed });
};
