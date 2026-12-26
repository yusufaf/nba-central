// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';

// Literal keys passed to t() and friends must exist in a locale file. Keys
// held in constants are dynamic and checked by tests/setup/i18n.ts instead.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: root });
const RULE = '@intlify/vue-i18n/no-missing-keys';

const missingKeys = async (code: string, file: string): Promise<string[]> => {
    const [result] = await eslint.lintText(code, { filePath: resolve(root, file) });
    return result.messages.filter((m) => m.ruleId === RULE).map((m) => m.message);
};

describe('the missing i18n key lint gate', { timeout: 60_000 }, () => {
    it('flags a key no locale has in a template', async () => {
        const template = "<template><p>{{ $t('common.noSuchKey') }}</p></template>\n";
        expect(await missingKeys(template, 'src/components/X.vue')).toHaveLength(1);
    });

    it('allows a key the English locale has', async () => {
        const template = "<template><p>{{ $t('common.nav.home') }}</p></template>\n";
        expect(await missingKeys(template, 'src/components/X.vue')).toEqual([]);
    });

    it('flags a missing key in a .ts file', async () => {
        const code = "import { i18n } from '@/i18n';\nexport const label = i18n.global.t('home.nope');\n";
        expect(await missingKeys(code, 'src/lib/x.ts')).toHaveLength(1);
    });
});
