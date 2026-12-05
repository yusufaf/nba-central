<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import axios from 'axios';
import { toast } from 'vue-sonner';
import { ArrowLeft, Copy, FastForward, RefreshCw, Share2, SkipForward, StepForward } from 'lucide-vue-next';
import PageShell from '@/layouts/PageShell.vue';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import SimBoxScore from '@/components/Sim/SimBoxScore.vue';
import SeasonStandings from '@/components/Sim/SeasonStandings.vue';
import SeasonSchedule, { type SeasonScheduleGame } from '@/components/Sim/SeasonSchedule.vue';
import { useBuilderBack } from '@/composables/useBuilderBack';
import { dataApi } from '@/network/api';
import { track } from '@/lib/analytics';
import { ENGINE_VERSION, playGame } from '@/sim/engine';
import { randomSeed } from '@/sim/exhibition';
import { SCHEDULE_VERSION, SEASON_LENGTHS, scheduleSeason } from '@/sim/schedule';
import {
    DAYS_PER_WEEK,
    endOfDays,
    playedDays,
    playedStandings,
    replayEnd,
    seasonGameInput,
    seasonLeague,
    USER_TEAM,
    withMatchups,
    type PlayedGame,
} from '@/sim/season';
import { parseSeasonQuery, seasonKey, seasonQuery, type SeasonLink } from '@/sim/seasonLink';
import { playSeasonRun, type SeasonRunRequest } from '@/sim/seasonRun';
import type { GameScore } from '@/sim/standings';
import type { SimSeasonProfilesResponse } from '@/sim/types';
import type { WorkerRun } from '@/sim/worker';
import { findLogo } from '@/utils/historicalLogoUrl';
import { loadSeason, resumeState, saveSeason } from '@/utils/seasonStore';
import type { SimTeamDisplay } from '@/utils/simBoxScore';

const route = useRoute();
const router = useRouter();
const { cameFromBuilder, goBack } = useBuilderBack();

const link = computed(() => parseSeasonQuery(route.query));

const replaceLink = (next: SeasonLink & { seed: number }, version: number, days: number | null = null) =>
    router.replace({ path: '/sim/season', query: seasonQuery(next, version, days) });

// A link with no seed gets one now, written back into the URL so the address
// bar always replays the season on screen.
watch(
    link,
    (l) => {
        if (l && l.seed === null) void replaceLink({ ...l, seed: randomSeed() }, ENGINE_VERSION, l.days);
    },
    { immediate: true },
);

// Profiles depend only on the season and the roster: a new seed or length
// replays without a request.
const profiles = shallowRef<SimSeasonProfilesResponse | null>(null);
const loadError = ref<string | null>(null);
const loading = ref(false);
const profilesKey = computed(() => (link.value ? `${link.value.season}|${link.value.players.join(',')}` : null));

const loadProfiles = async () => {
    const l = link.value;
    if (!l) return;
    const requested = profilesKey.value;
    loading.value = true;
    loadError.value = null;
    try {
        const response = await dataApi.getSimSeason(l.season, l.players);
        if (profilesKey.value !== requested) return;
        profiles.value = response;
    } catch (err) {
        if (profilesKey.value !== requested) return;
        console.error('Loading the season profiles failed:', err);
        profiles.value = null;
        loadError.value =
            axios.isAxiosError(err) && err.response?.status === 400
                ? "We don't have that team-season, or the link is broken."
                : "Couldn't load the season.";
    } finally {
        if (profilesKey.value === requested) loading.value = false;
    }
};
watch(
    profilesKey,
    () => {
        profiles.value = null;
        void loadProfiles();
    },
    { immediate: true },
);

const league = computed(() => (profiles.value && link.value ? seasonLeague(profiles.value, link.value.name) : null));
const seed = computed(() => link.value?.seed ?? null);
// Both wait for the seed, so nothing is loaded or saved under a seedless key.
const schedule = computed(() =>
    league.value && link.value && seed.value !== null
        ? scheduleSeason(league.value.teams.length, link.value.games, seed.value)
        : null,
);
const key = computed(() => (link.value && seed.value !== null ? seasonKey({ ...link.value, seed: seed.value }) : null));

const played = shallowRef<PlayedGame[]>([]);
// Set when the stored season was played on another engine or schedule: its
// standings stay as played, but its games can't be replayed.
const stale = ref<'engine' | 'schedule' | null>(null);
const restoredKey = ref<string | null>(null);
const restored = computed(() => key.value !== null && restoredKey.value === key.value);
const running = ref(false);
const canSave = ref(true);
// A shared link from an older engine, replayed on this one.
const replayedOlder = ref(false);
const openIndex = ref<number | null>(null);

