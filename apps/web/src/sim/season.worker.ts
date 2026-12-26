import { playSeasonGames } from './season';
import type { SeasonRunRequest } from './seasonRun';

// Plays a season's games off the main thread: a whole season is over a
// thousand games, long enough to stall the page.
self.onmessage = (event: MessageEvent<SeasonRunRequest>) => {
    const { league, schedule, seed, from, to } = event.data;
    self.postMessage(playSeasonGames(league, schedule, seed, from, to));
};
