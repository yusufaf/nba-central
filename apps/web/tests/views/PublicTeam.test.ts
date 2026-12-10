import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";

vi.mock("@/network/api", () => ({
    teamApi: { getPublicTeam: vi.fn() },
}));
const push = vi.fn();
vi.mock("vue-router", () => ({ useRouter: () => ({ push, replace: vi.fn() }), useRoute: () => ({ query: {} }) }));
const { toast, downloadUrlAsFile } = vi.hoisted(() => ({
    toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
    downloadUrlAsFile: vi.fn(),
}));
vi.mock("vue-sonner", () => ({ toast }));
vi.mock("@/utils/downloadFile", () => ({
    downloadUrlAsFile,
    slugFilename: vi.fn(() => "x.png"),
}));

import PublicTeam from "@/views/PublicTeam.vue";
import { teamApi } from "@/network/api";
import { loadLocale } from "@/i18n";
import currentTeamLogosData from "@/assets/data/currentTeamLogos.json";
import type { CurrentTeamLogo } from "@/models/types";
import type { PublicTeam as PublicTeamData } from "@/models/api";

const team = {
    teamUUID: "t1",
    username: "yusuf",
    title: "Sharers",
    description: "",
    city: "Chicago",
    country: "USA",
    logoUrl: "",
    jerseyUrl: "",
    playerCount: 6,
    roster: [
        { slot: 1, player: { fullName: "Michael Jordan", position: "SG", rating: 99 } },
        { slot: 6, player: { fullName: "Bench Guy" } },
    ],
    coach: { name: "Phil Jackson", isCustom: false },
    gm: null,
    arena: { name: "United Center" },
    createdAt: 1,
    updatedAt: 2,
    public: true,
    publishedAt: 2,
    cardUrl: "https://cdn/x.png",
};

const court = {
    version: 1 as const,
    wood: "maple" as const,
    paint: "#4b2a7b",
    apron: "#4b2a7b",
    lines: "#ffffff",
    centerLogo: "upload" as const,
    baselineText: "Harbor Pavilion",
    sidelineText: "Seattle",
};

const mountView = () =>
    mount(PublicTeam, {
        props: { teamUUID: "t1" },
        global: {
            stubs: {
                PageShell: { template: "<div><slot /></div>" },
                "router-link": { template: "<a><slot /></a>" },
            },
        },
    });

beforeEach(() => vi.clearAllMocks());

