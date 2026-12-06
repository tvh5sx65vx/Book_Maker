import type { ScanMode } from "../types";
export { adaptiveThreshold, blendThreshold, detectDocumentBounds, detectDocumentCorners } from "./imageMath";

export async function processImage(
  source: Blob,
  mode: ScanMode,
  crop: { top: number; right: number; bottom: number; left: number },
  rotation: number,
  intensity: number,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  if (typeof Worker === "undefined") throw new Error("Background image processing is not supported in this browser.");
  return new Promise((resolve, reject) => {
    let worker: Worker | undefined;
    let finished = false;
    const cleanup = () => {
      if (finished) return false;
      finished = true;
      worker?.terminate();
      signal?.removeEventListener("abort", abort);
      if (worker) {
        activeWorkers--;
        waitingWorkers.shift()?.();
      }
      return true;
    };
    const abort = () => {
      cleanup();
      reject(new DOMException("Page processing was cancelled.", "AbortError"));
    };
    const start = () => {
      if (signal?.aborted) {
        waitingWorkers.shift()?.();
        return;
      }
      let nextWorker: Worker;
      try {
        nextWorker = new Worker(new URL("../workers/image.worker.ts", import.meta.url), { type: "module" });
      } catch (error) {
        finished = true;
        signal?.removeEventListener("abort", abort);
        reject(error instanceof Error ? error : new Error("Could not start background image processing."));
        waitingWorkers.shift()?.();
        return;
      }
      worker = nextWorker;
      activeWorkers++;
      nextWorker.onmessage = (event: MessageEvent<{ progress?: number; image?: Blob; error?: string }>) => {
        if (finished) return;
        if (typeof event.data.progress === "number") onProgress(event.data.progress);
        if (event.data.image) {
          if (cleanup()) resolve(event.data.image);
        } else if (event.data.error) {
          if (cleanup()) reject(new Error(event.data.error));
        }
      };
      nextWorker.onerror = () => {
        if (cleanup()) reject(new Error("Background image processing failed."));
      };
      try {
        nextWorker.postMessage({ source, mode, crop, rotation, intensity });
      } catch (error) {
        if (cleanup()) reject(error instanceof Error ? error : new Error("Could not send image to the worker."));
      }
    };
    if (signal?.aborted) {
      reject(new DOMException("Page processing was cancelled.", "AbortError"));
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });
    if (activeWorkers < MAX_ACTIVE_WORKERS) start();
    else waitingWorkers.push(start);
  });
}

const MAX_ACTIVE_WORKERS = 2;
let activeWorkers = 0;
const waitingWorkers: Array<() => void> = [];
