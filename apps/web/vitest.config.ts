import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { vueI18n } from "./build/i18n.ts";

// Test-only config kept separate from vite.config.ts so the dev proxy/build
// settings don't leak into test runs. The i18n plugin is the one exception:
// both configs share build/i18n.ts so messages compile the same way in each.
export default defineConfig({
    plugins: [vue(), vueI18n()],
    resolve: {
        alias: {
            "@": fileURLToPath(new URL("./src", import.meta.url)),
        },
    },
    test: {
        environment: "jsdom",
        globals: true,
        include: ["tests/**/*.test.ts"],
        setupFiles: ["./tests/setup/i18n.ts"],
        coverage: {
            provider: "v8",
            reporter: ["text", "html"],
            include: ["src/**"],
        },
    },
});
