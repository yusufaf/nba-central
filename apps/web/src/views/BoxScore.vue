<template>
    <div class="box-score-view min-h-screen bg-background">
        <!-- Loading State -->
        <div v-if="loading" class="flex items-center justify-center min-h-[50vh]">
            <div class="text-center">
                <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-strong mx-auto mb-4"></div>
                <p class="text-muted-foreground">{{ t('game.loading') }}</p>
            </div>
        </div>

        <!-- Error State -->
        <div v-else-if="error" class="flex items-center justify-center min-h-[50vh]">
            <div class="text-center max-w-[31.25rem] mx-auto p-6">
                <p class="text-destructive-strong text-lg font-semibold mb-2">{{ error }}</p>
                <Button @click="() => fetchGameSummary()" variant="outline" class="mt-4">
                    {{ t('common.tryAgain') }}
                </Button>
                <Button @click="() => backToScores()" variant="ghost" class="mt-2 ml-2">
                    {{ t('game.backToScores') }}
                </Button>
            </div>
        </div>

        <!-- Game Content -->
        <PageShell v-else-if="gameSummary" width="narrow">
            <!-- Game Header -->
            <GameHeader
                :game-summary="gameSummary"
                :is-live="isLive"
                @back="() => backToScores()"
            />

            <!-- Quarter Scores -->
            <QuarterScores
                v-if="gameSummary.header?.competitions?.[0]?.competitors"
                :competitors="gameSummary.header.competitions[0].competitors"
                :players="gameSummary.boxscore?.players"
                class="mt-2"
            />

            <!-- Tabs Navigation -->
            <Tabs v-model="tab" class="mt-2">
                <TabsList class="grid w-full grid-cols-4 h-auto bg-muted/30 p-1 gap-0.5 border-b border-b-primary/10">
                    <TabsTrigger value="box-score" class="font-medium hover:text-foreground data-[state=active]:bg-primary/15 data-[state=active]:text-primary-strong data-[state=active]:font-semibold text-[0.85rem] pt-2 pb-2 text-foreground/60">{{ t('game.tabs.boxScore') }}</TabsTrigger>
                    <TabsTrigger value="play-by-play" class="font-medium hover:text-foreground data-[state=active]:bg-primary/15 data-[state=active]:text-primary-strong data-[state=active]:font-semibold text-[0.85rem] pt-2 pb-2 text-foreground/60">{{ t('game.tabs.playByPlay') }}</TabsTrigger>
                    <TabsTrigger value="team-stats" class="font-medium hover:text-foreground data-[state=active]:bg-primary/15 data-[state=active]:text-primary-strong data-[state=active]:font-semibold text-[0.85rem] pt-2 pb-2 text-foreground/60">{{ t('game.tabs.teamStats') }}</TabsTrigger>
                    <TabsTrigger value="advanced" class="font-medium hover:text-foreground data-[state=active]:bg-primary/15 data-[state=active]:text-primary-strong data-[state=active]:font-semibold text-[0.85rem] pt-2 pb-2 text-foreground/60">{{ t('game.tabs.advanced') }}</TabsTrigger>
                </TabsList>

                <!-- Box Score Tab -->
                <TabsContent value="box-score" class="mt-2">
                    <WinProbabilityCard
                        ref="wpCard"
                        :game-summary="gameSummary"
                        :what-if="whatIf"
                        @what-if-start="onWhatIfStart"
                        @flip="onFlip"
                        @play-out="onPlayOut"
                        @what-if-reset="whatIf.reset()"
                    />

                    <!-- Game Leaders -->
                    <GameLeaders
                        v-if="gameSummary.boxscore?.players"
                        :players="gameSummary.boxscore.players"
                        :leaders="gameSummary.leaders"
                        class="mb-2"
                    />

                    <!-- Player Stats Tables -->
                    <div v-if="gameSummary.boxscore?.players" class="space-y-2">
                        <div
                            v-for="(teamPlayers, index) in gameSummary.boxscore.players"
                            :key="teamPlayers.team.id"
                            class="player-stats-section"
                        >
                            <PlayerStatsTable
                                v-if="teamPlayers.statistics?.[0]?.names"
                                :team="teamPlayers.team"
                                :statistics="teamPlayers.statistics[0]"
                                :is-away-team="index === 0"
                            />
                            <div v-else class="text-center py-8 text-muted-foreground">
                                <p>{{ t('game.unavailable.teamPlayers', { team: teamPlayers.team.displayName }) }}</p>
                            </div>
                        </div>
                    </div>

                    <div v-else class="text-center py-12 text-muted-foreground">
                        <p>{{ t('game.unavailable.players') }}</p>
                    </div>
                </TabsContent>

                <!-- Play-by-Play Tab -->
                <TabsContent value="play-by-play" class="mt-4">
                    <PlayByPlay
                        v-if="gameSummary.plays && gameSummary.plays.length > 0"
                        :plays="gameSummary.plays"
                        :competitors="gameSummary.header?.competitions?.[0]?.competitors || []"
                        :wp-by-play-id="wpByPlayId"
                        :flippable="whatIf.flippable"
                        :flipped-id="whatIf.mode === 'ripple' ? whatIf.playId : null"
                        :replayable="whatIf.replayable"
                        :replayed-id="whatIf.mode === 'replay' ? whatIf.playId : null"
                        @flip="onPlayByPlayFlip"
                        @play-out="onPlayByPlayPlayOut"
                    />
                    <div v-else class="text-center py-12 text-muted-foreground">
                        <p>{{ t('game.unavailable.plays') }}</p>
                    </div>
                </TabsContent>

                <!-- Team Stats Tab -->
                <TabsContent value="team-stats" class="mt-4">
                    <TeamStatsComparison
                        v-if="gameSummary.boxscore?.teams"
                        :teams="gameSummary.boxscore.teams"
                    />
                    <div v-else class="text-center py-12 text-muted-foreground">
                        <p>{{ t('game.unavailable.teams') }}</p>
                    </div>
                </TabsContent>

                <!-- Advanced Stats Tab -->
                <TabsContent value="advanced" class="mt-4">
                    <AdvancedStats
                        v-if="gameSummary.boxscore"
                        :boxscore="gameSummary.boxscore"
                        :series="wpSeries"
                        :competitors="gameSummary.header?.competitions?.[0]?.competitors || []"
                        :final="final"
                    />
                    <div v-else class="text-center py-12 text-muted-foreground">
                        <p>{{ t('game.unavailable.advanced') }}</p>
                    </div>
                </TabsContent>
            </Tabs>
        </PageShell>
    </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useReducedMotion } from '@/composables/useDisplayPreferences';
