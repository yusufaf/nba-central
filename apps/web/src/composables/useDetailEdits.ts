import { useEventListener } from "@vueuse/core";
import type { HistoryAction, TeamDetails } from "@/composables/useTeamHistory";
import { i18n } from "@/i18n";
import { formatList } from "@/i18n/format";

export type DetailField = keyof TeamDetails;

type Labels = Pick<HistoryAction, "undoLabel" | "redoLabel">;

// One undo step per focus: typing, and the colour picker, which emits on
// every pointer move of a drag.
const FOCUS_MERGED: ReadonlySet<DetailField> = new Set([
    "name",
    "description",
    "city",
    "country",
    "uniform",
    "numbers",
]);
// The order several changed fields are named in.
const DETAIL_FIELDS: DetailField[] = [
    "name",
    "description",
    "city",
    "country",
    "logo",
    "jersey",
    "coach",
    "arena",
    "gm",
    "uniform",
    "numbers",
];

// JerseyDrawingCanvas writes the finished drawing as a data: URL after every
// stroke; picked jerseys are CDN URLs.
const isDrawnJersey = (value: unknown) => typeof value === "string" && value.startsWith("data:");

// Hall of Famers carry a trailing "*" in the coaches data.
const staffName = (entity: unknown) =>
    ((entity as { name?: string } | null)?.name ?? "").replace(/\*$/, "").trim() ||
    i18n.global.t("teamBuilder.history.unnamed");

const describeField = (field: DetailField, before: unknown, after: unknown): Labels => {
    const label = (change: "restored" | "cleared" | "changed", named: Record<string, unknown> = {}) =>
        i18n.global.t(`teamBuilder.history.${field}.${change}`, named);

    if (field === "coach" || field === "arena" || field === "gm") {
        return {
            undoLabel: before
                ? label("restored", { name: staffName(before) })
                : label("cleared", { name: staffName(after) }),
            redoLabel: after
                ? label("changed", { name: staffName(after) })
                : label("cleared", { name: staffName(before) }),
        };
    }
    return {
        undoLabel: label("restored"),
        redoLabel: after ? label("changed", { value: after }) : label("cleared"),
    };
};

/**
 * Toast text for undoing and redoing everything that differs between the
 * details an entry was taken from and where the edit leaves them - one field
 * for most edits, city and country together for a historical team pick.
 */
export const describeDetailEdit = (before: TeamDetails, after: TeamDetails, field: DetailField): Labels => {
    const changed = DETAIL_FIELDS.filter((key) => before[key] !== after[key]);
    // A burst typed back to where it started still has to say something.
    if (changed.length <= 1) {
        const only = changed[0] ?? field;
        return describeField(only, before[only], after[only]);
    }

    const { t } = i18n.global;
    const fields = formatList(changed.map((key) => t(`teamBuilder.history.${key}.noun`)));
    const moved = changed.length === 2 && changed[0] === "city" && changed[1] === "country" && after.city && after.country;
    return {
        undoLabel: t("teamBuilder.history.restoredMany", { fields }),
        redoLabel: moved
            ? t("teamBuilder.history.movedTeam", { city: after.city, country: after.country })
            : t("teamBuilder.history.changedMany", { fields }),
    };
};

interface DetailEditsOptions {
    details: () => TeamDetails;
    apply: (field: DetailField, value: unknown) => void;
    // Called just before every edit is applied, like any other undoable change.
    record: (action: HistoryAction) => void;
    // The details held by the entry a push with this key would fold into.
    baseFor: (mergeKey: string) => TeamDetails | undefined;
}

/**
 * Makes the Team Builder's detail edits (name, city, logo, coach...) undoable
 * alongside the roster, one entry per step the user would think of as one:
 *
 * - Typing: one entry per field per focus - leaving the field and coming back
 *   starts the next one.
 * - Drawing a jersey: one entry per visit to the customization dialog, not
 *   per stroke. Focus moving between the drawing controls inside it doesn't
 *   split it; focus landing back on the page, or a click there, does.
 * - Anything else written in the same tick joins the entry, which is how a
 *   historical team pick setting city and country undoes as one step.
 * - Every other edit is its own entry.
 */
export const useDetailEdits = ({ details, apply, record, baseFor }: DetailEditsOptions) => {
    let focusSession = 0;
    let pageFocusSession = 0;
    let editCount = 0;
    let tickKey: string | undefined;

    const isInOverlay = (target: EventTarget | null) =>
        target instanceof Element && target.closest("[role='dialog'], [role='alertdialog']") !== null;

    useEventListener(window, "focusin", (event: FocusEvent) => {
        focusSession++;
        if (!isInOverlay(event.target)) pageFocusSession++;
    });
    // Safari doesn't focus a clicked button, so closing the dialog can hand
    // focus back to <body> without a focusin; reopening it still takes a
    // click on the page.
    useEventListener(window, "pointerdown", (event: PointerEvent) => {
        if (!isInOverlay(event.target)) pageFocusSession++;
    });

    const mergeKeyFor = (field: DetailField, value: unknown) => {
        if (FOCUS_MERGED.has(field)) return `${field}:${focusSession}`;
        if (field === "jersey" && isDrawnJersey(value)) return `jersey:drawing:${pageFocusSession}`;
        return `${field}#${editCount}`;
    };

    const edit = (field: DetailField, value: unknown) => {
        const current = details();
        if (Object.is(current[field], value)) return;

        editCount++;
        if (tickKey === undefined) {
            tickKey = mergeKeyFor(field, value);
            queueMicrotask(() => {
                tickKey = undefined;
            });
        }
        const before = baseFor(tickKey) ?? current;
        record({ ...describeDetailEdit(before, { ...current, [field]: value }, field), mergeKey: tickKey });
        apply(field, value);
    };

    return { edit };
};
