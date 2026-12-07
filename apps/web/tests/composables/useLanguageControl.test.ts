import { describe, it, expect, vi, beforeEach } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';

vi.mock('@/i18n', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/i18n')>()),
    chooseLanguage: vi.fn(),
}));
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn() } }));

import { toast } from 'vue-sonner';
import { chooseLanguage } from '@/i18n';
import { useLanguageControl } from '@/composables/useLanguageControl';

const control = () => {
    let result!: ReturnType<typeof useLanguageControl>;
    mount(
        defineComponent({
            setup() {
                result = useLanguageControl();
                return () => h('div');
            },
        }),
    );
    return result;
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chooseLanguage).mockResolvedValue();
});

describe('useLanguageControl', () => {
    it('switches to a language the app ships', () => {
        control().setLanguage('es');
        expect(chooseLanguage).toHaveBeenCalledWith('es');
    });

    it.each([[''], ['xx'], [undefined]])('ignores %j: a deselect or a code the app does not ship', (value) => {
        control().setLanguage(value);
        expect(chooseLanguage).not.toHaveBeenCalled();
    });

    it('says so when the language fails to load', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(chooseLanguage).mockRejectedValue(new Error('chunk failed'));
        control().setLanguage('es');
        await flushPromises();
        expect(toast.error).toHaveBeenCalledWith("Couldn't load that language. Try again.");
    });
});
