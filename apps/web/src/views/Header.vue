<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink, useRoute } from 'vue-router';
import { useLogto } from '@logto/vue';
import { DAILY_GAMES, ROUTES } from '@/constants/constants';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ChevronDown, LogOut, Menu, Monitor, Moon, Settings, Sun } from 'lucide-vue-next';
import UserAvatar from '@/components/UserAvatar.vue';
import LanguageMenuItems from '@/components/language/LanguageMenuItems.vue';
import LanguageToggleGroup from '@/components/language/LanguageToggleGroup.vue';
import { useCurrentUser } from '@/composables/useCurrentUser';
import { useThemeControl } from '@/composables/useThemeControl';
import { IS_PREVIEW } from '@/utils/preview';
import type { LanguageCode } from '@/i18n/languages';

const { t, locale } = useI18n();

// The header's width, in rem, at which the full nav fits on one line
// (signed in, with a username at its 10rem truncation); below it the menu
// button takes over. Longer labels need more room, so each language sets its
// own. Whole class strings, so Tailwind finds them.
const NAV_BREAKPOINTS: Record<LanguageCode, { nav: string; menuButton: string }> = {
    en: { nav: '@min-[79rem]:flex', menuButton: '@min-[79rem]:hidden' },
    es: { nav: '@min-[87rem]:flex', menuButton: '@min-[87rem]:hidden' },
    'pt-BR': { nav: '@min-[84rem]:flex', menuButton: '@min-[84rem]:hidden' },
    fr: { nav: '@min-[88rem]:flex', menuButton: '@min-[88rem]:hidden' },
    'zh-CN': { nav: '@min-[79rem]:flex', menuButton: '@min-[79rem]:hidden' },
    ja: { nav: '@min-[80rem]:flex', menuButton: '@min-[80rem]:hidden' },
};
const navBreakpoint = computed(() => NAV_BREAKPOINTS[locale.value as LanguageCode] ?? NAV_BREAKPOINTS.en);
const { isAuthenticated, signOut } = useLogto();
const { currentUser } = useCurrentUser();
const { theme, disabled: themeDisabled, setTheme, options: themeOptions } = useThemeControl();
// A stale stored value is treated as System, as index.html does.
const themeIcon = computed(() => ({ light: Sun, dark: Moon })[theme.value as 'light' | 'dark'] ?? Monitor);

// The username comes from the access token's claims, which resolve a
// moment after isAuthenticated flips.
const displayName = computed(() => currentUser.value?.username ?? t('common.header.account'));

// Login is rendered separately below so it can swap for Logout once
// isAuthenticated flips — the plain route loop has no notion of auth state.
const navRoutes = computed(() => ROUTES.filter((route) => route.path !== '/login'));

// The Daily trigger is a button, not a link, so it can't get RouterLink's
// active class: it's underlined by hand while one of its games is open.
// The matched record's path, so /daily/ and /Cap-Five count too.
const currentRoute = useRoute();
const onDailyGame = computed(() => DAILY_GAMES.some((game) => game.path === currentRoute.matched[0]?.path));

// A full load, not a RouterLink, so the logo still resets the app as it
// always has; BASE_URL keeps a PR preview's logo inside that preview.
const homeHref = import.meta.env.BASE_URL;

function handleSignOut() {
    signOut(window.location.origin);
}
</script>

