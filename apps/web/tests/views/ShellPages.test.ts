import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import type { Component } from 'vue';
import SignInOff from '@/views/SignInOff.vue';
import DataDeleted from '@/views/DataDeleted.vue';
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
    return mount(page, { global: { plugins: [router] } });
};

describe.each([
    ['SignInOff', SignInOff, 'Sign-in is turned off in PR previews', 'El inicio de sesión está desactivado en las versiones de prueba de PR'],
    ['DataDeleted', DataDeleted, 'Your NBA Central data is deleted', 'Se eliminaron tus datos de NBA Central'],
])('%s', (_name, page, english, spanish) => {
    it('renders in English', async () => {
        const wrapper = await mountPage(page);
        expect(wrapper.get('h1').text()).toBe(english);
        expect(wrapper.get('a[href="/"]').text()).toBe('Go to the home page');
    });

    it('renders in Spanish', async () => {
        await loadLocale('es');
        const wrapper = await mountPage(page);
        expect(wrapper.get('h1').text()).toBe(spanish);
        expect(wrapper.get('a[href="/"]').text()).toBe('Ir a la página de inicio');
    });
});
