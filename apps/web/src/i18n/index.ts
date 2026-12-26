import { watch } from 'vue';
import { createI18n, useI18n } from 'vue-i18n';
import enCommon from './locales/en/common.json';
import { isLanguageCode, LANGUAGES, resolveLanguage, type Language, type LanguageCode } from './languages';
import { pluralRuleFor } from './plurals';

export const i18n = createI18n({
    legacy: false,
    locale: 'en',
    fallbackLocale: 'en',
    // The composer's locale is typed as the keys of `messages`; without this
    // cast, switching to any code but 'en' fails to type-check.
    messages: { en: enCommon } as Partial<Record<LanguageCode, typeof enCommon>>,
    // vue-i18n's default 2-branch rule treats 0 as plural, which is wrong for
    // fr and pt-BR. en keeps the default, so an en `zero | one | many` message
    // still works.
    pluralRules: Object.fromEntries(
        LANGUAGES.filter(({ code }) => code !== 'en').map(({ code }) => [code, pluralRuleFor(code)]),
    ),
});

// English is bundled with the views that use it; every other locale is a
// chunk fetched on demand.
const lazyLocales = import.meta.glob<Record<string, unknown>>(['./locales/*/*.json', '!./locales/en/*.json'], {
    import: 'default',
});
const loaded = new Set<string>(['en']);
let latestRequest = 0;

// Loads every area file of a locale, then switches to it. The newest call
// wins: a slow load that finishes after a later call keeps its messages but
// doesn't switch, and resolves false. A failed load rejects and leaves the
// current locale in place.
export async function loadLocale(code: LanguageCode): Promise<boolean> {
    const request = ++latestRequest;
    if (!loaded.has(code)) {
        const prefix = `./locales/${code}/`;
        const files = Object.entries(lazyLocales).filter(([path]) => path.startsWith(prefix));
        const areas = await Promise.all(files.map(([, load]) => load()));
        for (const messages of areas) i18n.global.mergeLocaleMessage(code, messages);
        loaded.add(code);
    }
    if (request !== latestRequest) return false;
    i18n.global.locale.value = code;
    return true;
}

export const LANGUAGE_STORAGE_KEY = 'nba-language';

const storedLanguage = (): LanguageCode | null => {
    try {
        const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
        return isLanguageCode(stored) ? stored : null;
    } catch {
        return null;
    }
};

// The visitor's own choice first (a beta language too: they opted in), then
// the first complete language the browser asks for, then English. The choice
// lives on this device only: a synced setting would be rejected by the server
// until cdk deploys, and applyServerSettings drops keys the server lacks.
export const initialLanguage = (preferred: readonly string[] = navigator.languages ?? []): LanguageCode =>
    storedLanguage() ?? resolveLanguage(preferred);

// Switches to a language the visitor picked and remembers it on this device.
// Nothing is stored if a later choice overtook this one, or if the load fails
// (it rejects).
export async function chooseLanguage(code: LanguageCode): Promise<void> {
    if (!(await loadLocale(code))) return;
    try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
    } catch {
        // storage blocked: the choice lasts until this page unloads
    }
}

// A route view's English messages ride in its own chunk, so English never
// waits on the network. Merged into the installed composer on every mount;
// merging is idempotent.
export const useAreaMessages = (en: Record<string, unknown>) => {
    const composer = useI18n();
    composer.mergeLocaleMessage('en', en);
    return composer;
};

export const syncDocumentLanguage = (languages: readonly Language[] = LANGUAGES) =>
    watch(
        i18n.global.locale,
        (code) => {
            document.documentElement.lang = code;
            document.documentElement.dir = languages.find((language) => language.code === code)?.dir ?? 'ltr';
        },
        { immediate: true },
    );
