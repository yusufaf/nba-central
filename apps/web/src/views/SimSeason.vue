<script setup lang="ts">
import simEn from '@/i18n/locales/en/sim.json';
import { useAreaMessages } from '@/i18n';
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
import SeasonPlayoffs, { type PlayoffSeriesView, type PlayoffSide } from '@/components/Sim/SeasonPlayoffs.vue';
import SeasonShare from '@/components/Sim/SeasonShare.vue';
import SeasonSummary from '@/components/Sim/SeasonSummary.vue';
import BankShotLink from '@/components/BankShot/BankShotLink.vue';
import { useBuilderBack } from '@/composables/useBuilderBack';
import { dataApi } from '@/network/api';
import { track } from '@/lib/analytics';
import { ENGINE_VERSION, playGame } from '@/sim/engine';
import { randomSeed } from '@/sim/exhibition';
import { playLeadersRun, playPlayoffRun } from '@/sim/playoffRun';
import {
    gameInSeries,
    PLAY_IN,
    playoffFinish,
    playoffFormat,
    playoffGameInput,
    playoffNote,
    playoffSeed,
    playoffState,
    type Finish,
    type PlayoffFormat,
    type PlayoffGame,
    type PlayoffNote,
} from '@/sim/playoffs';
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
    type SeasonLeague,
} from '@/sim/season';
import { parseSeasonQuery, seasonKey, seasonQuery, type SeasonLink } from '@/sim/seasonLink';
import { playSeasonRun, type SeasonRunRequest } from '@/sim/seasonRun';
import type { GameScore } from '@/sim/standings';
import type { SeasonLeaders, SeasonSummaryData } from '@/sim/summary';
import type { GameInput, GameResult, SimSeasonProfilesResponse } from '@/sim/types';
import type { WorkerRun } from '@/sim/worker';
import { findLogo } from '@/utils/historicalLogoUrl';
import { currentSeasonEndYear } from '@/utils/season';
import { loadSeason, resumeState, saveSeason } from '@/utils/seasonStore';
import type { SimTeamDisplay } from '@/utils/simBoxScore';
import { finalScoreLabel, finishText, roundName, shortRoundName, simTeamName } from '@/utils/simText';

const { t, locale } = useAreaMessages(simEn);
const route = useRoute();
const router = useRouter();
const { cameFromBuilder, goBack } = useBuilderBack();

const link = computed(() => parseSeasonQuery(route.query));

const replaceLink = (
    next: SeasonLink & { seed: number },
    version: number,
    days: number | null = null,
    rounds: number | null = null,
) => router.replace({ path: '/sim/season', query: seasonQuery(next, version, days, rounds) });

// A link with no seed gets one now, written back into the URL so the address
// bar always replays the season on screen.
watch(
    link,
    (l) => {
        if (l && l.seed === null) void replaceLink({ ...l, seed: randomSeed() }, ENGINE_VERSION, l.days, l.rounds);
    },
    { immediate: true },
);

// Profiles depend only on the season and the roster: a new seed or length
// replays without a request.
const profiles = shallowRef<SimSeasonProfilesResponse | null>(null);
const loadError = ref<'unknown' | 'failed' | null>(null);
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
        loadError.value = axios.isAxiosError(err) && err.response?.status === 400 ? 'unknown' : 'failed';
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
// Whole rounds, after the regular season.
const playoffGames = shallowRef<PlayoffGame[]>([]);
// The season leaders' run (see leadersSource), cancelled by a restore.
let leadersJob: WorkerRun<SeasonLeaders> | null = null;
const stopLeaders = () => {
    leadersJob?.cancel();
    leadersJob = null;
};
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

const regularDone = computed(() => !!schedule.value && played.value.length >= schedule.value.length);

