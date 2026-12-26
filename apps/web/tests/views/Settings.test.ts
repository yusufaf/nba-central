import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';

vi.mock('@/network/api', () => ({
    settingsApi: { get: vi.fn(), update: vi.fn(), initialize: vi.fn() },
    profileApi: { getStats: vi.fn(), uploadAvatar: vi.fn() },
}));
// jsdom can't decode or draw images; validation stays real.
vi.mock('@/utils/avatarImage', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/utils/avatarImage')>()),
    resizeAvatar: vi.fn(async () => new Blob(['resized'])),
    blobToBase64: vi.fn(async () => 'cmVzaXplZA=='),
}));
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn() } }));
const signOut = vi.fn();
vi.mock('@logto/vue', () => ({ useLogto: () => ({ signOut }) }));
vi.mock('@/composables/useCurrentUser', async () => {
    const { ref } = await import('vue');
    return {
        useCurrentUser: () => ({
            currentUser: ref({
                id: 'u1',
                username: 'hooper',
                memberSince: new Date(2024, 2, 5),
            }),
        }),
    };
});

// jsdom has no ResizeObserver, which reka-ui's Slider (Text size) uses to
// measure its thumb.
class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

import Settings from '@/views/Settings.vue';
import { Slider } from '@/components/ui/slider';
import { useDisplayPreferences } from '@/composables/useDisplayPreferences';
import { profileApi, settingsApi } from '@/network/api';
import { settingsSync } from '@/composables/useSettingsSync';
import { i18n, LANGUAGE_STORAGE_KEY, loadLocale } from '@/i18n';

const makeRouter = () =>
    createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/settings', component: Settings }],
    });

const mountAt = async (url: string) => {
    const router = makeRouter();
    await router.push(url);
    const wrapper = mount(Settings, {
        attachTo: document.body,
        global: {
            plugins: [router],
            stubs: { PageShell: { template: '<div><slot /></div>' } },
        },
    });
    await flushPromises();
    return { wrapper, router };
};

enableAutoUnmount(afterEach);

const STATS = { teams: 4, publishedTeams: 1, customCoaches: 2, customGMs: 3, customPlayers: 0 };

beforeEach(async () => {
    settingsSync.stop();
    localStorage.clear();
    vi.clearAllMocks();
    vi.mocked(profileApi.getStats).mockResolvedValue({ success: true, data: STATS });
    vi.mocked(settingsApi.get).mockResolvedValue({
        success: true,
        data: { settings: { 'scores.hideScores': true }, updatedAt: '2026-09-01T00:00:00.000Z' },
    });
    await settingsSync.start('u1');
});