import { useGameSummary } from '@/composables/useGameSummary';
import { useWhatIf, type FlipSource } from '@/composables/useWhatIf';
import { useAreaMessages } from '@/i18n';
import gameEn from '@/i18n/locales/en/game.json';
import { track } from '@/lib/analytics';
import { toIsoDate } from '@/utils/date';
import { summaryWpSeries, swingByPlayId } from '@/utils/winProbability';
import PageShell from '@/layouts/PageShell.vue';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import GameHeader from '@/components/BoxScore/GameHeader.vue';
import QuarterScores from '@/components/BoxScore/QuarterScores.vue';
import PlayerStatsTable from '@/components/BoxScore/PlayerStatsTable.vue';
import GameLeaders from '@/components/BoxScore/GameLeaders.vue';
import WinProbabilityCard from '@/components/BoxScore/WinProbabilityCard.vue';
import TeamStatsComparison from '@/components/BoxScore/TeamStatsComparison.vue';
import PlayByPlay from '@/components/BoxScore/PlayByPlay.vue';
import AdvancedStats from '@/components/BoxScore/AdvancedStats.vue';

const { t } = useAreaMessages(gameEn);
const route = useRoute();
const router = useRouter();
const gameId = route.params.gameId as string;

const { gameSummary, loading, error, isLive, fetchGameSummary } = useGameSummary(gameId);

const wpSeries = computed(() => (gameSummary.value ? summaryWpSeries(gameSummary.value) : []));
const wpByPlayId = computed(() => swingByPlayId(wpSeries.value));
const final = computed(() => gameSummary.value?.header?.competitions?.[0]?.status?.type?.state === 'post');

const tab = ref('box-score');
const whatIf = reactive(useWhatIf(gameSummary, wpSeries));
const wpCard = ref<InstanceType<typeof WinProbabilityCard> | null>(null);
const reduceMotion = useReducedMotion();

const onWhatIfStart = () => {
    whatIf.start();
    track('what_if_started');
};

const onFlip = async (playId: string, source: FlipSource) => {
    // Tapping the flip already shown changes nothing, so it isn't counted.
    if (whatIf.mode === 'ripple' && playId === whatIf.playId) return;
    track('what_if_flipped', { source });
    await whatIf.flip(playId);
};

const onPlayOut = async (playId: string) => {
    const edit = whatIf.replayable.get(playId);
    if (!edit || (whatIf.mode === 'replay' && playId === whatIf.playId)) return;
    track('what_if_replayed', { edit });
    await whatIf.playOut(playId);
};

const scrollToCard = () =>
    wpCard.value?.$el?.scrollIntoView?.({ behavior: reduceMotion.value ? 'instant' : 'smooth', block: 'start' });

// The chart and result are on the Box Score tab, so an edit from play-by-play
// goes there. The route updates first, so the card mounts with the edit. The
// tab's content mounts a moment after the switch, so wait for the card.
const showCard = async () => {
    tab.value = 'box-score';
    if (wpCard.value) {
        await nextTick();
        scrollToCard();
        return;
    }
    watch(wpCard, (card) => card && nextTick(scrollToCard), { once: true });
};

const onPlayByPlayFlip = async (playId: string) => {
    await onFlip(playId, 'play_by_play');
    await showCard();
};

const onPlayByPlayPlayOut = async (playId: string) => {
    await onPlayOut(playId);
    await showCard();
};

// Carries the game's date back to /scores so the scoreboard reopens on the
// same day rather than resetting to today - falls back to a bare navigation
// if the game's date isn't loaded yet (e.g. the error state before any
// fetch has succeeded).
const backToScores = () => {
    const gameDate = gameSummary.value?.header?.competitions?.[0]?.date;
    if (!gameDate) {
        router.push('/scores');
        return;
    }
    router.push({ name: 'scores', query: { date: toIsoDate(new Date(gameDate)) } });
};
</script>

<style scoped>
.box-score-view {
    min-height: 100vh;
}

.player-stats-section {
    scroll-margin-top: 2rem;
}
</style>
