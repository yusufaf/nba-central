import { describe, expect, it } from 'vitest';
import { loadLocale } from '@/i18n';
import simEn from '@/i18n/locales/en/sim.json';
import { playGame } from '@/sim/engine';
import { FIRST_ROUND, PLAY_IN, type Finish, type RoundName } from '@/sim/playoffs';
import {
    finalScoreLabel,
    finishText,
    leaderLabel,
    roundName,
    shortRoundName,
    simPlayerName,
    simTeamName,
} from '@/utils/simText';
import { mergeEnglish } from '../helpers/i18n';
import { modernEnv, team } from '../sim/fixtures';

mergeEnglish(simEn);

describe('simTeamName', () => {
    it('shows the stored default name in the app language and leaves real names alone', async () => {
        expect(simTeamName('Your team')).toBe('Your team');
        expect(simTeamName('Dream')).toBe('Dream');
        await loadLocale('es');
        expect(simTeamName('Your team')).toBe('Tu equipo');
        expect(simTeamName('Dream')).toBe('Dream');
    });
});

describe('simPlayerName', () => {
    it('translates custom players and reserves only', async () => {
        expect(['Custom player', 'Reserve 2', 'Michael Jordan'].map(simPlayerName)).toEqual(['Custom player', 'Reserve 2', 'Michael Jordan']);
        await loadLocale('es');
        expect(['Custom player', 'Reserve 2', 'Michael Jordan', 'Reserve'].map(simPlayerName)).toEqual([
            'Jugador personalizado',
            'Suplente 2',
            'Michael Jordan',
            'Reserve',
        ]);
    });

    it('translates the names the engine gives its fillers', async () => {
        const result = playGame({ home: team('A', {}, [40, 40, 40, 40]), away: team('B'), env: modernEnv, seed: 11 });
        const fillers = result.home.players.filter((p) => p.filler);
        expect(fillers.length).toBeGreaterThan(0);
        await loadLocale('es');
        expect(fillers.every((p) => /^Suplente \d+$/.test(simPlayerName(p.name)))).toBe(true);
    });
});

describe('finalScoreLabel', () => {
    it('labels overtimes with the period keys the line score uses', async () => {
        expect([0, 1, 2].map(finalScoreLabel)).toEqual(['Final', 'Final/OT', 'Final/OT2']);
        await loadLocale('es');
        expect([0, 1, 2].map(finalScoreLabel)).toEqual(['Final', 'Final/TE', 'Final/TE2']);
    });
});

describe('finishText', () => {
    const finishes: Finish[] = [
        { kind: 'champion' },
        { kind: 'lost', round: 'Finals' },
        { kind: 'lost', round: 'First round' },
        { kind: 'lost', round: 'Quarterfinals' },
        { kind: 'lost', round: 'Semifinals' },
        { kind: 'playIn' },
        { kind: 'missed' },
        { kind: 'none' },
    ];

    it('says how far the team got', async () => {
        expect(finishes.map(finishText)).toEqual([
            'Won the title',
            'Lost in the Finals',
            'Lost in the first round',
            'Lost in the quarterfinals',
            'Lost in the semifinals',
            'Lost in the play-in',
            'Missed the playoffs',
            'Final standings',
        ]);
        await loadLocale('es');
        expect(finishes.map(finishText)).toEqual([
            'Ganó el título',
            'Perdió las Finales',
            'Eliminado en primera ronda',
            'Eliminado en cuartos de final',
            'Eliminado en semifinales',
            'Eliminado en el play-in',
            'No llegó a los playoffs',
            'Clasificación final',
        ]);
    });
});

describe('roundName and shortRoundName', () => {
    const rounds: RoundName[] = [PLAY_IN, FIRST_ROUND, 'Quarterfinals', 'Semifinals', 'Finals'];

    it('name the rounds in the app language', async () => {
        expect(rounds.map(roundName)).toEqual(['Play-in', 'First round', 'Quarterfinals', 'Semifinals', 'Finals']);
        expect(rounds.map(shortRoundName)).toEqual(['PI', 'R1', 'QF', 'SF', 'F']);
        await loadLocale('es');
        expect(rounds.map(roundName)).toEqual(['Play-in', 'Primera ronda', 'Cuartos de final', 'Semifinales', 'Finales']);
        expect(rounds.map(shortRoundName)).toEqual(['PI', 'R1', 'CF', 'SF', 'F']);
    });
});

describe('leaderLabel', () => {
    it('labels the leader stats', async () => {
        const stats = ['points', 'rebounds', 'assists'] as const;
        expect(stats.map(leaderLabel)).toEqual(['Points', 'Rebounds', 'Assists']);
        await loadLocale('es');
        expect(stats.map(leaderLabel)).toEqual(['Puntos', 'Rebotes', 'Asistencias']);
    });
});
