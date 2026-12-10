import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';

vi.mock('@/network/teamSeasons', () => ({
    getTeamSeasonsIndex: vi.fn(async () => ({ seasons: [] })),
    getCurrentTeamSeason: vi.fn(async () => null),
}));

import RealTeamPicker from '@/components/TeamBuilder/RealTeamPicker.vue';
import { loadLocale } from '@/i18n';
import { getTeamSeasonsIndex } from '@/network/teamSeasons';

// No mergeEnglish here: the picker is also on the sim game page, which has
// another area, so it has to bring its own messages.
let wrapper: VueWrapper | null = null;

// The picker loads its teams when it opens, not when it mounts.
const openPicker = async (props: { hasRoster?: boolean; mode?: 'real' | 'play' | 'team' | 'season' } = {}) => {
    wrapper = mount(RealTeamPicker, { props: { open: false, hasRoster: false, ...props }, attachTo: document.body });
    await wrapper.setProps({ open: true });
    await flushPromises();
};

const title = () => document.querySelector('[role="dialog"] h2')?.textContent?.trim();
const confirm = () => document.querySelector('[data-testid="real-team-start"]')?.textContent?.trim();

beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

describe('RealTeamPicker', () => {
    it.each([
        ['real', 'Start from a real team', 'Start team'],
        ['play', 'Pick an opponent', 'Play'],
        ['team', 'Pick your team', 'Play'],
        ['season', 'Pick a team to replace', 'Play season'],
    ] as const)('asks what it is for in %s mode', async (mode, heading, action) => {
        await openPicker({ mode });
        expect(title()).toBe(heading);
        expect(confirm()).toBe(action);
    });

    it('says Replace team when the builder already holds players', async () => {
        await openPicker({ hasRoster: true });
        expect(confirm()).toBe('Replace team');
    });

    it('offers to try again when the teams fail to load', async () => {
        vi.mocked(getTeamSeasonsIndex).mockRejectedValueOnce(new Error('offline'));
        await openPicker();
        expect(document.body.textContent).toContain("Couldn't load the teams.");
        expect(document.body.textContent).toContain('Try again');
    });

    it('reads in Spanish', async () => {
        await loadLocale('es');
        await openPicker({ mode: 'play' });
        expect(title()).toBe('Elige un rival');
        expect(confirm()).toBe('Jugar');
    });
});