const finished = computed(() => !!schedule.value && played.value.length >= schedule.value.length);

// A cancelled worker's promise never settles, so `running` is cleared by
// whoever stops a run, not by the run.
let runId = 0;
let current: WorkerRun<GameScore[]> | null = null;
const stopRun = () => {
    current?.cancel();
    current = null;
    runId += 1;
    running.value = false;
};
// Resolves null when a newer run or a restore superseded this one.
const playRange = async (request: SeasonRunRequest): Promise<GameScore[] | null> => {
    const id = ++runId;
    current?.cancel();
    running.value = true;
    current = playSeasonRun(request);
    try {
        const scores = await current.promise;
        return id === runId ? scores : null;
    } catch (error) {
        if (id !== runId) return null;
        throw error;
    } finally {
        if (id === runId) {
            running.value = false;
            current = null;
        }
    }
};

const playFailed = (error: unknown) => {
    console.error('Playing the season failed:', error);
    toast.error("Couldn't play those games");
};

const save = async () => {
    const l = link.value;
    const k = key.value;
    if (!l || !k || seed.value === null) return;
    const ok = await saveSeason({
        key: k,
        season: l.season,
        tokens: l.players,
        name: l.name,
        seed: seed.value,
        games: l.games,
        engineVersion: ENGINE_VERSION,
        scheduleVersion: SCHEDULE_VERSION,
        played: played.value,
        updatedAt: Date.now(),
    });
    if (!ok) canSave.value = false;
};

// Restoring watches a string, not the schedule: every router.replace below
// (dropping `days`, writing `v`) rebuilds the league and schedule under the
// same key, and reloading then would drop games a non-saving browser holds
// only in memory.
const restoreSource = computed(() => (league.value && key.value ? `${key.value}|${league.value.teams.length}` : null));
let restoreId = 0;
const restore = async (source: string | null) => {
    stopRun();
    const id = ++restoreId;
    openIndex.value = null;
    restoredKey.value = null;
    played.value = [];
    stale.value = null;
    replayedOlder.value = false;
    const l = link.value;
    const lg = league.value;
    const sched = schedule.value;
    const k = key.value;
    const s = seed.value;
    if (!source || !l || !lg || !sched || !k || s === null) return;

    const state = resumeState(await loadSeason(k), sched, lg.teams.length);
    if (id !== restoreId) return;
    if (state.kind !== 'fresh') played.value = state.played;
    if (state.kind === 'stale') stale.value = state.reason;

    // A shared link plays as far as the sharer had, then drops `days`.
    if (l.days !== null) {
        let replayed = false;
        const target = endOfDays(sched, 0, l.days);
        if (!stale.value && target > played.value.length) {
            const from = played.value.length;
            try {
                const scores = await playRange({ league: lg, schedule: sched, seed: s, from, to: target });
                if (scores === null) return;
                played.value = [...played.value, ...withMatchups(sched, from, scores)];
                replayed = true;
                if (l.version !== null && l.version !== ENGINE_VERSION) replayedOlder.value = true;
                void save();
            } catch (error) {
                if (id !== restoreId) return;
                playFailed(error);
            }
        }
        if (id !== restoreId) return;
        void replaceLink({ ...l, seed: s }, replayed ? ENGINE_VERSION : (l.version ?? ENGINE_VERSION));
    }
    restoredKey.value = k;
};
watch(restoreSource, (source) => void restore(source), { immediate: true });

onBeforeUnmount(() => {
    restoreId += 1;
    stopRun();
});

const rows = computed(() => (league.value ? playedStandings(league.value.teams.length, played.value) : []));
const userIndex = computed(() => rows.value.findIndex((row) => row.team === USER_TEAM));
const userRow = computed(() => rows.value[userIndex.value] ?? null);
const totalDays = computed(() => (schedule.value?.length ? schedule.value[schedule.value.length - 1].day + 1 : 0));
const daysPlayed = computed(() => playedDays(played.value));

