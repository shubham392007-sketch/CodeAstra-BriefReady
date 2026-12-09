type RenderJob = {
  promise: Promise<unknown>;
  run: () => Promise<void>;
  thumbnail: boolean;
  users: number;
  started: boolean;
};

const jobs = new Map<string, RenderJob>();
let active = 0;
let activeThumbnails = 0;

export class PreviewQueueFullError extends Error {}

function drain() {
  while (active < 2) {
    const pending = [...jobs.values()].filter((job) => !job.started && job.users > 0);
    const job = pending.find((entry) => !entry.thumbnail) ??
      (activeThumbnails === 0 ? pending[0] : undefined);
    if (!job) return;
    job.started = true;
    const thumbnail = job.thumbnail;
    active++;
    if (thumbnail) activeThumbnails++;
    void job.run().finally(() => {
      active--;
      if (thumbnail) activeThumbnails--;
      drain();
    });
  }
}

export function enqueuePreviewRender<T>(
  key: string, work: () => Promise<T>, thumbnail: boolean, signal?: AbortSignal
): Promise<T> {
  signal?.throwIfAborted();
  let job = jobs.get(key);
  if (!job) {
    if (jobs.size >= 160) throw new PreviewQueueFullError("Preview renderer is busy. Try again shortly.");
    let resolve!: (value: unknown) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<unknown>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    job = {
      promise, thumbnail, users: 0, started: false,
      run: async () => {
        try {
          resolve(await work());
        } catch (error) {
          reject(error);
        } finally {
          jobs.delete(key);
        }
      },
    };
    jobs.set(key, job);
  } else if (!job.started && !thumbnail) {
    job.thumbnail = false;
  }
  const shared = job;
  shared.users++;
  return new Promise<T>((resolve, reject) => {
    const release = () => {
      signal?.removeEventListener("abort", cancel);
      shared.users--;
    };
    const cancel = () => {
      release();
      if (!shared.started && shared.users === 0) jobs.delete(key);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", cancel, { once: true });
    shared.promise.then((value) => {
      if (signal?.aborted) return;
      release();
      resolve(value as T);
    }, (error) => {
      if (signal?.aborted) return;
      release();
      reject(error);
    });
    drain();
  });
}
