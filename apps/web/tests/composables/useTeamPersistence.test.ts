import { describe, it, expect } from "vitest";
import {
    serializeTeam,
    hydrateTeam,
    refreshCustomAppearances,
    remixStaff,
    remixTitle,
    staffUUID,
    withStaffLook,
} from "@/composables/useTeamPersistence";
import { DEFAULT_APPEARANCE, DEFAULT_STAFF_APPEARANCE } from "@/utils/appearance";
import type { EntityRef, SavedTeam, TeamRosterEntry } from "@/models/api";
import historicalLogosData from "@/assets/data/historicalLogos.json";
import currentTeamLogosData from "@/assets/data/currentTeamLogos.json";
import type { Arena, Coach, CurrentTeamLogo, GM, HistoricalLogo, Player } from "@/models/types";
import { loadLocale } from "@/i18n";
import { LANGUAGES } from "@/i18n/languages";
import teamBuilderEn from "@/i18n/locales/en/teamBuilder.json";
import { mergeEnglish } from "../helpers/i18n";

mergeEnglish(teamBuilderEn);

const apiPlayer = (overrides: Record<string, any> = {}) => ({
    id: "jamesle01",
    first_name: "LeBron",
    last_name: "James",
    fullName: "LeBron James",
    position: "SF",
    team: { full_name: "Los Angeles Lakers", abbreviation: "LAL" },
    height_feet: 6,
    height_inches: 9,
    weight_pounds: 250,
    active: true,
    rating: 96,
    ratingSource: "current",
    // UI-only fields that shouldn't survive serialization
    heightAndWeight: "6' 9\", 250lbs",
    playerStats: [{ season: 2025, pts: 27 }],
    ratingHistory: [{ gameVersion: "2K25", overall: 96 }],
    statsStatus: "failed",
    ...overrides,
});

const customPlayer = (overrides: Record<string, any> = {}) => ({
    playerUUID: "uuid-1",
    name: "My Custom Guy",
    fullName: "My Custom Guy",
    position: "PG",
    heightFeet: 6,
    heightInches: 2,
    weightPounds: 190,
    overallRating: 80,
    isCustom: true,
    heightAndWeight: "6' 2\", 190lbs",
    ...overrides,
});