const sim = async (span: 'day' | 'week' | 'season') => {
    const l = link.value;
    const lg = league.value;
    const sched = schedule.value;
    const s = seed.value;
    if (!l || !lg || !sched || s === null || running.value || stale.value || !restored.value || finished.value) return;
    const from = played.value.length;
    const to = span === 'season' ? sched.length : endOfDays(sched, from, span === 'day' ? 1 : DAYS_PER_WEEK);
    try {
        const scores = await playRange({ league: lg, schedule: sched, seed: s, from, to });
        if (scores === null) return;
        played.value = [...played.value, ...withMatchups(sched, from, scores)];
        void save();
        track('sim_season_simmed', { season: l.season, span, games: played.value.length });
        if (finished.value && userRow.value) {
            track('sim_season_finished', {
                season: l.season,
                wins: userRow.value.wins,
                losses: userRow.value.losses,
                rank: userIndex.value + 1,
                teams: lg.teams.length,
                games: l.games,
                source: cameFromBuilder() ? 'builder' : 'link',
            });
        }
        // Played on this engine now, whatever the link said.
        if (l.version !== ENGINE_VERSION) void replaceLink({ ...l, seed: s }, ENGINE_VERSION);
    } catch (error) {
        playFailed(error);
    }
};

const replay = async () => {
    const l = link.value;
    const lg = league.value;
    const sched = schedule.value;
    const s = seed.value;
    if (!l || !lg || !sched || s === null || running.value || !stale.value) return;
    const to = replayEnd(sched, played.value);
    try {
        const scores = await playRange({ league: lg, schedule: sched, seed: s, from: 0, to });
        if (scores === null) return;
        played.value = withMatchups(sched, 0, scores);
        stale.value = null;
        void save();
        track('sim_season_simmed', { season: l.season, span: 'replay', games: played.value.length });
        if (l.version !== ENGINE_VERSION) void replaceLink({ ...l, seed: s }, ENGINE_VERSION);
    } catch (error) {
        playFailed(error);
    }
};

const setLength = (value: unknown) => {
    const l = link.value;
    const games = Number(value);
    if (!l || seed.value === null || !restored.value || running.value || played.value.length > 0 || stale.value) return;
    if (!(SEASON_LENGTHS as readonly number[]).includes(games) || games === l.games) return;
    void replaceLink({ ...l, seed: seed.value, games }, l.version ?? ENGINE_VERSION);
};

const teamDisplay = (index: number): SimTeamDisplay => {
    if (index === USER_TEAM || !profiles.value) {
        return { name: link.value?.name ?? '', abbreviation: 'YOU', logo: '' };
    }
    const side = profiles.value.teams[index - 1];
    return { name: `${side.name} (${side.label})`, abbreviation: side.code, logo: findLogo(side.code, side.year) };
};

const standingsTeams = computed(() => {
    const response = profiles.value;
    if (!response) return [];
    return [
        { name: link.value?.name ?? '', code: 'YOU', logo: '' },
        ...response.teams.map((side) => ({ name: side.name, code: side.code, logo: findLogo(side.code, side.year) })),
    ];
});

const opponentName = (index: number) => standingsTeams.value[index]?.name ?? '';

// The user's games. A stale season shows only what it played, with the days
// it played them on: the current schedule may not match it.
const userGames = computed((): SeasonScheduleGame[] => {
    const toGame = (index: number, day: number, home: number, away: number, score: GameScore | null) => {
        const isHome = home === USER_TEAM;
        return {
            index,
            day,
            opponent: opponentName(isHome ? away : home),
            home: isHome,
            score: score ? ((isHome ? score : [score[1], score[0]]) as [number, number]) : null,
        };
    };
    if (stale.value) {
        return played.value.flatMap(([day, home, away, hs, as], i) =>
            home === USER_TEAM || away === USER_TEAM ? [toGame(i, day, home, away, [hs, as])] : [],
        );
    }
    return (schedule.value ?? []).flatMap(({ day, home, away }, i) => {
        if (home !== USER_TEAM && away !== USER_TEAM) return [];
        const p = played.value[i];
        return [toGame(i, day, home, away, p ? [p[3], p[4]] : null)];
    });
});

const openGame = (index: number) => {
    if (!stale.value && index < played.value.length) openIndex.value = index;
};

// Box scores aren't stored: the game replays from its seed when opened.
const boxScore = computed(() => {
    const i = openIndex.value;
    const lg = league.value;
    const sched = schedule.value;
    if (i === null || stale.value || !lg || !sched || seed.value === null || i >= played.value.length) return null;
    const input = seasonGameInput(lg, sched, seed.value, i);
    const result = playGame(input);
    const [day, , , homeScore, awayScore] = played.value[i];
    const overtimes = result.overtimes;
    return {
        input,
        result,
        day,
        display: { home: teamDisplay(sched[i].home), away: teamDisplay(sched[i].away) },
        final: overtimes === 0 ? 'Final' : overtimes === 1 ? 'Final/OT' : `Final/${overtimes}OT`,
        // Current-season players' stats move weekly, so a replay can drift.
        matches: result.home.score === homeScore && result.away.score === awayScore,
    };
});

