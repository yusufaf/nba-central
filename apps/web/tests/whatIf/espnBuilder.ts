import type { ESPNGameSummary, ESPNPlay } from '@/models/types';

// Builds ESPN-shaped summaries for the what-if tests, so plays go through the
// real gameTimeline rules. Scores accumulate from made shots.

export const HOME_ID = '10';
export const AWAY_ID = '20';

type TeamSide = 'home' | 'away';

export interface PlaySpec {
    period?: number;
    clock: string;
    side: TeamSide | null;
    type: string;
    text?: string;
    made?: boolean;
    // points attempted: 1 for a free throw, 2 or 3 for a field goal
    points?: 1 | 2 | 3;
    shooting?: boolean;
}

export const fg = (side: TeamSide, clock: string, points: 2 | 3, made: boolean, period = 4): PlaySpec => ({
    period,
    clock,
    side,
    type: points === 3 ? 'Jump Shot' : 'Layup Shot',
    text: `${side} player ${made ? 'makes' : 'misses'} ${points === 3 ? 'three point jumper' : 'layup'}`,
    made,
    points,
    shooting: true,
});

export const ft = (side: TeamSide, clock: string, label: string, made: boolean, period = 4): PlaySpec => ({
    period,
    clock,
    side,
    type: `Free Throw - ${label}`,
    text: `${side} player ${made ? 'makes' : 'misses'} free throw ${label}`,
    made,
    points: 1,
    shooting: true,
});

export const event = (side: TeamSide | null, clock: string, type: string, period = 4, text?: string): PlaySpec => ({
    period,
    clock,
    side,
    type,
    text: text ?? `${side ?? 'nobody'} ${type.toLowerCase()}`,
});

export const endPeriod = (period: number): PlaySpec => event(null, '0.0', 'End Period', period);

export const espnPlays = (specs: PlaySpec[], start: { home?: number; away?: number } = {}): ESPNPlay[] => {
    let home = start.home ?? 0;
    let away = start.away ?? 0;
    return specs.map((spec, index) => {
        const period = spec.period ?? 4;
        if (spec.made && spec.side === 'home') home += spec.points ?? 0;
        if (spec.made && spec.side === 'away') away += spec.points ?? 0;
        const play: ESPNPlay = {
            id: `p${index}`,
            sequenceNumber: String(index),
            type: { id: '0', text: spec.type },
            text: spec.text ?? spec.type,
            awayScore: away,
            homeScore: home,
            period: { number: period, displayValue: `${period}` },
            clock: { displayValue: spec.clock },
            scoringPlay: spec.made === true,
            scoreValue: spec.made ? spec.points : 0,
        };
        if (spec.shooting) {
            play.shootingPlay = true;
            play.pointsAttempted = spec.points;
        }
        if (spec.side) play.team = { id: spec.side === 'home' ? HOME_ID : AWAY_ID };
        return play;
    });
};

export const espnSummary = (
    specs: PlaySpec[],
    options: { spread?: number | null; start?: { home?: number; away?: number } } = {},
): ESPNGameSummary => {
    const plays = espnPlays(specs, options.start);
    const last = plays.at(-1);
    const competitor = (homeAway: TeamSide, id: string, abbreviation: string, score: number | undefined) => ({
        homeAway,
        score: String(score ?? 0),
        team: { id, abbreviation, displayName: abbreviation },
    });
    const spread = options.spread === undefined ? -1.5 : options.spread;
    return {
        header: {
            id: 'g1',
            competitions: [
                {
                    id: 'g1',
                    competitors: [
                        competitor('home', HOME_ID, 'HOM', last?.homeScore),
                        competitor('away', AWAY_ID, 'AWY', last?.awayScore),
                    ],
                    status: { type: { state: 'post' } },
                },
            ],
        },
        pickcenter: spread === null ? [] : [{ spread, details: `HOM ${spread}` }],
        plays,
    } as unknown as ESPNGameSummary;
};
