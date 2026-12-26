import { playSeries } from './series';
import type { OddsRequest } from './odds';

// Plays the "you win X%" series off the main thread: 1,000 games take a few
// hundred milliseconds, long enough to stall the page.
self.onmessage = (event: MessageEvent<OddsRequest>) => {
    const { input, games, seed } = event.data;
    self.postMessage(playSeries(input, games, seed));
};
