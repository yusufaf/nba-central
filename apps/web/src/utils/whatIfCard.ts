import currentTeamLogosData from '@/assets/data/currentTeamLogos.json';
import type { CurrentTeamLogo, ESPNGameSummary } from '@/models/types';
import { espnGameDay, formatDate } from '@/utils/date';
import { finalScore, whatIfSentence, type WhatIfTeams } from '@/utils/whatIf';
import { REGULATION_PERIODS, gameLength, type WpPoint } from '@/utils/winProbability';
import type { RippleResult } from '@/whatIf/ripple';

const currentTeamLogos = currentTeamLogosData as CurrentTeamLogo[];

export interface WhatIfCardTeam {
    abbr: string;
    name: string;
    logo: string | null;
}

export interface WhatIfChart {
    width: number;
    height: number;
    inset: number;
    real: string;
    edited: string;
    midY: number;
    marker: { x: number; y: number } | null;
}

export interface WhatIfCardData {
    home: WhatIfCardTeam;
    away: WhatIfCardTeam;
    date: string;
    sentence: string;
    realScore: string;
    editedScore: string;
    chart: WhatIfChart;
}

export interface ChartSize {
    width: number;
    height: number;
    // room for the stroke and marker at 0%, 100% and the final buzzer, which the SVG would clip
    inset: number;
}

export const CARD_CHART: ChartSize = { width: 1040, height: 200, inset: 8 };

/** Both lines as SVG paths in a plot of `size`, home at the top, like the game page's chart. */
export const whatIfChartPaths = (
    real: WpPoint[],
    edited: WpPoint[],
    markerPlayId: string | null,
    size: ChartSize = CARD_CHART,
): WhatIfChart => {
    const { width, height, inset } = size;
    const periods = Math.max(REGULATION_PERIODS, real.at(-1)?.period ?? 0, edited.at(-1)?.period ?? 0);
    const total = gameLength(periods);
    const x = (elapsed: number) => inset + (elapsed / total) * (width - 2 * inset);
    const y = (homeWp: number) => inset + (1 - homeWp) * (height - 2 * inset);
    const pathOf = (points: WpPoint[]) =>
        points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.elapsed).toFixed(1)} ${y(p.homeWp).toFixed(1)}`).join(' ');
    const flipped = markerPlayId ? edited.find((p) => p.playId === markerPlayId) : undefined;
    return {
        width,
        height,
        inset,
        real: pathOf(real),
        edited: pathOf(edited),
        midY: y(0.5),
        marker: flipped ? { x: x(flipped.elapsed), y: y(flipped.homeWp) } : null,
    };
};

const cardTeam = (summary: ESPNGameSummary, side: 'home' | 'away', abbr: string): WhatIfCardTeam => {
    const team = summary.header?.competitions?.[0]?.competitors?.find((c) => c.homeAway === side)?.team;
    const slug = abbr.toLowerCase();
    return {
        abbr,
        name: team?.displayName || abbr,
        logo: currentTeamLogos.find((row) => row.slug === slug)?.logo ?? null,
    };
};

// The game's Eastern calendar day, the one the scores pages file it under, in words.
const gameDate = (summary: ESPNGameSummary): string => {
    const day = espnGameDay(summary.header?.competitions?.[0]?.date ?? '');
    if (!day) return '';
    const local = new Date(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8)));
    return formatDate(local, 'long', 'auto');
};

/** What the share card shows: plain values, so it renders outside the app. */
export const whatIfCardData = (
    summary: ESPNGameSummary,
    result: RippleResult,
    teams: WhatIfTeams,
    real: WpPoint[],
    edited: WpPoint[],
): WhatIfCardData => ({
    home: cardTeam(summary, 'home', teams.home),
    away: cardTeam(summary, 'away', teams.away),
    date: gameDate(summary),
    sentence: whatIfSentence(result, teams),
    realScore: finalScore(result.original, teams),
    editedScore: finalScore(result.edited, teams),
    chart: whatIfChartPaths(real, edited, result.playId),
});