describe("serializeTeam", () => {
    it("sorts the roster by slot regardless of insertion order", () => {
        const selectedPlayersData = new Map<number, any>([
            [5, apiPlayer({ fullName: "Fifth Slot" })],
            [1, apiPlayer({ fullName: "First Slot" })],
        ]);

        const payload = serializeTeam({
            teamName: "Test Team",
            teamDescription: "",
            teamCity: "",
            teamCountry: "",
            teamLogo: "",
            teamJersey: "",
            selectedPlayersData,
            teamCoach: null,
            teamArena: null,
            teamGM: null,
        });

        expect(payload.roster.map((r) => r.slot)).toEqual([1, 5]);
        expect(payload.roster.map((r) => r.player.fullName)).toEqual([
            "First Slot",
            "Fifth Slot",
        ]);
    });

    it("strips derived/UI-only fields off each player", () => {
        const selectedPlayersData = new Map<number, any>([[1, apiPlayer()]]);

        const payload = serializeTeam({
            teamName: "Test Team",
            teamDescription: "",
            teamCity: "",
            teamCountry: "",
            teamLogo: "",
            teamJersey: "",
            selectedPlayersData,
            teamCoach: null,
            teamArena: null,
            teamGM: null,
        });

        const snapshot = payload.roster[0].player as any;
        expect(snapshot).not.toHaveProperty("playerStats");
        expect(snapshot).not.toHaveProperty("ratingHistory");
        expect(snapshot).not.toHaveProperty("heightAndWeight");
        expect(snapshot).not.toHaveProperty("statsStatus");
        expect(snapshot.id).toBe("jamesle01");
    });

    it("serializes a custom player without an id/team the same way", () => {
        const selectedPlayersData = new Map<number, any>([[8, customPlayer()]]);

        const payload = serializeTeam({
            teamName: "Test Team",
            teamDescription: "",
            teamCity: "",
            teamCountry: "",
            teamLogo: "",
            teamJersey: "",
            selectedPlayersData,
            teamCoach: null,
            teamArena: null,
            teamGM: null,
        });

        expect(payload.roster[0].player.fullName).toBe("My Custom Guy");
        expect(payload.roster[0].player.isCustom).toBe(true);
    });

    it("maps coach/GM/arena refs, including custom UUIDs", () => {
        const payload = serializeTeam({
            teamName: "Test Team",
            teamDescription: "",
            teamCity: "",
            teamCountry: "",
            teamLogo: "",
            teamJersey: "",
            selectedPlayersData: new Map(),
            teamCoach: { name: "Steve Kerr", isCustom: false },
            teamArena: { name: "Chase Center", imgLink: "https://example.com/chase.jpg" },
            teamGM: { name: "My GM", isCustom: true, gmUUID: "gm-1" },
        });

        expect(payload.coach).toEqual({ name: "Steve Kerr", isCustom: false, uuid: undefined });
        expect(payload.gm).toEqual({ name: "My GM", isCustom: true, uuid: "gm-1" });
        expect(payload.arena).toEqual({
            name: "Chase Center",
            imgLink: "https://example.com/chase.jpg",
        });
    });

    const emptyState = {
        teamName: "Test Team",
        teamDescription: "",
        teamCity: "",
        teamCountry: "",
        teamLogo: "",
        teamJersey: "",
        selectedPlayersData: new Map(),
        teamCoach: null,
        teamGM: null,
    };

    it("saves a built-in arena's full details, with capacity as a number", () => {
        const payload = serializeTeam({
            ...emptyState,
            teamArena: {
                imgLink: "https://example.com/chase.jpg",
                name: "Chase Center",
                location: "San Francisco, California",
                team: "Golden State Warriors",
                capacity: "18,064",
                openedYear: 2019,
            },
        });

        expect(payload.arena).toEqual({
            name: "Chase Center",
            location: "San Francisco, California",
            capacity: 18064,
            openedYear: 2019,
            imgLink: "https://example.com/chase.jpg",
        });
        expect(payload.arena).not.toHaveProperty("isCustom");
    });

    it("saves a custom arena by arenaUUID with a text copy, never its images or court", () => {
        const payload = serializeTeam({
            ...emptyState,
            teamArena: {
                arenaUUID: "a1",
                name: "Harbor Pavilion",
                location: "Seattle, Washington",
                capacity: null,
                openedYear: 2026,
                court: null,
                photoUrl: "https://cdn.example/arenas/a1/photo-1.jpg",
                created: "2026-10-01T00:00:00.000Z",
                isCustom: true,
            },
        });

        expect(JSON.parse(JSON.stringify(payload.arena))).toEqual({
            name: "Harbor Pavilion",
            location: "Seattle, Washington",
            openedYear: 2026,
            isCustom: true,
            arenaUUID: "a1",
        });
    });

    it("drops the resolved fields of an arena read back from the server", () => {
        const payload = serializeTeam({
            ...emptyState,
            teamArena: {
                name: "Harbor Pavilion",
                capacity: 18600,
                isCustom: true,
                arenaUUID: "a1",
                photoUrl: "https://cdn.example/arenas/a1/photo-1.jpg",
                court: {
                    version: 1,
                    wood: "maple",
                    paint: null,
                    apron: null,
                    lines: "#ffffff",
                    centerLogo: "none",
                    baselineText: "",
                    sidelineText: "",
                },
                missing: true,
            },
        });

        expect(JSON.parse(JSON.stringify(payload.arena))).toEqual({
            name: "Harbor Pavilion",
            capacity: 18600,
            isCustom: true,
            arenaUUID: "a1",
        });
    });

    it("keeps an unlinked custom arena (deleted, or a remix) as custom text", () => {
        const payload = serializeTeam({
            ...emptyState,
            teamArena: { name: "Gone Arena", location: "Nowhere", capacity: 500, isCustom: true },
        });

        expect(JSON.parse(JSON.stringify(payload.arena))).toEqual({
            name: "Gone Arena",
            location: "Nowhere",
            capacity: 500,
            isCustom: true,
        });
    });

    it("tolerates a null coach, GM, and arena", () => {
        const payload = serializeTeam({
            teamName: "Test Team",
            teamDescription: "",
            teamCity: "",
            teamCountry: "",
            teamLogo: "",
            teamJersey: "",
            selectedPlayersData: new Map(),
            teamCoach: null,
            teamArena: null,
            teamGM: null,
        });

        expect(payload.coach).toBeNull();
        expect(payload.gm).toBeNull();
        expect(payload.arena).toBeNull();
        expect(payload.roster).toEqual([]);
    });
});

