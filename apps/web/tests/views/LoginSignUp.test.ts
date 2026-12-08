import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import type { Component } from 'vue';

const logto = vi.hoisted(() => ({
    signIn: vi.fn(),
    error: undefined as unknown as import('vue').Ref<unknown>,
}));
vi.mock('@logto/vue', async () => {
    const { ref } = await import('vue');
    logto.error = ref<unknown>();
    return {
        useLogto: () => ({
            signIn: logto.signIn,
            isAuthenticated: ref(false),
            getAccessToken: vi.fn(),
            error: logto.error,
        }),
    };
});

import Login from '@/views/Login.vue';
import SignUp from '@/views/SignUp.vue';
import { loadLocale } from '@/i18n';

const mountPage = async (page: Component) => {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: { template: '<div />' } },
            { path: '/page', component: page },
        ],
    });
    await router.push('/page');
    await router.isReady();
    const wrapper = mount(page, { global: { plugins: [router] } });
    await flushPromises();
    return wrapper;
};

const failWith = (err: Error) => {
    logto.signIn.mockImplementation(async () => {
        logto.error.value = err;
    });
};

beforeEach(() => {
    logto.signIn.mockReset();
    logto.error.value = undefined;
});

describe('Login', () => {
    it('passes the app language to Logto', async () => {
        const wrapper = await mountPage(Login);
        expect(logto.signIn).toHaveBeenCalledWith({
            redirectUri: `${window.location.origin}/callback`,
            extraParams: { ui_locales: 'en' },
        });
        expect(wrapper.text()).toBe('Redirecting to sign in...');
    });

    it('passes Spanish to Logto when the app is in Spanish', async () => {
        await loadLocale('es');
        const wrapper = await mountPage(Login);
        expect(logto.signIn).toHaveBeenCalledWith(
            expect.objectContaining({ extraParams: { ui_locales: 'es' } }),
        );
        expect(wrapper.text()).toBe('Redirigiendo al inicio de sesión...');
    });

    it('shows a generic message when the sign-in error has none', async () => {
        failWith(new Error(''));
        const wrapper = await mountPage(Login);
        expect(wrapper.get('p').text()).toBe("Couldn't sign in. Something went wrong. Please try again.");
        expect(wrapper.get('button').text()).toBe('Try again');
    });

    it("shows the sign-in error's own message", async () => {
        failWith(new Error('Network down'));
        const wrapper = await mountPage(Login);
        expect(wrapper.get('p').text()).toBe("Couldn't sign in. Network down");
    });

    it('shows the failure in Spanish', async () => {
        await loadLocale('es');
        failWith(new Error(''));
        const wrapper = await mountPage(Login);
        expect(wrapper.get('p').text()).toBe('No se pudo iniciar sesión. Algo salió mal. Inténtalo de nuevo.');
        expect(wrapper.get('button').text()).toBe('Intentar de nuevo');
    });
});

describe('SignUp', () => {
    it('opens the register screen in the app language', async () => {
        const wrapper = await mountPage(SignUp);
        expect(logto.signIn).toHaveBeenCalledWith({
            redirectUri: `${window.location.origin}/callback`,
            firstScreen: 'register',
            extraParams: { ui_locales: 'en' },
        });
        expect(wrapper.text()).toBe('Redirecting to sign up...');
    });

    it('says it is redirecting in Spanish', async () => {
        await loadLocale('es');
        const wrapper = await mountPage(SignUp);
        expect(logto.signIn).toHaveBeenCalledWith(
            expect.objectContaining({ firstScreen: 'register', extraParams: { ui_locales: 'es' } }),
        );
        expect(wrapper.text()).toBe('Redirigiendo al registro...');
    });

    it('shows the failure in English and Spanish', async () => {
        failWith(new Error(''));
        const english = await mountPage(SignUp);
        expect(english.get('p').text()).toBe("Couldn't sign up. Something went wrong. Please try again.");
        expect(english.get('button').text()).toBe('Try again');

        await loadLocale('es');
        logto.error.value = undefined;
        const spanish = await mountPage(SignUp);
        expect(spanish.get('p').text()).toBe('No se pudo crear la cuenta. Algo salió mal. Inténtalo de nuevo.');
        expect(spanish.get('button').text()).toBe('Intentar de nuevo');
    });
});
