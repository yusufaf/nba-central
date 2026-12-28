import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import WhatIfReplay from '@/components/BoxScore/WhatIfReplay.vue';
import type { ReplayEdit, ReplayView } from '@/composables/useWhatIf';
import gameEn from '@/i18n/locales/en/game.json';
import type { ReplayResult } from '@/whatIf/replay';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(gameEn);

const result = (homeWins: number, overtimes: number): ReplayResult => ({
    version: 1,
    seed: 7,
    runs: 10_000,
    homeWins,
    homeWp: homeWins / 10_000,
    standardError: 0.0042,
    margins: [
        [-2, 10_000 - homeWins],
        [2, homeWins],
    ],
    overtimes,
});
const edit: ReplayEdit = {
    playId: 'p',
    kind: 'turnover',
    side: 'home',
    shot: null,
    andOne: false,
    period: 4,
    clock: '0:12',
    text: 'Haliburton bad pass',
};
const done: ReplayView = {
    edit,
    status: 'done',
    outcome: { edited: result(7500, 1230), real: result(4000, 900) },
    spreadKnown: true,
    otherVersion: false,
};

const mountReplay = (replay: Partial<ReplayView> = {}) =>
    mount(WhatIfReplay, {
        props: {
            replay: { ...done, ...replay },
            teams: { home: 'IND', away: 'NY' },
            colors: { home: { fill: '#1d428a', ink: '#ffffff' }, away: { fill: '#c4ced4', ink: '#000000' } },
        },
        slots: { default: '<i data-testid="slot" />' },
    });
const has = (wrapper: ReturnType<typeof mountReplay>, id: string) => wrapper.find(`[data-testid="${id}"]`).exists();

describe('WhatIfReplay', () => {
    it('compares both replays once they are done', () => {
        const wrapper = mountReplay();
        expect(wrapper.text()).toContain('Q4 · 0:12 · Haliburton bad pass');
        expect(wrapper.get('[role="status"]').text()).toBe('If that turnover never happens, IND win 75.0% of replays.');
        const rows = wrapper.findAll('[data-testid="replay-table"] tbody tr');
        expect(rows.map((row) => row.findAll('th, td').map((cell) => cell.text()))).toEqual([
            ['Real play', '60.0%', '40.0%', '±0.5'],
            ['What if', '25.0%', '75.0%', '±0.5'],
        ]);
        expect(wrapper.get('[data-testid="replay-overtime"]').text()).toBe('12.3% of the what-if replays go to overtime.');
        expect(wrapper.findAll('[data-testid="replay-bin"]')).toHaveLength(16);
        expect(wrapper.text()).toContain('league-average teams, adjusted for the pregame line');
        expect(has(wrapper, 'slot')).toBe(true);
        expect(has(wrapper, 'replay-other-version')).toBe(false);
    });

    it('says it is running, with nothing to share yet', () => {
        const wrapper = mountReplay({ status: 'running', outcome: null });
        expect(wrapper.get('[role="status"]').text()).toBe('Playing out 10,000 games...');
        expect(has(wrapper, 'replay-table')).toBe(false);
        expect(has(wrapper, 'slot')).toBe(false);
    });

    it('says when it failed', () => {
        const wrapper = mountReplay({ status: 'failed', outcome: null });
        expect(wrapper.get('[role="status"]').text()).toBe("The replay didn't run. Reload the page to try again.");
        expect(has(wrapper, 'replay-table')).toBe(false);
        expect(has(wrapper, 'slot')).toBe(false);
    });

    it('goes back to the real plays only for a shot', async () => {
        expect(has(mountReplay(), 'wp-keep-plays')).toBe(false);
        const shot = { kind: 'fg', points: 3, made: false, lastFreeThrow: false, ftKind: null } as const;
        const wrapper = mountReplay({ edit: { ...edit, kind: 'shot', shot } });
        await wrapper.get('[data-testid="wp-keep-plays"]').trigger('click');
        expect(wrapper.emitted('keepPlays')).toHaveLength(1);
    });

    it('owns up to a missing line, another version and a second overtime', () => {
        const wrapper = mountReplay({ spreadKnown: false, otherVersion: true, edit: { ...edit, period: 5 } });
        expect(wrapper.text()).toContain('since this game has no pregame line');
        expect(wrapper.get('[data-testid="replay-other-version"]').text()).toContain('different version of the replay');
        expect(wrapper.get('[data-testid="replay-overtime"]').text()).toContain('go to another overtime.');
    });
});