// A snapshot as it actually comes back from the API - already stripped of
// playerStats/ratingHistory/heightAndWeight/statsStatus, unlike the working
// `apiPlayer()` fixture above.
const snapshotPlayer = (overrides: Record<string, any> = {}) => {
    const {
        heightAndWeight: _heightAndWeight,
        playerStats: _playerStats,
        ratingHistory: _ratingHistory,
        statsStatus: _statsStatus,
        ...snapshot
    } = apiPlayer(overrides);
    return snapshot;
};

describe("hydrateTeam", () => {
    const baseSaved: SavedTeam = {
        teamUUID: "t1",
        userUUID: "u1",
        username: "someone",
        title: "My Team",
        description: "A description",
        city: "Miami",
        country: "USA",
        logoUrl: "https://example.com/logo.png",
        jerseyUrl: "https://example.com/jersey.avif",
        playerCount: 1,
        roster: [{ slot: 1, player: snapshotPlayer() as any }],
        coach: { name: "Steve Kerr", isCustom: false },
        gm: { name: "My GM", isCustom: true, uuid: "gm-1" },
        arena: { name: "Chase Center", imgLink: "https://example.com/chase.jpg" },
        favorited: false,
        label: "",
        public: false,
        lastViewed: 1,
        createdAt: 1,
        updatedAt: 1,
    };

    it("round-trips a full team through serialize -> hydrate", () => {
        const hydrated = hydrateTeam(baseSaved);

        expect(hydrated.teamName).toBe("My Team");
        expect(hydrated.teamDescription).toBe("A description");
        expect(hydrated.teamCity).toBe("Miami");
        expect(hydrated.teamCountry).toBe("USA");
        expect(hydrated.teamLogo).toBe("https://example.com/logo.png");
        expect(hydrated.teamJersey).toBe("https://example.com/jersey.avif");
        expect(hydrated.players.get(1)?.fullName).toBe("LeBron James");
        expect(hydrated.teamCoach).toEqual({ name: "Steve Kerr", isCustom: false });
        expect(hydrated.teamGM).toEqual({ name: "My GM", isCustom: true, uuid: "gm-1" });
        // A row saved before arenas kept their details is filled from arenas.json.
        expect(hydrated.teamArena).toEqual({
            name: "Chase Center",
            imgLink: "https://example.com/chase.jpg",
            location: "San Francisco, California",
            capacity: 18064,
            openedYear: 2019,
        });

        // Re-serializing the hydrated state reproduces the roster slot/name pairing.
        const reserialized = serializeTeam({
            teamName: hydrated.teamName,
            teamDescription: hydrated.teamDescription,
            teamCity: hydrated.teamCity,
            teamCountry: hydrated.teamCountry,
            teamLogo: hydrated.teamLogo,
            teamJersey: hydrated.teamJersey,
            selectedPlayersData: hydrated.players,
            teamCoach: hydrated.teamCoach,
            teamArena: hydrated.teamArena,
            teamGM: hydrated.teamGM,
        });
        expect(reserialized.roster).toEqual([
            { slot: 1, player: hydrated.players.get(1) },
        ]);
    });

    it("survives a null coach, null arena, null GM, and an empty roster", () => {
        const hydrated = hydrateTeam({
            ...baseSaved,
            roster: [],
            coach: null,
            gm: null,
            arena: null,
        });

        expect(hydrated.players.size).toBe(0);
        expect(hydrated.teamCoach).toBeNull();
        expect(hydrated.teamGM).toBeNull();
        expect(hydrated.teamArena).toBeNull();
    });

    it("leaves a legacy arena that isn't in arenas.json as its name", () => {
        const hydrated = hydrateTeam({
            ...baseSaved,
            arena: { name: "The Forum", imgLink: "https://example.com/forum.jpg" },
        });

        expect(hydrated.teamArena).toEqual({
            name: "The Forum",
            imgLink: "https://example.com/forum.jpg",
        });
    });

    it("keeps stored details over arenas.json, and never fills a custom arena", () => {
        const stored = hydrateTeam({
            ...baseSaved,
            arena: { name: "Chase Center", location: "SF", capacity: 1, openedYear: 1 },
        });
        expect(stored.teamArena).toMatchObject({ location: "SF", capacity: 1, openedYear: 1 });

        const custom = hydrateTeam({
            ...baseSaved,
            arena: { name: "Chase Center", isCustom: true },
        });
        expect(custom.teamArena).toEqual({ name: "Chase Center", isCustom: true });
    });

    it("upgrades a pre-CDN historical logo path to the era's current URL", () => {
        const [era] = historicalLogosData as HistoricalLogo[];
        const hydrated = hydrateTeam({
            ...baseSaved,
            logoUrl: `/logos/historical/${era.team}-${era.startYear}.png`,
        });

        expect(hydrated.teamLogo).toBe(era.logo);
    });

    it("upgrades a saved ESPN logo URL to the team's CDN URL", () => {
        const bos = (currentTeamLogosData as CurrentTeamLogo[]).find((row) => row.slug === "bos");
        const hydrated = hydrateTeam({
            ...baseSaved,
            logoUrl: "https://a.espncdn.com/i/teamlogos/nba/500/bos.png",
        });

        expect(hydrated.teamLogo).toBe(bos?.logo);
    });
});

