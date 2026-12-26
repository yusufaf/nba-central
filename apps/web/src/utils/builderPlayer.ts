import type { PlayerRecord } from "@/models/api";
import type { Player } from "@/models/types";
import { i18n } from "@/i18n";
import { compareText } from "@/i18n/format";

/** The "6' 6", 216lbs" line the cards show, with N/A for a missing part. */
export const sizeLine = (feet?: number | null, inches?: number | null, pounds?: number | null): string => {
    const missing = i18n.global.t("common.notAvailable");
    const height = feet && inches != null ? `${feet}' ${inches}"` : missing;
    const weight = pounds ? i18n.global.t("teamBuilder.addPlayer.weight", { pounds }) : missing;
    return `${height}, ${weight}`;
};

/**
 * A getPlayers record as the builder holds it: with the `fullName` a saved
 * roster entry needs (the server rejects a snapshot without one) and the
 * size line the cards show.
 */
export const toBuilderPlayer = (record: PlayerRecord): Player => {
    const { first_name, last_name, height_feet, height_inches, weight_pounds } = record;
    return {
        ...record,
        fullName: `${first_name} ${last_name}`,
        heightAndWeight: sizeLine(height_feet, height_inches, weight_pounds),
    } as Player;
};

/**
 * The drawer's Team Name sort. Players on no roster (free agents, retirees,
 * custom players) sink in both directions, as unrated players do under Rating.
 */
export const compareTeamNames = (
    a: Pick<Player, "team">,
    b: Pick<Player, "team">,
    modifier: 1 | -1,
): number => {
    const aName = a.team?.full_name || "";
    const bName = b.team?.full_name || "";
    if (!aName && !bName) return 0;
    if (!aName) return 1;
    if (!bName) return -1;
    return modifier * compareText(aName, bName);
};
