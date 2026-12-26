import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import GameHeader from '@/components/BoxScore/GameHeader.vue';
import type { ESPNGameSummary } from '@/models/types';
import { loadLocale } from '@/i18n';
import gameEn from '@/i18n/locales/en/game.json';
import { mergeEnglish } from '../helpers/i18n';
import fixture from '../visual/fixtures/game-summary.json';

mergeEnglish(gameEn);

const withStatus = (status: Record<string, unknown>) => {
    const summary = structuredClone(fixture) as unknown as ESPNGameSummary;
    (summary.header.competitions[0] as unknown as { status: unknown }).status = status;
    return summary;
};

const live = withStatus({ type: { state: 'in', completed: false }, period: 5, displayClock: '2:00' });
const scheduled = withStatus({ type: { state: 'pre', completed: false } });

const mountHeader = (gameSummary: ESPNGameSummary, isLive = false) =>
    mount(GameHeader, { props: { gameSummary, isLive } });

describe('GameHeader', () => {
    it('labels overtime like the rest of the game page', () => {
        expect(mountHeader(live, true).text()).toContain('2:00 - OT');
        expect(mountHeader(scheduled).text()).toContain('Scheduled');
    });

    it('reads in Spanish', async () => {
        await loadLocale('es');
        const wrapper = mountHeader(live, true);
        expect(wrapper.text()).toContain('2:00 - TE');
        expect(wrapper.find('button').text()).toBe('Volver a marcadores');
        expect(mountHeader(scheduled).text()).toContain('Programado');
    });
});
