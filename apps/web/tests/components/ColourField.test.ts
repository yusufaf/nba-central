import { afterEach, describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import ColourField from '@/components/TeamBuilder/creator/ColourField.vue';
import { loadLocale } from '@/i18n';
import teamBuilderEn from '@/i18n/locales/en/teamBuilder.json';
import { HAIR_SWATCHES, SKIN_SWATCHES, type Swatch } from '@/utils/appearanceOptions';
import { mergeEnglish } from '../helpers/i18n';

mergeEnglish(teamBuilderEn);

let wrapper: VueWrapper | undefined;
const mountField = (label: string, swatches: Swatch[]) => {
    wrapper = mount(ColourField, { props: { label, swatches, modelValue: swatches[0].value } });
    return wrapper;
};

afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
});

describe('ColourField', () => {
    it('names the picker, the hex input and the swatches from its label', () => {
        const w = mountField('Hair colour', HAIR_SWATCHES);
        expect(w.find('[aria-label="Custom hair colour"]').exists()).toBe(true);
        expect(w.find('input[aria-label="Hair colour hex"]').exists()).toBe(true);
        expect(w.findAll('[role="radio"]')[0].attributes('aria-label')).toBe('Black');
    });

    it('numbers the skin tones', () => {
        const w = mountField('Skin', SKIN_SWATCHES);
        expect(w.findAll('[role="radio"]')[0].attributes('aria-label')).toBe('Skin tone 1');
    });

    it('speaks the app language', async () => {
        await loadLocale('es');
        const w = mountField('Color del pelo', HAIR_SWATCHES);
        expect(w.find('[aria-label="Color personalizado (color del pelo)"]').exists()).toBe(true);
        expect(w.find('input[aria-label="Color del pelo en hexadecimal"]').exists()).toBe(true);
        expect(w.findAll('[role="radio"]')[0].attributes('aria-label')).toBe('Negro');
        wrapper!.unmount();
        expect(mountField('Piel', SKIN_SWATCHES).findAll('[role="radio"]')[0].attributes('aria-label')).toBe('Tono de piel 1');
    });
});
