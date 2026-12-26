// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';

// The hardcoded-template-text gate (#361). Existing hits live in
// eslint-suppressions.json, which `bun run lint` applies; the API here does not.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: root });
const RULE = '@intlify/vue-i18n/no-raw-text';

const rawText = async (template: string, file: string): Promise<string[]> => {
    const [result] = await eslint.lintText(`<template>${template}</template>\n`, {
        filePath: resolve(root, file),
    });
    return result.messages.filter((m) => m.ruleId === RULE).map((m) => m.message);
};

describe('the raw template text lint gate', { timeout: 60_000 }, () => {
    it.for([
        '<p>Hello</p>',
        '<button aria-label="Close menu" />',
        '<input placeholder="Search players" />',
        '<span title="Points per game" />',
        '<img alt="Team logo" />',
        '<Field label="Team name" />',
    ])('flags %s in an app component', async (template) => {
        expect(await rawText(template, 'src/components/X.vue')).toHaveLength(1);
    });

    it.for([
        '<p>·</p>',
        '<p>{{ count }} / 10</p>',
        '<span>—</span>',
        '<input :placeholder="label" />',
        '<a href="/teams" class="link" />',
    ])('allows %s', async (template) => {
        expect(await rawText(template, 'src/components/X.vue')).toEqual([]);
    });

    it('skips vendored shadcn-vue components', async () => {
        expect(await rawText('<p>Hello</p>', 'src/components/ui/button/Button.vue')).toEqual([]);
    });

    it.for([
        'src/components/ui/dialog/DialogContent.vue',
        'src/components/ui/dialog/DialogScrollContent.vue',
        'src/components/ui/sheet/SheetContent.vue',
    ])('still checks the sr-only Close in %s', async (file) => {
        expect(await rawText('<span class="sr-only">Close</span>', file)).toHaveLength(1);
    });

    // ESLint only reports unused suppressions for files it linted, so an entry
    // for a deleted or renamed file would otherwise linger forever.
    it('has no suppressions for files that no longer exist', () => {
        const suppressions = JSON.parse(readFileSync(resolve(root, 'eslint-suppressions.json'), 'utf8'));
        const missing = Object.keys(suppressions).filter((file) => !existsSync(resolve(root, file)));
        expect(missing).toEqual([]);
    });
});
