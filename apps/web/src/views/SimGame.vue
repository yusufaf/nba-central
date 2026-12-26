<script setup lang="ts">
import { formatNumber, formatPercent } from '@/i18n/format';
import simEn from '@/i18n/locales/en/sim.json';
import { useAreaMessages } from '@/i18n';
import { computed, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import axios from 'axios';
import { toast } from 'vue-sonner';
import { ArrowLeft, Copy, RefreshCw, Share2, Shuffle } from 'lucide-vue-next';
import PageShell from '@/layouts/PageShell.vue';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import RealTeamPicker from '@/components/TeamBuilder/RealTeamPicker.vue';
import SimBoxScore from '@/components/Sim/SimBoxScore.vue';
import { useBuilderBack } from '@/composables/useBuilderBack';
import { dataApi } from '@/network/api';
import { track } from '@/lib/analytics';
import { ENGINE_VERSION, playGame } from '@/sim/engine';
import {
    DEFAULT_TEAM_NAME,
    exhibitionInput,
    parseSimQuery,
    randomSeed,
    simQuery,
    type Court,
    type SimQuery,
} from '@/sim/exhibition';
import { ODDS_GAMES, playOdds } from '@/sim/odds';
import type { SimProfilesResponse, SimSeasonSide } from '@/sim/types';
import { findLogo } from '@/utils/historicalLogoUrl';
import { currentSeasonEndYear } from '@/utils/season';
import type { SimTeamDisplay } from '@/utils/simBoxScore';
import { finalScoreLabel, simTeamName } from '@/utils/simText';

const { t } = useAreaMessages(simEn);
const route = useRoute();
const router = useRouter();
const { cameFromBuilder, goBack } = useBuilderBack();

const game = computed(() => parseSimQuery(route.query));

// A link with no seed gets one now, written back into the URL so the address
// bar always replays the game on screen.
const settle = (next: SimQuery & { seed: number }) =>
    router.replace({ path: '/sim/game', query: simQuery(next, ENGINE_VERSION) });

watch(
    game,
    (g) => {
        if (g && g.seed === null) void settle({ ...g, seed: randomSeed() });
    },
    { immediate: true },
);

// Profiles depend only on the two sides: a new seed or court replays without
// a request (a real team side's own season env comes with them).
const profiles = shallowRef<SimProfilesResponse | null>(null);
const loadError = ref<'unknown' | 'failed' | null>(null);
const loading = ref(false);
const profilesKey = computed(() => {
    const g = game.value;
    return g ? `${g.team ? `team:${g.team}` : g.players.join(',')}|${g.opp}` : null;
});

const loadProfiles = async () => {
    const g = game.value;
    if (!g) return;
    const key = profilesKey.value;
    loading.value = true;
    loadError.value = null;
    try {
        const response = await dataApi.getSimProfiles(g.opp, g.players, g.team);
        if (profilesKey.value !== key) return;
        profiles.value = response;
    } catch (err) {
        if (profilesKey.value !== key) return;
        console.error('Loading the sim profiles failed:', err);
        profiles.value = null;
        loadError.value = axios.isAxiosError(err) && err.response?.status === 400 ? 'unknown' : 'failed';
    } finally {
        if (profilesKey.value === key) loading.value = false;
    }
};
// A new key drops the old teams first, so the old response never plays the
// new link's game while the new one loads.
watch(
    profilesKey,
    () => {
        profiles.value = null;
        void loadProfiles();
    },
    { immediate: true },
);

const teams = computed(() => (profiles.value && game.value ? exhibitionInput(profiles.value, game.value) : null));

// The user's side when it is a real team-season, not a builder roster.
const userSide = computed(() => profiles.value?.team ?? null);
const userSideTitle = computed(() => (userSide.value ? `${userSide.value.label} ${userSide.value.name}` : null));

const result = computed(() => {
    const seed = game.value?.seed;
    if (!teams.value || seed == null) return null;
    return playGame({ ...teams.value.input, seed });
});

const display = computed((): { home: SimTeamDisplay; away: SimTeamDisplay } | null => {
    const response = profiles.value;
    if (!response || !teams.value || !game.value) return null;
    const seasonDisplay = ({ code, year, name, label }: SimSeasonSide) => ({
        name: `${name} (${label})`,
        abbreviation: code,
        logo: findLogo(code, year),
    });
    const visitor = userSide.value
        ? seasonDisplay(userSide.value)
        : { name: simTeamName(game.value.name), abbreviation: t('sim.you'), logo: '' };
    const opponent = seasonDisplay(response.opponent);
    return teams.value.visitorSide === 'home' ? { home: visitor, away: opponent } : { home: opponent, away: visitor };
});

const visitorResult = computed(() => result.value && teams.value && result.value[teams.value.visitorSide]);
const opponentResult = computed(
    () => result.value && teams.value && result.value[teams.value.visitorSide === 'home' ? 'away' : 'home'],
);
const visitorWon = computed(() => !!visitorResult.value && visitorResult.value.score > opponentResult.value!.score);

const finalLabel = computed(() => finalScoreLabel(result.value?.overtimes ?? 0));

// "You win X% of 1,000 games", on seeds after the game's own, so a reload
// shows the same number.
const odds = ref<number | null>(null);
watch(
    [teams, () => game.value?.seed],
    async ([t, seed], _, onCleanup) => {
        odds.value = null;
        if (!t || seed == null) return;
        const run = playOdds({ input: t.input, games: ODDS_GAMES, seed: (seed + 1) >>> 0 });
        let stale = false;
        // A new game, or leaving the page, ends the worker still playing this one.
        onCleanup(() => {
            stale = true;
            run.cancel();
        });
        try {
            const summary = await run.promise;
            if (stale) return;
            odds.value = t.visitorSide === 'home' ? summary.homeWinShare : 1 - summary.homeWinShare;
        } catch (err) {
            console.error('The odds failed:', err);
        }
    },
    { immediate: true },
);

// Once per game shown, not per re-render.
const finishedKey = ref<string | null>(null);
watch(result, (r) => {
    const g = game.value;
    if (!r || !g) return;
    const key = `${profilesKey.value}|${g.seed}|${g.court}`;
    if (finishedKey.value === key) return;
    finishedKey.value = key;
    track('sim_game_finished', {
        opp: g.opp,
        won: visitorWon.value,
        court: g.court,
        source: cameFromBuilder() ? 'builder' : 'link',
        ...(g.team ? { team: g.team } : {}),
    });
});

const playAgain = () => {
    if (game.value) void settle({ ...game.value, seed: randomSeed() });
};

const setCourt = (value: unknown) => {
    if (game.value && (value === 'home' || value === 'away' || value === 'neutral') && value !== game.value.court) {
        void settle({ ...game.value, seed: game.value.seed ?? randomSeed(), court: value as Court });
    }
};

// A real team on the user's side replaces the picked game's whole entry, like
// Play again, so the page's way back still finds the builder behind it.
const showTeamPicker = ref(false);
const pickTeam = (param: string) => {
    const g = game.value;
    if (!g) return;
    track('sim_team_picked', { team: param, opp: g.opp });
    void settle({ ...g, team: param, players: [], name: DEFAULT_TEAM_NAME, seed: randomSeed() });
};

const shareText = computed(() => {
    const v = visitorResult.value;
    const o = opponentResult.value;
    if (!v || !o || !profiles.value) return '';
    const { name, label } = profiles.value.opponent;
    return `${userSideTitle.value ?? simTeamName(v.name)} ${v.score}, ${label} ${name} ${o.score}`;
});

const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

const copyLink = async () => {
    try {
        await navigator.clipboard.writeText(window.location.href);
        track('sim_game_shared', { method: 'copy' });
        toast.success(t('common.share.linkCopied'));
    } catch (err) {
        console.error('Copying the game link failed:', err);
        toast.error(t('sim.copyFailed'));
    }
};

const shareNatively = async () => {
    try {
        await navigator.share({ text: shareText.value, url: window.location.href });
        track('sim_game_shared', { method: 'native' });
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Sharing the game failed:', err);
        toast.error(t('common.share.shareSheetFailed'));
    }
};

const notes = computed(() => {
    const response = profiles.value;
    const g = game.value;
    if (!response || !g) return [];
    const { opponent, env } = response;
    const user = userSide.value;
    const hostLabel = user && g.court === 'home' ? user.label : opponent.label;
    const hostEnv = user && g.court === 'home' ? user.env : env;
    const missingNote = (side: SimSeasonSide) => t('sim.game.notes.missing', { count: side.missing, team: side.name });
    const lines: string[] = [];
    if (user) {
        lines.push(t('sim.game.notes.ownSeasons', { season: hostLabel }));
    } else {
        lines.push(t('sim.notes.bestSeasons', { season: opponent.label }));
        const custom = response.players.filter((p) => p.id === 'custom').length;
        const unknown = response.players.filter((p) => p.id !== 'custom' && p.profile.season === null).length;
        if (custom > 0) lines.push(t('sim.notes.customPlayers'));
        if (unknown > 0) lines.push(t('sim.notes.unknownPlayers', { count: unknown }, unknown));
    }
    if (hostEnv.fg3Pct === null) lines.push(t('sim.notes.noThreePointLine', { season: hostLabel }));
    // By the date, not by the env: a current season gets its own env a few weeks in.
    const current = currentSeasonEndYear();
    if (opponent.year >= current || (user && user.year >= current)) {
        lines.push(t('sim.notes.currentSeason'));
    }
    if (opponent.missing > 0) lines.push(missingNote(opponent));
    // A mirror match's two sides are one team-season, with one note.
    if (user && user.missing > 0 && !(user.code === opponent.code && user.year === opponent.year)) {
        lines.push(missingNote(user));
    }
    if (g.version !== null && g.version !== ENGINE_VERSION) {
        lines.push(t('sim.game.notes.olderLink'));
    }
    return lines;
});

const oddsText = computed(() => {
    if (odds.value === null) return null;
    const percent = formatPercent(odds.value, 0);
    const games = formatNumber(ODDS_GAMES);
    return userSide.value
        ? t('sim.game.odds.team', { season: userSide.value.label, team: userSide.value.name, percent, games })
        : t('sim.game.odds.yours', { percent, games });
});
</script>

<template>
    <PageShell width="narrow" class="py-6">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <Button variant="ghost" size="sm" data-testid="sim-back" @click="goBack">
                <ArrowLeft class="h-4 w-4 mr-2" />
                {{ cameFromBuilder() ? t('sim.backToBuilder') : t('sim.buildYourOwn') }}
            </Button>
            <div v-if="result" class="flex flex-wrap items-center gap-2">
                <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    :aria-label="userSide ? t('sim.game.court.labelTeam', { team: userSide.name }) : t('sim.game.court.label')"
                    :model-value="game?.court"
                    @update:model-value="setCourt"
                >
                    <ToggleGroupItem value="home">{{ t('sim.game.court.home') }}</ToggleGroupItem>
                    <ToggleGroupItem value="away">{{ t('sim.game.court.away') }}</ToggleGroupItem>
                    <ToggleGroupItem value="neutral">{{ t('sim.game.court.neutral') }}</ToggleGroupItem>
                </ToggleGroup>
                <Button size="sm" variant="outline" data-testid="sim-pick-team" @click="showTeamPicker = true">
                    <Shuffle class="h-4 w-4 mr-2" />
                    {{ userSide ? t('sim.game.changeTeam') : t('sim.game.playAsRealTeam') }}
                </Button>
                <Button size="sm" variant="outline" data-testid="sim-play-again" @click="playAgain">
                    <RefreshCw class="h-4 w-4 mr-2" />
                    {{ t('sim.game.playAgain') }}
                </Button>
                <Button v-if="canShareNatively" size="sm" variant="outline" @click="shareNatively">
                    <Share2 class="h-4 w-4 mr-2" />
                    {{ t('sim.share') }}
                </Button>
                <Button size="sm" variant="outline" data-testid="sim-copy-link" @click="copyLink">
                    <Copy class="h-4 w-4 mr-2" />
                    {{ t('common.share.copyLink') }}
                </Button>
            </div>
        </div>

        <p v-if="!game" class="text-center text-foreground/80 py-12" data-testid="sim-bad-link">
            {{ t('sim.game.badLink') }}
        </p>
        <p v-else-if="loading && !result" class="text-center text-muted-foreground py-12">{{ t('sim.game.loading') }}</p>
        <div v-else-if="loadError" class="text-center py-12" data-testid="sim-error">
            <p class="text-destructive-strong font-semibold mb-4">
                {{ loadError === 'unknown' ? t('sim.unknownSeason') : t('sim.game.loadFailed') }}
            </p>
            <Button variant="outline" @click="loadProfiles">{{ t('common.tryAgain') }}</Button>
        </div>

        <template v-else-if="result && visitorResult && opponentResult">
            <Card class="mb-2">
                <CardContent class="p-4 flex flex-col items-center gap-1 text-center">
                    <span class="text-xs font-bold uppercase tracking-[0.08em] text-foreground/60">{{ finalLabel }}</span>
                    <div class="flex flex-wrap items-baseline justify-center gap-x-4 gap-y-1" data-testid="sim-score">
                        <span class="text-lg font-semibold">{{ display?.[teams!.visitorSide].name }}</span>
                        <span
                            class="text-4xl font-bold tabular-nums"
                            :class="visitorWon ? 'text-primary-strong' : ''"
                        >{{ visitorResult.score }}</span>
                        <span class="text-foreground/40">–</span>
                        <span
                            class="text-4xl font-bold tabular-nums"
                            :class="visitorWon ? '' : 'text-primary-strong'"
                        >{{ opponentResult.score }}</span>
                        <span class="text-lg font-semibold">{{ display?.[teams!.visitorSide === 'home' ? 'away' : 'home'].name }}</span>
                    </div>
                    <p class="text-sm text-foreground/80" aria-live="polite" data-testid="sim-odds">
                        <template v-if="oddsText">{{ oddsText }}</template>
                        <template v-else>{{ t('sim.game.odds.playing', { games: formatNumber(ODDS_GAMES) }) }}</template>
                    </p>
                </CardContent>
            </Card>

            <SimBoxScore v-if="teams && display" :input="teams.input" :result="result" :display="display" />

            <ul class="mt-4 space-y-1 text-xs text-foreground/60">
                <li v-for="line in notes" :key="line">{{ line }}</li>
            </ul>
        </template>

        <RealTeamPicker v-model:open="showTeamPicker" mode="team" :has-roster="false" @pick="pickTeam" />
    </PageShell>
</template>