describe('Settings', () => {
    it('puts the default tab in the URL', async () => {
        const { router } = await mountAt('/settings');
        expect(router.currentRoute.value.query.tab).toBe('preferences');
    });

    it('replaces an unknown tab with the default', async () => {
        const { router } = await mountAt('/settings?tab=nope');
        expect(router.currentRoute.value.query.tab).toBe('preferences');
    });

    it('opens the tab named in the URL', async () => {
        const { wrapper } = await mountAt('/settings?tab=account');
        expect(wrapper.text()).toContain('hooper');
        expect(wrapper.text()).not.toContain('Season format');
    });

    it('shows the server values and saves a toggle as it changes', async () => {
        let resolveSave!: (value: unknown) => void;
        vi.mocked(settingsApi.update).mockReturnValue(
            new Promise((resolve) => {
                resolveSave = resolve;
            }) as never,
        );
        const { wrapper } = await mountAt('/settings?tab=preferences');

        const hideScores = wrapper.find<HTMLInputElement>('#setting-hide-scores');
        expect(hideScores.element.checked).toBe(true);

        await hideScores.setValue(false);
        await flushPromises();

        expect(settingsApi.update).toHaveBeenCalledWith({ 'scores.hideScores': false });
        expect(wrapper.findAll('[data-testid="setting-saving"]')).toHaveLength(1);
        expect(hideScores.element.disabled).toBe(true);

        resolveSave({ success: true, data: { settings: {}, updatedAt: 'x' } });
        await flushPromises();

        expect(wrapper.findAll('[data-testid="setting-saving"]')).toHaveLength(0);
        expect(hideScores.element.disabled).toBe(false);
    });

    it('saves a choice from a toggle group and ignores a deselect', async () => {
        vi.mocked(settingsApi.update).mockResolvedValue({
            success: true,
            data: { settings: {}, updatedAt: 'x' },
        });
        const { wrapper } = await mountAt('/settings');

        const conference = wrapper.find('[aria-label="Conference filter"]');
        const west = conference.findAll('button').find((b) => b.text() === 'West')!;
        await west.trigger('click');
        await flushPromises();

        expect(settingsApi.update).toHaveBeenCalledWith({ 'scores.conferenceFilter': 'WEST' });
        expect(west.attributes('data-state')).toBe('on');

        await west.trigger('click');
        await flushPromises();

        expect(settingsApi.update).toHaveBeenCalledTimes(1);
        expect(west.attributes('data-state')).toBe('on');
    });

    it('saves each team builder preference under its own key', async () => {
        vi.mocked(settingsApi.update).mockResolvedValue({
            success: true,
            data: { settings: {}, updatedAt: 'x' },
        });
        const { wrapper } = await mountAt('/settings');

        const confirm = wrapper.find<HTMLInputElement>('#setting-confirm-destructive');
        expect(confirm.element.checked).toBe(true);
        await confirm.setValue(false);
        await flushPromises();
        expect(settingsApi.update).toHaveBeenLastCalledWith({
            'teamBuilder.confirmDestructive': false,
        });

        const duration = wrapper.find('[aria-label="Undo toast duration"]');
        const eight = duration.findAll('button').find((b) => b.text() === '8s')!;
        expect(eight.attributes('data-state')).toBe('on');
        await duration.findAll('button').find((b) => b.text() === '15s')!.trigger('click');
        await flushPromises();
        expect(settingsApi.update).toHaveBeenLastCalledWith({
            'teamBuilder.undoToastSeconds': '15',
        });

        await wrapper.find<HTMLInputElement>('#setting-flip-new-cards').setValue(true);
        await flushPromises();
        expect(settingsApi.update).toHaveBeenLastCalledWith({ 'teamBuilder.flipNewCards': true });

        const drawer = wrapper.find('[aria-label="Drawer side"]');
        await drawer.findAll('button').find((b) => b.text() === 'Left')!.trigger('click');
        await flushPromises();
        expect(settingsApi.update).toHaveBeenLastCalledWith({ 'teamBuilder.drawerSide': 'left' });
    });

    it('saves each display preference under its own key', async () => {
        vi.mocked(settingsApi.update).mockResolvedValue({
            success: true,
            data: { settings: {}, updatedAt: 'x' },
        });
        const { wrapper } = await mountAt('/settings');

        const choices: [string, string, string, string][] = [
            ['Theme', 'System', 'Light', 'display.theme'],
            ['Date format', 'Automatic', 'DD/MM/YYYY', 'display.dateFormat'],
            ['Time format', 'Automatic', '24-hour', 'display.timeFormat'],
            ['Reduced motion', 'System', 'Reduce', 'display.reducedMotion'],
        ];
        const values: Record<string, string> = {
            Light: 'light',
            'DD/MM/YYYY': 'DD/MM/YYYY',
            '24-hour': '24h',
            Reduce: 'reduce',
        };
        for (const [group, selected, next, key] of choices) {
            const buttons = wrapper.find(`[aria-label="${group}"]`).findAll('button');
            expect(buttons.find((b) => b.text() === selected)!.attributes('data-state')).toBe('on');
            await buttons.find((b) => b.text() === next)!.trigger('click');
            await flushPromises();
            expect(settingsApi.update).toHaveBeenLastCalledWith({ [key]: values[next] });
        }

        expect(wrapper.text()).toMatch(/Today: \w+day, \d{2}\/\d{2}\/\d{4}/);
    });

    it('says which theme System is following on this device', async () => {
        const original = window.matchMedia;
        window.matchMedia = vi.fn((media: string) =>
            Object.assign(new EventTarget(), {
                media,
                matches: media === '(prefers-color-scheme: dark)',
            }),
        ) as unknown as typeof window.matchMedia;
        try {
            const { wrapper } = await mountAt('/settings');
            const row = wrapper.find('[aria-label="Theme"]').element.closest('.setting-row');
            expect(row?.textContent).toContain('System follows this device, which is set to dark.');
        } finally {
            window.matchMedia = original;
        }
    });

    // The page isn't rescaled mid-drag: that would move the slider out from
    // under the pointer. A sample line previews the step instead.
    it('previews a dragged text size on the sample, then saves and applies it on release', async () => {
        vi.mocked(settingsApi.update).mockResolvedValue({
            success: true,
            data: { settings: {}, updatedAt: 'x' },
        });
        const { wrapper } = await mountAt('/settings');
        const slider = wrapper.findComponent(Slider);
        const sample = () => wrapper.find('[data-testid="text-size-sample"]');
        expect(sample().attributes('style')).toBe('--sample-scale: 1;');

        slider.vm.$emit('update:modelValue', [112.5]);
        slider.vm.$emit('update:modelValue', [125]);
        await flushPromises();
        expect(settingsApi.update).not.toHaveBeenCalled();
        expect(sample().attributes('style')).toBe('--sample-scale: 1.25;');
        expect(wrapper.text()).toContain('125%');
        expect(useDisplayPreferences().preferences.value.fontScale).toBe('100');

        slider.vm.$emit('valueCommit', [125]);
        await flushPromises();
        expect(settingsApi.update).toHaveBeenCalledTimes(1);
        expect(settingsApi.update).toHaveBeenLastCalledWith({ 'display.fontScale': '125' });
        expect(useDisplayPreferences().preferences.value.fontScale).toBe('125');
        expect(sample().attributes('style')).toBe('--sample-scale: 1;');
    });

    // reka's Slider only commits a value that changed during the drag.
    it('a drag that ends on the saved size leaves no preview behind', async () => {
        const { wrapper } = await mountAt('/settings');
        const slider = wrapper.findComponent(Slider);

        slider.vm.$emit('update:modelValue', [125]);
        slider.vm.$emit('update:modelValue', [100]);
        await flushPromises();
        useDisplayPreferences().preferences.value.fontScale = '112.5';
        await flushPromises();

        expect(wrapper.text()).toContain('112.5%');
        expect(settingsApi.update).toHaveBeenCalledTimes(1);
    });

    it('saves the text size once per change, not once per step dragged over', async () => {
        vi.mocked(settingsApi.update).mockResolvedValue({
            success: true,
            data: { settings: {}, updatedAt: 'x' },
        });
        const { wrapper } = await mountAt('/settings');

        const thumb = wrapper.find('[aria-label="Text size"] [role="slider"]');
        expect(thumb.attributes('aria-valuenow')).toBe('100');
        await thumb.trigger('keydown', { key: 'ArrowRight' });
        await flushPromises();

        expect(settingsApi.update).toHaveBeenCalledTimes(1);
        expect(settingsApi.update).toHaveBeenLastCalledWith({ 'display.fontScale': '112.5' });
        expect(wrapper.text()).toContain('112.5%');
    });

    it('offers the language as a setting for this device only', async () => {
        const { wrapper } = await mountAt('/settings');
        const spanish = wrapper.find<HTMLElement>('[aria-label="Language"] button[lang="es"]');
        expect(spanish.text()).not.toContain('Beta');
        expect(wrapper.find('[aria-label="Language"] button[lang="ja"]').text()).toContain('Beta');
        expect(wrapper.text()).toContain('Saved on this device only, not to your account.');

        spanish.element.click();
        await vi.waitFor(() => expect(i18n.global.locale.value).toBe('es'));

        expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('es');
        expect(settingsApi.update).not.toHaveBeenCalled();
    });

    it('offers a retry when the settings could not be loaded', async () => {
        settingsSync.stop();
        vi.mocked(settingsApi.get).mockClear();
        vi.mocked(settingsApi.get).mockRejectedValueOnce(new Error('down'));
        await settingsSync.start('u1');

        const { wrapper } = await mountAt('/settings');
        expect(wrapper.text()).toContain("Couldn't load your settings.");

        const retry = wrapper.findAll('button').find((b) => b.text().includes('Try again'));
        await retry!.trigger('click');
        await flushPromises();

        expect(settingsApi.get).toHaveBeenCalledTimes(2);
        expect(wrapper.find('#setting-hide-scores').exists()).toBe(true);
    });

    it('follows a language switch', async () => {
        const { wrapper } = await mountAt('/settings');
        await loadLocale('es');
        await flushPromises();

        expect(wrapper.find('h1').text()).toBe('Configuración');
        expect(wrapper.text()).toContain('Formato de temporada');
        expect(wrapper.text()).not.toContain('Season format');
        expect(wrapper.text()).toContain('Hoy: ');
    });
});

