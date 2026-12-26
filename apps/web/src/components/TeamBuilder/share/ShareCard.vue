<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { averageRating, ratingTier } from '@/constants/ratings';
import CourtFloor from '@/components/court/CourtFloor.vue';
import type { CourtDesign } from '@/models/api';

export interface ShareCardPlayer {
    fullName: string;
    position?: string;
    rating?: number;
}

export interface ShareCardProps {
    title: string;
    city: string;
    country: string;
    logoUrl: string;
    jerseyUrl: string;
    username: string;
    starters: ShareCardPlayer[];
    // From the team's resolved arena, only when it has a court
    // (toShareCardProps).
    court?: CourtDesign;
    courtLogoUrl?: string;
    courtDrawingUrl?: string;
    arenaName?: string;
    // The 3D team photo (a data URL): drawn behind everything in place of the
    // flat court, with the starters as a strip of names so the figures show.
    background?: string;
}

const props = defineProps<ShareCardProps>();
const { t } = useI18n();

const SITE = 'nba.yusufaf.dev';

// html-to-image re-fetches every <img>; a cross-origin image without CORS
// headers taints the canvas and the whole export fails. Images that error
// are replaced rather than left broken.
const logoFailed = ref(false);
const jerseyFailed = ref(false);

const monogram = computed(() => (props.title.trim()[0] || '?').toUpperCase());
const average = computed(() => averageRating(props.starters.map((p) => p.rating)));
const tier = computed(() => (average.value === null ? 'average' : ratingTier(average.value)));
const location = computed(() => [props.city, props.country].filter(Boolean).join(', '));
const detail = (player: ShareCardPlayer) =>
    [player.position || '—', player.rating].filter((part) => part != null).join(' · ');
</script>

<template>
    <div
        class="share-card dark relative flex flex-col overflow-hidden bg-background p-12 text-foreground"
        :class="{ 'justify-between': !background }"
        style="width: 1200px; height: 630px; font-size: 16px"><!-- style-guard-allow: px-unit -->
        <!-- .dark: the card is a published image other people see, so it
             keeps one brand look whatever theme its author happens to use. -->
        <!-- This card is exported as a fixed 1200x630 PNG via html-to-image,
             not laid out for a variable viewport - a user font-size
             preference other than the browser default would scale
             75rem/39.375rem away from 1200x630 and crop the export, so it
             is pinned in px instead. The Tailwind classes inside are rem
             too; the scoped style below pins the theme values they read. -->
        <!-- The flat court fills the card behind everything. It is SVG, so
             html-to-image rasterises it with the rest of the card; its centre
             logo is an SVG <image> that html-to-image fetches with CORS and
             inlines, as is the drawing over it; renderShareCard drops either
             if it fails. Cropped from
             the top, so the sideline text along the bottom stays whole. -->
        <template v-if="background">
            <img data-testid="share-photo" :src="background" alt="" class="absolute inset-0 h-full w-full object-cover" />
            <div class="share-scrim-photo absolute inset-0" />
        </template>
        <template v-else-if="court">
            <div class="absolute inset-0" data-testid="share-court">
                <CourtFloor
                    :court="court"
                    :logo-url="courtLogoUrl"
                    :drawing-url="courtDrawingUrl"
                    preserve-aspect-ratio="xMidYMax slice"
                    decorative
                />
            </div>
            <div class="share-scrim absolute inset-0" data-testid="share-scrim" />
        </template>

        <header class="relative flex items-center gap-8">
            <img
                v-if="logoUrl && !logoFailed"
                :src="logoUrl"
                crossorigin="anonymous"
                alt=""
                class="h-32 w-32 object-contain"
                @error="logoFailed = true"
            />
            <div
                v-else
                class="flex h-32 w-32 items-center justify-center rounded-full bg-primary text-6xl font-bold text-primary-foreground"
            >
                {{ monogram }}
            </div>
            <div class="min-w-0 flex-1">
                <h1 class="truncate text-6xl font-bold leading-tight">{{ title || t('teamBuilder.card.untitled') }}</h1>
                <p v-if="location" class="mt-2 text-3xl text-muted-foreground">{{ location }}</p>
                <p v-if="court && arenaName" class="mt-1 truncate text-xl text-muted-foreground">{{ t('teamBuilder.card.homeCourt', { arena: arenaName }) }}</p>
            </div>
            <img
                v-if="jerseyUrl && !jerseyFailed"
                :src="jerseyUrl"
                crossorigin="anonymous"
                alt=""
                class="h-40 w-40 object-contain"
                @error="jerseyFailed = true"
            />
        </header>

        <ul v-if="background" class="relative mt-auto grid grid-cols-5 gap-4" data-testid="share-strip">
            <li v-for="(player, i) in starters.slice(0, 5)" :key="i" class="min-w-0 rounded-lg bg-background/75 px-4 py-2">
                <span class="block truncate text-xl font-semibold">{{ player.fullName }}</span>
                <span class="block text-sm text-muted-foreground">{{ detail(player) }}</span>
            </li>
        </ul>
        <ul v-else class="relative grid grid-cols-5 gap-4">
            <li
                v-for="(player, i) in starters.slice(0, 5)"
                :key="i"
                class="flex flex-col justify-between rounded-lg border border-border bg-card p-4"
            >
                <span class="text-sm uppercase tracking-wide text-muted-foreground">{{ player.position || '—' }}</span>
                <span class="mt-2 line-clamp-2 text-2xl font-semibold leading-snug">{{ player.fullName }}</span>
                <span v-if="player.rating !== undefined" class="mt-3 text-3xl font-bold" :data-tier="ratingTier(player.rating)">
                    {{ player.rating }}
                </span>
            </li>
        </ul>

        <footer class="relative flex items-end justify-between" :class="{ 'mt-6': background }">
            <div>
                <span class="text-xl text-muted-foreground">{{ t('teamBuilder.card.startingFive') }}</span>
                <div v-if="average !== null" class="mt-1 text-5xl font-bold" :data-tier="tier">{{ average }}</div>
            </div>
            <div class="text-right">
                <div class="text-2xl">{{ t('teamBuilder.card.byline', { username }) }}</div>
                <div class="text-xl text-muted-foreground">{{ SITE }}</div>
            </div>
        </footer>
    </div>
