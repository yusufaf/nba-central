import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import ScoresEmptyState from "@/components/Scores/ScoresEmptyState.vue";
import { loadLocale } from "@/i18n";
import scoresEn from "@/i18n/locales/en/scores.json";
import { mergeEnglish } from "../helpers/i18n";

mergeEnglish(scoresEn);

const mountState = (reason: "no-games" | "conference" | "finished", conferenceFilter = "ALL") =>
    mount(ScoresEmptyState, {
        props: { reason, conferenceFilter, dateLabel: "lunes, 26 de octubre de 2026" },
    });

const title = (wrapper: ReturnType<typeof mountState>) => wrapper.find(".empty-state-title").text();

describe("ScoresEmptyState", () => {
    it("names the conference that has no games", () => {
        expect(title(mountState("conference", "EAST"))).toBe("No Eastern Conference games");
        expect(title(mountState("conference", "CROSS"))).toBe("No East vs. West games");
        expect(title(mountState("conference", "ALL"))).toBe("No matching games");
    });

    it("reads in Spanish", async () => {
        await loadLocale("es");

        expect(title(mountState("conference", "EAST"))).toBe("No hay partidos de la Conferencia Este");
        expect(mountState("no-games").find(".empty-state-copy").text()).toBe(
            "No hay partidos de la NBA el lunes, 26 de octubre de 2026.",
        );
    });
});
