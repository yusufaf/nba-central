import { runPlayoffJob, type PlayoffJob } from './playoffJob';

// Plays playoff rounds and replays the season for its leaders off the main
// thread: each is up to a hundred games or so.
self.onmessage = (event: MessageEvent<PlayoffJob>) => {
    self.postMessage(runPlayoffJob(event.data));
};