describe("remixTitle", () => {
    it("prefixes once and falls back for an empty title", () => {
        expect(remixTitle("Sharers")).toBe("Remix of Sharers");
        expect(remixTitle("Remix of Sharers")).toBe("Remix of Sharers");
        expect(remixTitle("   ")).toBe("Remix");
    });

    it("prefixes in the app's language, and never twice across languages", async () => {
        expect(remixTitle("Remix de Sharers")).toBe("Remix de Sharers");
        await loadLocale("es");
        expect(remixTitle("Sharers")).toBe("Remix de Sharers");
        expect(remixTitle("Remix of Sharers")).toBe("Remix of Sharers");
    });

    // A new language whose prefix isn't in REMIX_PREFIXES fails here.
    it.each(LANGUAGES.map(({ code }) => code))("recognises a remix titled in %s", async (code) => {
        await loadLocale(code);
        const title = remixTitle("Sharers");
        expect(title).not.toBe("Sharers");
        expect(remixTitle(title)).toBe(title);
    });
});

describe("hydrateTeam from a public team", () => {
    it("accepts the public shape (no userUUID/favorited/label/lastViewed)", () => {
        const hydrated = hydrateTeam({
            teamUUID: "t1",
            username: "yusuf",
            title: "Sharers",
            description: "",
            city: "",
            country: "",
            logoUrl: "",
            jerseyUrl: "",
            playerCount: 1,
            roster: [{ slot: 1, player: apiPlayer() }],
            coach: null,
            gm: null,
            arena: null,
            createdAt: 1,
            updatedAt: 2,
            public: true,
        });
        expect(hydrated.teamName).toBe("Sharers");
        expect(hydrated.players.get(1)?.fullName).toBe("LeBron James");
    });
});