const shareUrl = () => {
    const l = link.value;
    if (!l || seed.value === null) return window.location.href;
    // No progress in the link while stale: the recipient would replay
    // different games on the current engine or schedule.
    const days = stale.value ? null : daysPlayed.value || null;
    const href = router.resolve({ path: '/sim/season', query: seasonQuery({ ...l, seed: seed.value }, ENGINE_VERSION, days) }).href;
    return `${window.location.origin}${href}`;
};

const shareText = computed(() => {
    const row = userRow.value;
    const response = profiles.value;
    if (!row || !response || !link.value) return '';
    return `${link.value.name} ${row.wins}-${row.losses} in the ${response.replaced.label} season`;
});

const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

const copyLink = async () => {
    try {
        await navigator.clipboard.writeText(shareUrl());
        track('sim_season_shared', { method: 'copy' });
        toast.success('Link copied');
    } catch (err) {
        console.error('Copying the season link failed:', err);
        toast.error("Couldn't copy the link");
    }
};

const shareNatively = async () => {
    try {
        await navigator.share({ text: shareText.value, url: shareUrl() });
        track('sim_season_shared', { method: 'native' });
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Sharing the season failed:', err);
        toast.error("Couldn't open the share sheet");
    }
};

const status = computed(() => {
    const row = userRow.value;
    if (!row) return '';
    if (finished.value && !stale.value) return `Final standings · ${row.wins}-${row.losses} · ${userIndex.value + 1} of ${rows.value.length}`;
    return `Day ${daysPlayed.value} of ${totalDays.value} · ${row.wins}-${row.losses} · ${userIndex.value + 1} of ${rows.value.length}`;
});

const simDisabled = computed(() => running.value || !!stale.value || finished.value || !restored.value);

const notes = computed(() => {
    const response = profiles.value;
    const l = link.value;
    if (!response || !l) return [];
    const { replaced, env } = response;
    const lines = [`Each of your players plays his best season, adjusted to the ${replaced.label} league.`];
    const custom = response.players.filter((p) => p.id === 'custom').length;
    const unknown = response.players.filter((p) => p.id !== 'custom' && p.profile.season === null).length;
    if (custom > 0) lines.push('Custom players have no stats, so they play as an average bench player.');
    if (unknown > 0) {
        lines.push(
            `${unknown} of your players ${unknown === 1 ? "isn't" : "aren't"} in our stats yet, so ${unknown === 1 ? 'he plays' : 'they play'} as an average bench player.`,
        );
    }
    if (env.fg3Pct === null) lines.push(`Played under ${replaced.label} rules: no 3-point line.`);
    if (replaced.year > env.year) {
        lines.push('Current-season players play their stats so far, so results shift from week to week.');
    }
    const short = response.teams.filter((t) => t.missing > 0).length;
    if (short > 0) {
        lines.push(
            `${short} ${short === 1 ? 'team is' : 'teams are'} missing players from our stats, so reserves play their minutes.`,
        );
    }
    lines.push(
        'A player traded during the season plays for each team he played for, and your players can also play for their real teams.',
    );
    if (l.version !== null && l.version !== ENGINE_VERSION && played.value.length === 0) {
        lines.push('This link was made with an older version of the sim, so the season may play out differently.');
    }
    if (replayedOlder.value) {
        lines.push('This link was made with an older version of the sim, so these games may not match the ones that were shared.');
    }
    if (!canSave.value) lines.push("This browser isn't saving seasons, so reloading the page starts over.");
    return lines;
});
</script>

