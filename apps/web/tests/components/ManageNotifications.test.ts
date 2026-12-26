import { describe, it, expect, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";

// The real composable reads Notification.permission once, when it loads, and
// jsdom has no Notification, so a stub here would come too late.
vi.mock("@/composables/useGameNotifications", async () => {
    const { ref } = await import("vue");
    return {
        useGameNotifications: () => ({
            followedGames: ref({}),
            notificationPermission: ref("default"),
            notificationsSupported: true,
            requestPermission: vi.fn(),
            unfollowGame: vi.fn(),
        }),
    };
});

import ManageNotifications from "@/components/Scores/ManageNotifications.vue";
import { loadLocale } from "@/i18n";
import scoresEn from "@/i18n/locales/en/scores.json";
import { mergeEnglish } from "../helpers/i18n";

mergeEnglish(scoresEn);

describe("ManageNotifications", () => {
    it("reads in Spanish", async () => {
        await loadLocale("es");
        const wrapper = mount(ManageNotifications, {
            props: { notificationsMenuOpen: true },
            attachTo: document.body,
        });
        await flushPromises();

        const text = document.body.textContent ?? "";
        expect(text).toContain("Administrar notificaciones");
        expect(text).toContain("Desactivadas");
        expect(text).toContain("Activar notificaciones");
        expect(text).toContain("Aún no sigues ningún partido.");
        wrapper.unmount();
        document.body.innerHTML = "";
    });
});
