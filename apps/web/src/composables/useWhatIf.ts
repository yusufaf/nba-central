import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { ESPNGameSummary } from '@/models/types';
import type { WpPoint } from '@/utils/winProbability';
import { modelWpSeries, whatIfLink, type WhatIfTeams } from '@/utils/whatIf';
import { gameTimeline } from '@/whatIf/plays';
import { isEditable, modelSeries, rankFlips, ripple, type RippleResult } from '@/whatIf/ripple';
import type { Side } from '@/whatIf/winModel';

export type FlipSource = 'suggested' | 'biggest_plays' | 'play_by_play';

export interface FlipRow {
    playId: string;
    text: string;
    period: number;
    clock: string;
    side: Side;
    made: boolean;
    swing: number;
}

export interface WhatIfState {
    // a finished game with ESPN's WP and at least one shot to flip
    available: boolean;
    active: boolean;
    // the flipped play from ?whatif=, when it names an editable play
    playId: string | null;
    // the shareable link to this edit, null without one
    link: string | null;
    teams: WhatIfTeams;
    result: RippleResult | null;
    // our model on the real game, and on the edited one
    realSeries: WpPoint[];
    editedSeries: WpPoint[];
    flips: FlipRow[];
    flippable: Set<string>;
}

type WhatIfRefs = { [K in keyof WhatIfState]: ComputedRef<WhatIfState[K]> };

export interface WhatIfControls {
    start(): void;
    flip(playId: string): Promise<void>;
    reset(): Promise<void>;
}

const SUGGESTED_FLIPS = 5;

/**
 * The post-game what-if for a game page. `?whatif=<playId>` is the source of
 * truth for the flipped shot, so a link opens the same edit; an invalid one
 * is ignored, not rewritten.
 */
export function useWhatIf(summary: Ref<ESPNGameSummary | null>, espnSeries: Ref<WpPoint[]>): WhatIfRefs & WhatIfControls {
    const route = useRoute();
    const router = useRouter();
    const started = ref(false);

    const timeline = computed(() => (summary.value ? gameTimeline(summary.value) : null));
    const clocks = computed(
        () => new Map((summary.value?.plays ?? []).map((play) => [play.id, play.clock.displayValue])),
    );

    const flippable = computed(() => {
        const finished = summary.value?.header?.competitions?.[0]?.status?.type?.state === 'post';
        if (!finished || espnSeries.value.length < 2 || !timeline.value) return new Set<string>();
        return new Set(timeline.value.plays.filter(isEditable).map((play) => play.id));
    });
    const available = computed(() => flippable.value.size > 0);

    const playId = computed(() => {
        const id = route.query.whatif;
        return typeof id === 'string' && flippable.value.has(id) ? id : null;
    });
    const active = computed(() => available.value && (started.value || playId.value !== null));
    const link = computed(() => {
        const gameId = route.params.gameId;
        return playId.value && typeof gameId === 'string' ? whatIfLink(gameId, playId.value) : null;
    });

    const teams = computed(() => ({ home: timeline.value?.homeAbbr ?? '', away: timeline.value?.awayAbbr ?? '' }));
    const result = computed(() => (playId.value && timeline.value ? ripple(timeline.value, playId.value) : null));

    const realSeries = computed(() => {
        if (!active.value || !timeline.value) return [];
        return modelWpSeries(timeline.value.plays, modelSeries(timeline.value), clocks.value);
    });
    const editedSeries = computed(() =>
        result.value ? modelWpSeries(result.value.plays, result.value.editedWp, clocks.value) : [],
    );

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

    const replaceWhatIf = async (whatif: string | undefined) => {
        await router.replace({ query: { ...route.query, whatif } });
    };

    return {
        available,
        active,
        playId,
        link,
        teams,
        result,
        realSeries,
        editedSeries,
        flips,
        flippable,
        start: () => {
            started.value = true;
        },
        flip: (id) => {
            started.value = true;
            return replaceWhatIf(id);
        },
        reset: () => {
            started.value = false;
            return replaceWhatIf(undefined);
        },
    };
}
