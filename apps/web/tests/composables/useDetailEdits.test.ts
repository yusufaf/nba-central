import { afterEach, describe, it, expect } from "vitest";
import { effectScope } from "vue";
import { describeDetailEdit, useDetailEdits, type DetailField } from "@/composables/useDetailEdits";
import {
    restoreBuilder,
    snapshotBuilder,
    useTeamHistory,
    type BuilderState,
    type TeamDetails,
} from "@/composables/useTeamHistory";
import { loadLocale } from "@/i18n";
import teamBuilderEn from "@/i18n/locales/en/teamBuilder.json";
import { mergeEnglish } from "../helpers/i18n";

mergeEnglish(teamBuilderEn);

const duckworth = { id: "duckwo01", fullName: "Duckworth" };
const lawson = { id: "lawsoa01", fullName: "Lawson" };

const billups = { name: "Chauncey Billups" };
const jackson = { name: "Phil Jackson*" };

const initialDetails = (): TeamDetails => ({
    name: "Rip City",
    description: "",
    city: "Portland",
    country: "USA",
    logo: "https://cdn/logo.png",
    jersey: "https://cdn/jersey.png",
    coach: billups,
    arena: null,
    gm: null,
    uniform: null,
    numbers: {},
});

const scopes: ReturnType<typeof effectScope>[] = [];

afterEach(() => {
    scopes.splice(0).forEach((scope) => scope.stop());
    document.body.innerHTML = "";
});

// Wired the way TeamBuilder wires it: roster changes push straight to the
// history, detail edits go through useDetailEdits, and undo restores the
// whole builder.
const setup = () => {
    const state: BuilderState<object> = {
        players: new Map<number, object>([[1, duckworth]]),
        cardsFlipped: new Map([[1, false]]),
        comparison: new Set(),
        details: initialDetails(),
        loadedTeam: { uuid: "team-a", isPublic: false, cardUrl: null, owner: "yusuf" },
    };
    const history = useTeamHistory<BuilderState<object>>({
        capture: () => snapshotBuilder(state),
        restore: (snapshot) => {
            Object.assign(state, restoreBuilder(state, snapshot));
        },
    });
    const scope = effectScope();
    scopes.push(scope);
    const { edit } = scope.run(() =>
        useDetailEdits({
            details: () => state.details,
            apply: (field, value) => {
                state.details = { ...state.details, [field]: value };
            },
            record: history.push,
            baseFor: (mergeKey) => history.mergeTarget(mergeKey)?.snapshot.details,
        }),
    )!;

    // Letters one at a time, the way the name input emits them.
    const type = (field: "name" | "city" | "country" | "description", text: string) => {
        for (let i = 1; i <= text.length; i++) edit(field, text.slice(0, i));
    };

    return { state, history, edit, type };
};

const focus = (html: string, selector: string) => {
    document.body.innerHTML = html;
    document.querySelector(selector)!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
};

const focusName = () => focus(`<input id="team-name">`, "#team-name");
// The customization dialog: reka renders it as role="dialog".
const focusInDialog = (id: string) =>
    focus(`<div role="dialog" data-state="open"><input id="${id}"><button id="swatch"></button></div>`, `#${id}`);

const nextTick = () => Promise.resolve();

