import { afterEach, describe, expect, it, vi } from 'vitest';
import { runPlayoffJob } from '../../src/sim/playoffJob';
import { playLeadersRun, playPlayoffRun } from '../../src/sim/playoffRun';
import { playoffFormat, playPlayoffRounds } from '../../src/sim/playoffs';
import { scheduleSeason } from '../../src/sim/schedule';
import { playSeasonGames, withMatchups, type SeasonLeague } from '../../src/sim/season';
import { seasonLeaders } from '../../src/sim/summary';
import { modernEnv, team } from './fixtures';

const league: SeasonLeague = {
    teams: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((name) => team(name)),
    env: modernEnv,
};
const format = playoffFormat('NBA', 1970)!;
const ranking = [3, 1, 0, 2, 7, 6, 5, 4];
const rounds = { league, format, ranking, seed: 5, games: [], rounds: 2 };
const schedule = scheduleSeason(8, 20, 5);
const played = withMatchups(schedule, 0, playSeasonGames(league, schedule, 5, 0, schedule.length));
const leaders = { league, schedule, seed: 5, played };

class FakeWorker {
    static last: FakeWorker | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: { message: string }) => void) | null = null;
    terminate = vi.fn();
    posted: unknown = null;
    constructor() {
        FakeWorker.last = this;
    }
    postMessage(data: unknown) {
        this.posted = data;
    }
}

afterEach(() => {
    vi.unstubAllGlobals();
    FakeWorker.last = null;
});

describe('runPlayoffJob', () => {
    it('plays rounds or finds leaders, by kind', () => {
        expect(runPlayoffJob({ kind: 'rounds', ...rounds })).toEqual(
            playPlayoffRounds(league, format, ranking, 5, [], 2),
        );
        expect(runPlayoffJob({ kind: 'leaders', ...leaders })).toEqual(seasonLeaders(league, schedule, 5, played));
    });
});

describe('playPlayoffRun and playLeadersRun', () => {
    it('run on the main thread where there are no workers', async () => {
        vi.stubGlobal('Worker', undefined);
        expect(await playPlayoffRun(rounds).promise).toEqual(playPlayoffRounds(league, format, ranking, 5, [], 2));
        expect(await playLeadersRun(leaders).promise).toEqual(seasonLeaders(league, schedule, 5, played));
    });

    it('hand the job to a worker and end it once it answers', async () => {
        vi.stubGlobal('Worker', FakeWorker);
        const run = playPlayoffRun(rounds);
        const worker = FakeWorker.last!;
        expect(worker.posted).toEqual({ kind: 'rounds', ...rounds });
        worker.onmessage!({ data: [[0, 3, 4, 100, 90]] });
        await expect(run.promise).resolves.toEqual([[0, 3, 4, 100, 90]]);
        expect(worker.terminate).toHaveBeenCalledTimes(1);

        const lead = playLeadersRun(leaders);
        expect(FakeWorker.last!.posted).toEqual({ kind: 'leaders', ...leaders });
        FakeWorker.last!.onmessage!({ data: { points: null, rebounds: null, assists: null } });
        await expect(lead.promise).resolves.toEqual({ points: null, rebounds: null, assists: null });
    });

    it('end a worker that is no longer needed', () => {
        vi.stubGlobal('Worker', FakeWorker);
        playPlayoffRun(rounds).cancel();
        expect(FakeWorker.last!.terminate).toHaveBeenCalledTimes(1);
    });

    it('fail when the worker does', async () => {
        vi.stubGlobal('Worker', FakeWorker);
        const run = playLeadersRun(leaders);
        FakeWorker.last!.onerror!({ message: 'boom' });
        await expect(run.promise).rejects.toThrow('boom');
    });
});