describe("hydrateTeam from a stashed save", () => {
    // A signed-out Save keeps the payload in sessionStorage across sign-in, so
    // it comes back through JSON, not as the object that went in.
    it("restores a payload that went through JSON, so the builder ends up as it was", () => {
        const payload = serializeTeam({
            teamName: "Dream Team",
            teamDescription: "Custom NBA Team",
            teamCity: "Seattle",
            teamCountry: "USA",
            teamLogo: "https://example.com/logo.png",
            teamJersey: "",
            selectedPlayersData: new Map([[3, apiPlayer() as unknown as Player]]),
            teamCoach: { name: "Steve Kerr", isCustom: false } as unknown as Coach,
            teamArena: { name: "Chase Center", location: "San Francisco, California", capacity: "18,064", openedYear: 2019 } as unknown as Arena,
            teamGM: null,
        });

        const hydrated = hydrateTeam(JSON.parse(JSON.stringify(payload)));

        expect(hydrated.teamName).toBe("Dream Team");
        expect(hydrated.teamCity).toBe("Seattle");
        expect(hydrated.players.get(3)?.fullName).toBe("LeBron James");
        expect(hydrated.teamCoach).toEqual({ name: "Steve Kerr", isCustom: false });
        expect(hydrated.teamArena).toMatchObject({ name: "Chase Center", capacity: 18064, openedYear: 2019 });
        expect(hydrated.teamGM).toBeNull();
    });
});

describe("jersey numbers and the uniform override", () => {
    const state = (overrides: Record<string, unknown> = {}) => ({
        teamName: "Numbers",
        teamDescription: "",
        teamCity: "",
        teamCountry: "",
        teamLogo: "",
        teamJersey: "",
        selectedPlayersData: new Map<number, Player>([
            [2, apiPlayer({ id: "b" }) as unknown as Player],
            [1, apiPlayer({ id: "a" }) as unknown as Player],
        ]),
        teamCoach: null,
        teamArena: null,
        teamGM: null,
        ...overrides,
    });
    const uniform = { primary: "#112233", secondary: "#445566", trim: "#ffffff" };

    it("serializes each slot's number and omits it for a slot without one", () => {
        const { roster } = serializeTeam(state({ teamNumbers: { 1: "00" } }));
        expect(roster[0]).toMatchObject({ slot: 1, number: "00" });
        expect(roster[1]).not.toHaveProperty("number");
    });

    it("sends uniform null when not overridden and the colours when set", () => {
        expect(serializeTeam(state()).uniform).toBeNull();
        expect(serializeTeam(state({ teamUniform: uniform })).uniform).toEqual(uniform);
    });

    it("hydrates valid numbers and the uniform", () => {
        const hydrated = hydrateTeam({
            title: "x",
            roster: [
                { slot: 1, player: snapshotPlayer() as never, number: "23" },
                { slot: 2, player: snapshotPlayer() as never },
            ],
            uniform,
        });
        expect(hydrated.teamNumbers).toEqual({ 1: "23" });
        expect(hydrated.teamUniform).toEqual(uniform);
    });

    it("drops an invalid number and a malformed uniform", () => {
        const hydrated = hydrateTeam({
            title: "x",
            roster: [{ slot: 1, player: snapshotPlayer() as never, number: "07" }],
            uniform: { primary: "red" } as never,
        });
        expect(hydrated.teamNumbers).toEqual({});
        expect(hydrated.teamUniform).toBeNull();
    });

    it("round-trips numbers and the uniform through serialize -> hydrate", () => {
        const saved = serializeTeam(state({ teamNumbers: { 1: "0", 2: "99" }, teamUniform: uniform }));
        const hydrated = hydrateTeam(JSON.parse(JSON.stringify(saved)));
        expect(hydrated.teamNumbers).toEqual({ 1: "0", 2: "99" });
        expect(hydrated.teamUniform).toEqual(uniform);
    });
});

