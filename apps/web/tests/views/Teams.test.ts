import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mount, flushPromises, enableAutoUnmount } from "@vue/test-utils";
import { createRouter, createMemoryHistory } from "vue-router";
import { createPinia, setActivePinia } from "pinia";
import { ref } from "vue";

vi.mock("@/network/api", () => ({
    teamApi: { listTeams: vi.fn(), deleteTeam: vi.fn() },
}));
vi.mock("vue-sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const isAuthenticated = ref(false);
const isLoading = ref(false);
vi.mock("@logto/vue", () => ({
    useLogto: () => ({ isAuthenticated, isLoading }),
}));

import Teams from "@/views/Teams.vue";
import { AxiosError, type AxiosResponse } from "axios";
import { toast } from "vue-sonner";
import { teamApi } from "@/network/api";
import { loadLocale } from "@/i18n";
import ConfirmDialog from "@/components/ui/confirm-dialog/ConfirmDialog.vue";
import type { TeamSummary } from "@/models/api";

enableAutoUnmount(afterEach);

const summary = (overrides: Partial<TeamSummary>): TeamSummary => ({
    teamUUID: "t1",
    userUUID: "u1",
    username: "someone",
    title: "Team One",
    description: "",
    city: "",
    country: "",
    logoUrl: "",
    jerseyUrl: "",
    playerCount: 0,
    favorited: false,
    label: "",
    public: false,
    lastViewed: 1,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
});

const twoTeams = [
    summary({ teamUUID: "t1", title: "Solo", playerCount: 1, description: "Custom NBA Team" }),
    summary({ teamUUID: "t2", title: "Trio", playerCount: 3, description: "My own words", public: true }),
];

const signInWith = (teams: TeamSummary[]) => {
    isAuthenticated.value = true;
    vi.mocked(teamApi.listTeams).mockResolvedValue({ success: true, data: { teams } });
};

const mountTeams = async () => {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: "/teams", component: Teams },
            { path: "/login", component: { template: "<div />" } },
            { path: "/teambuilder", component: { template: "<div />" } },
        ],
    });
    await router.push("/teams");
    const wrapper = mount(Teams, {
        global: {
            plugins: [router],
            stubs: {
                PageTitle: true,
                PageShell: { template: "<div><slot /></div>" },
                ConfirmDialog: true,
            },
        },
    });
    await flushPromises();
    return { wrapper, router };
};

beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    isAuthenticated.value = false;
    isLoading.value = false;
    vi.mocked(teamApi.listTeams).mockResolvedValue({ success: true, data: { teams: [] } });
});

describe("Teams", () => {
    it("asks a signed-out visitor to sign in and never calls the list API", async () => {
        const { wrapper, router } = await mountTeams();

        expect(teamApi.listTeams).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain("Sign in to see your teams");
        expect(wrapper.text()).not.toContain("401");

        const signIn = wrapper.findAll("button").find((b) => b.text() === "Sign in");
        await signIn!.trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.path).toBe("/login");
    });

    it("lists a signed-in user's teams", async () => {
        isAuthenticated.value = true;
        const { wrapper } = await mountTeams();

        expect(teamApi.listTeams).toHaveBeenCalledOnce();
        expect(wrapper.text()).toContain("No teams yet");
    });

    it("waits for the stored session before deciding", async () => {
        isLoading.value = true;
        const { wrapper } = await mountTeams();

        expect(teamApi.listTeams).not.toHaveBeenCalled();
        expect(wrapper.text()).not.toContain("Sign in to see your teams");

        isAuthenticated.value = true;
        isLoading.value = false;
        await flushPromises();

        expect(teamApi.listTeams).toHaveBeenCalledOnce();
        expect(wrapper.text()).not.toContain("Sign in to see your teams");
    });

    it("asks a signed-out visitor to sign in, in Spanish", async () => {
        await loadLocale("es");
        const { wrapper } = await mountTeams();

        expect(wrapper.text()).toContain("Inicia sesión para ver tus equipos");
        expect(wrapper.text()).toContain("Crear un equipo");
    });

    it("counts each team's players", async () => {
        signInWith(twoTeams);
        const { wrapper } = await mountTeams();

        const badges = wrapper.findAll(".player-count-badge").map((badge) => badge.text());
        expect(badges).toEqual(["1 player", "3 players"]);
        expect(wrapper.text()).toContain("Custom NBA Team");
    });

    it("lists teams in Spanish, leaving the user's own words alone", async () => {
        signInWith(twoTeams);
        await loadLocale("es");
        const { wrapper } = await mountTeams();

        const badges = wrapper.findAll(".player-count-badge").map((badge) => badge.text());
        expect(badges).toEqual(["1 jugador", "3 jugadores"]);
        const descriptions = wrapper.findAll(".team-description").map((description) => description.text());
        expect(descriptions).toEqual(["Equipo de la NBA personalizado", "My own words"]);
        expect(wrapper.text()).toContain("Público");
        expect(wrapper.find(".updated-at").text()).toMatch(/^Actualizado: /);
        expect(wrapper.find('[aria-label="Copiar enlace público"]').exists()).toBe(true);
    });

    describe("deleting a team", () => {
        const deleteFirst = async () => {
            signInWith(twoTeams);
            const { wrapper } = await mountTeams();
            await wrapper.find('[aria-label="Delete team"]').trigger("click");
            const dialog = wrapper.findComponent(ConfirmDialog);
            expect(dialog.props("description")).toBe(
                "Are you sure you want to delete Solo? This action cannot be undone.",
            );
            dialog.vm.$emit("confirm");
            await flushPromises();
        };

        it("names the deleted team", async () => {
            vi.mocked(teamApi.deleteTeam).mockResolvedValue({ success: true, data: undefined });
            await deleteFirst();
            expect(toast.success).toHaveBeenCalledWith("Deleted Solo");
        });

        it("explains a server failure instead of axios's status text", async () => {
            vi.mocked(teamApi.deleteTeam).mockRejectedValue(
                new AxiosError("Request failed with status code 500", "ERR_BAD_RESPONSE", undefined, undefined, {
                    status: 500,
                    data: {},
                } as AxiosResponse),
            );
            await deleteFirst();
            expect(toast.error).toHaveBeenCalledWith("Something went wrong on our end. Please try again later.");
        });

        it("passes other messages through", async () => {
            vi.mocked(teamApi.deleteTeam).mockRejectedValue(new Error("nope"));
            await deleteFirst();
            expect(toast.error).toHaveBeenCalledWith("nope");
        });
    });
});
