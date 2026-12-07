import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createParser, detectHtmlTag } from '@intlify/message-compiler';
import type { MessageNode, ResourceNode } from '@intlify/message-compiler';
import type { Language } from '@/i18n/languages';

// NodeTypes is a const enum with no runtime export; these are its values.
const PLURAL = 1;
const NAMED = 4;
const LIST = 5;

export type LocaleTree = Record<string, Record<string, unknown>>;

export type LocaleProblem =
    | 'unregistered-locale'
    | 'missing-locale'
    | 'missing-area'
    | 'extra-area'
    | 'extra-key'
    | 'missing-key'
    | 'not-a-string'
    | 'empty'
    | 'compile'
    | 'placeholders'
    | 'plural-branches';

export interface LocaleIssue {
    locale: string;
    area?: string;
    key?: string;
    problem: LocaleProblem;
    detail?: string;
}

export const readLocaleTree = (dir: string): LocaleTree =>
    Object.fromEntries(
        readdirSync(dir, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map(({ name }) => [
                name,
                Object.fromEntries(
                    readdirSync(join(dir, name))
                        .filter((file) => file.endsWith('.json'))
                        .map((file) => [
                            basename(file, '.json'),
                            JSON.parse(readFileSync(join(dir, name, file), 'utf8')) as unknown,
                        ]),
                ),
            ]),
    );

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

// Leaves keyed by dotted path. Anything that isn't a string or a nested
// object is kept as-is so the caller can report it.
const flatten = (value: unknown, prefix = '', out = new Map<string, unknown>()) => {
    if (isPlainObject(value)) {
        for (const [key, child] of Object.entries(value)) flatten(child, prefix ? `${prefix}.${key}` : key, out);
    } else {
        out.set(prefix, value);
    }
    return out;
};

interface Parsed {
    errors: string[];
    ast: ResourceNode;
}

const parse = (source: string): Parsed => {
    const errors: string[] = [];
    const ast = createParser({ onError: (error) => errors.push(error.message) }).parse(source);
    // The build's strictMessage rejects HTML, so the parity check does too.
    if (detectHtmlTag(source)) errors.push('HTML');
    return { errors, ast };
};

const casesOf = (ast: ResourceNode): MessageNode[] =>
    ast.body.type === PLURAL ? (ast.body as { cases: MessageNode[] }).cases : [ast.body as MessageNode];

// Named and list placeholders across every branch. Literals and linked
// messages aren't interpolated from params, so they don't count.
const placeholders = (ast: ResourceNode): string => {
    const found = new Set<string>();
    for (const message of casesOf(ast)) {
        for (const item of message.items) {
            if (item.type === NAMED) found.add(`{${(item as { key: string }).key}}`);
            else if (item.type === LIST) found.add(`{${(item as { index: number }).index}}`);
        }
    }
    return [...found].sort().join(',');
};

const branches = (ast: ResourceNode) => casesOf(ast).length;

const pluralCategoryCount = (code: string) => new Intl.PluralRules(code).resolvedOptions().pluralCategories.length;

export const checkLocaleParity = (tree: LocaleTree, languages: readonly Language[]): LocaleIssue[] => {
    const issues: LocaleIssue[] = [];
    const registered = new Set(languages.map(({ code }) => code));

    for (const locale of Object.keys(tree)) {
        if (!registered.has(locale)) issues.push({ locale, problem: 'unregistered-locale' });
    }
    for (const { code } of languages) {
        if (!(code in tree)) issues.push({ locale: code, problem: 'missing-locale' });
    }

    const en = tree.en ?? {};
    const enMessages = new Map<string, Map<string, unknown>>(
        Object.entries(en).map(([area, messages]) => [area, flatten(messages)]),
    );
    const enParsed = new Map<string, Parsed>();

    const checkString = (locale: string, area: string, key: string, value: unknown): Parsed | null => {
        if (typeof value !== 'string') {
            issues.push({ locale, area, key, problem: 'not-a-string', detail: typeof value });
            return null;
        }
        if (value.trim() === '') {
            issues.push({ locale, area, key, problem: 'empty' });
            return null;
        }
        const parsed = parse(value);
        if (parsed.errors.length > 0) {
            issues.push({ locale, area, key, problem: 'compile', detail: parsed.errors[0] });
            return null;
        }
        return parsed;
    };

    // en is the source: its own messages must compile, and a plural en
    // message uses vue-i18n's default rule (`one | other` or `zero | one | many`).
    for (const [area, messages] of enMessages) {
        for (const [key, value] of messages) {
            const parsed = checkString('en', area, key, value);
            if (!parsed) continue;
            enParsed.set(`${area}:${key}`, parsed);
            const count = branches(parsed.ast);
            if (count > 3) {
                issues.push({ locale: 'en', area, key, problem: 'plural-branches', detail: `expected 1-3, got ${count}` });
            }
        }
    }

    for (const language of languages) {
        const { code } = language;
        if (code === 'en' || !(code in tree)) continue;
        const areas = tree[code];

        for (const area of enMessages.keys()) {
            if (!(area in areas)) issues.push({ locale: code, area, problem: 'missing-area' });
        }

        for (const [area, raw] of Object.entries(areas)) {
            const source = enMessages.get(area);
            if (!source) {
                issues.push({ locale: code, area, problem: 'extra-area' });
                continue;
            }
            const messages = flatten(raw);

            for (const [key, value] of messages) {
                if (!source.has(key)) {
                    issues.push({ locale: code, area, key, problem: 'extra-key' });
                    continue;
                }
                const parsed = checkString(code, area, key, value);
                const reference = enParsed.get(`${area}:${key}`);
                if (!parsed || !reference) continue;

                const expected = placeholders(reference.ast);
                const actual = placeholders(parsed.ast);
                if (expected !== actual) {
                    issues.push({
                        locale: code,
                        area,
                        key,
                        problem: 'placeholders',
                        detail: `en ${expected || '(none)'} vs ${actual || '(none)'}`,
                    });
                }

                const wanted = branches(reference.ast) > 1 ? pluralCategoryCount(code) : 1;
                const count = branches(parsed.ast);
                if (count !== wanted) {
                    issues.push({
                        locale: code,
                        area,
                        key,
                        problem: 'plural-branches',
                        detail: `expected ${wanted}, got ${count}`,
                    });
                }
            }

            if (language.status === 'complete') {
                for (const key of source.keys()) {
                    if (!messages.has(key)) issues.push({ locale: code, area, key, problem: 'missing-key' });
                }
            }
        }
    }

    return issues;
};
