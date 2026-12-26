import { describe, it, expect, afterEach } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { nextTick } from "vue";
import TeamCustomizationDialog from "@/components/TeamBuilder/TeamCustomizationDialog.vue";
import currentTeamLogos from "@/assets/data/currentTeamLogos.json";
import teamBuilderEn from "@/i18n/locales/en/teamBuilder.json";
import { mergeEnglish } from "../helpers/i18n";
import { loadLocale } from "@/i18n";

mergeEnglish(teamBuilderEn);

let wrapper: VueWrapper | undefined;

// DialogContent teleports to document.body, so everything queries the live
// document rather than the wrapper's render tree.
const mountOpen = async (teamLogo = "") => {
    wrapper = mount(TeamCustomizationDialog, {
        props: {
            showTeamCustomizationDialog: true,
            "onUpdate:showTeamCustomizationDialog": () => {},
            teamLogo,
        },
        global: {
            stubs: {
                HistoricalTeamCombobox: true,
                HistoricalLogoPicker: true,
                HistoricalJerseyPicker: true,
                JerseyDrawingCanvas: true,
            },
        },
        attachTo: document.body,
    });
    await nextTick();
    return wrapper;
};

const logoImages = () => Array.from(document.querySelectorAll<HTMLImageElement>("img.team-logo"));

afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    document.body.innerHTML = "";
});

describe("TeamCustomizationDialog current logos", () => {
    it("is titled in the app language", async () => {
        await loadLocale("es");
        await mountOpen();
        expect(document.querySelector('[role="dialog"] h2')?.textContent?.trim()).toBe("Personalización del equipo");
    });

    it("lists every current team's logo on the Current tab", async () => {
        await mountOpen();

        const images = logoImages();
        expect(images).toHaveLength(30);
        expect(images).toHaveLength(currentTeamLogos.length);
        expect(images[0].getAttribute("src")).toBe(currentTeamLogos[0].logo);
        expect(images[0].getAttribute("alt")).toBe(currentTeamLogos[0].name);
    });

    it("selects a logo on click", async () => {
        const mounted = await mountOpen();

        logoImages()[2].click();
        await nextTick();

        expect(mounted.emitted("update:teamLogo")?.[0]).toEqual([currentTeamLogos[2].logo]);
    });

    it("marks the saved team's logo as selected", async () => {
        await mountOpen(currentTeamLogos[4].logo);

        expect(logoImages()[4].classList.contains("selected")).toBe(true);
        expect(document.querySelectorAll("img.team-logo.selected")).toHaveLength(1);
    });
});