<template>
    <PageShell class="py-6">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <Button variant="ghost" size="sm" data-testid="sim-back" @click="goBack">
                <ArrowLeft class="h-4 w-4 mr-2" />
                {{ cameFromBuilder() ? 'Back to builder' : 'Build your own team' }}
            </Button>
            <div v-if="profiles && link" class="flex flex-wrap items-center gap-2">
                <Button v-if="canShareNatively" size="sm" variant="outline" @click="shareNatively">
                    <Share2 class="h-4 w-4 mr-2" />
                    Share
                </Button>
                <Button size="sm" variant="outline" data-testid="season-copy-link" @click="copyLink">
                    <Copy class="h-4 w-4 mr-2" />
                    Copy link
                </Button>
            </div>
        </div>

        <p v-if="!link" class="text-center text-foreground/80 py-12" data-testid="season-bad-link">
            This link doesn't name a season. Build a team and press Play a season to start one.
        </p>
        <p v-else-if="loading && !profiles" class="text-center text-muted-foreground py-12">Loading the season…</p>
        <div v-else-if="loadError" class="text-center py-12" data-testid="season-error">
            <p class="text-destructive-strong font-semibold mb-4">{{ loadError }}</p>
            <Button variant="outline" @click="loadProfiles">Try again</Button>
        </div>

        <template v-else-if="profiles && schedule">
            <div class="mb-4">
                <h1 class="text-2xl font-bold">{{ link.name }}</h1>
                <p class="text-sm text-foreground/80">
                    In the {{ profiles.replaced.label }} season, in place of the {{ profiles.replaced.name }}
                </p>
                <p class="text-sm font-semibold mt-1 tabular-nums" data-testid="season-status">{{ status }}</p>
            </div>

            <Card v-if="stale" class="mb-4" data-testid="season-stale">
                <CardContent class="p-4 flex flex-wrap items-center justify-between gap-3">
                    <p class="text-sm">
                        {{
                            stale === 'engine'
                                ? "This season was played with an older version of the sim. Its standings are kept as they were, but its box scores can't be replayed."
                                : "This season was played on an older schedule. Its standings are kept as they were, but its games can't be replayed."
                        }}
                    </p>
                    <Button size="sm" data-testid="season-replay" :disabled="running" @click="replay">
                        <RefreshCw class="h-4 w-4 mr-2" />
                        Replay with the current sim
                    </Button>
                </CardContent>
            </Card>

            <div class="flex flex-wrap items-center gap-2 mb-4">
                <ToggleGroup
                    v-if="restored && played.length === 0 && !stale"
                    type="single"
                    variant="outline"
                    size="sm"
                    aria-label="Games per team"
                    data-testid="season-length"
                    :model-value="String(link.games)"
                    @update:model-value="setLength"
                >
                    <ToggleGroupItem v-for="n in SEASON_LENGTHS" :key="n" :value="String(n)">{{ n }}</ToggleGroupItem>
                </ToggleGroup>
                <Button size="sm" data-testid="season-sim-day" :disabled="simDisabled" @click="sim('day')">
                    <StepForward class="h-4 w-4 mr-2" />
                    Sim day
                </Button>
                <Button size="sm" variant="outline" data-testid="season-sim-week" :disabled="simDisabled" @click="sim('week')">
                    <SkipForward class="h-4 w-4 mr-2" />
                    Sim week
                </Button>
                <Button size="sm" variant="outline" data-testid="season-sim-all" :disabled="simDisabled" @click="sim('season')">
                    <FastForward class="h-4 w-4 mr-2" />
                    Sim to end
                </Button>
                <span class="text-sm text-muted-foreground" aria-live="polite">{{ running ? 'Playing…' : '' }}</span>
            </div>

            <div class="@container">
                <div class="grid items-start gap-4 @min-[60rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <SeasonStandings :rows="rows" :teams="standingsTeams" />
                    <SeasonSchedule :games="userGames" :can-open="!stale" @open="openGame" />
                </div>
            </div>

            <ul class="mt-4 space-y-1 text-xs text-foreground/60">
                <li v-for="line in notes" :key="line">{{ line }}</li>
            </ul>

            <Dialog :open="openIndex !== null" @update:open="(open: boolean) => { if (!open) openIndex = null }">
                <DialogContent size="wide">
                    <div v-if="boxScore" class="grid gap-4 min-w-0" data-testid="season-box-score">
                        <DialogTitle>
                            Day {{ boxScore.day + 1 }}: {{ boxScore.display.away.name }} at {{ boxScore.display.home.name }}
                        </DialogTitle>
                        <DialogDescription class="tabular-nums">
                            {{ boxScore.final }} · {{ boxScore.result.away.score }}-{{ boxScore.result.home.score }}
                        </DialogDescription>
                        <ScrollArea class="max-h-[70dvh]">
                            <SimBoxScore :input="boxScore.input" :result="boxScore.result" :display="boxScore.display" />
                        </ScrollArea>
                        <p v-if="!boxScore.matches" class="text-sm text-foreground/80" data-testid="season-box-mismatch">
                            This replay doesn't match the score the game was played to: the players' stats have changed
                            since.
                        </p>
                    </div>
                </DialogContent>
            </Dialog>
        </template>
    </PageShell>
</template>
