/**
 * Helpers for keeping event handlers (especially `<input type="file" className="hidden">`)
 * below Chrome's INP (Interaction to Next Paint) threshold by returning from the
 * handler in < 1 ms and yielding to the browser between heavy main-thread steps.
 */

interface SchedulerLike {
  yield?: () => Promise<void>;
}

/**
 * Yields back to the main thread so pending input events and paints can run.
 * Uses Prioritized Task Scheduling (`scheduler.yield()`) when available.
 */
export async function yieldToMain(): Promise<void> {
  const sched = (globalThis as { scheduler?: SchedulerLike }).scheduler;
  if (sched && typeof sched.yield === "function") {
    await sched.yield();
    return;
  }
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Yields until after the next animation frame (with a 50 ms fallback so hidden
 * or background tabs never stall). Ideal before synchronous decoding or canvas work.
 */
export async function yieldToNextPaint(): Promise<void> {
  if (
    typeof window !== "undefined" &&
    typeof window.requestAnimationFrame === "function" &&
    (typeof document === "undefined" || document.visibilityState !== "hidden")
  ) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const fallback = window.setTimeout(done, 50);
      window.requestAnimationFrame(() => {
        window.clearTimeout(fallback);
        window.setTimeout(done, 0);
      });
    });
    return;
  }
  await yieldToMain();
}

/**
 * Schedules file-input follow-up work on a new macrotask so the DOM `change`
 * handler returns immediately and never blocks UI updates inside INP measurement.
 * Always capture `e.target.files` and clear `e.target.value = ""` synchronously
 * BEFORE calling `deferInputTask`.
 */
export function deferInputTask(task: () => void | Promise<void>): void {
  setTimeout(() => {
    void task();
  }, 0);
}

/**
 * Yields past the current interaction paint frame (`rAF -> setTimeout(0)`)
 * before invoking `task`, returning a cancel handle for effect/unmount cleanup.
 * Keeps heavy UI mounts (dialogs, tabs, large lists) below Chrome's INP budget.
 */
export function deferAfterPaint(task: () => void): () => void {
  let cancelled = false;
  let rafId = 0;
  let timerId = 0;
  const run = () => {
    timerId = 0;
    if (!cancelled) task();
  };
  if (
    typeof window !== "undefined" &&
    typeof window.requestAnimationFrame === "function" &&
    (typeof document === "undefined" || document.visibilityState !== "hidden")
  ) {
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      if (!cancelled) {
        timerId = window.setTimeout(run, 0);
      }
    });
  } else {
    timerId = window.setTimeout(run, 0);
  }
  return () => {
    cancelled = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (timerId) window.clearTimeout(timerId);
  };
}
