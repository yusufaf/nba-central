<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import axios from 'axios';
import { toast } from 'vue-sonner';
import { ArrowLeft, Copy, RefreshCw, Share2, Shuffle } from 'lucide-vue-next';
import PageShell from '@/layouts/PageShell.vue';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import QuarterScores from '@/components/BoxScore/QuarterScores.vue';
import RealTeamPicker from '@/components/TeamBuilder/RealTeamPicker.vue';
import PlayerStatsTable from '@/components/BoxScore/PlayerStatsTable.vue';
import historicalLogosData from '@/assets/data/historicalLogos.json';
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
import { competitors, playerStatistics, teamInfo, type SimTeamDisplay } from '@/utils/simBoxScore';

const route = useRoute();
const router = useRouter();

const logos = historicalLogosData as { team: string; startYear: number; endYear: number; logo: string }[];
const logoFor = (code: string, year: number) =>
    logos.find((row) => row.team === code && row.startYear <= year && year <= row.endYear)?.logo ?? '';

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
const loadError = ref<string | null>(null);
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
        loadError.value =
            axios.isAxiosError(err) && err.response?.status === 400
                ? "We don't have that team-season, or the link is broken."
                : "Couldn't load the teams.";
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
        logo: logoFor(code, year),
    });
    const visitor = userSide.value ? seasonDisplay(userSide.value) : { name: game.value.name, abbreviation: 'YOU', logo: '' };
    const opponent = seasonDisplay(response.opponent);
    return teams.value.visitorSide === 'home' ? { home: visitor, away: opponent } : { home: opponent, away: visitor };
});

const visitorResult = computed(() => result.value && teams.value && result.value[teams.value.visitorSide]);
const opponentResult = computed(
    () => result.value && teams.value && result.value[teams.value.visitorSide === 'home' ? 'away' : 'home'],
);
const visitorWon = computed(() => !!visitorResult.value && visitorResult.value.score > opponentResult.value!.score);

// ESPN lists the away team first; so does this page.
const boxScores = computed(() => {
    if (!result.value || !teams.value || !display.value) return [];
    return (['away', 'home'] as const).map((side) => ({
        side,
        team: teamInfo(display.value![side]),
        statistics: playerStatistics(teams.value!.input[side], result.value![side]),
    }));
});

const lineScore = computed(() =>
    result.value && display.value ? competitors(result.value.home, result.value.away, display.value) : [],
);

const finalLabel = computed(() => {
    const overtimes = result.value?.overtimes ?? 0;
    return overtimes === 0 ? 'Final' : overtimes === 1 ? 'Final/OT' : `Final/${overtimes}OT`;
});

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

const builderBehind = (): string | null => {
    const back = window.history.state?.back;
    return typeof back === 'string' && back.startsWith('/teambuilder') ? back : null;
};
const cameFromBuilder = () => builderBehind() !== null;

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
    return `${userSideTitle.value ?? v.name} ${v.score}, ${label} ${name} ${o.score}`;
});

const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

const copyLink = async () => {
    try {
        await navigator.clipboard.writeText(window.location.href);
        track('sim_game_shared', { method: 'copy' });
        toast.success('Link copied');
    } catch (err) {
        console.error('Copying the game link failed:', err);
        toast.error("Couldn't copy the link");
    }
};

const shareNatively = async () => {
    try {
        await navigator.share({ text: shareText.value, url: window.location.href });
        track('sim_game_shared', { method: 'native' });
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Sharing the game failed:', err);
        toast.error("Couldn't open the share sheet");
    }
};

// A saved team reloads from its ?team= URL. An unsaved one was kept as the
// draft when the game started, and the bare builder restores it, where going
// back to a ?real= or ?players= URL would load that team afresh.
const goBack = () => {
    const back = builderBehind();
    if (back && new URLSearchParams(back.split('?')[1] ?? '').has('team')) router.back();
    else if (back) void router.replace('/teambuilder');
    else void router.push('/teambuilder');
};

