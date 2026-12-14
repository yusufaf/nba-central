// Ripple prototype on one real game.
//   bun scripts/what-if/ripple.ts <gameId>           the flips that change the winner
//   bun scripts/what-if/ripple.ts <gameId> <playId>  one flip in detail
//   bun scripts/what-if/ripple.ts --find             the first corpus game decided by 1-2 points in regulation
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gameTimeline, type GamePlay, type GameTimeline } from '../../src/whatIf/plays';
import { decidingEdits, ripple, type ModelPoint, type RippleResult } from '../../src/whatIf/ripple';
import { fetchSummary, isFinished } from './espn';

const HERE = dirname(fileURLToPath(import.meta.url));

const periodName = (period: number) => (period <= 4 ? `Q${period}` : period === 5 ? 'OT' : `OT${period - 4}`);
const clock = (seconds: number) =>
    seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : seconds.toFixed(1);
const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const abbr = (timeline: GameTimeline, side: 'home' | 'away') => (side === 'home' ? timeline.homeAbbr : timeline.awayAbbr);

const result = (timeline: GameTimeline, r: RippleResult) => {
    const { homeScore, awayScore, tiedAtEnd } = r.edited;
    if (tiedAtEnd) return `the game goes to overtime at ${homeScore}-${awayScore}`;
    const homeWins = homeScore > awayScore;
    return `${homeWins ? timeline.homeAbbr : timeline.awayAbbr} win by ${Math.abs(homeScore - awayScore)}`;
};

const shotName = (play: GamePlay) => {
    if (play.shot?.kind === 'ft') return 'free throw';
    return play.shot?.points === 3 ? '3' : play.shot?.points === 2 ? '2' : 'shot';
};

const sentence = (timeline: GameTimeline, r: RippleResult, play: GamePlay) => {
    const verb = r.shot.made ? 'misses' : 'goes in';
    const andOne = r.andOne ? ' (no and-one)' : '';
    return `If that ${shotName(play)} ${verb}${andOne}, ${result(timeline, r)}.`;
};

const line = (timeline: GameTimeline, play: GamePlay) =>
    `${periodName(play.period).padEnd(3)} ${clock(play.secondsLeft).padStart(5)}  ${abbr(timeline, play.side!)}  ${play.text}`;

const findGame = async () => {
    const { games } = JSON.parse(readFileSync(join(HERE, 'corpus.json'), 'utf8')) as { games: string[] };
    for (const id of games) {
        const timeline = gameTimeline(await fetchSummary(id));
        const last = timeline?.plays.at(-1);
        if (last && last.period === 4 && Math.abs(last.homeScore - last.awayScore) <= 2) return id;
    }
    return null;
};

const wpAt = (series: ModelPoint[], playId: string) => series.find((p) => p.playId === playId)?.homeWp;

const main = async () => {
    const [first, playId] = process.argv.slice(2);
    if (!first) throw new Error('usage: ripple.ts <gameId> [playId] | --find');
    if (first === '--find') {
        console.log((await findGame()) ?? 'no corpus game decided by 1-2 points in regulation');
        return;
    }
    const summary = await fetchSummary(first);
    if (!isFinished(summary)) throw new Error(`${first} hasn't finished: ripple is post-game only`);
    const timeline = gameTimeline(summary);
    if (!timeline) throw new Error(`no teams in ${first}`);
    const last = timeline.plays.at(-1);
    if (!last) throw new Error(`no plays in ${first}`);
    const editable = timeline.plays.filter((p) => p.shot && p.side).length;
    console.log(
        `${timeline.awayAbbr} ${last.awayScore} @ ${timeline.homeAbbr} ${last.homeScore} (${periodName(last.period)} final), ` +
            `spread ${timeline.spreadKnown ? `${timeline.homeAbbr} ${timeline.spread > 0 ? '-' : '+'}${Math.abs(timeline.spread)}` : 'unknown'}, ` +
            `${editable} editable shots`,
    );

    if (!playId) {
        const edits = decidingEdits(timeline);
        console.log(`${edits.length} flips change the result, latest first:`);
        for (const r of edits) {
            const play = timeline.plays.find((p) => p.id === r.playId)!;
            console.log(`  ${line(timeline, play)}  ->  ${result(timeline, r)}${r.andOne ? ' (and-one removed)' : ''}  [${play.id}]`);
        }
        return;
    }

    const r = ripple(timeline, playId);
    const play = timeline.plays.find((p) => p.id === playId);
    if (!r || !play) throw new Error(`${playId} is not an editable shot in ${first}`);
    console.log(line(timeline, play));
    console.log(sentence(timeline, r, play));
    console.log(
        `Final: ${timeline.awayAbbr} ${r.original.awayScore}-${r.original.homeScore} ${timeline.homeAbbr} -> ` +
            `${timeline.awayAbbr} ${r.edited.awayScore}-${r.edited.homeScore} ${timeline.homeAbbr}` +
            (r.andOne ? ` (and-one free throw ${r.andOne.id} removed)` : ''),
    );
    console.log(`Our ${timeline.homeAbbr} win probability, real game vs edited:`);
    const checkpoints = [play, ...r.plays.filter((p, i, all) => p.elapsed > play.elapsed && all[i + 1]?.period !== p.period)];
    for (const point of checkpoints) {
        const original = wpAt(r.originalWp, point.id);
        const edited = wpAt(r.editedWp, point.id);
        const label = point === play ? 'after the edited play' : `end of ${periodName(point.period)}`;
        console.log(`  ${label.padEnd(22)} ${pct(original ?? NaN).padStart(6)} -> ${pct(edited ?? NaN).padStart(6)}`);
    }
};

await main();