describe("custom player appearances", () => {
    const LOOK_A = { ...DEFAULT_APPEARANCE, hair: { style: "parted" as const, color: "#3b2a1e" } };
    const LOOK_B = { ...DEFAULT_APPEARANCE, hair: { style: "buzzed" as const, color: "#aa5500" } };
    const builderState = (players: [number, Record<string, unknown>][]) => ({
        teamName: "T",
        teamDescription: "",
        teamCity: "",
        teamCountry: "",
        teamLogo: "",
        teamJersey: "",
        selectedPlayersData: new Map(players as [number, Player][]),
        teamCoach: null,
        teamArena: null,
        teamGM: null,
    });

    it("saves a custom player's malformed look normalised", () => {
        const payload = serializeTeam(builderState([[0, customPlayer({ appearance: { skin: "pink", hair: { style: "parted", color: "#3b2a1e" } } })]]));
        expect(payload.roster[0].player.appearance).toEqual({ ...DEFAULT_APPEARANCE, hair: { style: "parted", color: "#3b2a1e" } });
    });

    it("never saves a look on a real player", () => {
        const payload = serializeTeam(builderState([[0, apiPlayer({ appearance: LOOK_A })]]));
        expect(payload.roster[0].player).not.toHaveProperty("appearance");
    });

    describe("refreshCustomAppearances", () => {
        const entry = (player: Record<string, unknown>, slot = 0) => ({ slot, player }) as unknown as TeamRosterEntry;
        const nova = entry(customPlayer({ playerUUID: "p1", appearance: LOOK_A }));

        it("puts the owner's current look on the player", () => {
            const [refreshed] = refreshCustomAppearances([nova], [{ playerUUID: "p1", appearance: LOOK_B }]);
            expect(refreshed.player.appearance).toEqual(LOOK_B);
            expect(refreshed.player.fullName).toBe("My Custom Guy");
            expect(refreshed).not.toHaveProperty("appearance");
        });

        it("puts a malformed current look on the player as parsed", () => {
            const [refreshed] = refreshCustomAppearances([nova], [{ playerUUID: "p1", appearance: { skin: "pink", secret: 1 } }]);
            expect(refreshed.player.appearance).toEqual(DEFAULT_APPEARANCE);
        });

        it("removes the look when the item has none", () => {
            const [refreshed] = refreshCustomAppearances([nova], [{ playerUUID: "p1" }]);
            expect(refreshed.player).not.toHaveProperty("appearance");
        });

        it("keeps the look of a player whose item is gone, as the same entry", () => {
            const roster = [nova];
            const refreshed = refreshCustomAppearances(roster, [{ playerUUID: "other", appearance: LOOK_B }]);
            expect(refreshed[0]).toBe(nova);
        });

        it("leaves a real player alone, even if a UUID collides", () => {
            const real = entry(apiPlayer({ playerUUID: "p1" }));
            expect(refreshCustomAppearances([real], [{ playerUUID: "p1", appearance: LOOK_B }])[0]).toBe(real);
        });

        it("does not change the roster it was given", () => {
            const before = JSON.stringify([nova]);
            refreshCustomAppearances([nova], [{ playerUUID: "p1", appearance: LOOK_B }]);
            expect(JSON.stringify([nova])).toBe(before);
        });
    });
});

