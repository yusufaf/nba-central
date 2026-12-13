<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatFixed } from '@/i18n/format';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import SectionHeading from '@/components/layout/SectionHeading.vue';
import { USER_TEAM } from '@/sim/season';
import type { StandingRow } from '@/sim/standings';
import { formatGamesBehind, formatWinPercent } from '@/utils/standings';

defineProps<{
    rows: StandingRow[];
    // By team index; USER_TEAM is the user's.
    teams: { name: string; code: string; logo: string }[];
}>();

const { t } = useI18n();

const games = (row: StandingRow) => row.wins + row.losses;

// 0-0 has no percentage or points per game yet.
const NONE = '—';
const pct = (row: StandingRow) => (games(row) === 0 ? NONE : formatWinPercent(row.wins / games(row)));
const perGame = (points: number, row: StandingRow) => (games(row) === 0 ? NONE : formatFixed(points / games(row), 1));
const pyth = (row: StandingRow) => {
    if (games(row) === 0) return NONE;
    const wins = Math.round(row.expectedWins);
    return `${wins}-${games(row) - wins}`;
};
</script>

<template>
    <Card class="@container">
        <CardContent class="p-3">
            <SectionHeading class="mb-2">{{ t('sim.standings.title') }}</SectionHeading>
            <Table class="whitespace-nowrap tabular-nums">
                <TableHeader>
                    <TableRow class="text-xs uppercase text-foreground/60">
                        <TableHead class="h-9 px-2 w-8 text-right">#</TableHead>
                        <TableHead class="h-9 px-2">{{ t('sim.standings.team') }}</TableHead>
                        <TableHead class="h-9 px-2 text-right">{{ t('sim.standings.wins') }}</TableHead>
                        <TableHead class="h-9 px-2 text-right">{{ t('sim.standings.losses') }}</TableHead>
                        <TableHead class="h-9 px-2 hidden @min-[34rem]:table-cell text-right">{{ t('sim.standings.pct') }}</TableHead>
                        <TableHead class="h-9 px-2 text-right">{{ t('sim.standings.gb') }}</TableHead>
                        <TableHead class="h-9 px-2 hidden @min-[34rem]:table-cell text-right">{{ t('sim.standings.pf') }}</TableHead>
                        <TableHead class="h-9 px-2 hidden @min-[34rem]:table-cell text-right">{{ t('sim.standings.pa') }}</TableHead>
                        <TableHead class="h-9 px-2 text-right" :title="t('sim.standings.pythTitle')">
                            {{ t('sim.standings.pyth') }}
                        </TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    <TableRow
                        v-for="(row, index) in rows"
                        :key="row.team"
                        :data-testid="row.team === USER_TEAM ? 'season-standings-user' : 'season-standings-row'"
                        :class="row.team === USER_TEAM && 'bg-primary/15 font-semibold'"
                    >
                        <TableCell class="px-2 py-2 text-right text-foreground/60">{{ index + 1 }}</TableCell>
                        <TableCell class="px-2 py-2">
                            <div class="flex items-center gap-2 font-semibold">
                                <img
                                    v-if="teams[row.team]?.logo"
                                    :src="teams[row.team].logo"
                                    alt=""
                                    class="object-contain shrink-0 w-6 h-6"
                                />
                                <span class="@min-[34rem]:hidden">{{ teams[row.team]?.code }}</span>
                                <span class="hidden @min-[34rem]:inline">{{ teams[row.team]?.name }}</span>
                            </div>
                        </TableCell>
                        <TableCell class="px-2 py-2 text-right">{{ row.wins }}</TableCell>
                        <TableCell class="px-2 py-2 text-right">{{ row.losses }}</TableCell>
                        <TableCell class="px-2 py-2 hidden @min-[34rem]:table-cell text-right">{{ pct(row) }}</TableCell>
                        <TableCell class="px-2 py-2 text-right">{{ formatGamesBehind(row.gamesBack) }}</TableCell>
                        <TableCell class="px-2 py-2 hidden @min-[34rem]:table-cell text-right">
                            {{ perGame(row.pointsFor, row) }}
                        </TableCell>
                        <TableCell class="px-2 py-2 hidden @min-[34rem]:table-cell text-right">
                            {{ perGame(row.pointsAgainst, row) }}
                        </TableCell>
                        <TableCell class="px-2 py-2 text-right">{{ pyth(row) }}</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        </CardContent>
    </Card>
</template>
