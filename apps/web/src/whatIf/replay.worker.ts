import { playReplayJob, type ReplayJob } from './replayJob';

// Plays the replays off the main thread: from the first quarter they take
// about a third of a second.
self.onmessage = (event: MessageEvent<ReplayJob>) => {
    self.postMessage(playReplayJob(event.data));
};
