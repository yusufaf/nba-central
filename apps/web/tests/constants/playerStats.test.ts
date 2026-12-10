import { describe, it, expect } from 'vitest';
import {
  formatSeason,
  formatCellValue,
  formatStat,
  careerTotals,
  statTitle,
  STAT_COLUMNS,
} from '@/constants/playerStats';
import { i18n, loadLocale } from '@/i18n';
import { mergeEnglish } from '../helpers/i18n';
import teamBuilderEn from '@/i18n/locales/en/teamBuilder.json';

mergeEnglish(teamBuilderEn);

const column = (field: string) => STAT_COLUMNS.find((c) => c.field === field)!;

describe('playerStats helpers', () => {
  describe('statTitle', () => {
    it('says whether a counting stat is an average or a total', () => {
      expect(statTitle(column('pts'))).toBe('Points per Game');
      expect(statTitle(column('pts'), 'totals')).toBe('Points Total in Season');
    });

    it('leaves the other columns alone in both modes', () => {
      for (const mode of ['per_game', 'totals'] as const) {
        expect(statTitle(column('fg_pct'), mode)).toBe('Field Goal Percentage');
        expect(statTitle(column('games_played'), mode)).toBe('Games Played');
      }
    });

    it('follows the app language', async () => {
      await loadLocale('es');
      expect(statTitle(column('pts'))).toBe('Puntos por partido');
      expect(statTitle(column('pts'), 'totals')).toBe('Puntos: total de la temporada');
    });
  });

  describe('formatSeason', () => {
    it('formats season start year to standard NBA format YYYY-YY by default', () => {
      expect(formatSeason(2010)).toBe('2010-11');
      expect(formatSeason(2019)).toBe('2019-20');
      expect(formatSeason(1999)).toBe('1999-00');
      expect(formatSeason(2009)).toBe('2009-10');
    });

    it('formats season to full range YYYY-YYYY', () => {
      expect(formatSeason(2010, 'YYYY-YYYY')).toBe('2010-2011');
      expect(formatSeason(2019, 'YYYY-YYYY')).toBe('2019-2020');
    });

    it('formats season to start year YYYY', () => {
      expect(formatSeason(2010, 'YYYY')).toBe('2010');
    });

    it('formats season to end year YYYY+1', () => {
      expect(formatSeason(2010, 'YYYY+1')).toBe('2011');
    });

    it('preserves already formatted strings or invalid input', () => {
      expect(formatSeason('2010-11')).toBe('2010-11');
      expect(formatSeason(null)).toBe('—');
      expect(formatSeason(undefined)).toBe('—');
    });
  });

  describe('formatCellValue', () => {
    const mockRow = {
      season: 2010,
      games_played: 81,
      min: 17.9,
      pts: 5.6,
      fg_pct: 0.394,
    };

    it('formats season field according to preference', () => {
      expect(formatCellValue('season', mockRow, 'YYYY-YY')).toBe('2010-11');
      expect(formatCellValue('season', mockRow, 'YYYY')).toBe('2010');
    });

    it('formats per_game counting stats and percentages', () => {
      expect(formatCellValue('pts', mockRow, 'YYYY-YY', 'per_game')).toBe('5.6');
      expect(formatCellValue('fg_pct', mockRow, 'YYYY-YY', 'per_game')).toBe('.394');
    });

    it('formats totals mode counting stats', () => {
      expect(formatCellValue('pts', mockRow, 'YYYY-YY', 'totals')).toBe('454');
      expect(formatCellValue('fg_pct', mockRow, 'YYYY-YY', 'totals')).toBe('.394');
    });
  });

  describe('careerTotals', () => {
    it('calculates total career counting stats accurately', () => {
      const mockSeasons = [
        { season: 2010, games_played: 81, pts: 5.6, fgm: 2, fga: 5, fg_pct: 0.4 },
        { season: 2011, games_played: 66, pts: 6.0, fgm: 2.3, fga: 5.5, fg_pct: 0.418 },
      ] as any[];

      const totals = careerTotals(mockSeasons);
      expect(totals).not.toBeNull();
      expect(totals?.games_played).toBe(147);
      expect(totals?.seasons).toBe(2);
      expect(totals?.pts).toBe(850);
    });
  });

  describe('formatStat in the app language', () => {
    it('keeps the basketball style in English and Spanish', () => {
      expect(formatStat('fg_pct', 0.512)).toBe('.512');
      expect(formatStat('fg_pct', 0.512, 'es')).toBe(',512');
      expect(formatStat('pts', 24.44, 'es')).toBe('24,4');
      expect(formatStat('season', 2010, 'es')).toBe('2010');
    });

    it('groups totals in the app language', () => {
      i18n.global.locale.value = 'es';
      const row = { season: 2010, games_played: 82, pts: 25.4 };
      expect(formatCellValue('pts', row, 'YYYY-YY', 'totals')).toBe('2083');
      expect(formatCellValue('pts', { ...row, pts: 125 }, 'YYYY-YY', 'totals')).toBe('10.250');
    });
  });
});
