import { describe, expect, it } from "vitest";
import { compareTeamNames, sizeLine } from "@/utils/builderPlayer";
import { loadLocale } from "@/i18n";
import { mergeEnglish } from "../helpers/i18n";
import teamBuilderEn from "@/i18n/locales/en/teamBuilder.json";
import type { Player } from "@/models/types";

mergeEnglish(teamBuilderEn);

type Row = Pick<Player, "team"> & { id: string };

const celtics: Row = { id: "bos", team: { full_name: "Boston Celtics", abbreviation: "BOS" } };
const heat: Row = { id: "mia", team: { full_name: "Miami Heat", abbreviation: "MIA" } };
const freeAgent: Row = { id: "fa", team: { full_name: "", abbreviation: "" } };
const custom: Row = { id: "custom" };

const sorted = (rows: Row[], modifier: 1 | -1) =>
    [...rows].sort((a, b) => compareTeamNames(a, b, modifier)).map((r) => r.id);

describe("compareTeamNames", () => {
    it("orders by team name ascending", () => {
        expect(sorted([heat, celtics], 1)).toEqual(["bos", "mia"]);
    });

    it("reverses descending", () => {
        expect(sorted([celtics, heat], -1)).toEqual(["mia", "bos"]);
    });

    it("puts players without a team last in both directions", () => {
        const rows = [freeAgent, custom, heat, celtics];
        expect(sorted(rows, 1).slice(0, 2)).toEqual(["bos", "mia"]);
        expect(sorted(rows, -1).slice(0, 2)).toEqual(["mia", "bos"]);
    });

    it("ties two players without a team", () => {
        expect(compareTeamNames(freeAgent, custom, 1)).toBe(0);
        expect(compareTeamNames(custom, freeAgent, -1)).toBe(0);
    });
});

describe("sizeLine", () => {
    it("writes height and weight, or N/A for what is missing", () => {
        expect(sizeLine(6, 6, 216)).toBe(`6' 6", 216lbs`);
        expect(sizeLine(6, 0, 190)).toBe(`6' 0", 190lbs`);
        expect(sizeLine(undefined, null, undefined)).toBe("N/A, N/A");
        expect(sizeLine(6, undefined, 216)).toBe("N/A, 216lbs");
    });

    it("follows the app language", async () => {
        await loadLocale("es");
        expect(sizeLine(6, 6, 216)).toBe(`6' 6", 216 lb`);
        expect(sizeLine()).toBe("N/D, N/D");
    });
});
