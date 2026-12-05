export interface WorkerRun<T> {
    promise: Promise<T>;
    // Ends the worker; the promise then never settles.
    cancel: () => void;
}

/**
 * Sends `request` to the worker `create` starts, or runs `fallback` on the
 * main thread where workers aren't available (tests, very old browsers). A
 * worker per request: cancel a run that a newer one replaces, or it keeps
 * playing. `create` must hold the `new Worker(new URL(..., import.meta.url))`
 * expression itself, since Vite only bundles workers it can see written out.
 */
export const runInWorker = <Req, Res>(
    create: () => Worker,
    request: Req,
    fallback: (request: Req) => Res,
    label: string,
): WorkerRun<Res> => {
    let worker: Worker;
    try {
        worker = create();
    } catch {
        return { promise: Promise.resolve(fallback(request)), cancel: () => {} };
    }
    const promise = new Promise<Res>((resolve, reject) => {
        worker.onmessage = (event: MessageEvent<Res>) => {
            worker.terminate();
            resolve(event.data);
        };
        worker.onerror = (event) => {
            worker.terminate();
            reject(new Error(event.message || `The ${label} worker failed`));
        };
        worker.postMessage(request);
    });
    return { promise, cancel: () => worker.terminate() };
};
