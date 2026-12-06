/**
 * Which window or display a screenshot captures.
 *
 * A display screenshot shows whatever is on top. When the app being worked on
 * is covered, on another monitor, or not frontmost (the model is often
 * started from a terminal or the Claude app, which is then in front), that is
 * the desktop or some other app - and the model clicks on a picture of the
 * wrong thing. These rules pick the granted app's own window instead.
 *
 * Pure: the window list comes from the desktop helper.
 */

import type { HelperWindow } from './desktopHelper.js';

/** A screenshot target the model asked for; it stays until changed. */
export interface CaptureTarget {
  bundleId: string;
  /** Case-insensitive substring of the window title. */
  title?: string;
}

export type CaptureDecision =
  /** Capture the display (its index in ctx.displays, or the active one when null). */
  | { kind: 'display'; displayId: number | null; reason: string }
  /** Capture this window on its own. */
  | { kind: 'window'; window: HelperWindow; reason: string };

/** The front-most window of an app, optionally matching a title. */
export function pickWindow(windows: readonly HelperWindow[], target: CaptureTarget): HelperWindow | null {
  const want = target.title?.trim().toLowerCase();
  return (
    windows.find(
      (w) => w.bundleId === target.bundleId && (!want || w.title.toLowerCase().includes(want)),
    ) ?? null
  );
}

/**
 * With no target set: the frontmost app's display when that app is granted
 * (a display shot keeps menus and sheets in view), otherwise the front-most
 * window of any granted app, so a covered or background app is still what
 * the screenshot shows.
 *
 * `windows` holds the granted apps' windows, front to back.
 */
export function decideAuto(
  windows: readonly HelperWindow[],
  frontmost: string | null,
  granted: ReadonlySet<string>,
): CaptureDecision {
  if (frontmost && granted.has(frontmost)) {
    const own = windows.find((w) => w.bundleId === frontmost);
    return {
      kind: 'display',
      displayId: own ? own.displayId : null,
      reason: own ? `the display showing ${frontmost}` : 'the active display',
    };
  }
  const first = windows[0];
  if (first) {
    return {
      kind: 'window',
      window: first,
      reason: `${frontmost ?? 'another app'} is in front and not granted, so this is the front-most granted window`,
    };
  }
  return { kind: 'display', displayId: null, reason: 'no granted app has a visible window' };
}
