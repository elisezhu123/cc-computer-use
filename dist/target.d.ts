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
{
    kind: 'display';
    displayId: number | null;
    reason: string;
}
/** Capture this window on its own. */
 | {
    kind: 'window';
    window: HelperWindow;
    reason: string;
};
/** The front-most window of an app, optionally matching a title. */
export declare function pickWindow(windows: readonly HelperWindow[], target: CaptureTarget): HelperWindow | null;
/**
 * With no target set: the frontmost app's display when that app is granted
 * (a display shot keeps menus and sheets in view), otherwise the front-most
 * window of any granted app, so a covered or background app is still what
 * the screenshot shows.
 *
 * `windows` holds the granted apps' windows, front to back.
 */
export declare function decideAuto(windows: readonly HelperWindow[], frontmost: string | null, granted: ReadonlySet<string>): CaptureDecision;
//# sourceMappingURL=target.d.ts.map