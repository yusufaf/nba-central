import { i18n } from '@/i18n';
import { appUrl, type AppUrlOptions } from '@/utils/appUrl';
import type { WpPoint } from '@/utils/winProbability';
import type { GamePlay } from '@/whatIf/plays';
import { replayQuery } from '@/whatIf/replayLink';
import type { ModelPoint, Outcome, RippleResult } from '@/whatIf/ripple';

export interface WhatIfTeams {
    home: string;
    away: string;
}

/** Our model's points as chart points; `model` is index-aligned with `plays`. */
export const modelWpSeries = (plays: GamePlay[], model: ModelPoint[], clocks: Map<string, string>): WpPoint[] =>
    plays.map((play, i) => ({
        playId: play.id,
        elapsed: play.elapsed,
        period: play.period,
        clock: clocks.get(play.id) ?? '',
        text: play.text,
        type: play.type,
        scoring: play.shot?.made === true,
        homeScore: play.homeScore,
        awayScore: play.awayScore,
        homeWp: model[i].homeWp,
        side: play.side,
        participants: [],
    }));

const resultClause = (edited: Outcome, teams: WhatIfTeams): string => {
    const { t } = i18n.global;
    if (edited.tiedAtEnd) return t('game.whatIf.result.overtime');
    const team = edited.homeScore > edited.awayScore ? teams.home : teams.away;
    return t('game.whatIf.result.win', { team, margin: Math.abs(edited.homeScore - edited.awayScore) });
};

/**
 * "If that 3 goes in, NY win by 1." Each shot and direction is a whole message, so every language words its own.
 * apps/cdk/utilities/what-if.ts words the English ones for link previews. Its test reads en/game.json, not this
 * function or finalScore, so a change to either needs making there too.
 */
export const whatIfSentence = (result: RippleResult, teams: WhatIfTeams): string => {
    const { t } = i18n.global;
    const values = { result: resultClause(result.edited, teams) };
    const { shot } = result;
    const andOne = result.andOne !== null;
    if (shot.kind === 'ft') {
        return shot.made ? t('game.whatIf.sentence.freeThrowOut', values) : t('game.whatIf.sentence.freeThrowIn', values);
    }
    if (shot.points === 3) {
        if (!shot.made) return t('game.whatIf.sentence.threeIn', values);
        return andOne ? t('game.whatIf.sentence.threeOutAndOne', values) : t('game.whatIf.sentence.threeOut', values);
    }
    if (!shot.made) return t('game.whatIf.sentence.twoIn', values);
    return andOne ? t('game.whatIf.sentence.twoOutAndOne', values) : t('game.whatIf.sentence.twoOut', values);
};

/** "NY 104 – 106 IND": away first, like the chart tooltip. */
export const finalScore = (outcome: Outcome, teams: WhatIfTeams): string =>
    `${teams.away} ${outcome.awayScore} – ${outcome.homeScore} ${teams.home}`;

/** The game page opened on this edit. Only `whatif`, so a shared link carries no other page state. */
export const whatIfLink = (gameId: string, playId: string, options?: AppUrlOptions): string =>
    appUrl(`/game/${encodeURIComponent(gameId)}?whatif=${encodeURIComponent(playId)}`, options);

/** The game page opened on this replay. Always today's version: it stands for the numbers on screen. */
export const replayLink = (gameId: string, playId: string, seed: number, options?: AppUrlOptions): string =>
    appUrl(`/game/${encodeURIComponent(gameId)}?${new URLSearchParams(replayQuery(playId, seed))}`, options);
