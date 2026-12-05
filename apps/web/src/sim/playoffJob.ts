import { playPlayoffRounds, type PlayoffFormat, type PlayoffGame } from './playoffs';
import type { ScheduledGame } from './schedule';
import type { PlayedGame, SeasonLeague } from './season';
import { seasonLeaders, type SeasonLeaders } from './summary';

// What the playoffs worker does. Apart from playoffRun.ts, so the worker never
// imports the module that starts it.

export type PlayoffJob =
    | {
          kind: 'rounds';
          league: SeasonLeague;
          format: PlayoffFormat;
          // Team indices in standings order.
          ranking: number[];
          seed: number;
          games: PlayoffGame[];
          rounds: number;
      }
    | { kind: 'leaders'; league: SeasonLeague; schedule: ScheduledGame[]; seed: number; played: PlayedGame[] };

export const runPlayoffJob = (job: PlayoffJob): PlayoffGame[] | SeasonLeaders =>
    job.kind === 'rounds'
        ? playPlayoffRounds(job.league, job.format, job.ranking, job.seed, job.games, job.rounds)
        : seasonLeaders(job.league, job.schedule, job.seed, job.played);
