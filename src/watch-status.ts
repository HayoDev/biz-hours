// Calls back whenever the status of a place changes, with one timer at a time.
import {
  type HoursInput,
  type OpenStatus,
  openStatus,
  type StatusOptions,
  toOpeningHours,
} from "./open-status";

// The timers of every host, and the parts of the DOM `document` and `window` used here.
declare function setTimeout(callback: () => void, ms: number): unknown;
declare function clearTimeout(timer: unknown): void;
interface Page {
  visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}
interface View {
  addEventListener(type: "pageshow" | "focus", listener: () => void): void;
  removeEventListener(type: "pageshow" | "focus", listener: () => void): void;
}

/** The longest wait of one timer; a longer one fires at once. */
const MAX_DELAY = 2_147_483_647;

/**
 * The options of `watchStatus`: those of `openStatus`, which is always asked about now.
 *
 * @example
 * import type { WatchOptions } from "biz-hours/status";
 *
 * const options: WatchOptions = { closingSoon: { minutes: 30 } };
 */
export type WatchOptions = Omit<StatusOptions, "at">;

/**
 * Calls `callback` with the status now, before returning, and again each time the state or the next
 * update differs, also after the page was hidden or the computer slept. Returns the function that stops the watch. Throws
 * what `openStatus` throws. A timer stays active until the returned function is called, even for
 * hours that never change, which keeps a Node process alive.
 *
 * @example
 * import { statusText, watchStatus } from "biz-hours/status";
 *
 * const stop = watchStatus(
 *   { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } },
 *   { closingSoon: { minutes: 30 } },
 *   (status) => console.log(statusText(status)),
 * );
 * stop();
 */
export function watchStatus(
  hours: HoursInput,
  options: WatchOptions,
  callback: (status: OpenStatus) => void,
): () => void {
  const place = toOpeningHours(hours);
  const { closingSoon, openingSoon } = options;
  const { document: page, window: view } = globalThis as { document?: Page; window?: View };
  let timer: unknown;
  let delivered = "";
  let stopped = false;

  const update = (): void => {
    if (stopped) return;
    clearTimeout(timer);
    const status = openStatus(place, { closingSoon, openingSoon });
    // With no next update, a change further ahead than can be named may still come into range.
    const wait = (status.nextUpdate?.getTime() ?? Infinity) - status.at.getTime();
    // Set before the callback, so that stopping from inside it clears this timer too.
    timer = setTimeout(update, Math.min(wait, MAX_DELAY));
    const key = `${status.state} ${status.nextUpdate?.getTime()}`;
    if (key === delivered) return;
    delivered = key;
    callback(status);
  };
  const onVisibility = (): void => {
    if (page?.visibilityState === "visible") update();
  };
  const stop = (): void => {
    stopped = true;
    clearTimeout(timer);
    page?.removeEventListener("visibilitychange", onVisibility);
    view?.removeEventListener("pageshow", update);
    view?.removeEventListener("focus", update);
  };

  page?.addEventListener("visibilitychange", onVisibility);
  // A page that stays visible through a sleep gets no `visibilitychange`.
  view?.addEventListener("pageshow", update);
  view?.addEventListener("focus", update);
  try {
    update();
  } catch (error) {
    // The caller gets no stop function, so nothing may stay behind.
    stop();
    throw error;
  }
  return stop;
}
