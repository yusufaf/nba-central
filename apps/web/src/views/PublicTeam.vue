<script lang="ts">
// Module-scoped sequence number `load` (below) uses to detect a stale
// response: an in-flight request for an earlier teamUUID must not overwrite
// state after a later one has already resolved and rendered.
let requestSeq = 0;
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMediaQuery } from '@vueuse/core';
import { toast } from 'vue-sonner';
import { Box, Download, Link2, Share2, Sparkles } from 'lucide-vue-next';
import PageShell from '@/layouts/PageShell.vue';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { teamApi } from '@/network/api';
import type { PublicTeam } from '@/models/api';
import { averageRating, ratingTier } from '@/constants/ratings';
import { shareUrlFor } from '@/utils/shareUrl';
import { downloadUrlAsFile, slugFilename } from '@/utils/downloadFile';
import { track } from '@/lib/analytics';
import { useDateFormat } from '@/composables/useDateFormat';
import { useAreaMessages } from '@/i18n';
import publicTeamEn from '@/i18n/locales/en/publicTeam.json';
import scene3dEn from '@/i18n/locales/en/scene3d.json';
import { arenaDetails, backfillArena } from '@/utils/arenaDetails';
import { centreLogoUrl } from '@/utils/court';
import { resolveSavedLogoUrl } from '@/utils/savedLogoUrl';
import CourtFloor from '@/components/court/CourtFloor.vue';
import CourtStage from '@/components/court/CourtStage.vue';
import { Scene3DUnavailable, TeamScene3DAsync } from '@/components/scene3d';
import { isWebGLAvailable } from '@/utils/webgl';
import { sceneLabel, scenePeople } from '@/components/scene3d/people';
import { parseUniform } from '@/utils/jerseyColours';

const props = defineProps<{ teamUUID: string }>();
const { t } = useAreaMessages(publicTeamEn);
// label3d calls sceneLabel here, before any 3D component has merged its area.
useAreaMessages(scene3dEn);
const router = useRouter();
const route = useRoute();

const team = ref<PublicTeam | null>(null);
const loading = ref(true);
const notFound = ref(false);

const STARTER_SLOTS = [1, 2, 3, 4, 5];

const bySlot = computed(() => new Map((team.value?.roster ?? []).map((e) => [e.slot, e])));
const starters = computed(() =>
    STARTER_SLOTS.flatMap((s) => {
        const entry = bySlot.value.get(s);
        return entry ? [{ slot: s, player: entry.player, number: entry.number }] : [];
    }),
);
const bench = computed(() => (team.value?.roster ?? []).filter((e) => e.slot > 5).sort((a, b) => a.slot - b.slot));
const ratingOf = (player: { rating?: number; overallRating?: number }) => player.rating ?? player.overallRating;
const average = computed(() => averageRating(starters.value.map((s) => ratingOf(s.player))));
const location = computed(() => [team.value?.city, team.value?.country].filter(Boolean).join(', '));
// Older teams saved only the arena's name and image; the rest comes from arenas.json.
const arena = computed(() => backfillArena(team.value?.arena ?? null));
const arenaImage = computed(() => arena.value?.photoUrl || arena.value?.imgLink || null);
// "Team logo" is this team's logo.
const courtLogoUrl = computed(() =>
    centreLogoUrl(arena.value?.court, { teamLogo: team.value?.logoUrl, uploadedLogo: arena.value?.logoUrl }),
);
// md, where the starters' grid goes to five columns.
const startersInOneRow = useMediaQuery('(min-width: 48rem)');
const arenaImageFailed = ref(false);
watch(arenaImage, () => {
    arenaImageFailed.value = false;
});
const { formatDate } = useDateFormat();
const publishedOn = computed(() =>
    team.value?.publishedAt ? formatDate(team.value.publishedAt, 'short') : '',
);
const byline = computed(() => {
    const username = team.value?.username ?? '';
    return publishedOn.value
        ? t('publicTeam.bylinePublished', { username, date: publishedOn.value })
        : t('publicTeam.byline', { username });
});
const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

// A `load` function watched on the prop, not onMounted: navigating from
// /t/A to /t/B matches the same route record, so Vue Router reuses this
// component instance and onMounted never fires again - the page would keep
// showing team A.
const load = async (teamUUID: string) => {
    const seq = ++requestSeq;
    loading.value = true;
    notFound.value = false;
    team.value = null;
    try {
        const response = await teamApi.getPublicTeam(teamUUID);
        if (seq !== requestSeq) return;
        if (response.success) {
            team.value = { ...response.data, logoUrl: resolveSavedLogoUrl(response.data.logoUrl ?? '') };
            track('public_team_viewed', { teamUUID });
        } else {
            notFound.value = true;
        }
    } catch (err) {
        if (seq !== requestSeq) return;
        console.error('Error loading public team:', err);
        notFound.value = true;
    } finally {
        if (seq === requestSeq) loading.value = false;
    }
};

