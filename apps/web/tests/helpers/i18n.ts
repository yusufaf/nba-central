import { i18n } from '@/i18n';

// A view merges its area's English messages with useAreaMessages, but a
// component test mounts below that view, so it merges the area itself. Never
// use this in a view test: a missing key there means the view forgot its area.
export const mergeEnglish = (...areas: Record<string, unknown>[]) =>
    areas.forEach((area) => i18n.global.mergeLocaleMessage('en', area));
