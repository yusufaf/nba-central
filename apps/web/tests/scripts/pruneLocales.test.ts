import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = join(__dirname, '../../scripts/prune-locales.mjs');
const shipped = join(__dirname, '../../src/i18n/locales');
const dirs: string[] = [];

// Throwaway locales/<code>/<area>.json in a folder with a space in its name.
const makeLocales = (tree: Record<string, Record<string, unknown>>, eol = '\n') => {
    const root = mkdtempSync(join(tmpdir(), 'prune locales '));
    dirs.push(root);
    for (const [code, areas] of Object.entries(tree)) {
        mkdirSync(join(root, code));
        for (const [area, value] of Object.entries(areas)) {
            writeFileSync(join(root, code, `${area}.json`), (JSON.stringify(value, null, 4) + '\n').replace(/\n/g, eol));
        }
    }
    return root;
};
const run = (dir: string, ...flags: string[]) => spawnSync(process.execPath, [script, '--dir', dir, ...flags], { encoding: 'utf8' });
const read = (dir: string, file: string) => readFileSync(join(dir, file), 'utf8');
const parse = (dir: string, file: string) => JSON.parse(read(dir, file));

afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('prune-locales', () => {
    it('removes a key deleted from en from every locale', () => {
        const dir = makeLocales({
            en: { common: { common: { a: 'A', b: 'B' } } },
            es: { common: { common: { a: 'a', old: 'x', b: 'b' } } },
            fr: { common: { common: { a: 'a', b: 'b', old: 'x' } } },
        });
        const result = run(dir);
        expect(result.status).toBe(0);
        expect(parse(dir, 'es/common.json')).toEqual({ common: { a: 'a', b: 'b' } });
        expect(Object.keys(parse(dir, 'es/common.json').common)).toEqual(['a', 'b']);
        expect(parse(dir, 'fr/common.json')).toEqual({ common: { a: 'a', b: 'b' } });
        expect(result.stdout).toContain('es/common.json: common.old');
        expect(result.stdout).toContain('fr/common.json: common.old');
        expect(result.stdout).toContain('removed 2 keys from 2 files');
    });

    it('drops a parent left empty', () => {
        const dir = makeLocales({
            en: { common: { common: { a: 'A' } } },
            es: { common: { common: { a: 'a', group: { old: 'x' } } } },
        });
        expect(run(dir).status).toBe(0);
        expect(parse(dir, 'es/common.json')).toEqual({ common: { a: 'a' } });
    });

    it('drops a value whose shape differs from en', () => {
        const dir = makeLocales({
            en: { common: { common: { a: 'A', b: { x: 'X' } } } },
            es: { common: { common: { a: { x: 'x' }, b: 'b' } } },
        });
        const result = run(dir);
        expect(result.status).toBe(0);
        expect(parse(dir, 'es/common.json')).toEqual({});
        expect(result.stdout).toContain('es/common.json: common');
    });

    it("deletes an area file en doesn't have", () => {
        const dir = makeLocales({
            en: { common: { common: { a: 'A' } } },
            es: { common: { common: { a: 'a' } }, extra: { extra: { a: 'a' } } },
        });
        const result = run(dir);
        expect(result.status).toBe(0);
        expect(existsSync(join(dir, 'es/extra.json'))).toBe(false);
        expect(result.stdout).toContain('es/extra.json');
    });

    it('leaves en, missing keys and untouched files alone', () => {
        const dir = makeLocales({
            en: { common: { common: { a: 'A', b: 'B' } }, home: { home: { c: 'C' } } },
            es: { common: { common: { a: 'a', old: 'x' } } },
        });
        const inline = '{\n    "home": { "c": "c" }\n}\n';
        writeFileSync(join(dir, 'es/home.json'), inline);
        const en = read(dir, 'en/common.json');
        expect(run(dir).status).toBe(0);
        expect(read(dir, 'en/common.json')).toBe(en);
        expect(parse(dir, 'es/common.json')).toEqual({ common: { a: 'a' } });
        expect(read(dir, 'es/home.json')).toBe(inline);
    });

    it('keeps CRLF line endings', () => {
        const dir = makeLocales(
            {
                en: { common: { common: { a: 'A' } } },
                es: { common: { common: { a: 'a', old: 'x' } } },
            },
            '\r\n',
        );
        expect(run(dir).status).toBe(0);
        const text = read(dir, 'es/common.json');
        expect(text).toContain('\r\n');
        expect(text.replace(/\r\n/g, '')).not.toContain('\n');
    });

    it('--check writes nothing and fails when there is something to prune', () => {
        const dir = makeLocales({
            en: { common: { common: { a: 'A' } } },
            es: { common: { common: { a: 'a', old: 'x' } }, extra: { extra: {} } },
        });
        const before = read(dir, 'es/common.json');
        const result = run(dir, '--check');
        expect(result.status).toBe(1);
        expect(read(dir, 'es/common.json')).toBe(before);
        expect(existsSync(join(dir, 'es/extra.json'))).toBe(true);
        expect(result.stdout).toContain('es/common.json: common.old');
        expect(result.stdout).toContain('run without --check to remove them');

        const clean = makeLocales({ en: { common: { common: { a: 'A' } } }, es: { common: { common: { a: 'a' } } } });
        const ok = run(clean, '--check');
        expect(ok.status).toBe(0);
        expect(ok.stdout).toContain('prune-locales: nothing to prune');
    });

    it('fails when there is no en folder', () => {
        const dir = makeLocales({ es: { common: { common: { a: 'a' } } } });
        const result = run(dir);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('en');
    });

    it('fails when --dir has no path', () => {
        const result = spawnSync(process.execPath, [script, '--dir', '--check'], { encoding: 'utf8' });
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('--dir needs a path');
    });

    it('the shipped locales are pruned', () => {
        const result = run(shipped, '--check');
        expect(result.stdout).toContain('nothing to prune');
        expect(result.status).toBe(0);
    });
});
