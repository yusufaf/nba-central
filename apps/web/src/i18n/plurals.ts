import type { PluralizationRule } from 'vue-i18n';

const CATEGORY_ORDER: Intl.LDMLPluralRule[] = ['zero', 'one', 'two', 'few', 'many', 'other'];

// A message's `|` branches follow the language's CLDR plural categories in
// this order (es, fr: `one | many | other`). A message with fewer branches than the
// language has categories uses its last branch for the rest.
export const pluralRuleFor = (code: string): PluralizationRule => {
    const rules = new Intl.PluralRules(code);
    const categories = [...rules.resolvedOptions().pluralCategories].sort(
        (a, b) => CATEGORY_ORDER.indexOf(a) - CATEGORY_ORDER.indexOf(b),
    );
    return (choice, choicesLength) =>
        Math.max(0, Math.min(categories.indexOf(rules.select(Math.abs(choice))), choicesLength - 1));
};
