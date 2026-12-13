import { describe, expect, it } from 'vitest';
import { loadLocale } from '@/i18n';
import simEn from '@/i18n/locales/en/sim.json';
import { playGame } from '@/sim/engine';
import { finalScoreLabel, simPlayerName, simTeamName } from '@/utils/simText';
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
