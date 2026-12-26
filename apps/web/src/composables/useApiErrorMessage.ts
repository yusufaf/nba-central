import { isAxiosError } from 'axios';
import { i18n } from '@/i18n';

// A backend `error` passes through untranslated: translating it needs error
// codes (deferred in #359).
export function getApiErrorMessage(err: any, fallback: string): string {
    const status = err?.response?.status;
    if (typeof status === 'number' && status >= 500) {
        return i18n.global.t('common.apiError.server');
    }
    const serverMessage = err?.response?.data?.error;
    if (serverMessage) {
        return serverMessage;
    }
    if (typeof status === 'number' && status >= 400) {
        return i18n.global.t('common.apiError.request');
    }
    // No response at all: offline, timed out or canceled. axios's own message
    // ("Network Error") is English.
    if (isAxiosError(err) && !err.response) {
        return i18n.global.t('common.apiError.generic');
    }
    return err?.message || fallback;
}
