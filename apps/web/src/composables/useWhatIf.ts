import { computed, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { ESPNGameSummary } from '@/models/types';
import type { WpPoint } from '@/utils/winProbability';
import { modelWpSeries, replayLink, whatIfLink, type WhatIfTeams } from '@/utils/whatIf';
import { randomSeed } from '@/sim/exhibition';
import { gameTimeline, type Shot } from '@/whatIf/plays';
import { REPLAY_RUNS, REPLAY_VERSION } from '@/whatIf/replay';
import { editedState, realState, replayEditKind, type ReplayEditKind } from '@/whatIf/replayEdits';
import type { ReplayOutcome } from '@/whatIf/replayJob';
import { parseReplayQuery, replayQuery } from '@/whatIf/replayLink';
import { startReplay } from '@/whatIf/replayRun';
import { andOneOf, isEditable, modelSeries, rankFlips, ripple, type RippleResult } from '@/whatIf/ripple';
import type { Side } from '@/whatIf/winModel';

export type FlipSource = 'suggested' | 'biggest_plays' | 'play_by_play' | 'replay';

export interface FlipRow {
    playId: string;
    text: string;
    period: number;
    clock: string;
    side: Side;
    made: boolean;
    swing: number;
}

export interface ReplayEdit {
    playId: string;
    kind: ReplayEditKind;
    side: Side;
    // the real shot, for a flipped one
    shot: Shot | null;
    // a made shot with an and-one: flipped to a miss, its foul still stands
    andOne: boolean;
    period: number;
    clock: string;
    text: string;
}

export interface ReplayView {
    edit: ReplayEdit;
    status: 'running' | 'done' | 'failed';
    outcome: ReplayOutcome | null;
    spreadKnown: boolean;
    // the link names another engine version, so its numbers may have been different
    otherVersion: boolean;
}

export interface WhatIfState {
    // a finished game with ESPN's WP and at least one shot to flip
    available: boolean;
    active: boolean;
    // ripple: every later play kept (?whatif=); replay: the rest played out again (?replay=)
    mode: 'ripple' | 'replay' | null;
    // the edited play the link names, in either mode, when it can be edited
    playId: string | null;
    // the shareable link to this edit, null without one
    link: string | null;
    teams: WhatIfTeams;
    result: RippleResult | null;
    replay: ReplayView | null;
    // our model on the real game, and on the edited one
    realSeries: WpPoint[];
    editedSeries: WpPoint[];
    flips: FlipRow[];
    flippable: Set<string>;
    replayable: Map<string, ReplayEditKind>;
}

type WhatIfRefs = { [K in keyof WhatIfState]: ComputedRef<WhatIfState[K]> };

export interface WhatIfControls {
    start(): void;
    flip(playId: string): Promise<void>;
    playOut(playId: string): Promise<void>;
    reset(): Promise<void>;
}

const SUGGESTED_FLIPS = 5;

/**
 * The post-game what-if for a game page. The query is the source of truth for
 * the edit, so a link opens the same one: `?whatif=<playId>` for a flipped
 * shot, or `?replay=<playId>&seed=&v=` for a replay. A valid `whatif` wins,
 * as it does in the link preview. An invalid edit is ignored, not rewritten.
 */
export function useWhatIf(summary: Ref<ESPNGameSummary | null>, espnSeries: Ref<WpPoint[]>): WhatIfRefs & WhatIfControls {
    const route = useRoute();
    const router = useRouter();
    const started = ref(false);

    const timeline = computed(() => (summary.value ? gameTimeline(summary.value) : null));
    const clocks = computed(
        () => new Map((summary.value?.plays ?? []).map((play) => [play.id, play.clock.displayValue])),
    );

    // the timeline of a finished game with ESPN's WP, the only kind that can be edited
    const editable = computed(() => {
        const finished = summary.value?.header?.competitions?.[0]?.status?.type?.state === 'post';
        return finished && espnSeries.value.length >= 2 ? timeline.value : null;
    });
    const flippable = computed(
        () => new Set((editable.value?.plays ?? []).filter(isEditable).map((play) => play.id)),
    );
    const replayable = computed(() => {
        const kinds = new Map<string, ReplayEditKind>();
        const game = editable.value;
        game?.plays.forEach((play, i) => {
            const kind = replayEditKind(game, i);
            if (kind) kinds.set(play.id, kind);
        });
        return kinds;
    });
    const available = computed(() => flippable.value.size > 0);

    const rippleId = computed(() => {
        const id = route.query.whatif;
        return typeof id === 'string' && flippable.value.has(id) ? id : null;
    });
    const replayTarget = computed(() => {
        const target = rippleId.value === null ? parseReplayQuery(route.query) : null;
        return target && replayable.value.has(target.playId) ? target : null;
    });
    const replayId = computed(() => replayTarget.value?.playId ?? null);
    const replaySeed = computed(() => replayTarget.value?.seed ?? null);
    const playId = computed(() => rippleId.value ?? replayId.value);
    const mode = computed(() => {
        if (rippleId.value !== null) return 'ripple';
        return replayId.value === null ? null : 'replay';
    });
    const active = computed(() => available.value && (started.value || playId.value !== null));
    const link = computed(() => {
        const gameId = route.params.gameId;
        if (typeof gameId !== 'string') return null;
        if (rippleId.value !== null) return whatIfLink(gameId, rippleId.value);
        if (replayId.value === null || replaySeed.value === null) return null;
        return replayLink(gameId, replayId.value, replaySeed.value);
    });

    const teams = computed(() => ({ home: timeline.value?.homeAbbr ?? '', away: timeline.value?.awayAbbr ?? '' }));
    const result = computed(() => (rippleId.value && timeline.value ? ripple(timeline.value, rippleId.value) : null));

    const realSeries = computed(() => {
        if (!active.value || !timeline.value) return [];
        return modelWpSeries(timeline.value.plays, modelSeries(timeline.value), clocks.value);
    });
    const editedSeries = computed(() => {
        if (result.value) return modelWpSeries(result.value.plays, result.value.editedWp, clocks.value);
        // A replay has no single line to draw, so ours stops at the edited play.
        const end = realSeries.value.findIndex((point) => point.playId === replayId.value);
        return realSeries.value.slice(0, end + 1);
    });

    const flips = computed((): FlipRow[] => {
        if (!active.value || !timeline.value) return [];
        return rankFlips(timeline.value, SUGGESTED_FLIPS).map((candidate) => {
            const play = timeline.value!.plays[candidate.index];
            return {
                playId: candidate.playId,
                text: play.text,
                period: play.period,
                clock: clocks.value.get(play.id) ?? '',
                side: candidate.side,
                made: candidate.shot.made,
                swing: candidate.swing,
            };
        });
    });

    // Swaps the edit in the query for `next` and leaves the rest of it alone.
    const writeQuery = async (next: { whatif?: string; replay?: string; seed?: string; v?: string }) => {
        const cleared = { whatif: undefined, replay: undefined, seed: undefined, v: undefined };
        await router.replace({ query: { ...route.query, ...cleared, ...next } });
    };

    const run = shallowRef<Pick<ReplayView, 'status' | 'outcome'>>({ status: 'running', outcome: null });
    watch(
        [editable, replayId, replaySeed],
        async ([game, id, seed], _, onCleanup) => {
            run.value = { status: 'running', outcome: null };
            if (!game || id === null) return;
            if (seed === null) {
                // The seed goes in the address first, so what is on screen can always be shared.
                void writeQuery(replayQuery(id, randomSeed()));
                return;
            }
            let stale = false;
            let cancel = () => {};
            onCleanup(() => {
                stale = true;
                cancel();
            });
            try {
                const edited = editedState(game, id)!;
                const real = realState(game, id)!;
                const replayRun = startReplay({ edited, real, runs: REPLAY_RUNS, seed });
                cancel = replayRun.cancel;
                const outcome = await replayRun.promise;
                if (!stale) run.value = { status: 'done', outcome };
            } catch (err) {
                if (stale) return;
                console.error('The replay failed:', err);
                run.value = { status: 'failed', outcome: null };
            }
        },
        { immediate: true },
    );

    const replayEdit = computed((): ReplayEdit | null => {
        const game = editable.value;
        const index = game?.plays.findIndex((play) => play.id === replayId.value) ?? -1;
        if (!game || index < 0) return null;
        const play = game.plays[index];
        const kind = replayable.value.get(play.id)!;
        return {
            playId: play.id,
            kind,
            side: play.side!,
            shot: kind === 'shot' ? play.shot : null,
            andOne: kind === 'shot' && andOneOf(game.plays, index) !== null,
            period: play.period,
            clock: clocks.value.get(play.id) ?? '',
            text: play.text,
        };
    });
    const replay = computed((): ReplayView | null => {
        const edit = replayEdit.value;
        if (!edit) return null;
        const { seed, version } = replayTarget.value!;
        return {
            edit,
            ...run.value,
            spreadKnown: editable.value!.spreadKnown,
            otherVersion: seed !== null && version !== null && version !== REPLAY_VERSION,
        };
    });

    return {
        available,
        active,
        mode,
        playId,
        link,
        teams,
        result,
        replay,
        realSeries,
        editedSeries,
        flips,
        flippable,
        replayable,
        start: () => {
            started.value = true;
        },
        flip: (id) => {
            started.value = true;
            return writeQuery({ whatif: id });
        },
        playOut: async (id) => {
            if (!replayable.value.has(id)) return;
            started.value = true;
            await writeQuery(replayQuery(id, randomSeed()));
        },
        reset: () => {
            started.value = false;
            return writeQuery({});
        },
    };
}
