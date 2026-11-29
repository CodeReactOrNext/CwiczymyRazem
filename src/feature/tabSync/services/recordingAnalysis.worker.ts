/// <reference lib="webworker" />

import { runTask, type WorkerTask } from "./recordingWorkerTasks";

/**
 * Off the main thread: a song's worth of samples is tens of millions of
 * values, and the timeline, the click and the drag all run on the main one.
 */
self.onmessage = (event: MessageEvent<WorkerTask & { id: number }>) => {
  const { id, ...task } = event.data;
  try {
    const { result, transfer } = runTask(task as WorkerTask);
    (self as unknown as Worker).postMessage({ id, ok: true, result }, transfer);
  } catch (error) {
    (self as unknown as Worker).postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