describe("useDetailEdits", () => {
    describe("text fields", () => {
        it("undoes a burst of typing in one step, back to the value before the first keystroke", async () => {
            const { state, history, type } = setup();
            focusName();

            type("name", "Blazers");
            await nextTick();
            expect(state.details.name).toBe("Blazers");

            const entry = history.undo();
            expect(entry?.undoLabel).toBe("Restored team name");
            expect(entry?.redoLabel).toBe("Renamed team to Blazers");
            expect(state.details.name).toBe("Rip City");
            expect(history.canUndo.value).toBe(false);

            expect(history.redo()?.redoLabel).toBe("Renamed team to Blazers");
            expect(state.details.name).toBe("Blazers");
        });

        it("starts a new step when the field is focused again", async () => {
            const { state, history, type, edit } = setup();
            focusName();
            type("name", "Blazers");
            await nextTick();

            focusName();
            edit("name", "Blazers 2");
            await nextTick();

            history.undo();
            expect(state.details.name).toBe("Blazers");
            history.undo();
            expect(state.details.name).toBe("Rip City");
        });

        it("keeps each field's typing separate", async () => {
            const { state, history, type } = setup();
            focusInDialog("team-city");
            type("city", "Seattle");
            await nextTick();
            focusInDialog("team-country");
            type("country", "US");
            await nextTick();

            expect(history.undo()?.undoLabel).toBe("Restored country");
            expect(state.details).toMatchObject({ city: "Seattle", country: "USA" });
            expect(history.undo()?.undoLabel).toBe("Restored city");
            expect(state.details).toMatchObject({ city: "Portland", country: "USA" });
        });

        it("labels a cleared field as cleared", () => {
            const { history, edit } = setup();
            focusName();
            edit("name", "Rip Cit");
            edit("name", "");

            expect(history.undo()?.redoLabel).toBe("Cleared team name");
        });

        it("records nothing when the value didn't change", () => {
            const { history, edit } = setup();
            edit("name", "Rip City");
            edit("coach", billups);
            expect(history.canUndo.value).toBe(false);
        });
    });

    describe("picking a historical team", () => {
        // TeamCustomizationDialog sets city then country in one handler.
        it("undoes city and country together", async () => {
            const { state, history, edit } = setup();
            focusInDialog("combobox-search");

            edit("city", "Boston");
            edit("country", "United States");
            await nextTick();

            const entry = history.undo();
            expect(entry?.undoLabel).toBe("Restored city and country");
            expect(entry?.redoLabel).toBe("Moved team to Boston, United States");
            expect(state.details).toMatchObject({ city: "Portland", country: "USA" });
            expect(history.canUndo.value).toBe(false);
        });

        it("labels just the field that changed when the other one matches", () => {
            const { history, edit } = setup();
            edit("city", "Boston");
            edit("country", "USA");

            expect(history.undo()?.redoLabel).toBe("Changed city to Boston");
        });

        it("doesn't fold edits from the next tick into it", async () => {
            const { state, history, edit } = setup();
            edit("logo", "https://cdn/celtics.png");
            await nextTick();
            edit("jersey", "https://cdn/celtics-jersey.png");
            await nextTick();

            history.undo();
            expect(state.details.logo).toBe("https://cdn/celtics.png");
            expect(state.details.jersey).toBe("https://cdn/jersey.png");
        });
    });

    describe("logo, jersey and staff", () => {
        it("gives every pick its own step", async () => {
            const { state, history, edit } = setup();
            focusInDialog("swatch");
            edit("logo", "https://cdn/a.png");
            await nextTick();
            edit("logo", "https://cdn/b.png");
            await nextTick();

            expect(history.undo()?.undoLabel).toBe("Restored team logo");
            expect(state.details.logo).toBe("https://cdn/a.png");
            history.undo();
            expect(state.details.logo).toBe("https://cdn/logo.png");
        });

        it("names the coach it changes to and the one it restores", async () => {
            const { state, history, edit } = setup();
            edit("coach", jackson);
            await nextTick();

            const entry = history.undo();
            expect(entry?.redoLabel).toBe("Changed coach to Phil Jackson");
            expect(entry?.undoLabel).toBe("Restored Chauncey Billups as coach");
            expect(state.details.coach).toBe(billups);
        });

        it("labels adding and removing staff", async () => {
            const { history, edit } = setup();
            edit("arena", { name: "Moda Center" });
            await nextTick();
            edit("coach", null);
            await nextTick();

            expect(history.undo()).toMatchObject({
                undoLabel: "Restored Chauncey Billups as coach",
                redoLabel: "Removed Chauncey Billups as coach",
            });
            expect(history.undo()).toMatchObject({
                undoLabel: "Removed Moda Center as arena",
                redoLabel: "Changed arena to Moda Center",
            });
        });

        it("undoes a whole drawing session in one step", async () => {
            const { state, history, edit } = setup();
            focusInDialog("swatch");
            edit("jersey", "data:image/png;base64,stroke1");
            await nextTick();
            // Picking another colour between strokes moves focus inside the dialog.
            focusInDialog("swatch");
            edit("jersey", "data:image/png;base64,stroke2");
            await nextTick();

            expect(history.undo()?.undoLabel).toBe("Restored team jersey");
            expect(state.details.jersey).toBe("https://cdn/jersey.png");
            expect(history.canUndo.value).toBe(false);
        });

        it("starts a new drawing step once the dialog has been left", async () => {
            const { state, history, edit } = setup();
            focusInDialog("swatch");
            edit("jersey", "data:image/png;base64,first");
            await nextTick();
            // Closing the dialog hands focus back to the button that opened it.
            focus(`<button id="settings"></button>`, "#settings");
            focusInDialog("swatch");
            edit("jersey", "data:image/png;base64,second");
            await nextTick();

            history.undo();
            expect(state.details.jersey).toBe("data:image/png;base64,first");
        });

        // Safari doesn't focus a clicked button, so closing the dialog can
        // hand focus back to <body> without a focusin - but reopening it
        // takes a click on the page.
        it("starts a new drawing step after a click on the page, even with no focus change", async () => {
            const { state, history, edit } = setup();
            focusInDialog("swatch");
            edit("jersey", "data:image/png;base64,first");
            await nextTick();
            document.body.innerHTML = `<button id="settings"></button><div role="dialog"><canvas></canvas></div>`;
            document.querySelector("canvas")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
            edit("jersey", "data:image/png;base64,first+stroke");
            await nextTick();
            document.querySelector("#settings")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
            edit("jersey", "data:image/png;base64,second");
            await nextTick();

            history.undo();
            expect(state.details.jersey).toBe("data:image/png;base64,first+stroke");
            history.undo();
            expect(state.details.jersey).toBe("https://cdn/jersey.png");
        });
    });

    it("interleaves roster and detail changes in the order they were made", async () => {
        const { state, history, edit, type } = setup();
        const roster = () => [...state.players.entries()];

        // Add Lawson to slot 6.
        history.push({ undoLabel: "Removed Lawson", redoLabel: "Added Lawson" });
        state.players.set(6, lawson);
        await nextTick();

        focusName();
        type("name", "Blazers");
        await nextTick();

        // Swap Duckworth and Lawson.
        history.push({ undoLabel: "Swapped back", redoLabel: "Swapped" });
        state.players.set(1, lawson);
        state.players.set(6, duckworth);
        await nextTick();

        edit("coach", jackson);
        await nextTick();

        const undone = [history.undo(), history.undo(), history.undo(), history.undo()];
        expect(undone.map((entry) => entry?.undoLabel)).toEqual([
            "Restored Chauncey Billups as coach",
            "Swapped back",
            "Restored team name",
            "Removed Lawson",
        ]);
        expect(roster()).toEqual([[1, duckworth]]);
        expect(state.details).toEqual(initialDetails());

        const redone = [history.redo(), history.redo(), history.redo(), history.redo()];
        expect(redone.map((entry) => entry?.redoLabel)).toEqual([
            "Added Lawson",
            "Renamed team to Blazers",
            "Swapped",
            "Changed coach to Phil Jackson",
        ]);
        expect(roster()).toEqual([
            [1, lawson],
            [6, duckworth],
        ]);
        expect(state.details).toMatchObject({ name: "Blazers", coach: jackson });
    });

    describe("uniform and jersey numbers", () => {
        const red = { primary: "#aa0000", secondary: "#ffffff", trim: "#000000" };

        it("merges uniform edits within one focus", async () => {
            const { state, history, edit } = setup();
            focusInDialog("uniform-primary");
            edit("uniform", red);
            edit("uniform", { ...red, primary: "#bb0000" });
            await nextTick();
            edit("uniform", { ...red, primary: "#cc0000" });
            await nextTick();

            const entry = history.undo();
            expect(entry?.redoLabel).toBe("Changed uniform colours");
            expect(entry?.undoLabel).toBe("Restored uniform colours");
            expect(state.details.uniform).toBeNull();
            expect(history.canUndo.value).toBe(false);
        });

        it("labels a uniform reset", async () => {
            const { history, edit } = setup();
            edit("uniform", red);
            await nextTick();
            focusInDialog("reset");
            edit("uniform", null);
            await nextTick();
            expect(history.undo()?.redoLabel).toBe("Reset uniform colours");
        });

        it("labels a number change and merges typing in one field", async () => {
            const { state, history, edit } = setup();
            focusInDialog("number-1");
            edit("numbers", { 1: "2" });
            edit("numbers", { 1: "23" });
            await nextTick();

            const entry = history.undo();
            expect(entry?.redoLabel).toBe("Changed jersey numbers");
            expect(entry?.undoLabel).toBe("Restored jersey numbers");
            expect(state.details.numbers).toEqual({});
        });
    });

    it("leaves the roster and the loaded team alone when undoing a detail edit", async () => {
        const { state, history, edit } = setup();
        edit("coach", jackson);
        await nextTick();
        // Flipped and published after the edit - neither is something undo rewinds.
        state.cardsFlipped.set(1, true);
        state.loadedTeam = { uuid: "team-a", isPublic: true, cardUrl: "https://cdn/card.png", owner: "yusuf" };

        history.undo();

        expect(state.details.coach).toBe(billups);
        expect([...state.players.entries()]).toEqual([[1, duckworth]]);
        expect(state.cardsFlipped.get(1)).toBe(true);
        expect(state.loadedTeam.isPublic).toBe(true);
        expect(state.loadedTeam.cardUrl).toBe("https://cdn/card.png");
    });
});

