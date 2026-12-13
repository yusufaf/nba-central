import { describe, it, expect, vi } from 'vitest';
import { computed } from 'vue';
import { mount } from '@vue/test-utils';
import LanguageToggleGroup from '@/components/language/LanguageToggleGroup.vue';

// No shipped language is beta once Spanish is complete, so the chip is
// checked against a registry with one.
vi.mock('@/composables/useLanguageControl', () => ({
    useLanguageControl: () => ({
        language: computed(() => 'en'),
        languages: [
            { code: 'en', nativeName: 'English', dir: 'ltr', dateLocale: 'en-US', status: 'complete' },
            { code: 'fr', nativeName: 'Français', dir: 'ltr', dateLocale: 'fr', status: 'beta' },
        ],
        setLanguage: vi.fn(),
    }),
}));

describe('LanguageToggleGroup', () => {
    it('marks only a beta language with the Beta chip', () => {
        const wrapper = mount(LanguageToggleGroup);
        expect(wrapper.find('button[lang="fr"]').text()).toContain('Beta');
        expect(wrapper.find('button[lang="en"]').text()).not.toContain('Beta');
    });
});