<template>
    <!-- The nav switches to the menu button on the header's width in rem, not a
         viewport breakpoint: a media query's rem ignores the Text size setting.
         The width depends on the language (NAV_BREAKPOINTS); below it the
         links would wrap onto two lines. -->
    <header class="@container bg-primary text-black shadow-lg sticky top-0 z-50">
        <div class="flex items-center px-4 h-16">
            <div class="shrink-0">
                <a :href="homeHref">
                    <img
                        src="@/assets/TeamBuilderLogo1_Transparent2.png"
                        :alt="t('common.header.logoAlt')"
                        class="h-12"
                    />
                </a>
            </div>

            <!-- Desktop Nav -->
            <nav :class="['desktop-nav hidden flex-1 ml-8', navBreakpoint.nav]">
                <ul>
                    <template v-for="route in navRoutes" :key="route.id">
                        <RouterLink :class="route?.class" :to="route.path">
                            {{ t(route.labelKey) }}
                        </RouterLink>
                    </template>
                    <DropdownMenu>
                        <DropdownMenuTrigger as-child>
                            <button
                                type="button"
                                :class="['daily-trigger', { active: onDailyGame }]"
                                data-testid="daily-trigger"
                            >
                                {{ t('common.nav.daily') }}
                                <ChevronDown class="size-4" />
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" class="min-w-60">
                            <DropdownMenuItem v-for="game in DAILY_GAMES" :key="game.path" as-child>
                                <RouterLink :to="game.path" class="flex flex-col items-start gap-0.5">
                                    <span class="font-semibold">{{ t(game.nameKey) }}</span>
                                    <span class="text-xs text-foreground/60">{{ t(game.blurbKey) }}</span>
                                </RouterLink>
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                    <DropdownMenu v-if="!isAuthenticated">
                        <DropdownMenuTrigger as-child>
                            <button
                                type="button"
                                class="theme-trigger"
                                :aria-label="t('common.header.preferences')"
                                data-testid="theme-trigger"
                            >
                                <component :is="themeIcon" class="size-5" />
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" class="min-w-44">
                            <DropdownMenuLabel>{{ t('common.theme.label') }}</DropdownMenuLabel>
                            <DropdownMenuRadioGroup
                                :model-value="theme"
                                @update:model-value="setTheme"
                            >
                                <DropdownMenuRadioItem
                                    v-for="option in themeOptions"
                                    :key="option.value"
                                    :value="option.value"
                                    :disabled="themeDisabled"
                                >
                                    {{ t(option.labelKey) }}
                                </DropdownMenuRadioItem>
                            </DropdownMenuRadioGroup>
                            <DropdownMenuSeparator />
                            <LanguageMenuItems />
                        </DropdownMenuContent>
                    </DropdownMenu>
                    <RouterLink v-if="!isAuthenticated && !IS_PREVIEW" class="login" to="/login">
                        {{ t('common.nav.login') }}
                    </RouterLink>
                    <DropdownMenu v-else-if="isAuthenticated">
                        <DropdownMenuTrigger as-child>
                            <button
                                type="button"
                                class="login user-menu-trigger"
                                data-testid="user-menu-trigger"
                            >
                                <UserAvatar class="size-6 text-inherit" />
                                <span class="max-w-40 truncate">{{ displayName }}</span>
                                <ChevronDown class="size-4" />
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" class="min-w-52">
                            <DropdownMenuLabel class="flex flex-col gap-0.5">
                                <span class="text-[0.6875rem] font-bold uppercase tracking-[0.06em] text-foreground/50">
                                    {{ t('common.header.signedInAs') }}
                                </span>
                                <span class="truncate">{{ displayName }}</span>
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem as-child>
                                <RouterLink to="/settings">
                                    <Settings class="size-4" />
                                    {{ t('common.nav.settings') }}
                                </RouterLink>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel>{{ t('common.theme.label') }}</DropdownMenuLabel>
                            <DropdownMenuRadioGroup
                                :model-value="theme"
                                @update:model-value="setTheme"
                            >
                                <DropdownMenuRadioItem
                                    v-for="option in themeOptions"
                                    :key="option.value"
                                    :value="option.value"
                                    :disabled="themeDisabled"
                                >
                                    {{ t(option.labelKey) }}
                                </DropdownMenuRadioItem>
                            </DropdownMenuRadioGroup>
                            <DropdownMenuSeparator />
                            <LanguageMenuItems />
                            <DropdownMenuSeparator />
                            <DropdownMenuItem @select="handleSignOut">
                                <LogOut class="size-4" />
                                {{ t('common.nav.logout') }}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </ul>
            </nav>

            <!-- Mobile Menu -->
            <Sheet>
                <SheetTrigger as-child :class="[navBreakpoint.menuButton, 'ml-auto']">
                    <Button variant="ghost" size="icon" :aria-label="t('common.header.menu')" data-testid="mobile-menu-trigger">
                        <Menu class="h-6 w-6" />
                    </Button>
                </SheetTrigger>
                <SheetContent>
                    <nav class="mobile-nav flex flex-col gap-4 mt-8">
                        <!-- SheetClose shuts the sheet on every tap, even on the
                             current page's link, which a route watch would miss.
                             as="a" only stops it adding type="button" to the link. -->
                        <template v-for="route in navRoutes" :key="route.id">
                            <SheetClose as-child as="a">
                                <RouterLink
                                    :class="['text-lg font-semibold', route?.class]"
                                    :to="route.path"
                                >
                                    {{ t(route.labelKey) }}
                                </RouterLink>
                            </SheetClose>
                            <Separator />
                        </template>
                        <span class="text-[0.6875rem] font-bold uppercase tracking-[0.06em] opacity-60">
                            {{ t('common.nav.daily') }}
                        </span>
                        <template v-for="game in DAILY_GAMES" :key="game.path">
                            <SheetClose as-child as="a">
                                <RouterLink class="text-lg font-semibold" :to="game.path">
                                    {{ t(game.nameKey) }}
                                </RouterLink>
                            </SheetClose>
                            <Separator />
                        </template>
                        <SheetClose v-if="!isAuthenticated && !IS_PREVIEW" as-child as="a">
                            <RouterLink class="text-lg font-semibold login" to="/login">
                                {{ t('common.nav.login') }}
                            </RouterLink>
                        </SheetClose>
                        <template v-else-if="isAuthenticated">
                            <div class="flex min-w-0 items-center gap-3">
                                <UserAvatar class="size-10 text-inherit" />
                                <div class="flex min-w-0 flex-col gap-0.5">
                                    <span class="text-[0.6875rem] font-bold uppercase tracking-[0.06em] opacity-60">
                                        {{ t('common.header.signedInAs') }}
                                    </span>
                                    <span class="truncate text-lg font-semibold">{{ displayName }}</span>
                                </div>
                            </div>
                            <SheetClose as-child as="a">
                                <RouterLink class="text-lg font-semibold" to="/settings">
                                    {{ t('common.nav.settings') }}
                                </RouterLink>
                            </SheetClose>
                            <Separator />
                            <button class="text-lg font-semibold login text-left" @click="handleSignOut">
                                {{ t('common.nav.logout') }}
                            </button>
                        </template>
                    </nav>
                    <!-- Outside .mobile-nav so its link/button colour rule
                         doesn't override the toggle's selected state. -->
                    <div class="mt-6 flex flex-col gap-2" data-testid="mobile-theme">
                        <span class="text-[0.6875rem] font-bold uppercase tracking-[0.06em] text-foreground/60">
                            {{ t('common.theme.label') }}
                        </span>
                        <ToggleGroup
                            type="single"
                            variant="outline"
                            size="sm"
                            class="flex-wrap justify-start"
                            :aria-label="t('common.theme.label')"
                            :model-value="theme"
                            :disabled="themeDisabled"
                            @update:model-value="setTheme"
                        >
                            <ToggleGroupItem
                                v-for="option in themeOptions"
                                :key="option.value"
                                :value="option.value"
                            >
                                {{ t(option.labelKey) }}
                            </ToggleGroupItem>
                        </ToggleGroup>
                    </div>
                    <div class="mt-6 flex flex-col gap-2" data-testid="mobile-language">
                        <span class="text-[0.6875rem] font-bold uppercase tracking-[0.06em] text-foreground/60">
                            {{ t('common.language.label') }}
                        </span>
                        <LanguageToggleGroup />
                    </div>
                </SheetContent>
            </Sheet>
        </div>
    </header>
