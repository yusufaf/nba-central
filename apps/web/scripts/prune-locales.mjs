// Removes from every locale the keys en no longer has, so a key renamed or
// deleted in en doesn't need the same edit in each locale file by hand. A
// value whose shape differs from en's (a string where en has a group, or the
// reverse) goes too, as does an area file en doesn't have. It never adds a
// key: a missing key falls back to English. Only files that change are
// rewritten, and they keep their line endings.
//
//   node scripts/prune-locales.mjs              # prune src/i18n/locales
//   node scripts/prune-locales.mjs --check      # list only; exit 1 if anything would go
//   node scripts/prune-locales.mjs --dir <dir>  # prune another locales folder (tests)
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dirFlag = process.argv.indexOf('--dir');
const dir = dirFlag > -1 ? process.argv[dirFlag + 1] : fileURLToPath(new URL('../src/i18n/locales/', import.meta.url));
const check = process.argv.includes('--check');

const fail = (message) => {
    console.error(`prune-locales: ${message}`);
    process.exit(1);
};
if (dirFlag > -1 && (!dir || dir.startsWith('--'))) fail('--dir needs a path');
const readJson = (file) => {
    try {
        return JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
        fail(`${file}: ${error.message}`);
    }
};
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

// The locale's own key order is kept. A group left empty is dropped with it.
const prune = (value, en, path, removed) => {
    const kept = {};
    for (const [key, child] of Object.entries(value)) {
        const childPath = path ? `${path}.${key}` : key;
        if (!Object.hasOwn(en, key) || isObject(child) !== isObject(en[key])) {
            removed.push(childPath);
            continue;
        }
        if (!isObject(child)) {
            kept[key] = child;
            continue;
        }
        const before = removed.length;
        const inner = prune(child, en[key], childPath, removed);
        if (Object.keys(inner).length > 0) kept[key] = inner;
        else if (removed.length > before) {
            removed.splice(before);
            removed.push(childPath);
        } else kept[key] = inner;
    }
    return kept;
};

const enDir = join(dir, 'en');
if (!existsSync(enDir)) fail(`no en folder in ${dir}`);

let keys = 0;
let files = 0;
for (const code of readdirSync(dir, { withFileTypes: true })) {
    if (!code.isDirectory() || code.name === 'en') continue;
    for (const file of readdirSync(join(dir, code.name)).filter((name) => name.endsWith('.json'))) {
        const target = join(dir, code.name, file);
        const label = `${code.name}/${file}`;
        if (!existsSync(join(enDir, file))) {
            console.log(`prune-locales: ${label}`);
            files += 1;
            if (!check) rmSync(target);
            continue;
        }
        const removed = [];
        const pruned = prune(readJson(target), readJson(join(enDir, file)), '', removed);
        if (removed.length === 0) continue;
        for (const key of removed) console.log(`prune-locales: ${label}: ${key}`);
        keys += removed.length;
        files += 1;
        if (!check) {
            const eol = readFileSync(target, 'utf8').includes('\r\n') ? '\r\n' : '\n';
            writeFileSync(target, (JSON.stringify(pruned, null, 4) + '\n').replace(/\n/g, eol));
        }
    }
}

if (files === 0) {
    console.log('prune-locales: nothing to prune');
} else if (check) {
    console.log(`prune-locales: ${keys} keys in ${files} files to remove; run without --check to remove them`);
    process.exit(1);
} else {
    console.log(`prune-locales: removed ${keys} keys from ${files} files`);
}
