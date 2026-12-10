import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import PlayerStatsDialog from '@/components/TeamBuilder/PlayerStatsDialog.vue';
import { loadLocale } from '@/i18n';
import teamBuilderEn from '@/i18n/locales/en/teamBuilder.json';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(teamBuilderEn);
enableAutoUnmount(afterEach);
beforeEach(() => localStorage.clear());

const open = async () => {
    mount(PlayerStatsDialog, {
        props: {
            visible: true,
            playerName: 'LeBron James',
            data: [{ season: 2024, games_played: 70, pts: 24.4, reb: 7.8 }],
        },
        attachTo: document.body,
    });
    await flushPromises();
    return {
        title: document.body.querySelector('[role="dialog"] h2')?.textContent?.trim(),
        headers: [...document.body.querySelectorAll('.stat-header')].map((el) => el.textContent?.trim()),
    };
};

describe('PlayerStatsDialog', () => {
    it("heads the table with Basketball-Reference's abbreviations", async () => {
        const { title, headers } = await open();
        expect(title).toBe('LeBron James — Stats');
        expect(headers).toEqual(expect.arrayContaining(['Season', 'G', 'TRB', 'PTS']));
        expect(headers).toHaveLength(21);
    });

    it('heads it in Spanish', async () => {
        await loadLocale('es');
        const { title, headers } = await open();
        expect(title).toBe('LeBron James — Estadísticas');
        expect(headers).toEqual(expect.arrayContaining(['Temporada', 'PJ', 'REB', 'ROB']));
    });
});
