// Import-free, like the other mirrored constants: the registry of every
// language the app ships. Only `complete` languages are ever auto-picked from
// the browser; `beta` ones are opt-in from the switcher.
export interface Language {
    code: string;
    nativeName: string;
    dir: 'ltr' | 'rtl';
    dateLocale: string;
    status: 'complete' | 'beta';
}

export const LANGUAGES = [
    { code: 'en', nativeName: 'English', dir: 'ltr', dateLocale: 'en-US', status: 'complete' },
    { code: 'es', nativeName: 'Español', dir: 'ltr', dateLocale: 'es-419', status: 'complete' },
    // Machine-drafted (#373): opt-in only until a native speaker reviews them.
    { code: 'pt-BR', nativeName: 'Português (Brasil)', dir: 'ltr', dateLocale: 'pt-BR', status: 'beta' },
    { code: 'fr', nativeName: 'Français', dir: 'ltr', dateLocale: 'fr', status: 'beta' },
    { code: 'zh-CN', nativeName: '简体中文', dir: 'ltr', dateLocale: 'zh-CN', status: 'beta' },
    { code: 'ja', nativeName: '日本語', dir: 'ltr', dateLocale: 'ja', status: 'beta' },
] as const satisfies readonly Language[];

export type LanguageCode = (typeof LANGUAGES)[number]['code'];

export const isLanguageCode = (value: unknown): value is LanguageCode =>
    LANGUAGES.some(({ code }) => code === value);

export const DEFAULT_LANGUAGE: LanguageCode = 'en';

const baseOf = (tag: string) => tag.toLowerCase().split('-')[0];

// Per preferred tag, in order: exact code, then the tag's base language
// (es-MX → es), then any language sharing that base (pt → pt-BR).
export const resolveLanguage = <L extends Language = (typeof LANGUAGES)[number]>(
    preferred: readonly string[],
    languages: readonly L[] = LANGUAGES as unknown as readonly L[],
): L['code'] => {
    const complete = languages.filter((language) => language.status === 'complete');
    for (const tag of preferred) {
        const wanted = tag.toLowerCase();
        const base = baseOf(tag);
        const match =
            complete.find(({ code }) => code.toLowerCase() === wanted) ??
            complete.find(({ code }) => code.toLowerCase() === base) ??
            complete.find(({ code }) => baseOf(code) === base);
        if (match) return match.code;
    }
    return DEFAULT_LANGUAGE;
};