</template>

<style scoped>
/* p-12, h-32, text-6xl and the rest resolve through these theme variables,
   which are rem: they'd follow the Text size setting and push the content
   out of the fixed 1200x630 frame. The same sizes, in px, for this card only. */
.share-card {
    --spacing: 4px; /* style-guard-allow: px-unit */
    --radius: 8px; /* style-guard-allow: px-unit */
    --text-sm: 14px; /* style-guard-allow: px-unit */
    --text-xl: 20px; /* style-guard-allow: px-unit */
    --text-2xl: 24px; /* style-guard-allow: px-unit */
    --text-3xl: 30px; /* style-guard-allow: px-unit */
    --text-5xl: 48px; /* style-guard-allow: px-unit */
    --text-6xl: 60px; /* style-guard-allow: px-unit */
}

/* Darkens the court so the header and footer read as they do on the plain
   card; the player cards are opaque either way. --background is the dark
   theme's, because the card carries .dark. */
.share-scrim {
    background: linear-gradient(
        to bottom,
        hsl(var(--background) / 0.85),
        hsl(var(--background) / 0.55) 35%,
        hsl(var(--background) / 0.55) 65%,
        hsl(var(--background) / 0.85)
    );
}

/* The photo stays clear through the middle, where the team stands. */
.share-scrim-photo {
    background: linear-gradient(
        to bottom,
        hsl(var(--background) / 0.85),
        hsl(var(--background) / 0) 30%,
        hsl(var(--background) / 0) 70%,
        hsl(var(--background) / 0.85)
    );
}

/* Rating colours follow the builder's tiers; tokens come from main.css. */
[data-tier='elite'] { color: hsl(var(--primary)); }
[data-tier='great'] { color: hsl(var(--foreground)); }
[data-tier='good'],
[data-tier='average'] { color: hsl(var(--muted-foreground)); }
</style>
