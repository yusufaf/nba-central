import { describe, it, expect, afterEach } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import PlayerComparison from '@/components/TeamBuilder/PlayerComparison.vue';
import { loadLocale } from '@/i18n';
import teamBuilderEn from '@/i18n/locales/en/teamBuilder.json';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(teamBuilderEn);
enableAutoUnmount(afterEach);

const season = (year: number, games: number) => ({ season: year, games_played: games, pts: 20, reb: 5, ast: 5 });
const player = (fullName: string, playerStats: unknown[]) => ({ fullName, playerStats, rating: 90, ratingSource: 'current' });

const rookie = player('One Gamer', [season(2025, 1)]);
const veteran = player('Two Seasons', [season(2025, 82), season(2024, 82)]);

const open = async () => {
    mount(PlayerComparison, {
        props: { visible: true, player1: rookie, player2: veteran },
        attachTo: document.body,
    });
    await flushPromises();
    return [...document.body.querySelectorAll('.comparison-meta')].map((el) => el.textContent?.trim());
};

describe('PlayerComparison', () => {
    it('counts seasons and games', async () => {
        expect(await open()).toEqual(['1 season · 1 game', '2 seasons · 164 games']);
        expect(document.body.textContent).toContain('90 OVR');
        expect(document.body.querySelector('.comparison-rating')?.getAttribute('title')).toBe('Current NBA 2K rating');
    });

    it('counts them in Spanish', async () => {
        await loadLocale('es');
        expect(await open()).toEqual(['1 temporada · 1 partido', '2 temporadas · 164 partidos']);
        const labels = [...document.body.querySelectorAll('.comparison-stat')].map((el) => el.textContent?.trim());
        expect(labels).toContain('TC%');
    });
});
