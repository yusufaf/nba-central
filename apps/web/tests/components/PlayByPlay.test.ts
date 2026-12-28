import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import PlayByPlay from '@/components/BoxScore/PlayByPlay.vue';
import type { ESPNPlay } from '@/models/types';
import { loadLocale } from '@/i18n';
import gameEn from '@/i18n/locales/en/game.json';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(gameEn);

const play = (id: string, text: string, type: string): ESPNPlay => ({
    id,
    sequenceNumber: id,
    type: { id: '1', text: type },
    text,
    period: { number: 1, displayValue: '1st Quarter' },
    clock: { displayValue: `${10 - Number(id)}:00` },
});

// One period, so the default-open accordion item shows every play.
const PLAYS = [
    play('1', 'Home One makes jump shot', 'Jump Shot'),
    play('2', 'Away One misses layup', 'Layup Shot'),
    play('3', 'Away Two bad pass', 'Bad Pass Turnover'),
];

// ESPN's 3-decimal WP: a real 5.0% drop that subtracts to just under 0.05.
const SWINGS = new Map([
    ['1', 0.06],
    ['2', 0.45 - 0.5],
    ['3', -0.049],
]);

const mountPlays = (wpByPlayId?: Map<string, number>) =>
    mount(PlayByPlay, { props: { plays: PLAYS, competitors: [], wpByPlayId }, attachTo: document.body });

const visibleTexts = (wrapper: ReturnType<typeof mountPlays>) =>
    wrapper.findAll('p.text-sm').map((p) => p.text());

const filter = (wrapper: ReturnType<typeof mountPlays>, label: RegExp) =>
    wrapper.findAll('button').find((b) => label.test(b.attributes('aria-label') ?? ''));

describe('PlayByPlay', () => {
    it('badges a play that swung 5% or more and not one that swung 4.9%', () => {
        const wrapper = mountPlays(SWINGS);
        const badges = wrapper.findAll('[data-testid="wp-badge"]').map((b) => b.text());
        expect(badges).toHaveLength(2);
        expect(badges.some((b) => b.startsWith('+6.0% WP'))).toBe(true);
        expect(badges.some((b) => b.startsWith('−5.0% WP'))).toBe(true);
        wrapper.unmount();
    });

    it('filters to big swings', async () => {
        const wrapper = mountPlays(SWINGS);
        await filter(wrapper, /big swings/i)!.trigger('click');
        expect(visibleTexts(wrapper)).toEqual(['Away One misses layup', 'Home One makes jump shot']);
        wrapper.unmount();
    });

    it('hides the Big swings filter without WP data', () => {
        const wrapper = mountPlays();
        expect(filter(wrapper, /big swings/i)).toBeUndefined();
        expect(wrapper.find('[data-testid="wp-badge"]').exists()).toBe(false);
        wrapper.unmount();
    });

    it('goes back to all plays when an update leaves no big swings', async () => {
        const wrapper = mountPlays(SWINGS);
        await filter(wrapper, /big swings/i)!.trigger('click');
        await wrapper.setProps({ wpByPlayId: new Map([['1', 0.01]]) });
        expect(filter(wrapper, /big swings/i)).toBeUndefined();
        expect(visibleTexts(wrapper)).toHaveLength(3);
        wrapper.unmount();
    });

    it('shows the filters on small screens', () => {
        const wrapper = mountPlays(SWINGS);
        const group = wrapper.get('[role="group"]');
        expect(group.classes()).not.toContain('hidden');
        wrapper.unmount();
    });

    it('still filters to shots', async () => {
        const wrapper = mountPlays(SWINGS);
        await filter(wrapper, /shots only/i)!.trigger('click');
        expect(visibleTexts(wrapper)).toEqual(['Away One misses layup']);
        wrapper.unmount();
    });

    it('counts one play in the singular', () => {
        const wrapper = mount(PlayByPlay, { props: { plays: PLAYS.slice(0, 1), competitors: [] }, attachTo: document.body });
        expect(wrapper.text()).toContain('1 play');
        expect(wrapper.text()).not.toContain('1 plays');
        wrapper.unmount();
    });

    it("filters in Spanish by ESPN's English play types", async () => {
        await loadLocale('es');
        const wrapper = mountPlays(SWINGS);
        const badges = wrapper.findAll('[data-testid="wp-badge"]').map((b) => b.text());
        expect(badges.some((b) => b.startsWith('+6,0\u00a0% PV'))).toBe(true);

        await filter(wrapper, /^Solo tiros$/)!.trigger('click');
        expect(visibleTexts(wrapper)).toEqual(['Away One misses layup']);

        await filter(wrapper, /^Solo faltas$/)!.trigger('click');
        expect(wrapper.text()).toContain('No hay faltas en este periodo');
        wrapper.unmount();
    });
    it('offers a what-if flip on the shots it can flip, labelled by the real result', async () => {
        const plays = [{ ...PLAYS[0], scoringPlay: true }, ...PLAYS.slice(1)];
        const wrapper = mount(PlayByPlay, {
            props: { plays, competitors: [], flippable: new Set(['1', '2']), flippedId: '2' },
            attachTo: document.body,
        });
        // Newest first.
        const flips = wrapper.findAll('[data-testid="pbp-flip"]');
        expect(flips.map((f) => [f.attributes('aria-label'), f.attributes('aria-pressed')])).toEqual([
            ['What if it went in?', 'true'],
            ['What if it missed?', 'false'],
        ]);
        await flips[1].trigger('click');
        expect(wrapper.emitted('flip')).toEqual([['1']]);
        wrapper.unmount();
    });

    it('has no flip buttons without flippable shots', () => {
        const wrapper = mountPlays();
        expect(wrapper.find('[data-testid="pbp-flip"]').exists()).toBe(false);
        wrapper.unmount();
    });

    it('offers to take away a turnover or a foul, but not a shot', async () => {
        const plays = [...PLAYS, play('4', 'Home Two shooting foul', 'Shooting Foul')];
        const wrapper = mount(PlayByPlay, {
            props: {
                plays,
                competitors: [],
                flippable: new Set(['1']),
                replayable: new Map([['1', 'shot'], ['3', 'turnover'], ['4', 'foul']] as const),
                replayedId: '3',
            },
            attachTo: document.body,
        });
        const buttons = wrapper.findAll('[data-testid="pbp-replay"]');
        expect(buttons.map((b) => [b.attributes('aria-label'), b.attributes('aria-pressed')])).toEqual([
            ['What if this foul never happened?', 'false'],
            ['What if this turnover never happened?', 'true'],
        ]);
        expect(wrapper.findAll('[data-testid="pbp-flip"]')).toHaveLength(1);
        await buttons[0].trigger('click');
        expect(wrapper.emitted('playOut')).toEqual([['4']]);
        wrapper.unmount();
    });
});