// A cancelled worker's promise never settles, so `running` is cleared by
// whoever stops a run, not by the run.
let runId = 0;
let current: WorkerRun<unknown> | null = null;
const stopRun = () => {
    current?.cancel();
    current = null;
    runId += 1;
    running.value = false;
};
// Resolves null when a newer run or a restore superseded this one.
const run = async <T>(start: () => WorkerRun<T>): Promise<T | null> => {
    const id = ++runId;
    current?.cancel();
    running.value = true;
    const job = start();
    current = job;
    try {
        const result = await job.promise;
        return id === runId ? result : null;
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
const playRange = (request: SeasonRunRequest) => run(() => playSeasonRun(request));
// Explicit arguments, so a replay can play a bracket for games it hasn't kept yet.
const playRounds = (
    league: SeasonLeague,
    format: PlayoffFormat,
    ranking: number[],
    seed: number,
    games: PlayoffGame[],
    rounds: number,
) => run(() => playPlayoffRun({ league, format, ranking, seed, games, rounds }));

const playFailed = (error: unknown) => {
    console.error('Playing the season failed:', error);
    toast.error(t('sim.season.playFailed'));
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
        playoffs: playoffGames.value,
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
    stopLeaders();
    played.value = [];
    playoffGames.value = [];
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
    if (state.kind !== 'fresh') {
        played.value = state.played;
        playoffGames.value = fitBracket(state.playoffs);
    }
    if (state.kind === 'stale') stale.value = state.reason;

    // A shared link plays as far as the sharer had, then drops `days` and `rounds`.
    if (l.days !== null || l.rounds !== null) {
        let replayed = false;
        const target = l.days === null ? 0 : endOfDays(sched, 0, l.days);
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
        const f = format.value;
        const ranked = ranking.value;
        const behind = l.rounds !== null && bracket.value ? l.rounds - bracket.value.roundsPlayed : 0;
        if (id === restoreId && !stale.value && f && ranked && behind > 0) {
            try {
                const games = await playRounds(lg, f, ranked, s, playoffGames.value, behind);
                if (games === null) return;
                playoffGames.value = [...playoffGames.value, ...games];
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
    stopLeaders();
});

const rows = computed(() => (league.value ? playedStandings(league.value.teams.length, played.value) : []));
const userIndex = computed(() => rows.value.findIndex((row) => row.team === USER_TEAM));
const userRow = computed(() => rows.value[userIndex.value] ?? null);
const totalDays = computed(() => (schedule.value?.length ? schedule.value[schedule.value.length - 1].day + 1 : 0));
const daysPlayed = computed(() => playedDays(played.value));

const format = computed(() => {
    const response = profiles.value;
    const lg = league.value;
    if (!response || !lg) return null;
    const f = playoffFormat(response.replaced.league, response.replaced.year);
    return f && f.qualifiers <= lg.teams.length ? f : null;
});
const ranking = computed(() => (regularDone.value ? rows.value.map((row) => row.team) : null));
const bracket = computed(() =>
    format.value && ranking.value ? playoffState(format.value, ranking.value, playoffGames.value) : null,
);
const playoffsDone = computed(
    () => regularDone.value && (!format.value || (bracket.value?.champion ?? null) !== null),
);
const finish = computed((): Finish =>
    format.value && bracket.value ? playoffFinish(format.value, bracket.value, USER_TEAM) : { kind: 'none' },
);

// A stored bracket that no longer fits the format table is dropped; the
// regular season stays.
function fitBracket(games: PlayoffGame[]): PlayoffGame[] {
    const f = format.value;
    const ranked = ranking.value;
    return games.length > 0 && f && ranked && playoffState(f, ranked, games) ? games : [];
}

const sim = async (span: 'day' | 'week' | 'season') => {
    const l = link.value;
    const lg = league.value;
    const sched = schedule.value;
    const s = seed.value;
    if (!l || !lg || !sched || s === null || running.value || stale.value || !restored.value || regularDone.value) return;
    const from = played.value.length;
    const to = span === 'season' ? sched.length : endOfDays(sched, from, span === 'day' ? 1 : DAYS_PER_WEEK);
    try {
        const scores = await playRange({ league: lg, schedule: sched, seed: s, from, to });
        if (scores === null) return;
        played.value = [...played.value, ...withMatchups(sched, from, scores)];
        void save();
        track('sim_season_simmed', { season: l.season, span, games: played.value.length });
        if (regularDone.value && userRow.value) {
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

const simPlayoffs = async (span: 'round' | 'playoffs') => {
    const l = link.value;
    const lg = league.value;
    const s = seed.value;
    const f = format.value;
    const ranked = ranking.value;
    if (!l || !lg || s === null || !f || !ranked || running.value || stale.value || !restored.value) return;
    if (!bracket.value || bracket.value.champion !== null) return;
    try {
        const games = await playRounds(lg, f, ranked, s, playoffGames.value, span === 'round' ? 1 : f.rounds.length);
        if (games === null) return;
        playoffGames.value = [...playoffGames.value, ...games];
        void save();
        track('sim_season_simmed', { season: l.season, span, games: playoffGames.value.length });
        const done = bracket.value;
        if (playoffsDone.value && done) {
            const result = finish.value;
            track('sim_playoffs_finished', {
                season: l.season,
                finish: result.kind,
                round: result.kind === 'lost' ? result.round : null,
                seed: playoffSeed(f, done, USER_TEAM),
                teams: lg.teams.length,
                source: cameFromBuilder() ? 'builder' : 'link',
            });
        }
        if (l.version !== ENGINE_VERSION) void replaceLink({ ...l, seed: s }, ENGINE_VERSION);
    } catch (error) {
        playFailed(error);
    }
};

// Nothing is kept until every run has succeeded, so a failed replay leaves
// the stale season as it was.
const replay = async () => {
    const l = link.value;
    const lg = league.value;
    const sched = schedule.value;
    const s = seed.value;
    if (!l || !lg || !sched || s === null || running.value || !stale.value) return;
    const to = replayEnd(sched, played.value);
    const rounds = bracket.value?.roundsPlayed ?? 0;
    const f = format.value;
    try {
        const scores = await playRange({ league: lg, schedule: sched, seed: s, from: 0, to });
        if (scores === null) return;
        const next = withMatchups(sched, 0, scores);
        let games: PlayoffGame[] = [];
        if (next.length >= sched.length && rounds > 0 && f) {
            const ranked = playedStandings(lg.teams.length, next).map((row) => row.team);
            const replayed = await playRounds(lg, f, ranked, s, [], rounds);
            if (replayed === null) return;
            games = replayed;
        }
        played.value = next;
        playoffGames.value = games;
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
        return { name: simTeamName(link.value?.name ?? ''), abbreviation: t('sim.you'), logo: '' };
    }
    const side = profiles.value.teams[index - 1];
    return { name: `${side.name} (${side.label})`, abbreviation: side.code, logo: findLogo(side.code, side.year) };
};

const standingsTeams = computed(() => {
    const response = profiles.value;
    if (!response) return [];
    return [
        { name: simTeamName(link.value?.name ?? ''), code: t('sim.you'), logo: '' },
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
    const f = format.value;
    const playoffs = playoffGames.value.flatMap(([series, home, away, hs, as], k) => {
        if (!f || (home !== USER_TEAM && away !== USER_TEAM)) return [];
        const round = f.rounds[f.series[series].round];
        const n = gameInSeries(playoffGames.value, k) + 1;
        return [
            {
                ...toGame(played.value.length + k, totalDays.value, home, away, [hs, as]),
                label: t('sim.season.playoffGame', { round: shortRoundName(round), n }),
                title: t('sim.season.playoffGameTitle', { round: roundName(round), n }),
            },
        ];
    });
    if (stale.value) {
        return [
            ...played.value.flatMap(([day, home, away, hs, as], i) =>
                home === USER_TEAM || away === USER_TEAM ? [toGame(i, day, home, away, [hs, as])] : [],
            ),
            ...playoffs,
        ];
    }
    return [
        ...(schedule.value ?? []).flatMap(({ day, home, away }, i) => {
            if (home !== USER_TEAM && away !== USER_TEAM) return [];
            const p = played.value[i];
            return [toGame(i, day, home, away, p ? [p[3], p[4]] : null)];
        }),
        ...playoffs,
    ];
});

// Index past the regular season: a playoff game.
const openGame = (index: number) => {
    if (!stale.value && index < played.value.length + playoffGames.value.length) openIndex.value = index;
};

// Box scores aren't stored: the game replays from its seed when opened.
const boxScore = computed(() => {
    const i = openIndex.value;
    const lg = league.value;
    const sched = schedule.value;
    const s = seed.value;
    if (i === null || stale.value || !lg || !sched || s === null) return null;
    const replayed = (title: string, input: GameInput, home: number, away: number, score: GameScore) => {
        const result: GameResult = playGame(input);
        const overtimes = result.overtimes;
        return {
            input,
            result,
            title,
            display: { home: teamDisplay(home), away: teamDisplay(away) },
            final: finalScoreLabel(overtimes),
            // Current-season players' stats move weekly, so a replay can drift.
            matches: result.home.score === score[0] && result.away.score === score[1],
        };
    };
    if (i < played.value.length) {
        const [day, , , homeScore, awayScore] = played.value[i];
        return replayed(t('sim.day', { n: day + 1 }), seasonGameInput(lg, sched, s, i), sched[i].home, sched[i].away, [
            homeScore,
            awayScore,
        ]);
    }
    const k = i - played.value.length;
    const game = playoffGames.value[k];
    const f = format.value;
    if (!game || !f) return null;
    const n = gameInSeries(playoffGames.value, k);
    const round = f.rounds[f.series[game[0]].round];
    const title = t('sim.season.playoffGameTitle', { round: roundName(round), n: n + 1 });
    return replayed(title, playoffGameInput(lg, s, game, n), game[1], game[2], [game[3], game[4]]);
});

const shareUrl = () => {
    const l = link.value;
    if (!l || seed.value === null) return window.location.href;
    // No progress in the link while stale: the recipient would replay
    // different games on the current engine or schedule.
    const days = stale.value ? null : daysPlayed.value || null;
    const rounds = stale.value || !bracket.value ? null : bracket.value.roundsPlayed || null;
    const href = router.resolve({
        path: '/sim/season',
        query: seasonQuery({ ...l, seed: seed.value }, ENGINE_VERSION, days, rounds),
    }).href;
    return `${window.location.origin}${href}`;
};

const shareText = computed(() => {
    const row = userRow.value;
    const response = profiles.value;
    if (!row || !response || !link.value) return '';
    const team = simTeamName(link.value.name);
    const record = `${row.wins}-${row.losses}`;
    const season = response.replaced.label;
    return summary.value && summary.value.finish.kind !== 'none'
        ? t('sim.season.shareText.finish', { team, record, finish: finishText(summary.value.finish), season })
        : t('sim.season.shareText.record', { team, record, season });
});

const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

const copyLink = async () => {
    try {
        await navigator.clipboard.writeText(shareUrl());
        track('sim_season_shared', { method: 'copy' });
        toast.success(t('common.share.linkCopied'));
    } catch (err) {
        console.error('Copying the season link failed:', err);
        toast.error(t('sim.copyFailed'));
    }
};

const shareNatively = async () => {
    try {
        await navigator.share({ text: shareText.value, url: shareUrl() });
        track('sim_season_shared', { method: 'native' });
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Sharing the season failed:', err);
        toast.error(t('common.share.shareSheetFailed'));
    }
};

const status = computed(() => {
    const row = userRow.value;
    if (!row) return '';
    const record = [
        `${row.wins}-${row.losses}`,
        t('sim.rankOf', { rank: userIndex.value + 1, teams: rows.value.length }),
    ].join(' · ');
    if (playoffsDone.value && !stale.value) return `${finishText(finish.value)} · ${record}`;
    if (regularDone.value && !stale.value && format.value && bracket.value) {
        const round = roundName(format.value.rounds[bracket.value.roundsPlayed]);
        return `${t('sim.season.status.playoffs', { round })} · ${record}`;
    }
    return `${t('sim.season.status.day', { day: daysPlayed.value, days: totalDays.value })} · ${record}`;
});

const simDisabled = computed(() => running.value || !!stale.value || regularDone.value || !restored.value);

// The bracket's rounds as shown. A play-in game shows each team's rank, the
// bracket after it the seed a play-in win gave.
const playoffRounds = computed(() => {
    const f = format.value;
    const b = bracket.value;
    const ranked = ranking.value;
    if (!f || !b || !ranked) return [];
    return f.rounds.map((name, round) => ({
        name: roundName(name),
        series: f.series.flatMap((spec, id): PlayoffSeriesView[] => {
            if (spec.round !== round) return [];
            const state = b.series[id];
            const side = (team: number | undefined): PlayoffSide | null => {
                if (team === undefined) return null;
                const display = standingsTeams.value[team];
                const rank = ranked.indexOf(team) + 1;
                return {
                    seed: name === PLAY_IN ? rank : (b.seeds.get(team) ?? rank),
                    name: display?.name ?? '',
                    code: display?.code ?? '',
                    logo: display?.logo ?? '',
                    won: state.winner === team,
                };
            };
            return [
                {
                    id,
                    bestOf: spec.bestOf,
                    top: side(state.teams?.[0]),
                    bottom: side(state.teams?.[1]),
                    wins: state.wins,
                    done: state.winner !== null,
                    user: !!state.teams?.includes(USER_TEAM),
                },
            ];
        }),
    }));
});

// Leaders replay every one of the user's games, so they're found off the
// main thread, once per season state. A string, as with restoreSource: a
// URL rewrite rebuilds the league but mustn't run them again.
const leadersSource = computed(() =>
    playoffsDone.value && !stale.value && restored.value && key.value ? `${key.value}|${played.value.length}` : null,
);
const leaders = shallowRef<{ source: string; value: SeasonLeaders } | null>(null);
watch(
    leadersSource,
    async (source) => {
        stopLeaders();
        const lg = league.value;
        const sched = schedule.value;
        const s = seed.value;
        if (!source || !lg || !sched || s === null) return;
        const job = playLeadersRun({ league: lg, schedule: sched, seed: s, played: played.value });
        leadersJob = job;
        let value: SeasonLeaders;
        try {
            value = await job.promise;
        } catch (error) {
            if (leadersJob !== job) return;
            console.error('Finding the season leaders failed:', error);
            value = { points: null, rebounds: null, assists: null };
        }
        if (leadersJob !== job) return;
        leadersJob = null;
        leaders.value = { source, value };
    },
    { immediate: true },
);

const summary = computed((): SeasonSummaryData | null => {
    const source = leadersSource.value;
    const found = leaders.value;
    const response = profiles.value;
    const l = link.value;
    const row = userRow.value;
    if (!source || !found || found.source !== source || !response || !l || !row) return null;
    const f = format.value;
    const b = bracket.value;
    return {
        name: l.name,
        label: response.replaced.label,
        replacedName: response.replaced.name,
        wins: row.wins,
        losses: row.losses,
        rank: userIndex.value + 1,
        teams: rows.value.length,
        seed: f && b ? playoffSeed(f, b, USER_TEAM) : null,
        finish: finish.value,
        leaders: found.value,
    };
});

const notes = computed(() => {
    const response = profiles.value;
    const l = link.value;
    if (!response || !l) return [];
    const { replaced, env } = response;
    const lines = [t('sim.notes.bestSeasons', { season: replaced.label })];
    const custom = response.players.filter((p) => p.id === 'custom').length;
    const unknown = response.players.filter((p) => p.id !== 'custom' && p.profile.season === null).length;
    if (custom > 0) lines.push(t('sim.notes.customPlayers'));
    if (unknown > 0) lines.push(t('sim.notes.unknownPlayers', { count: unknown }, unknown));
    if (env.fg3Pct === null) lines.push(t('sim.notes.noThreePointLine', { season: replaced.label }));
    // By the date, not by the env: a current season gets its own env a few weeks in.
    if (replaced.year >= currentSeasonEndYear()) lines.push(t('sim.notes.currentSeason'));
    const short = response.teams.filter((side) => side.missing > 0).length;
    if (short > 0) lines.push(t('sim.season.notes.shortTeams', { count: short }, short));
    lines.push(t('sim.season.notes.traded'));
    if (format.value) {
        lines.push(t('sim.season.notes.playoffSeeds'));
        const note = playoffNote(replaced.league, replaced.year);
        if (note) lines.push(playoffNoteText(note));
    }
    if (l.version !== null && l.version !== ENGINE_VERSION && played.value.length === 0) {
        lines.push(t('sim.season.notes.olderLink'));
    }
    if (replayedOlder.value) lines.push(t('sim.season.notes.replayedOlder'));
    if (!canSave.value) lines.push(t('sim.season.notes.notSaving'));
    return lines;
});

const playoffNoteText = (note: PlayoffNote): string => {
    switch (note) {
        case 'bye1950':
            return t('sim.season.notes.bye1950');
        case 'roundRobin1954':
            return t('sim.season.notes.roundRobin1954');
        default: {
            const unknown: never = note;
            return unknown;
        }
    }
};
</script>

<template>
    <PageShell class="py-6">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <Button variant="ghost" size="sm" data-testid="sim-back" @click="goBack">
                <ArrowLeft class="h-4 w-4 mr-2" />
                {{ cameFromBuilder() ? t('sim.backToBuilder') : t('sim.buildYourOwn') }}
            </Button>
            <div v-if="profiles && link" class="flex flex-wrap items-center gap-2">
                <Button v-if="canShareNatively" size="sm" variant="outline" @click="shareNatively">
                    <Share2 class="h-4 w-4 mr-2" />
                    {{ t('sim.share') }}
                </Button>
                <Button size="sm" variant="outline" data-testid="season-copy-link" @click="copyLink">
                    <Copy class="h-4 w-4 mr-2" />
                    {{ t('common.share.copyLink') }}
                </Button>
            </div>
        </div>

        <p v-if="!link" class="text-center text-foreground/80 py-12" data-testid="season-bad-link">
            {{ t('sim.season.badLink') }}
        </p>
        <p v-else-if="loading && !profiles" class="text-center text-muted-foreground py-12">{{ t('sim.season.loading') }}</p>
        <div v-else-if="loadError" class="text-center py-12" data-testid="season-error">
            <p class="text-destructive-strong font-semibold mb-4">
                {{ loadError === 'unknown' ? t('sim.unknownSeason') : t('sim.season.loadFailed') }}
            </p>
            <Button variant="outline" @click="loadProfiles">{{ t('common.tryAgain') }}</Button>
        </div>

        <template v-else-if="profiles && schedule">
            <div class="mb-4">
                <h1 class="text-2xl font-bold">{{ simTeamName(link.name) }}</h1>
                <p class="text-sm text-foreground/80">
                    {{ t('sim.season.subtitle', { season: profiles.replaced.label, team: profiles.replaced.name }) }}
                </p>
                <p class="text-sm font-semibold mt-1 tabular-nums" data-testid="season-status">{{ status }}</p>
            </div>

            <Card v-if="stale" class="mb-4" data-testid="season-stale">
                <CardContent class="p-4 flex flex-wrap items-center justify-between gap-3">
                    <p class="text-sm">
                        {{ stale === 'engine' ? t('sim.season.stale.engine') : t('sim.season.stale.schedule') }}
                    </p>
                    <Button size="sm" data-testid="season-replay" :disabled="running" @click="replay">
                        <RefreshCw class="h-4 w-4 mr-2" />
                        {{ t('sim.season.replay') }}
                    </Button>
                </CardContent>
            </Card>

            <div class="flex flex-wrap items-center gap-2 mb-4">
                <ToggleGroup
                    v-if="restored && played.length === 0 && !stale"
                    type="single"
                    variant="outline"
                    size="sm"
                    :aria-label="t('sim.season.gamesPerTeam')"
                    data-testid="season-length"
                    :model-value="String(link.games)"
                    @update:model-value="setLength"
                >
                    <ToggleGroupItem v-for="n in SEASON_LENGTHS" :key="n" :value="String(n)">{{ n }}</ToggleGroupItem>
                </ToggleGroup>
                <template v-if="!regularDone || stale">
                    <Button size="sm" data-testid="season-sim-day" :disabled="simDisabled" @click="sim('day')">
                        <StepForward class="h-4 w-4 mr-2" />
                        {{ t('sim.season.simDay') }}
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        data-testid="season-sim-week"
                        :disabled="simDisabled"
                        @click="sim('week')"
                    >
                        <SkipForward class="h-4 w-4 mr-2" />
                        {{ t('sim.season.simWeek') }}
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        data-testid="season-sim-all"
                        :disabled="simDisabled"
                        @click="sim('season')"
                    >
                        <FastForward class="h-4 w-4 mr-2" />
                        {{ t('sim.season.simToEnd') }}
                    </Button>
                </template>
                <template v-else-if="format && !playoffsDone">
                    <Button
                        size="sm"
                        data-testid="season-sim-round"
                        :disabled="running || !restored"
                        @click="simPlayoffs('round')"
                    >
                        <StepForward class="h-4 w-4 mr-2" />
                        {{ t('sim.season.simRound') }}
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        data-testid="season-sim-playoffs"
                        :disabled="running || !restored"
                        @click="simPlayoffs('playoffs')"
                    >
                        <FastForward class="h-4 w-4 mr-2" />
                        {{ t('sim.season.simPlayoffs') }}
                    </Button>
                </template>
                <span class="text-sm text-muted-foreground" aria-live="polite">{{ running ? t('sim.season.playing') : '' }}</span>
            </div>

            <SeasonSummary v-if="summary" :summary class="mb-4">
                <!-- The card is rendered once, so the summary and the language are in the key. -->
                <SeasonShare :key="`${JSON.stringify(summary)}:${locale}`" :summary />
            </SeasonSummary>
            <BankShotLink v-if="summary" class="mb-4" />
            <SeasonPlayoffs v-if="playoffRounds.length" class="mb-4" :rounds="playoffRounds" />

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
                            {{
                                t('sim.season.boxScore.title', {
                                    title: boxScore.title,
                                    away: boxScore.display.away.name,
                                    home: boxScore.display.home.name,
                                })
                            }}
                        </DialogTitle>
                        <DialogDescription class="tabular-nums">
                            {{ boxScore.final }} · {{ boxScore.result.away.score }}-{{ boxScore.result.home.score }}
                        </DialogDescription>
                        <ScrollArea class="max-h-[70dvh]">
                            <SimBoxScore :input="boxScore.input" :result="boxScore.result" :display="boxScore.display" />
                        </ScrollArea>
                        <p v-if="!boxScore.matches" class="text-sm text-foreground/80" data-testid="season-box-mismatch">
                            {{ t('sim.season.boxScore.mismatch') }}
                        </p>
                    </div>
                </DialogContent>
            </Dialog>
        </template>
    </PageShell>
</template>
