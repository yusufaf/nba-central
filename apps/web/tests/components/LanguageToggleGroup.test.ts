import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import LanguageToggleGroup from '@/components/language/LanguageToggleGroup.vue';

describe('LanguageToggleGroup', () => {
    it('marks only the beta languages with the Beta chip', () => {
        const wrapper = mount(LanguageToggleGroup);
        for (const code of ['pt-BR', 'fr', 'zh-CN', 'ja']) {
            expect(wrapper.find(`button[lang="${code}"]`).text()).toContain('Beta');
        }
        for (const code of ['en', 'es']) {
            expect(wrapper.find(`button[lang="${code}"]`).text()).not.toContain('Beta');
        }
    });
});
