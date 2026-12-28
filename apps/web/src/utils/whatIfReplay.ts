import type { ReplayEdit } from '@/composables/useWhatIf';
import { i18n } from '@/i18n';
import { formatFixed, formatPercent } from '@/i18n/format';
import type { WhatIfTeams } from '@/utils/whatIf';
import type { ReplayResult } from '@/whatIf/replay';
import type { ReplayOutcome } from '@/whatIf/replayJob';
import type { Side } from '@/whatIf/winModel';

/** A share of the replays. It never reads as 0% or 100%: 10,000 runs can't show a certainty. */
export const formatShare = (share: number): string => {
    if (share < 0.001) return `<${formatPercent(0.001, 1)}`;
    if (share > 0.999) return `>${formatPercent(0.999, 1)}`;
    return formatPercent(share, 1);
};

/** Both teams' win shares, from one rounding so they add up to 100%. */
export const winShares = ({ homeWins, homeWp, runs }: ReplayResult): Record<Side, string> => {
    const certain = homeWp < 0.001 || homeWp > 0.999;
    const home = certain ? homeWp : Math.round((homeWins * 1000) / runs) / 1000;
    return { home: formatShare(home), away: formatShare(1 - home) };
};

/** A share's standard error in points, rounded up so it never reads as zero. */
export const formatError = (standardError: number): string =>
    `±${formatFixed(Math.max(1, Math.ceil(standardError * 1000 - 1e-9)) / 10, 1)}`;

export interface MarginBin {
    // who won by this much
    side: Side;
    label: string;
    share: number;
}

// Fixed 3-point bins, so two replays can be compared and a phone fits them.
const BIN_POINTS = 3;
const BIN_LABELS = ['1–3', '4–6', '7–9', '10–12', '13–15', '16–18', '19–21', '22+'];

/** Final margins from the away team's biggest wins to the home team's, always 16 bins. */
export const marginBins = ({ margins, runs }: ReplayResult): MarginBin[] => {
    const counts = { home: BIN_LABELS.map(() => 0), away: BIN_LABELS.map(() => 0) };
    for (const [margin, count] of margins) {
        const bin = Math.min(BIN_LABELS.length - 1, Math.floor((Math.abs(margin) - 1) / BIN_POINTS));
        counts[margin > 0 ? 'home' : 'away'][bin] += count;
    }
    const binsOf = (side: Side) => BIN_LABELS.map((label, i) => ({ side, label, share: counts[side][i] / runs }));
    return [...binsOf('away').reverse(), ...binsOf('home')];
};

/** "If that turnover never happens, NY win 45.2% of replays." About the team that made the play. */
export const replaySentence = (edit: ReplayEdit, outcome: ReplayOutcome, teams: WhatIfTeams): string => {
    const { t } = i18n.global;
    const share = winShares(outcome.edited)[edit.side];
    const values = { result: t('game.whatIf.replay.result', { team: teams[edit.side], share }) };
    const { kind, shot } = edit;
    if (kind === 'turnover') return t('game.whatIf.replay.sentence.turnover', values);
    if (kind === 'foul' || !shot) return t('game.whatIf.replay.sentence.foul', values);
    if (shot.kind === 'ft') {
        return shot.made ? t('game.whatIf.sentence.freeThrowOut', values) : t('game.whatIf.sentence.freeThrowIn', values);
    }
    if (shot.points === 3) {
        if (!shot.made) return t('game.whatIf.sentence.threeIn', values);
        return edit.andOne ? t('game.whatIf.replay.sentence.threeOutFouled', values) : t('game.whatIf.sentence.threeOut', values);
    }
    if (!shot.made) return t('game.whatIf.sentence.twoIn', values);
    return edit.andOne ? t('game.whatIf.replay.sentence.twoOutFouled', values) : t('game.whatIf.sentence.twoOut', values);
};
