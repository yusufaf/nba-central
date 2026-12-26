import { describe, it, expect, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { loadLocale } from '@/i18n';

const mountDialog = async (props: Record<string, unknown> = {}) => {
    const wrapper = mount(ConfirmDialog, {
        props: { open: true, title: 'Title', description: 'Description', ...props },
        attachTo: document.body,
    });
    await flushPromises();
    return wrapper;
};

// The footer's two buttons; the close button holds only an icon and sr-only text.
const footerButtons = () =>
    [...document.body.querySelectorAll('button')]
        .filter((button) => !button.querySelector('.sr-only'))
        .map((button) => button.textContent?.trim());

afterEach(() => {
    document.body.innerHTML = '';
});

describe('ConfirmDialog buttons', () => {
    it('default to "Cancel" and "Confirm"', async () => {
        const wrapper = await mountDialog();
        expect(footerButtons()).toEqual(['Cancel', 'Confirm']);
        wrapper.unmount();
    });

    it('default to Spanish when the app is in Spanish', async () => {
        await loadLocale('es');
        const wrapper = await mountDialog();
        expect(footerButtons()).toEqual(['Cancelar', 'Confirmar']);
        wrapper.unmount();
    });

    it('say to wait while loading', async () => {
        await loadLocale('es');
        const wrapper = await mountDialog({ loading: true, confirmText: 'Borrar' });
        expect(footerButtons()).toEqual(['Cancelar', 'Espera un momento...']);
        wrapper.unmount();
    });

    it('use the text they are given', async () => {
        const wrapper = await mountDialog({ confirmText: 'Reset Team', cancelText: 'Keep it' });
        expect(footerButtons()).toEqual(['Keep it', 'Reset Team']);
        wrapper.unmount();
    });
});
