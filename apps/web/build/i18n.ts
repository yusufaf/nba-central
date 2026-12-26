import { fileURLToPath, URL } from "node:url";

import VueI18nPlugin from "@intlify/unplugin-vue-i18n/vite";

// Shared by vite.config.ts and vitest.config.ts so tests compile messages
// exactly as the build does: a message that breaks the build fails a test.
export const vueI18n = () =>
    VueI18nPlugin({
        include: [fileURLToPath(new URL("../src/i18n/locales/**", import.meta.url))],
    });
