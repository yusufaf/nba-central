import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import ScoreCard from "@/components/Scores/ScoreCard.vue";
import { loadLocale } from "@/i18n";
import scoresEn from "@/i18n/locales/en/scores.json";
import { mergeEnglish } from "../helpers/i18n";
import type { ESPNCompetitor } from "@/models/types";
import finalEvent from "./fixtures/scoreboard-event-final.json";
import scheduledEvent from "./fixtures/scoreboard-event-scheduled.json";

mergeEnglish(scoresEn);

type FixtureEvent = { competitions: { status: Record<string, unknown>; competitors: ESPNCompetitor[] }[] };

// The final fixture with each team's line scores padded to `periods` entries.
const withPeriods = (periods: number) => {
    const e = finalEvent as unknown as FixtureEvent;
    const pad = (c: ESPNCompetitor) => ({
        ...c,
        linescores: Array.from({ length: periods }, (_, i) => c.linescores?.[i] ?? { value: 10, displayValue: "10" }),
    });
    return { ...e, competitions: [{ ...e.competitions[0], competitors: e.competitions[0].competitors.map(pad) }] };
};

const inProgress = (period: number, displayClock: string) => {
    const e = finalEvent as unknown as FixtureEvent;
    const status = { ...e.competitions[0].status, period, displayClock, type: { name: "STATUS_IN_PROGRESS", completed: false } };
    return { ...e, competitions: [{ ...e.competitions[0], status }] };
};

const periodLabels = (wrapper: ReturnType<typeof mountCard>) => wrapper.findAll(".time-period").map((p) => p.text());

// Scores.vue flattens each ESPN event this way before handing it to a card.
const mountCard = (event: unknown) => {
    const e = event as { competitions: { status: unknown; competitors: ESPNCompetitor[] }[] };
    const competition = e.competitions[0];
    return mount(ScoreCard, {
        props: {
            game: { ...e, status: competition.status, competitors: competition.competitors },
            index: 0,
            gameTeams: [competition.competitors],
            customizationState: new Map(),
        },
        global: { stubs: { TeamDetailsTooltip: { template: "<div><slot /></div>" } } },
    });
};

describe("ScoreCard", () => {
    it("shows each team's top performer for a finished game", () => {
        const wrapper = mountCard(finalEvent);

        expect(wrapper.find(".leaders-section").exists()).toBe(true);
        expect(wrapper.text()).toContain("Top Performers");
        expect(wrapper.findAll(".leader")).toHaveLength(2);
        expect(wrapper.text()).toContain("T. Maxey - G");
        expect(wrapper.text()).toContain("31 PTS, 6 AST");
    });

    // ESPN sends preseason and early-season scheduled games with no
    // `leaders`. This used to throw while rendering, which blanked the whole
    // scoreboard, not just this card (#141).
    it("renders a scheduled game with no leaders yet, without a leaders section", () => {
        const wrapper = mountCard(scheduledEvent);

        expect(wrapper.find(".score-card").exists()).toBe(true);
        expect(wrapper.text()).toContain("Atlanta Hawks at Orlando Magic");
        expect(wrapper.find(".leaders-section").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Players to Watch");
    });

    it("keeps a lone home leader on the home side", () => {
        const e = finalEvent as unknown as { competitions: { competitors: ESPNCompetitor[] }[] };
        const [home, away] = e.competitions[0].competitors;
        const homeOnly = {
            ...e,
            competitions: [{ ...e.competitions[0], competitors: [home, { ...away, leaders: undefined }] }],
        };
        const slots = mountCard(homeOnly).findAll(".leaders > div");

        expect(slots).toHaveLength(2);
        expect(slots[0].text()).toBe("");
        expect(slots[1].text()).toContain("T. Maxey - G");
    });

    // "(45-37, 23-18 Home)" used to be one string that wrapped at a different
    // point in each row, so records didn't line up. Now two fixed lines.
    it("shows each record as an overall line and a home/away line", () => {
        const rows = mountCard(finalEvent).findAll(".team-info");

        expect(rows.map((r) => r.find(".record-overall").text())).toEqual(["45-37", "45-37"]);
        expect(rows.map((r) => r.find(".record-split").text())).toEqual(["19-20 Away", "23-18 Home"]);
    });

    it("finds records by type and omits the split line when it is missing", () => {
        const e = finalEvent as unknown as { competitions: { competitors: ESPNCompetitor[] }[] };
        const [home, away] = e.competitions[0].competitors;
        const reordered = {
            ...e,
            competitions: [
                {
                    ...e.competitions[0],
                    competitors: [
                        { ...home, records: [...home.records!].reverse() },
                        { ...away, records: home.records!.slice(0, 1) },
                    ],
                },
            ],
        };
        const rows = mountCard(reordered).findAll(".team-info");

        expect(rows[0].find(".record-split").exists()).toBe(false);
        expect(rows[0].find(".record-overall").text()).toBe("45-37");
        expect(rows[1].find(".record-split").text()).toBe("23-18 Home");
    });

    it("labels the card in Spanish", async () => {
        await loadLocale("es");
        const wrapper = mountCard(finalEvent);

        expect(wrapper.findAll(".record-split").map((r) => r.text())).toEqual(["19-20 visita", "23-18 local"]);
        expect(wrapper.text()).toContain("Mejores actuaciones");
        expect(wrapper.find("button[title]").attributes("title")).toBe("Notificarme sobre este partido");
    });

    it("numbers every overtime column when there are two", async () => {
        expect(periodLabels(mountCard(withPeriods(5)))).toEqual(["1", "2", "3", "4", "OT", "T"]);
        expect(periodLabels(mountCard(withPeriods(6)))).toEqual(["1", "2", "3", "4", "1OT", "2OT", "T"]);

        await loadLocale("es");
        expect(periodLabels(mountCard(withPeriods(6)))).toEqual(["1", "2", "3", "4", "1TE", "2TE", "T"]);
    });

    it("shows the live clock", async () => {
        expect(mountCard(inProgress(5, "2:00")).find(".clock.active").text()).toBe("2:00 - 1OT");
        expect(mountCard(inProgress(3, "5:12")).find(".clock.active").text()).toBe("5:12 - 3Q");
        expect(mountCard(inProgress(2, "0.0")).find(".clock.active").text()).toBe("Halftime");

        await loadLocale("es");
        expect(mountCard(inProgress(5, "2:00")).find(".clock.active").text()).toBe("2:00 - 1TE");
        expect(mountCard(inProgress(2, "0.0")).find(".clock.active").text()).toBe("Medio tiempo");
    });
});