const notes = computed(() => {
    const response = profiles.value;
    const g = game.value;
    if (!response || !g) return [];
    const { opponent, env } = response;
    const user = userSide.value;
    const hostLabel = user && g.court === 'home' ? user.label : opponent.label;
    const hostEnv = user && g.court === 'home' ? user.env : env;
    const missingNote = (side: SimSeasonSide) =>
        `${side.missing} of the ${side.name}' players aren't in our stats yet, so reserves play their minutes.`;
    const lines: string[] = [];
    if (user) {
        lines.push(`Each team plays its own season, adjusted to the ${hostLabel} league.`);
    } else {
        lines.push(`Each of your players plays his best season, adjusted to the ${opponent.label} league.`);
        const custom = response.players.filter((p) => p.id === 'custom').length;
        const unknown = response.players.filter((p) => p.id !== 'custom' && p.profile.season === null).length;
        if (custom > 0) lines.push('Custom players have no stats, so they play as an average bench player.');
        if (unknown > 0) {
            lines.push(
                `${unknown} of your players ${unknown === 1 ? "isn't" : "aren't"} in our stats yet, so ${unknown === 1 ? 'he plays' : 'they play'} as an average bench player.`,
            );
        }
    }
    if (hostEnv.fg3Pct === null) lines.push(`Played under ${hostLabel} rules: no 3-point line.`);
    if (opponent.year > env.year || (user && user.year > user.env.year)) {
        lines.push('Current-season players play their stats so far, so results shift from week to week.');
    }
    if (opponent.missing > 0) lines.push(missingNote(opponent));
    // A mirror match's two sides are one team-season, with one note.
    if (user && user.missing > 0 && !(user.code === opponent.code && user.year === opponent.year)) {
        lines.push(missingNote(user));
    }
    if (g.version !== null && g.version !== ENGINE_VERSION) {
        lines.push('This link was made with an older version of the sim, so the game may play out differently.');
    }
    return lines;
});
</script>

<template>
    <PageShell width="narrow" class="py-6">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <Button variant="ghost" size="sm" data-testid="sim-back" @click="goBack">
                <ArrowLeft class="h-4 w-4 mr-2" />
                {{ cameFromBuilder() ? 'Back to builder' : 'Build your own team' }}
            </Button>
            <div v-if="result" class="flex flex-wrap items-center gap-2">
                <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    :aria-label="userSide ? `Where the ${userSide.name} play` : 'Where your team plays'"
                    :model-value="game?.court"
                    @update:model-value="setCourt"
                >
                    <ToggleGroupItem value="home">Home</ToggleGroupItem>
                    <ToggleGroupItem value="away">Away</ToggleGroupItem>
                    <ToggleGroupItem value="neutral">Neutral</ToggleGroupItem>
                </ToggleGroup>
                <Button size="sm" variant="outline" data-testid="sim-pick-team" @click="showTeamPicker = true">
                    <Shuffle class="h-4 w-4 mr-2" />
                    {{ userSide ? 'Change team' : 'Play as a real team' }}
                </Button>
                <Button size="sm" variant="outline" data-testid="sim-play-again" @click="playAgain">
                    <RefreshCw class="h-4 w-4 mr-2" />
                    Play again
                </Button>
                <Button v-if="canShareNatively" size="sm" variant="outline" @click="shareNatively">
                    <Share2 class="h-4 w-4 mr-2" />
                    Share
                </Button>
                <Button size="sm" variant="outline" data-testid="sim-copy-link" @click="copyLink">
                    <Copy class="h-4 w-4 mr-2" />
                    Copy link
                </Button>
            </div>
        </div>

        <p v-if="!game" class="text-center text-foreground/80 py-12" data-testid="sim-bad-link">
            This link doesn't name a game. Build a team and press Play a game to start one.
        </p>
        <p v-else-if="loading && !result" class="text-center text-muted-foreground py-12">Loading the teams…</p>
        <div v-else-if="loadError" class="text-center py-12" data-testid="sim-error">
            <p class="text-destructive-strong font-semibold mb-4">{{ loadError }}</p>
            <Button variant="outline" @click="loadProfiles">Try again</Button>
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
                        <template v-if="odds !== null">
                            {{ userSideTitle ? `The ${userSideTitle} win` : 'Your team wins' }}
                            {{ Math.round(odds * 100) }}% of {{ ODDS_GAMES.toLocaleString('en-US') }} games
                            against them.
                        </template>
                        <template v-else>Playing {{ ODDS_GAMES.toLocaleString('en-US') }} more games…</template>
                    </p>
                </CardContent>
            </Card>

            <QuarterScores :competitors="lineScore" class="mb-2" />

            <div class="space-y-2">
                <PlayerStatsTable
                    v-for="box in boxScores"
                    :key="box.side"
                    :team="box.team"
                    :statistics="box.statistics"
                />
            </div>

            <ul class="mt-4 space-y-1 text-xs text-foreground/60">
                <li v-for="line in notes" :key="line">{{ line }}</li>
            </ul>
        </template>

        <RealTeamPicker v-model:open="showTeamPicker" mode="team" :has-roster="false" @pick="pickTeam" />
    </PageShell>
</template>
