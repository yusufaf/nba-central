import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { toast } from 'vue-sonner';
import { chooseLanguage, i18n } from '@/i18n';
import { isLanguageCode, LANGUAGES, type Language } from '@/i18n/languages';

/**
 * The language for the header's and Settings' switchers. Stored on this
 * device only, signed in or not.
 */
export const useLanguageControl = () => {
    const { t } = useI18n();

    const setLanguage = (value: unknown) => {
        // '' is a single-select ToggleGroup's deselect; keep the current language.
        if (!isLanguageCode(value)) return;
        chooseLanguage(value).catch((error: unknown) => {
            console.error('Language failed to load:', error);
            toast.error(t('common.language.loadFailed'));
        });
    };

    // Widened from the registry's literal types: the switchers still offer a
    // Beta chip when no shipped language happens to be beta.
    const languages: readonly Language[] = LANGUAGES;

    return { language: computed(() => i18n.global.locale.value), languages, setLanguage };
};
