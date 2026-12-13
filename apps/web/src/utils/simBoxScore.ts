import type {
    ESPNAthlete,
    ESPNCompetitor,
    ESPNPlayerStat,
    ESPNPlayerStatistics,
    ESPNTeamInfo,
} from '@/models/types';
import { i18n } from '@/i18n';
import type { BoxLine, PlayerResult, SimTeam, TeamResult } from '@/sim/types';
import { simPlayerName } from '@/utils/simText';

// A simulated game in the ESPN shapes the /game/:id box score components
// read, so the sim page reuses QuarterScores and PlayerStatsTable (sorting
// and column leaders included) rather than growing twins of them.

// ESPN's column order, without +/-, which the engine doesn't track.
export const SIM_STAT_NAMES = ['MIN', 'FG', '3PT', 'FT', 'OREB', 'DREB', 'REB', 'AST', 'STL', 'BLK', 'TO', 'PF', 'PTS'];

const statRow = (line: BoxLine): string[] => [
    String(Math.round(line.min)),
    `${line.fgm}-${line.fga}`,
    `${line.fg3m}-${line.fg3a}`,
    `${line.ftm}-${line.fta}`,
    String(line.orb),
    String(line.drb),
    String(line.orb + line.drb),
    String(line.ast),
    String(line.stl),
    String(line.blk),
    String(line.tov),
    String(line.pf),
    String(line.pts),
];

/** "1995-96" for 1996. */
export const seasonLabel = (year: number) => `${year - 1}-${String(year).slice(2)}`;

export interface SimTeamDisplay {
    name: string;
    abbreviation: string;
    logo: string;
}

export const teamInfo = ({ name, abbreviation, logo }: SimTeamDisplay): ESPNTeamInfo => ({
    id: abbreviation,
    uid: abbreviation,
    location: '',
    name,
    abbreviation,
    displayName: name,
    shortDisplayName: name,
    color: '',
    alternateColor: '',
    isActive: true,
    venue: { id: '', fullName: '' } as ESPNTeamInfo['venue'],
    links: [],
    logo,
});

const athlete = (id: string, name: string, season: string): ESPNAthlete => ({
    id,
    fullName: name,
    displayName: name,
    shortName: name,
    links: [],
    jersey: '',
    // The season each player plays, in the spot ESPN gives a position.
    position: { abbreviation: season },
    team: { id: '' },
    active: true,
});

/**
 * One side's box score. Every roster spot gets a row, in roster order: one
 * the rotation gave no minutes is listed as did-not-play, so a 15-man roster
 * doesn't look cut short. Reserves (replacement-level fillers) come last.
 */
export const playerStatistics = (team: SimTeam, result: TeamResult): ESPNPlayerStatistics => {
    const lines = new Map(result.players.map((p) => [p.id, p]));
    const replacementLevel = () => i18n.global.t('sim.replacementLevel');
    const seasonOf = (id: string) => {
        const season = team.players.find((p) => p.profile.id === id)?.profile.season;
        return season ? seasonLabel(season.year) : replacementLevel();
    };
    const row = (line: PlayerResult): ESPNPlayerStat => ({
        athlete: athlete(line.id, simPlayerName(line.name), line.filler ? replacementLevel() : seasonOf(line.id)),
        starter: line.starter,
        stats: statRow(line),
    });
    const athletes = [
        ...team.players.map(({ name, profile }): ESPNPlayerStat => {
            const line = lines.get(profile.id);
            if (line) return row(line);
            return {
                athlete: athlete(profile.id, simPlayerName(name), seasonOf(profile.id)),
                starter: false,
                stats: [],
                didNotPlay: true,
                reason: i18n.global.t('sim.outOfRotation'),
            };
        }),
        ...result.players.filter((p) => p.filler).map(row),
    ];
    return {
        names: SIM_STAT_NAMES,
        keys: SIM_STAT_NAMES,
        labels: SIM_STAT_NAMES,
        descriptions: SIM_STAT_NAMES,
        athletes,
        totals: statRow(result.totals),
    };
};

/** Both sides as QuarterScores' competitors. */
export const competitors = (
    home: TeamResult,
    away: TeamResult,
    display: { home: SimTeamDisplay; away: SimTeamDisplay },
): ESPNCompetitor[] =>
    (['home', 'away'] as const).map((side, order) => {
        const result = side === 'home' ? home : away;
        const other = side === 'home' ? away : home;
        return {
            id: side,
            uid: side,
            type: 'team',
            order,
            homeAway: side,
            winner: result.score > other.score,
            team: teamInfo(display[side]),
            score: String(result.score),
            linescores: result.periods.map((points, i) => ({ value: points, displayValue: String(points), period: i + 1 })),
        };
    });
