import { describe, it, expect, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, h, type Component } from 'vue';
import { Dialog, DialogContent, DialogScrollContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { loadLocale } from '@/i18n';

const wrap = (Root: Component, Content: Component, Title: Component, Description: Component) =>
    defineComponent({
        render: () =>
            h(Root, { open: true }, () =>
                h(Content, null, () => [h(Title, null, () => 'Title'), h(Description, null, () => 'Description')]),
            ),
    });

const closeLabel = () => document.body.querySelector('.sr-only')?.textContent;

afterEach(() => {
    document.body.innerHTML = '';
});

describe.each([
    ['DialogContent', wrap(Dialog, DialogContent, DialogTitle, DialogDescription)],
    ['DialogScrollContent', wrap(Dialog, DialogScrollContent, DialogTitle, DialogDescription)],
    ['SheetContent', wrap(Sheet, SheetContent, SheetTitle, SheetDescription)],
])('%s close label', (_name, Wrapper) => {
    it('reads "Close" in English', async () => {
        const wrapper = mount(Wrapper, { attachTo: document.body });
        await flushPromises();
        expect(closeLabel()).toBe('Close');
        wrapper.unmount();
    });

    it('reads "Cerrar" in Spanish', async () => {
        await loadLocale('es');
        const wrapper = mount(Wrapper, { attachTo: document.body });
        await flushPromises();
        expect(closeLabel()).toBe('Cerrar');
        wrapper.unmount();
    });
});
