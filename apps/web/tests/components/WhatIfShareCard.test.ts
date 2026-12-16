import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { loadLocale } from '@/i18n';
import gameEn from '@/i18n/locales/en/game.json';
import WhatIfShareCard from '@/components/BoxScore/WhatIfShareCard.vue';
import type { WhatIfCardData } from '@/utils/whatIfCard';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(gameEn);

const IND_LOGO = 'https://cdn.example/logos/current/ind.png';
const NY_LOGO = 'https://cdn.example/logos/current/ny.png';

const card = (overrides: Partial<WhatIfCardData> = {}): WhatIfCardData => ({
    home: { abbr: 'IND', name: 'Indiana Pacers', logo: IND_LOGO },
    away: { abbr: 'NY', name: 'New York Knicks', logo: NY_LOGO },
    date: 'Friday, November 13, 2026',
    sentence: 'If that 3 goes in, NY win by 1.',
    realScore: 'NY 104 – 106 IND',
    editedScore: 'NY 107 – 106 IND',
    chart: {
        width: 1040,
        height: 200,
        inset: 8,
        real: 'M8.0 80.0 L1032.0 8.0',
        edited: 'M8.0 80.0 L1032.0 152.0',
        midY: 80,
        marker: { x: 1000, y: 140 },
    },
    ...overrides,
});

describe('WhatIfShareCard', () => {
    it('shows the teams, the sentence, both finals and both lines', () => {
        const w = mount(WhatIfShareCard, { props: { card: card() } });
        expect(w.get('[data-testid="share-teams"]').text()).toContain('NY');
        expect(w.get('[data-testid="share-teams"]').text()).toContain('IND');
        expect(w.get('[data-testid="share-teams"]').text()).toContain('Friday, November 13, 2026');
        expect(w.findAll('[data-testid="share-logo"]').map((img) => img.attributes('src'))).toEqual([NY_LOGO, IND_LOGO]);
        expect(w.get('[data-testid="share-sentence"]').text()).toBe('If that 3 goes in, NY win by 1.');
        expect(w.get('[data-testid="share-real-score"]').text()).toBe('Real final: NY 104 – 106 IND');
        expect(w.get('[data-testid="share-edited-score"]').text()).toBe('What-if final: NY 107 – 106 IND');

        const real = w.get('[data-testid="share-chart-real"]');
        const edited = w.get('[data-testid="share-chart-edited"]');
        expect(real.attributes('d')).toBe('M8.0 80.0 L1032.0 8.0');
        expect(edited.attributes('d')).toBe('M8.0 80.0 L1032.0 152.0');
        // SVG paints an open path's inside black unless told otherwise.
        expect(real.attributes('fill')).toBe('none');
        expect(edited.attributes('fill')).toBe('none');
        expect(w.find('[data-testid="share-chart-marker"]').exists()).toBe(true);
        // html-to-image inlines no styles inside an <svg>, so classes would never reach the PNG.
        for (const el of w.findAll('[data-testid^="share-chart-"]')) {
            expect(el.attributes('stroke')).toBe('currentColor');
            expect(el.attributes('class')).toBeUndefined();
        }
        expect(w.text()).toContain('nba.yusufaf.dev');
    });

    it('leaves out missing logos and the marker', () => {
        const base = card();
        const w = mount(WhatIfShareCard, {
            props: {
                card: card({
                    home: { ...base.home, logo: null },
                    away: { ...base.away, logo: null },
                    chart: { ...base.chart, marker: null },
                }),
            },
        });
        expect(w.find('[data-testid="share-logo"]').exists()).toBe(false);
        expect(w.find('[data-testid="share-chart-marker"]').exists()).toBe(false);
    });

    it('reads in Spanish', async () => {
        await loadLocale('es');
        const w = mount(WhatIfShareCard, { props: { card: card() } });
        expect(w.get('[data-testid="share-real-score"]').text()).toBe('Final real: NY 104 – 106 IND');
        expect(w.get('[data-testid="share-edited-score"]').text()).toBe('Final alternativo: NY 107 – 106 IND');
        expect(w.text()).toContain('Partido real');
    });
});
