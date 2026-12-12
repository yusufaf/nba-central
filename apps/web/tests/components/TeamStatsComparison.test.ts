import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import TeamStatsComparison from '@/components/BoxScore/TeamStatsComparison.vue';
import type { ESPNBoxScoreTeam } from '@/models/types';
import { loadLocale } from '@/i18n';
import gameEn from '@/i18n/locales/en/game.json';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(gameEn);

const team = (abbreviation: string, fg: string, rebounds: string) =>
    ({
        team: { abbreviation },
        statistics: [
            { name: 'fieldGoalPct', displayValue: fg },
            { name: 'totalRebounds', displayValue: rebounds },
        ],
    }) as unknown as ESPNBoxScoreTeam;

const labels = () =>
    mount(TeamStatsComparison, { props: { teams: [team('NY', '48.2', '44'), team('SA', '45.1', '40')] } })
        .findAll('.stat-row')
        .map((row) => row.find('div div').text());

describe('TeamStatsComparison', () => {
    it('labels each stat', () => {
        expect(labels()).toEqual(['Field Goal %', 'Rebounds']);
    });

    it('labels each stat in Spanish', async () => {
        await loadLocale('es');
        expect(labels()).toEqual(['% de tiros de campo', 'Rebotes']);
    });
});
