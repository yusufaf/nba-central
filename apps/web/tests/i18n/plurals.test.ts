import { describe, it, expect } from 'vitest';
import { pluralRuleFor } from '@/i18n/plurals';

describe('pluralRuleFor', () => {
    it('treats 0 as singular in French', () => {
        const rule = pluralRuleFor('fr');
        expect([0, 1, 2].map((n) => rule(n, 2))).toEqual([0, 0, 1]);
    });

    it('uses three branches for Spanish', () => {
        const rule = pluralRuleFor('es');
        expect([1, 5, 1_000_000].map((n) => rule(n, 3))).toEqual([0, 2, 1]);
    });

    it('treats 0 and 1 as singular in Brazilian Portuguese', () => {
        const rule = pluralRuleFor('pt-BR');
        expect([0, 1, 2, 1_000_000].map((n) => rule(n, 3))).toEqual([0, 0, 2, 1]);
    });

    it('uses one branch for Simplified Chinese', () => {
        expect(pluralRuleFor('zh-CN')(5, 1)).toBe(0);
    });

    it('uses one branch for a language with no plural', () => {
        expect(pluralRuleFor('ja')(5, 1)).toBe(0);
    });

    it('maps Polish one, few and many to three branches', () => {
        const rule = pluralRuleFor('pl');
        expect([1, 2, 5].map((n) => rule(n, 3))).toEqual([0, 1, 2]);
    });

    it('uses the last branch when a message has fewer branches than categories', () => {
        expect(pluralRuleFor('ru')(5, 2)).toBe(1);
    });
});
