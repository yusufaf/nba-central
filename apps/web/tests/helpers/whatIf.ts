import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ESPNGameSummary } from '@/models/types';
import { gameTimeline } from '@/whatIf/plays';
import { modelSeries } from '@/whatIf/ripple';

const here = dirname(fileURLToPath(import.meta.url));

/** 401909296: NY 104 @ IND 106 (trimmed ESPN summary with no winprobability). */
export const whatIfGame = (): ESPNGameSummary =>
    JSON.parse(readFileSync(resolve(here, '../fixtures/whatIf/game-401909296.json'), 'utf8')) as ESPNGameSummary;

// Plays in the fixture, by what they are.
export const BRUNSON_MISSED_THREE = '401909296718';
export const NESMITH_AND_ONE = '40190929654';
export const TOWNS_LAST_MISS = '401909296748';
export const TOWNS_MISSED_FREE_THROW = '401909296696';
export const TURNOVER = '401909296743';

/**
 * The fixture with a varied WP series, so its biggest swings exist: our
 * model's line, plus a big jump on a turnover so one of the swings is a play
 * that can't be flipped.
 */
export const whatIfGameWithWp = (): ESPNGameSummary => {
    const summary = whatIfGame();
    const timeline = gameTimeline(summary)!;
    const series = modelSeries(timeline);
    const turnover = series.findIndex((point) => point.playId === TURNOVER);
    summary.winprobability = series.map((point, i) => ({
        playId: point.playId,
        homeWinPercentage: i === turnover ? Math.min(1, point.homeWp + 0.35) : point.homeWp,
        tiePercentage: 0,
    }));
    return summary;
};
