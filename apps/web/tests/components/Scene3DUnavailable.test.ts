import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import Scene3DUnavailable from '@/components/scene3d/Scene3DUnavailable.vue';
import { loadLocale } from '@/i18n';

type Reason = 'no-webgl' | 'load' | 'context-lost';

describe('Scene3DUnavailable', () => {
    it.each<[Reason, string]>([
        ['no-webgl', "This browser can't show the 3D view. Everything else still works."],
        ['load', "The 3D view couldn't load. Everything else still works."],
        ['context-lost', 'The 3D view stopped working. Everything else still works.'],
    ])('explains %s', (reason, text) => {
        expect(mount(Scene3DUnavailable, { props: { reason } }).text()).toBe(text);
    });

    it.each<[Reason, string]>([
        ['no-webgl', 'Este navegador no puede mostrar la vista 3D. Todo lo demás sigue funcionando.'],
        ['load', 'No se pudo cargar la vista 3D. Todo lo demás sigue funcionando.'],
        ['context-lost', 'La vista 3D dejó de funcionar. Todo lo demás sigue funcionando.'],
    ])('explains %s in Spanish', async (reason, text) => {
        await loadLocale('es');
        expect(mount(Scene3DUnavailable, { props: { reason } }).text()).toBe(text);
    });
});