describe("describeDetailEdit", () => {
    // Every detail filled in, so each field can be changed and cleared.
    const full: TeamDetails = {
        name: "Rip City",
        description: "Old",
        city: "Portland",
        country: "USA",
        logo: "a.png",
        jersey: "a.png",
        coach: { name: "Phil Jackson*" },
        arena: { name: "Moda Center" },
        gm: { name: "Jerry West" },
        uniform: { home: 1 } as never,
        numbers: { 1: "23" } as never,
    };
    const changed: Record<DetailField, unknown> = {
        name: "Blazers",
        description: "New",
        city: "Seattle",
        country: "Canada",
        logo: "b.png",
        jersey: "b.png",
        coach: { name: "Pat Riley*" },
        arena: { name: "Key Arena" },
        gm: { name: "Bob Myers" },
        uniform: { home: 2 },
        numbers: { 1: "45" },
    };
    const label = (field: DetailField, before: unknown, after: unknown) => {
        const { undoLabel, redoLabel } = describeDetailEdit(
            { ...full, [field]: before },
            { ...full, [field]: after },
            field,
        );
        return [undoLabel, redoLabel];
    };

    const EN: [DetailField, string[], string[]][] = [
        ["name", ["Restored team name", "Renamed team to Blazers"], ["Restored team name", "Cleared team name"]],
        [
            "description",
            ["Restored team description", "Changed team description"],
            ["Restored team description", "Cleared team description"],
        ],
        ["city", ["Restored city", "Changed city to Seattle"], ["Restored city", "Cleared city"]],
        ["country", ["Restored country", "Changed country to Canada"], ["Restored country", "Cleared country"]],
        ["logo", ["Restored team logo", "Changed team logo"], ["Restored team logo", "Removed team logo"]],
        ["jersey", ["Restored team jersey", "Changed team jersey"], ["Restored team jersey", "Removed team jersey"]],
        [
            "coach",
            ["Restored Phil Jackson as coach", "Changed coach to Pat Riley"],
            ["Restored Phil Jackson as coach", "Removed Phil Jackson as coach"],
        ],
        [
            "arena",
            ["Restored Moda Center as arena", "Changed arena to Key Arena"],
            ["Restored Moda Center as arena", "Removed Moda Center as arena"],
        ],
        [
            "gm",
            ["Restored Jerry West as GM", "Changed GM to Bob Myers"],
            ["Restored Jerry West as GM", "Removed Jerry West as GM"],
        ],
        [
            "uniform",
            ["Restored uniform colours", "Changed uniform colours"],
            ["Restored uniform colours", "Reset uniform colours"],
        ],
        [
            "numbers",
            ["Restored jersey numbers", "Changed jersey numbers"],
            ["Restored jersey numbers", "Cleared jersey numbers"],
        ],
    ];

    it.each(EN)("describes changing and clearing the %s", (field, change, clear) => {
        expect(label(field, full[field], changed[field])).toEqual(change);
        expect(label(field, full[field], null)).toEqual(clear);
    });

    it("describes filling in an empty staff spot, named or not", () => {
        expect(label("coach", null, changed.coach)).toEqual(["Removed Pat Riley as coach", "Changed coach to Pat Riley"]);
        expect(label("gm", null, {})).toEqual(["Removed unnamed as GM", "Changed GM to unnamed"]);
    });

    it("lists the fields when more than one changed", () => {
        expect(describeDetailEdit(full, { ...full, city: "Seattle", country: "" }, "city")).toEqual({
            undoLabel: "Restored city and country",
            redoLabel: "Changed city and country",
        });
    });

    describe("in Spanish", () => {
        const ES: [DetailField, string[], string[]][] = [
            [
                "name",
                ["Se restauró el nombre del equipo", "El equipo ahora se llama Blazers"],
                ["Se restauró el nombre del equipo", "Se borró el nombre del equipo"],
            ],
            [
                "description",
                ["Se restauró la descripción del equipo", "Se cambió la descripción del equipo"],
                ["Se restauró la descripción del equipo", "Se borró la descripción del equipo"],
            ],
            ["city", ["Se restauró la ciudad", "Nueva ciudad: Seattle"], ["Se restauró la ciudad", "Se borró la ciudad"]],
            ["country", ["Se restauró el país", "Nuevo país: Canada"], ["Se restauró el país", "Se borró el país"]],
            [
                "logo",
                ["Se restauró el logo del equipo", "Se cambió el logo del equipo"],
                ["Se restauró el logo del equipo", "Se quitó el logo del equipo"],
            ],
            [
                "jersey",
                ["Se restauró la camiseta del equipo", "Se cambió la camiseta del equipo"],
                ["Se restauró la camiseta del equipo", "Se quitó la camiseta del equipo"],
            ],
            [
                "coach",
                ["Se restauró a Phil Jackson como entrenador", "Nuevo entrenador: Pat Riley"],
                ["Se restauró a Phil Jackson como entrenador", "Se quitó a Phil Jackson como entrenador"],
            ],
            [
                "arena",
                ["Se restauró la arena Moda Center", "Nueva arena: Key Arena"],
                ["Se restauró la arena Moda Center", "Se quitó la arena Moda Center"],
            ],
            [
                "gm",
                ["Se restauró a Jerry West como GM", "Nuevo GM: Bob Myers"],
                ["Se restauró a Jerry West como GM", "Se quitó a Jerry West como GM"],
            ],
            [
                "uniform",
                ["Se restauraron los colores del uniforme", "Se cambiaron los colores del uniforme"],
                ["Se restauraron los colores del uniforme", "Se restablecieron los colores del uniforme"],
            ],
            [
                "numbers",
                ["Se restauraron los números de camiseta", "Se cambiaron los números de camiseta"],
                ["Se restauraron los números de camiseta", "Se borraron los números de camiseta"],
            ],
        ];

        it.each(ES)("describes changing and clearing the %s", async (field, change, clear) => {
            await loadLocale("es");
            expect(label(field, full[field], changed[field])).toEqual(change);
            expect(label(field, full[field], null)).toEqual(clear);
        });

        it("joins several fields with y", async () => {
            await loadLocale("es");
            expect(describeDetailEdit(full, { ...full, city: "Seattle", country: "" }, "city")).toEqual({
                undoLabel: "Restaurado: ciudad y país",
                redoLabel: "Cambiado: ciudad y país",
            });
        });
    });
});