</template>

<style scoped>
/* These used to target every <nav>, including the one in the mobile Sheet,
   which drew its links in the header's dark text on the Sheet's dark
   background and squeezed it to 100vw - 18rem. */
.desktop-nav {
    width: calc(100vw - 18rem);
}

.desktop-nav a.router-link-exact-active {
    border-bottom: 0.2rem solid hsl(var(--primary-foreground));
}

.desktop-nav .daily-trigger {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
}

.desktop-nav .daily-trigger.active {
    border-bottom: 0.2rem solid hsl(var(--primary-foreground));
}

.desktop-nav a.router-link-exact-active:hover {
    background-color: transparent;
}

/* flex: 1 so the list spans the nav; without it the list is only as wide as
   its links and .login's margin-left: auto has no free space to push into. */
ul {
    display: flex;
    flex: 1;
    flex-direction: row;
    gap: 2rem;
}

.desktop-nav a,
.desktop-nav button {
    font-weight: 600;
    text-decoration: none;
    font-size: 1.15rem;
    color: hsl(var(--primary-foreground));
    padding: 0.5rem 0;
    background: none;
    border: none;
    cursor: pointer;
}

.desktop-nav a:hover,
.desktop-nav button:hover {
    opacity: 0.8;
}

.mobile-nav a,
.mobile-nav button {
    color: hsl(var(--foreground));
}

.mobile-nav a.router-link-exact-active {
    color: hsl(var(--primary-strong));
}

.user-menu-trigger {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
}

.desktop-nav .login {
    margin-left: auto;
    margin-right: 1rem;
}

/* Signed out, the theme button takes the free space so it and Login sit
   together at the right. */
.desktop-nav .theme-trigger {
    display: inline-flex;
    align-items: center;
    margin-left: auto;
    margin-right: -1rem;
}

.desktop-nav .theme-trigger + .login {
    margin-left: 0;
}
</style>