describe('Settings in Spanish', () => {
    beforeEach(() => loadLocale('es'));

    const groupButtons = (wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper'], label: string) =>
        wrapper
            .find(`[aria-label="${label}"]`)
            .findAll('button')
            .map((b) => b.text());

    it('reads the preferences in Spanish', async () => {
        const { wrapper } = await mountAt('/settings');

        expect(wrapper.find('h1').text()).toBe('Configuración');
        expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual([
            'Preferencias',
            'Cuenta',
        ]);
        for (const text of [
            'Se guardan en tu cuenta a medida que las cambias',
            'Estadísticas de jugadores',
            'Formato de temporada',
            'Ocultar partidos terminados',
            'Confirmar antes de vaciar',
            'Pantalla',
            '"LAL @ BOS" en lugar de',
        ]) {
            expect(wrapper.text()).toContain(text);
        }
        expect(groupButtons(wrapper, 'Valores')).toEqual(['Por partido', 'Totales']);
        expect(groupButtons(wrapper, 'Filtro de conferencia')).toEqual(['Todos', 'Este', 'Oeste', 'E vs O']);
        expect(groupButtons(wrapper, 'Diseño')).toEqual(['Predeterminada', 'Lista']);
        expect(groupButtons(wrapper, 'Duración del aviso para deshacer')).toEqual([
            '5 s',
            '8 s',
            '15 s',
            '30 s',
        ]);
        expect(groupButtons(wrapper, 'Lado del panel')).toEqual(['Izquierda', 'Derecha']);
        expect(groupButtons(wrapper, 'Tema')).toEqual(['Sistema', 'Claro', 'Oscuro']);
        expect(groupButtons(wrapper, 'Formato de fecha')).toEqual([
            'Automático',
            'AAAA-MM-DD',
            'DD/MM/AAAA',
            'MM/DD/AAAA',
        ]);
        expect(groupButtons(wrapper, 'Formato de hora')).toEqual(['Automático', '12 horas', '24 horas']);
        expect(groupButtons(wrapper, 'Reducir movimiento')).toEqual(['Sistema', 'Reducir', 'Permitir']);
        expect(wrapper.find('[aria-label="Tamaño del texto"] [role="slider"]').exists()).toBe(true);
        expect(wrapper.text()).toMatch(/Hoy: /);
        expect(wrapper.text()).toMatch(/Ahora: /);
        expect(wrapper.find('[data-testid="text-size-sample"]').text()).toMatch(/^Hawks en Magic, /);
    });

    it('says which theme and motion System follows, in Spanish', async () => {
        const original = window.matchMedia;
        window.matchMedia = vi.fn((media: string) =>
            Object.assign(new EventTarget(), {
                media,
                matches: media === '(prefers-color-scheme: dark)',
            }),
        ) as unknown as typeof window.matchMedia;
        try {
            const { wrapper } = await mountAt('/settings');
            const row = (label: string) =>
                wrapper.find(`[aria-label="${label}"]`).element.closest('.setting-row')?.textContent;
            expect(row('Tema')).toContain(
                'La opción Sistema sigue a este dispositivo, que está en modo oscuro.',
            );
            expect(row('Reducir movimiento')).toContain('que permite el movimiento.');
        } finally {
            window.matchMedia = original;
        }
    });

    it('marks a field that is saving in Spanish', async () => {
        vi.mocked(settingsApi.update).mockReturnValue(new Promise(() => {}) as never);
        const { wrapper } = await mountAt('/settings');

        await wrapper.find<HTMLInputElement>('#setting-hide-scores').setValue(false);
        await flushPromises();

        expect(wrapper.find('[data-testid="setting-saving"]').attributes('aria-label')).toBe('Guardando');
    });

    it('offers a retry in Spanish when the settings could not be loaded', async () => {
        settingsSync.stop();
        vi.mocked(settingsApi.get).mockRejectedValueOnce(new Error('down'));
        await settingsSync.start('u1');

        const { wrapper } = await mountAt('/settings');

        expect(wrapper.text()).toContain('No se pudo cargar tu configuración.');
        expect(wrapper.findAll('button').some((b) => b.text().includes('Intentar de nuevo'))).toBe(true);
    });
});

describe('Settings profile card', () => {
    const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
    const openPicker = async (wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']) => {
        await wrapper.find('[data-testid="change-avatar"]').trigger('click');
        await flushPromises();
        return dialog()!;
    };
    const chooseFile = async (file: File) => {
        const input = document.querySelector<HTMLInputElement>('[data-testid="avatar-file-input"]')!;
        Object.defineProperty(input, 'files', { value: [file], configurable: true });
        input.dispatchEvent(new Event('change'));
        await flushPromises();
    };
    const fileOf = (type: string, bytes: number) => {
        const file = new File(['x'], 'me', { type });
        Object.defineProperty(file, 'size', { value: bytes });
        return file;
    };
    const uploadError = () =>
        dialog()!.querySelector('[data-testid="avatar-upload-error"]')?.textContent?.trim();
    const saved = () =>
        vi.mocked(settingsApi.update).mockResolvedValue({
            success: true,
            data: { settings: {}, updatedAt: 'x' },
        });

    it('shows the username, member-since date and the counts from the server', async () => {
        const { wrapper } = await mountAt('/settings');
        const card = wrapper.find('[data-testid="profile-card"]');
        const medium = new Date(2024, 2, 5).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        });

        expect(card.text()).toContain('hooper');
        expect(card.text()).toContain(`Member since ${medium}`);
        expect(profileApi.getStats).toHaveBeenCalledTimes(1);
        const count = (key: string) => card.find(`[data-testid="stat-${key}"] dd`).text();
        expect(count('teams')).toBe('4');
        expect(count('publishedTeams')).toBe('1');
        expect(count('customCoaches')).toBe('2');
        expect(count('customGMs')).toBe('3');
        expect(count('customPlayers')).toBe('0');
    });

    it('formats member-since with the date format setting', async () => {
        vi.mocked(settingsApi.get).mockResolvedValue({
            success: true,
            data: {
                settings: { 'display.dateFormat': 'DD/MM/YYYY' },
                updatedAt: 'x',
                avatarUrl: null,
            },
        });
        settingsSync.stop();
        await settingsSync.start('u1');

        const { wrapper } = await mountAt('/settings');

        expect(wrapper.find('[data-testid="profile-card"]').text()).toContain(
            'Member since 05/03/2024',
        );
    });

    it('offers to reload the counts when they fail', async () => {
        vi.mocked(profileApi.getStats).mockRejectedValueOnce(new Error('down'));
        const { wrapper } = await mountAt('/settings');
        expect(wrapper.text()).toContain("Couldn't load your counts.");

        await wrapper
            .findAll('button')
            .find((b) => b.text().includes('Reload counts'))!
            .trigger('click');
        await flushPromises();

        expect(profileApi.getStats).toHaveBeenCalledTimes(2);
        expect(wrapper.find('[data-testid="stat-teams"] dd').text()).toBe('4');
    });

    it("can't change the avatar until the settings have loaded", async () => {
        settingsSync.stop();
        vi.mocked(settingsApi.get).mockRejectedValueOnce(new Error('down'));
        await settingsSync.start('u1');

        const { wrapper } = await mountAt('/settings');

        expect(wrapper.find('[data-testid="change-avatar"]').attributes('disabled')).toBeDefined();
    });

    it('saves a generated avatar as soon as it is picked', async () => {
        saved();
        const { wrapper } = await mountAt('/settings');
        const picker = await openPicker(wrapper);
        const option = (testId: string) =>
            picker.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);

        expect(picker.querySelector<HTMLButtonElement>('[aria-label="No avatar"]')!.dataset.state).toBe(
            'on',
        );

        option('avatar-option-generated-3')!.click();
        await flushPromises();

        expect(settingsApi.update).toHaveBeenCalledWith({ 'profile.avatar': 'generated-3' });
        expect(option('avatar-option-generated-3')!.dataset.state).toBe('on');
        // Nothing uploaded yet, so there's no upload to pick.
        expect(option('avatar-option-upload')).toBeNull();
    });

    it('uploads an image, then selects and shows it', async () => {
        saved();
        vi.mocked(profileApi.uploadAvatar).mockResolvedValue({
            success: true,
            data: { avatarUrl: 'https://cdn.example/avatars/u1/1.webp' },
        });
        const { wrapper } = await mountAt('/settings');
        await openPicker(wrapper);

        await chooseFile(fileOf('image/jpeg', 3 * 1024 * 1024));

        expect(profileApi.uploadAvatar).toHaveBeenCalledWith('cmVzaXplZA==');
        expect(settingsApi.update).toHaveBeenCalledWith({ 'profile.avatar': 'upload' });
        const upload = dialog()!.querySelector<HTMLButtonElement>(
            '[data-testid="avatar-option-upload"]',
        )!;
        expect(upload.dataset.state).toBe('on');
        expect(upload.querySelector('img')!.getAttribute('src')).toBe(
            'https://cdn.example/avatars/u1/1.webp',
        );
        expect(uploadError()).toBeUndefined();
    });

    it('rejects a file of the wrong type with a message, without uploading', async () => {
        const { wrapper } = await mountAt('/settings');
        await openPicker(wrapper);

        await chooseFile(fileOf('image/gif', 1000));

        expect(uploadError()).toBe('Choose a PNG, JPEG or WebP image.');
        expect(profileApi.uploadAvatar).not.toHaveBeenCalled();
        expect(settingsApi.update).not.toHaveBeenCalled();
    });

    it('rejects a file over 10 MB with a message, without uploading', async () => {
        const { wrapper } = await mountAt('/settings');
        await openPicker(wrapper);

        await chooseFile(fileOf('image/png', 10 * 1024 * 1024 + 1));

        expect(uploadError()).toBe('Choose an image under 10 MB.');
        expect(profileApi.uploadAvatar).not.toHaveBeenCalled();
    });

    it("shows the server's reason when it refuses an upload", async () => {
        vi.mocked(profileApi.uploadAvatar).mockRejectedValue({
            response: { status: 400, data: { success: false, error: 'Avatar must be under 1 MB' } },
        });
        const { wrapper } = await mountAt('/settings');
        await openPicker(wrapper);

        await chooseFile(fileOf('image/png', 2000));

        expect(uploadError()).toBe('Avatar must be under 1 MB');
        expect(settingsApi.update).not.toHaveBeenCalled();
    });

    describe('in Spanish', () => {
        beforeEach(() => loadLocale('es'));

        it('shows the profile card in Spanish', async () => {
            vi.mocked(profileApi.getStats).mockRejectedValueOnce(new Error('down'));
            const failed = await mountAt('/settings');
            expect(failed.wrapper.text()).toContain('No se pudieron cargar tus totales.');
            expect(
                failed.wrapper.findAll('button').some((b) => b.text().includes('Volver a cargar')),
            ).toBe(true);
            failed.wrapper.unmount();

            const { wrapper } = await mountAt('/settings');
            const card = wrapper.find('[data-testid="profile-card"]');
            expect(card.text()).toContain('Miembro desde el ');
            expect(card.findAll('dt').map((dt) => dt.text())).toEqual([
                'Equipos guardados',
                'Publicados',
                'DT propios',
                'GM propios',
                'Jugadores propios',
            ]);
            expect(card.find('[data-testid="change-avatar"]').attributes('aria-label')).toBe(
                'Cambiar avatar',
            );
        });

        it('opens the avatar picker in Spanish', async () => {
            const { wrapper } = await mountAt('/settings');
            const picker = await openPicker(wrapper);

            expect(picker.textContent).toContain('Elige tu avatar');
            expect(picker.textContent).toContain('Se muestra en Configuración y en el menú.');
            expect(picker.textContent).toContain('PNG, JPEG o WebP, de hasta 10 MB.');
            expect(picker.querySelector('[aria-label="Sin avatar"]')).not.toBeNull();
            expect(picker.querySelector('[aria-label="Avatar generado 1"]')).not.toBeNull();
            expect(
                [...picker.querySelectorAll('button')].some((b) =>
                    b.textContent?.includes('Subir una imagen'),
                ),
            ).toBe(true);

            await chooseFile(fileOf('image/gif', 1000));
            expect(uploadError()).toBe('Elige una imagen PNG, JPEG o WebP.');
        });
    });
});
