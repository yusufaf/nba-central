import { describe, it, expect } from 'vitest';
import { AxiosError, type AxiosResponse } from 'axios';
import { getApiErrorMessage } from '@/composables/useApiErrorMessage';
import { loadLocale } from '@/i18n';

const httpError = (status: number, data: unknown = {}) =>
    new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', undefined, undefined, {
        status,
        data,
    } as AxiosResponse);

describe('getApiErrorMessage', () => {
    it('hides a server error behind a generic message', () => {
        expect(getApiErrorMessage({ response: { status: 503 } }, 'fallback')).toBe(
            'Something went wrong on our end. Please try again later.',
        );
    });

    it('translates the server error message', async () => {
        await loadLocale('es');
        expect(getApiErrorMessage({ response: { status: 503 } }, 'fallback')).toBe(
            'Algo salió mal de nuestro lado. Inténtalo de nuevo más tarde.',
        );
    });

    it('passes the backend error through as it is, in any language', async () => {
        const err = httpError(400, { error: 'Team name is too long' });
        expect(getApiErrorMessage(err, 'fallback')).toBe('Team name is too long');
        await loadLocale('es');
        expect(getApiErrorMessage(err, 'fallback')).toBe('Team name is too long');
    });

    it("replaces axios's message for a 4xx with no backend error", async () => {
        expect(getApiErrorMessage(httpError(404), 'fallback')).toBe(
            'Something went wrong with that request. Please try again.',
        );
        await loadLocale('es');
        expect(getApiErrorMessage(httpError(404), 'fallback')).toBe(
            'Algo salió mal con esa solicitud. Inténtalo de nuevo.',
        );
    });

    it("replaces axios's message when no response arrived", async () => {
        const err = new AxiosError('Network Error', 'ERR_NETWORK');
        expect(getApiErrorMessage(err, 'fallback')).toBe('Something went wrong. Please try again.');
        await loadLocale('es');
        expect(getApiErrorMessage(err, 'fallback')).toBe('Algo salió mal. Inténtalo de nuevo.');
    });

    it('passes a plain error message through', () => {
        expect(getApiErrorMessage(new Error('boom'), 'fallback')).toBe('boom');
    });

    it("uses the caller's fallback when there is nothing else", () => {
        expect(getApiErrorMessage({}, 'fallback')).toBe('fallback');
    });
});