watch(() => props.teamUUID, load, { immediate: true });

// The 3D view (#286) is an extra on top of the page, at ?view=3d so the link
// can be shared. Its code loads only when it is shown.
const show3d = computed(() => route.query.view === '3d');
// Who stands in the 3D scene: the starters in slot order, then the staff.
const people3d = computed(() => scenePeople(starters.value, { coach: team.value?.coach, gm: team.value?.gm }));
const label3d = computed(() => sceneLabel(team.value?.title, people3d.value));
// Parsed once per load: a new object on every render would rebuild the figures.
const uniform3d = computed(() => parseUniform(team.value?.uniform));
// Probed only once 3D is opened: the probe costs a GPU context.
const webglAvailable = computed(() => show3d.value && isWebGLAvailable());
const toggle3d = () => {
    const { view: _view, ...rest } = route.query;
    const on = !show3d.value;
    track('scene3d_view_clicked', { on });
    router.replace({ query: on ? { ...rest, view: '3d' } : rest });
};
let noWebglTracked = false;
// One per opening: changing team while ?view=3d stays on isn't another.
let openTracked = false;
watch(
    () => [team.value?.teamUUID, show3d.value] as const,
    ([loadedUUID, on]) => {
        if (!on) {
            openTracked = false;
            return;
        }
        if (!loadedUUID || openTracked) return;
        openTracked = true;
        if (!webglAvailable.value) {
            if (!noWebglTracked) track('scene3d_failed', { reason: 'no-webgl' });
            noWebglTracked = true;
            return;
        }
        track('scene3d_opened', { page: 'public' });
    },
);

const share = async (method: 'copy' | 'native') => {
    const url = shareUrlFor(props.teamUUID);
    track('share_clicked', { method, page: 'public' });
    if (method === 'native' && canShareNatively) {
        try {
            await navigator.share({ title: team.value?.title, url });
        } catch {
            // Dismissed.
        }
        return;
    }
    try {
        await navigator.clipboard.writeText(url);
        toast.success(t('common.share.linkCopied'));
    } catch (err) {
        console.error('Clipboard write failed:', err);
        toast.error(t('common.share.copyFailed'));
    }
};

const downloadCard = async () => {
    if (!team.value?.cardUrl) return;
    track('card_downloaded', { page: 'public' });
    try {
        await downloadUrlAsFile(team.value.cardUrl, slugFilename(team.value.title, 'png'));
    } catch (err) {
        console.error('Card download failed:', err);
        toast.error(t('common.share.downloadFailed'));
    }
};

const remix = () => {
    track('remix_clicked', { teamUUID: props.teamUUID });
    router.push({ path: '/teambuilder', query: { remix: props.teamUUID } });
};
</script>

