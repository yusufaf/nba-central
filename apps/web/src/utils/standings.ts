import { HOME } from "@/constants/constants";
import { i18n } from "@/i18n";
import type { ConferenceName, ScheduleFile, StandingsFile, StandingsTeam } from "@/models/liveData";
import { formatNumber, formatOrdinal, formatPercent, formatRate } from "@/i18n/format";

export interface NextGame {
    opponent: string;
    home: boolean;
    date: string;
}

/**
 * Each team's next game, by ESPN team id: the earliest scheduled game that
 * hasn't tipped off. Finals, live and postponed games are skipped.
 */
export const nextGames = (schedule: ScheduleFile | null, now: Date): Map<string, NextGame> => {
    const next = new Map<string, NextGame>();
    if (!schedule) return next;
    const upcoming = schedule.games
        .filter((game) => game.status === "scheduled" && Date.parse(game.date) >= now.getTime())
        .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    for (const game of upcoming) {
        if (!next.has(game.home.espnId)) {
            next.set(game.home.espnId, { opponent: game.away.abbreviation, home: true, date: game.date });
        }
        if (!next.has(game.away.espnId)) {
            next.set(game.away.espnId, { opponent: game.home.abbreviation, home: false, date: game.date });
        }
    }
    return next;
};

export const formatGamesBehind = (gamesBehind: number): string =>
    gamesBehind === 0 ? "-" : formatNumber(gamesBehind);

// ".667", the way standings print it; a perfect record is "1.000".
export const formatWinPercent = (winPercent: number): string => formatRate(winPercent);

export interface TeamStanding {
    conference: ConferenceName;
    team: StandingsTeam;
}

/** Every team's standing, keyed by ESPN team id (the score card's competitor id). */
export const standingsByTeam = (file: StandingsFile): Map<string, TeamStanding> =>
    new Map(
        file.conferences.flatMap((conference) =>
            conference.teams.map((team) => [team.espnId, { conference: conference.name, team }] as const),
        ),
    );

/** "23-18" -> 23/41. No games yet, or not a record -> null. */
export const recordWinPercent = (record: string): number | null => {
    const match = /^(\d+)-(\d+)$/.exec(record);
    if (!match) return null;
    const wins = Number(match[1]);
    const games = wins + Number(match[2]);
    return games ? wins / games : null;
};

export interface TooltipLine {
    text: string;
    tone?: "positive" | "negative";
}

const percent = (fraction: number) => formatPercent(fraction, 1);

/**
 * The score card tooltip's lines, in the order the ESPN-backed tooltip had
 * them, less point differential: standings.json doesn't carry it.
 */
export const teamDetailsLines = ({ conference, team }: TeamStanding, homeAway: string): TooltipLine[] => {
    const lines: TooltipLine[] = [
        {
            text:
                conference === "East"
                    ? i18n.global.t("scores.tooltip.east", { ordinal: formatOrdinal(team.seed) })
                    : i18n.global.t("scores.tooltip.west", { ordinal: formatOrdinal(team.seed) }),
        },
    ];
    if (team.streak) {
        // Coloured from ESPN's raw streak ("W3"), never from the translated text.
        lines.push({
            text: i18n.global.t("scores.tooltip.streak", { streak: team.streak }),
            tone: team.streak.startsWith("W") ? "positive" : "negative",
        });
    }
    lines.push(
        { text: i18n.global.t("scores.tooltip.seed", { seed: formatNumber(team.seed) }), tone: team.seed <= 10 ? "positive" : "negative" },
        { text: i18n.global.t("scores.tooltip.overall", { pct: percent(team.winPercent) }) },
    );
    const isHome = homeAway === HOME;
    const venuePct = recordWinPercent(isHome ? team.home : team.road);
    if (venuePct !== null) {
        lines.push({
            text: isHome
                ? i18n.global.t("scores.tooltip.home", { pct: percent(venuePct) })
                : i18n.global.t("scores.tooltip.away", { pct: percent(venuePct) }),
        });
    }
    lines.push({ text: i18n.global.t("scores.tooltip.gamesBehind", { gamesBehind: formatNumber(team.gamesBehind) }) });
    return lines;
};