describe("PublicTeam", () => {
    it("renders the team, staff, and owner", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: true, data: team as any });
        const wrapper = mountView();
        await flushPromises();
        expect(teamApi.getPublicTeam).toHaveBeenCalledWith("t1");
        const text = wrapper.text();
        expect(text).toContain("Sharers");
        expect(text).toContain("by yusuf");
        expect(text).toContain("Michael Jordan");
        expect(text).toContain("Bench Guy");
        expect(text).toContain("Phil Jackson");
        expect(text).toContain("United Center");
    });

    it("shows an old ESPN team logo from the assets CDN", async () => {
        const bos = (currentTeamLogosData as CurrentTeamLogo[]).find((row) => row.slug === "bos");
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({
            success: true,
            data: { ...team, logoUrl: "https://a.espncdn.com/i/teamlogos/nba/500/bos.png" } as unknown as PublicTeamData,
        });
        const wrapper = mountView();
        await flushPromises();

        expect(wrapper.find('img[alt="Sharers logo"]').attributes("src")).toBe(bos?.logo);
    });

    it("shows the not-found state for a private or missing team", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: false, error: "Team not found" });
        const wrapper = mountView();
        await flushPromises();
        expect(wrapper.find('[data-testid="not-found"]').exists()).toBe(true);
    });

    it("remixes into the builder", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: true, data: team as any });
        const wrapper = mountView();
        await flushPromises();
        await wrapper.find('[data-testid="remix-button"]').trigger("click");
        expect(push).toHaveBeenCalledWith({ path: "/teambuilder", query: { remix: "t1" } });
    });

    it("shows a custom player's overallRating and includes it in the average", async () => {
        const customTeam = {
            ...team,
            roster: [
                { slot: 1, player: { fullName: "Michael Jordan", position: "SG", rating: 99 } },
                { slot: 2, player: { fullName: "Custom Guy", position: "PF", isCustom: true, overallRating: 80 } },
            ],
        };
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: true, data: customTeam as any });
        const wrapper = mountView();
        await flushPromises();
        const text = wrapper.text();
        expect(text).toContain("Custom Guy");
        expect(text).toContain("80");
        expect(text).toContain("Avg 90");
    });

    it("toasts success when the copy-link click succeeds", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: true, data: team as any });
        Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
        const wrapper = mountView();
        await flushPromises();
        await wrapper.find('[data-testid="copy-link-button"]').trigger("click");
        await flushPromises();
        expect(toast.success).toHaveBeenCalledWith("Link copied");
    });

    it("toasts an error when the copy-link click fails", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: true, data: team as any });
        Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("nope")) } });
        const wrapper = mountView();
        await flushPromises();
        await wrapper.find('[data-testid="copy-link-button"]').trigger("click");
        await flushPromises();
        expect(toast.error).toHaveBeenCalledWith("Couldn't copy — copy it from your browser's address bar");
    });

    it("dates the byline of a published team", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: true, data: team as any });
        const wrapper = mountView();
        await flushPromises();
        expect(wrapper.find("header").text()).toMatch(/by yusuf · published \S/);
    });

    it("renders in Spanish, keeping names as they are", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({
            success: true,
            data: {
                ...team,
                publishedAt: undefined,
                roster: [
                    { slot: 1, player: { fullName: "Michael Jordan", position: "SG", rating: 90 } },
                    { slot: 6, player: { fullName: "Bench Guy" } },
                ],
            } as any,
        });
        Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
        await loadLocale("es");
        const wrapper = mountView();
        await flushPromises();

        const text = wrapper.text();
        for (const expected of ["Quinteto inicial", "Banca", "por yusuf", "Prom. 90", "Entrenador", "Michael Jordan"]) {
            expect(text).toContain(expected);
        }
        expect(text).not.toContain("publicado");

        await wrapper.find('[data-testid="copy-link-button"]').trigger("click");
        await flushPromises();
        expect(toast.success).toHaveBeenCalledWith("Enlace copiado");
    });

    it("says a team isn't public in Spanish", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: false, error: "Team not found" });
        await loadLocale("es");
        const wrapper = mountView();
        await flushPromises();
        expect(wrapper.find("h1").text()).toBe("Este equipo no es público");
    });

    it("refetches when navigating from one team to another", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: true, data: team as any });
        const wrapper = mountView();
        await flushPromises();
        expect(teamApi.getPublicTeam).toHaveBeenCalledWith("t1");

        await wrapper.setProps({ teamUUID: "t2" });
        await flushPromises();

        expect(teamApi.getPublicTeam).toHaveBeenCalledWith("t2");
    });

    it("ignores a stale response for a team that has since been navigated away from", async () => {
        let resolveT1: (value: { success: true; data: typeof team }) => void;
        const t1Promise = new Promise<{ success: true; data: typeof team }>((resolve) => {
            resolveT1 = resolve;
        });
        vi.mocked(teamApi.getPublicTeam).mockImplementation((teamUUID: string) =>
            teamUUID === "t1"
                ? t1Promise
                : Promise.resolve({ success: true, data: { ...team, teamUUID: "t2", title: "T2 Squad" } as any }),
        );

        const wrapper = mountView();
        await wrapper.setProps({ teamUUID: "t2" });
        await flushPromises();
        resolveT1!({ success: true, data: team as any });
        await flushPromises();

        expect(wrapper.text()).toContain("T2 Squad");
        expect(wrapper.text()).not.toContain("Sharers");
    });

    it("toasts an error when the card download fails", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: true, data: team as any });
        downloadUrlAsFile.mockRejectedValue(new Error("nope"));
        const wrapper = mountView();
        await flushPromises();
        await wrapper.find('[data-testid="download-card-button"]').trigger("click");
        await flushPromises();
        expect(toast.error).toHaveBeenCalledWith("Failed to download card");
    });

    it("shows no court anywhere for an arena without one", async () => {
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({ success: true, data: team as any });
        const wrapper = mountView();
        await flushPromises();
        expect(wrapper.find('[data-testid="court-stage"]').exists()).toBe(false);
        expect(wrapper.find('[data-part="floor"]').exists()).toBe(false);
    });

    it("stands the starting five on the arena's court and puts it on the arena tile", async () => {
        const arena = {
            name: "Harbor Pavilion",
            isCustom: true,
            arenaUUID: "a1",
            court: { ...court, centerLogo: "team" as const },
            logoUrl: "https://cdn.example/arenas/a1/logo-1.png",
            drawingUrl: "https://cdn.example/arenas/a1/drawing-1.png",
        };
        vi.mocked(teamApi.getPublicTeam).mockResolvedValue({
            success: true,
            data: { ...team, logoUrl: "https://cdn.example/team.png", arena } as any,
        });
        const wrapper = mountView();
        await flushPromises();

        const stage = wrapper.find('[data-testid="court-stage"]');
        expect(stage.text()).toContain("Michael Jordan");
        // "team" is the logo of the team being shown.
        expect(stage.find("image").attributes("href")).toBe("https://cdn.example/team.png");
        const tile = wrapper.find('[data-testid="public-arena"]');
        expect(tile.find('[data-part="floor"]').exists()).toBe(true);
        expect(tile.find("img").exists()).toBe(false);
        expect(stage.find('[data-part="drawing"]').attributes("href")).toBe("https://cdn.example/arenas/a1/drawing-1.png");
        expect(tile.find('[data-part="drawing"]').attributes("href")).toBe("https://cdn.example/arenas/a1/drawing-1.png");
    });
});