<template>
    <main>
        <PageShell>
            <div v-if="loading" class="text-muted-foreground">{{ t('publicTeam.loading') }}</div>

            <div v-else-if="notFound || !team" data-testid="not-found" class="space-y-4 text-center">
                <h1 class="text-3xl font-bold">{{ t('publicTeam.notFound.title') }}</h1>
                <p class="text-muted-foreground">{{ t('publicTeam.notFound.body') }}</p>
                <router-link to="/teambuilder" :class="buttonVariants()">{{ t('publicTeam.buildYourOwn') }}</router-link>
            </div>

            <article v-else class="space-y-8">
                <header class="flex flex-wrap items-center gap-6">
                    <img v-if="team.logoUrl" :src="team.logoUrl" :alt="t('publicTeam.logoAlt', { team: team.title })" class="h-24 w-24 object-contain" />
                    <div class="min-w-0 flex-1">
                        <h1 class="truncate text-4xl font-bold">{{ team.title }}</h1>
                        <p v-if="location" class="text-muted-foreground">{{ location }}</p>
                        <p class="text-sm text-muted-foreground">
                            {{ byline }}
                        </p>
                    </div>
                    <img v-if="team.jerseyUrl" :src="team.jerseyUrl" :alt="t('publicTeam.jerseyAlt', { team: team.title })" class="h-32 w-32 object-contain" />
                </header>

                <div class="flex flex-wrap gap-2">
                    <Button data-testid="copy-link-button" variant="outline" size="sm" @click="share('copy')"><Link2 class="mr-2 h-4 w-4" />{{ t('common.share.copyLink') }}</Button>
                    <Button v-if="canShareNatively" variant="outline" size="sm" @click="share('native')"><Share2 class="mr-2 h-4 w-4" />{{ t('common.share.share') }}</Button>
                    <Button data-testid="download-card-button" variant="outline" size="sm" :disabled="!team.cardUrl" @click="downloadCard"><Download class="mr-2 h-4 w-4" />{{ t('common.share.downloadCard') }}</Button>
                    <Button data-testid="remix-button" size="sm" @click="remix"><Sparkles class="mr-2 h-4 w-4" />{{ t('publicTeam.remix') }}</Button>
                    <Button data-testid="view-3d-button" variant="outline" size="sm" @click="toggle3d"><Box class="mr-2 h-4 w-4" />{{ show3d ? t('publicTeam.hide3d') : t('publicTeam.view3d') }}</Button>
                </div>

                <section v-if="show3d" :aria-label="t('publicTeam.section3d')" data-testid="scene3d-section">
                    <TeamScene3DAsync
                        v-if="webglAvailable"
                        :key="team.teamUUID"
                        :court="arena?.court ?? null"
                        :logo-url="courtLogoUrl"
                        :drawing-url="arena?.drawingUrl"
                        :capacity="arena?.capacity ?? null"
                        :venue="arena?.venue ?? null"
                        :label="label3d"
                        :people="people3d"
                        :jersey-url="team.jerseyUrl || undefined"
                        :team-name="team.title"
                        :uniform="uniform3d"
                    />
                    <Scene3DUnavailable v-else reason="no-webgl" />
                </section>

                <section>
                    <div class="mb-3 flex items-baseline justify-between">
                        <h2 class="text-xl font-semibold">{{ t('publicTeam.startingFive') }}</h2>
                        <Badge v-if="average !== null" :data-tier="ratingTier(average)">{{ t('publicTeam.average', { rating: average }) }}</Badge>
                    </div>
                    <CourtStage :court="arena?.court" :logo-url="courtLogoUrl" :drawing-url="arena?.drawingUrl" :tilted="startersInOneRow">
                        <ul class="grid grid-cols-2 gap-3 md:grid-cols-5">
                            <li v-for="{ slot, player } in starters" :key="slot" class="rounded-lg border border-border bg-card p-3">
                                <div class="text-xs uppercase text-muted-foreground">{{ player.position || '—' }}</div>
                                <div class="font-semibold">{{ player.fullName }}</div>
                                <div v-if="ratingOf(player) !== undefined" class="text-lg font-bold">{{ ratingOf(player) }}</div>
                            </li>
                        </ul>
                    </CourtStage>
                </section>

                <section v-if="bench.length">
                    <h2 class="mb-2 text-xl font-semibold">{{ t('publicTeam.bench') }}</h2>
                    <ul class="grid grid-cols-2 gap-2 md:grid-cols-5">
                        <li v-for="{ slot, player } in bench" :key="slot" class="text-sm">
                            <span class="text-muted-foreground">{{ player.position || '—' }}</span> {{ player.fullName }}
                        </li>
                    </ul>
                </section>

                <section class="grid gap-3 md:grid-cols-3">
                    <div v-if="team.coach" class="rounded-lg border border-border p-3"><div class="text-xs uppercase text-muted-foreground">{{ t('publicTeam.coach') }}</div><div class="font-semibold">{{ team.coach.name }}</div></div>
                    <div v-if="team.gm" class="rounded-lg border border-border p-3"><div class="text-xs uppercase text-muted-foreground">{{ t('publicTeam.gm') }}</div><div class="font-semibold">{{ team.gm.name }}</div></div>
                    <div v-if="arena" class="flex gap-3 rounded-lg border border-border p-3" data-testid="public-arena">
                        <div v-if="arena.court" class="aspect-[104/58] w-24 shrink-0 self-start overflow-hidden rounded">
                            <CourtFloor :court="arena.court" :logo-url="courtLogoUrl" :drawing-url="arena.drawingUrl" :label="t('publicTeam.courtLabel', { arena: arena.name })" />
                        </div>
                        <img
                            v-else-if="arenaImage && !arenaImageFailed"
                            :src="arenaImage"
                            alt=""
                            class="aspect-[3/2] w-24 shrink-0 self-start rounded object-cover"
                            @error="arenaImageFailed = true"
                        />
                        <div class="min-w-0">
                            <div class="text-xs uppercase text-muted-foreground">{{ t('publicTeam.arena') }}</div>
                            <div class="font-semibold">{{ arena.name }}</div>
                            <div v-if="arenaDetails(arena)" class="text-sm text-muted-foreground">{{ arenaDetails(arena) }}</div>
                        </div>
                    </div>
                </section>

                <footer class="border-t border-border pt-6 text-center">
                    <router-link to="/teambuilder" class="text-primary-strong underline-offset-4 hover:underline">{{ t('publicTeam.buildYourOwn') }}</router-link>
                </footer>
            </article>
        </PageShell>
    </main>
</template>