describe("custom coach and GM links", () => {
    const builder = (teamCoach: unknown, teamGM: unknown = null) => ({
        teamName: "T",
        teamDescription: "",
        teamCity: "",
        teamCountry: "",
        teamLogo: "",
        teamJersey: "",
        selectedPlayersData: new Map(),
        teamCoach: teamCoach as Coach | null,
        teamArena: null,
        teamGM: teamGM as GM | null,
    });

    it("keeps a loaded team's custom coach and GM uuid on the next save", () => {
        const loaded = hydrateTeam({
            title: "T",
            roster: [],
            coach: { name: "Coach Vega", isCustom: true, uuid: "c1" },
            gm: { name: "Exec Ortiz", isCustom: true, uuid: "g1" },
            arena: null,
        });
        const payload = serializeTeam(builder(loaded.teamCoach, loaded.teamGM));
        expect(payload.coach).toEqual({ name: "Coach Vega", isCustom: true, uuid: "c1" });
        expect(payload.gm).toEqual({ name: "Exec Ortiz", isCustom: true, uuid: "g1" });
    });

    it("sends a builder coach's link and nothing else, never its look", () => {
        const coach = {
            name: "Coach Vega",
            isCustom: true,
            coachUUID: "c1",
            overallRating: 80,
            specialty: "Balanced",
            appearance: { version: 1 },
        };
        expect(serializeTeam(builder(coach)).coach).toEqual({ name: "Coach Vega", isCustom: true, uuid: "c1" });
    });

    it.for([
        [{ coachUUID: "a" }, "a"],
        [{ gmUUID: "b" }, "b"],
        [{ uuid: "c" }, "c"],
        [{ coachUUID: "", uuid: "d" }, "d"],
        [{ uuid: "" }, undefined],
        [null, undefined],
        ["c1", undefined],
    ] as const)("staffUUID(%o) is %s", ([entity, expected]) => {
        expect(staffUUID(entity)).toBe(expected);
    });
});

describe("remixStaff", () => {
    it("drops a custom coach's look but keeps its link", () => {
        const coach = { name: "Coach Vega", isCustom: true, uuid: "c1", appearance: { version: 1 } } as EntityRef;
        const remixed = remixStaff(coach);
        expect(remixed).toEqual({ name: "Coach Vega", isCustom: true, uuid: "c1" });
        expect(remixed).not.toHaveProperty("appearance");
    });

    it("normalises a coachUUID to uuid", () => {
        const coach = { name: "Coach Vega", isCustom: true, coachUUID: "c1" } as unknown as EntityRef;
        const remixed = remixStaff(coach);
        expect(remixed).toEqual({ name: "Coach Vega", isCustom: true, uuid: "c1" });
        expect(remixed).not.toHaveProperty("coachUUID");
    });

    it("keeps a real coach as its name", () => {
        const remixed = remixStaff({ name: "Phil Jackson", isCustom: false, uuid: "x" });
        expect(remixed).toEqual({ name: "Phil Jackson", isCustom: false });
        expect(remixed).not.toHaveProperty("uuid");
    });

    it("is null for no coach", () => {
        expect(remixStaff(null)).toBeNull();
        expect(remixStaff(undefined)).toBeNull();
    });
});

describe("withStaffLook", () => {
    const saved = { uuid: "c1", name: "Coach Vega Sr.", appearance: { ...DEFAULT_STAFF_APPEARANCE, ageLook: "veteran" } };

    it("dresses the edited coach, matched by uuid, in the saved name and look", () => {
        const next = withStaffLook({ name: "Coach Vega", isCustom: true, uuid: "c1" }, saved);
        expect(next).toEqual({ name: "Coach Vega Sr.", isCustom: true, uuid: "c1", appearance: saved.appearance });
    });

    it("matches a builder coach by coachUUID too", () => {
        const next = withStaffLook({ name: "Coach Vega", isCustom: true, coachUUID: "c1" }, saved);
        expect(next).toMatchObject({ name: "Coach Vega Sr.", appearance: { ageLook: "veteran" } });
    });

    it("leaves any other coach untouched", () => {
        const other = { name: "Coach Lin", isCustom: true, uuid: "c2" };
        expect(withStaffLook(other, saved)).toBe(other);
        const real = { name: "Phil Jackson", isCustom: false, uuid: "c1" };
        expect(withStaffLook(real, saved)).toBe(real);
        expect(withStaffLook(null, saved)).toBeNull();
    });
});
