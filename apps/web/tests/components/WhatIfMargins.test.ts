import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import WhatIfMargins from '@/components/BoxScore/WhatIfMargins.vue';
import gameEn from '@/i18n/locales/en/game.json';
import type { ReplayResult } from '@/whatIf/replay';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(gameEn);

const result: ReplayResult = {
    version: 1,
    seed: 7,
    runs: 100,
    homeWins: 40,
    homeWp: 0.4,
    standardError: 0.05,
    margins: [
        [-5, 10],
        [-2, 50],
        [3, 40],
    ],
    overtimes: 0,
};
const mountMargins = () =>
    mount(WhatIfMargins, {
        props: {
            result,
            teams: { home: 'IND', away: 'NY' },
            colors: { home: { fill: '#1d428a', ink: '#ffffff' }, away: { fill: '#c4ced4', ink: '#000000' } },
        },
    });
const PEAK = 'Most common: NY by 1–3 (50.0%)';

describe('WhatIfMargins', () => {
    it('says what the bars show', () => {
        const wrapper = mountMargins();
        expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe(
            `Final margins in the what-if replays: NY win 60.0%, IND win 40.0%. ${PEAK}`,
        );
        expect(wrapper.text()).toContain('NY win by');
        expect(wrapper.text()).toContain('IND win by');
    });

    it('draws a bar only for margins that happened, against the tallest', () => {
        const wrapper = mountMargins();
        const bins = wrapper.findAll('[data-testid="replay-bin"]');
        expect(bins).toHaveLength(16);
        const heights = bins.map((bin) => {
            const bar = bin.find('[data-testid="replay-bar"]');
            return bar.exists() ? (bar.element as HTMLElement).style.height : null;
        });
        expect(heights.filter(Boolean)).toHaveLength(3);
        expect(heights.slice(6, 9)).toEqual(['20%', '100%', '80%']);
    });

    it('reads out the pointed bar, and keeps a tapped one', async () => {
        const wrapper = mountMargins();
        const readout = () => wrapper.get('[data-testid="replay-readout"]').text();
        const bin = wrapper.findAll('[data-testid="replay-bin"]')[8].element;
        const fire = async (type: string, pointerType: string) => {
            bin.dispatchEvent(Object.assign(new Event(type), { pointerType }));
            await wrapper.vm.$nextTick();
        };
        expect(readout()).toBe(PEAK);
        await fire('pointerenter', 'mouse');
        expect(readout()).toBe('IND by 1–3: 40.0%');
        await fire('pointerleave', 'mouse');
        expect(readout()).toBe(PEAK);
        await fire('pointerenter', 'touch');
        await fire('pointerleave', 'touch');
        expect(readout()).toBe('IND by 1–3: 40.0%');
    });
});
