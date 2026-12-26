import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { loadLocale } from '@/i18n';
import simEn from '@/i18n/locales/en/sim.json';
import SeasonShareCard from '@/components/Sim/SeasonShareCard.vue';
import type { SeasonSummaryData } from '@/sim/summary';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(simEn);

const summary = (overrides: Partial<SeasonSummaryData> = {}): SeasonSummaryData => ({
    name: 'Bench Mob',
    label: '1995-96',
    replacedName: 'Chicago Bulls',
    wins: 62,
    losses: 20,
    rank: 1,
    teams: 29,
    seed: 1,
    finish: { kind: 'champion' },
    leaders: {
        points: { name: 'Michael Jordan', perGame: 31.43 },
        rebounds: { name: 'Dennis Rodman', perGame: 11.21 },
        assists: { name: 'Scottie Pippen', perGame: 8.0 },
    },
    ...overrides,
});

describe('SeasonShareCard', () => {
    it("shows the record, the finish and the team's leaders", () => {
        const w = mount(SeasonShareCard, { props: { summary: summary() } });
        expect(w.get('[data-testid="share-record"]').text()).toBe('62-20');
        expect(w.get('[data-testid="share-finish"]').text()).toBe('Won the title');
        expect(w.findAll('[data-testid="share-leader"]').map((l) => l.text())).toEqual([
            'Points31.4Michael Jordan',
            'Rebounds11.2Dennis Rodman',
            'Assists8.0Scottie Pippen',
        ]);
        expect(w.text()).toContain('1st of 29 · No. 1 seed');
        expect(w.text()).toContain('1995-96 season · in place of the Chicago Bulls');
    });

    it("names no number beyond the sim's own results and the season", () => {
        const w = mount(SeasonShareCard, { props: { summary: summary() } });
        const numbers = w.text().match(/\d+(?:\.\d+)?/g) ?? [];
        expect(numbers.length).toBeGreaterThan(0);
        const allowed = new Set(['62', '20', '1', '29', '31.4', '11.2', '8.0', '1995', '96']);
        expect(numbers.filter((n) => !allowed.has(n))).toEqual([]);
    });

    it('leaves the seed out for a team that missed the playoffs', () => {
        const w = mount(SeasonShareCard, {
            props: {
                summary: summary({
                    wins: 30,
                    losses: 52,
                    rank: 22,
                    seed: null,
                    finish: { kind: 'missed' },
                    leaders: { points: null, rebounds: null, assists: null },
                }),
            },
        });
        expect(w.text()).not.toContain('seed');
        expect(w.text()).toContain('22nd of 29');
        expect(w.get('[data-testid="share-finish"]').text()).toBe('Missed the playoffs');
        expect(w.find('[data-testid="share-leader"]').exists()).toBe(false);
    });

    it('reads in Spanish, default names included', async () => {
        await loadLocale('es');
        const w = mount(SeasonShareCard, {
            props: {
                summary: summary({
                    name: 'Your team',
                    leaders: { ...summary().leaders, points: { name: 'Custom player', perGame: 20 } },
                }),
            },
        });
        expect(w.get('h1').text()).toBe('Tu equipo');
        expect(w.get('[data-testid="share-finish"]').text()).toBe('Ganó el título');
        expect(w.findAll('[data-testid="share-leader"]').map((l) => l.text())).toEqual([
            'Puntos20,0Jugador personalizado',
            'Rebotes11,2Dennis Rodman',
            'Asistencias8,0Scottie Pippen',
        ]);
        expect(w.text()).toContain('1.º de 29 · Sembrado n.º 1');
        expect(w.text()).toContain('Temporada 1995-96 · en lugar de los Chicago Bulls');
        expect(w.text()).toContain('Una temporada simulada');
        expect(w.text()).toContain('nba.yusufaf.dev');
    });
});
