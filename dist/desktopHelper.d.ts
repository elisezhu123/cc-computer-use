/**
 * Typed access to native/desktop.swift, the desktop helper that does screen
 * capture, display geometry, mouse input and Accessibility hit testing in one long-lived process.
 *
 * The helper is an optimization, never a requirement: getDesktopHelper()
 * returns null when it is disabled (CU_NATIVE_HELPER=0), cannot be compiled,
 * or keeps dying, and every caller then uses the original cliclick /
 * screencapture path. (The frontmost-app check always uses lsappinfo: see
 * the note at the end of desktop.swift.)
 */
import { type HitResult } from './snap.js';
export interface HelperDisplay {
    /** CGDirectDisplayID. */
    id: number;
    name: string;
    isMain: boolean;
    /** Top-left in global logical points. */
    originX: number;
    originY: number;
    logicalWidth: number;
    logicalHeight: number;
    scaleFactor: number;
}
export interface HelperShot {
    png: Buffer;
    /** Names the full-resolution frame the helper kept for zoom. */
    frameId: number;
    /** The display's geometry at the moment of capture. */
    geometry: {
        originX: number;
        originY: number;
        logicalWidth: number;
        logicalHeight: number;
        scaleFactor: number;
    };
}
/** One on-screen window, as the helper's `windows` request lists it. */
export interface HelperWindow {
    /** CGWindowID. */
    id: number;
    bundleId: string;
    pid: number;
    /** Sanitized: window titles are supplied by the app. */
    title: string;
    /** Frame in global logical points. */
    x: number;
    y: number;
    w: number;
    h: number;
    /** Scale factor of the display under the window's centre. */
    scale: number;
    /** CGDirectDisplayID of that display. */
    displayId: number;
}
export interface DesktopHelper {
    displays(): Promise<HelperDisplay[]>;
    /**
     * On-screen windows of these apps, front to back across all of them.
     * Covered windows are listed; minimized ones and other Spaces' are not.
     */
    windows(bundleIds: readonly string[]): Promise<HelperWindow[]>;
    /**
     * One window on its own (windows covering it do not show), at tw x th.
     * The reply's geometry is the window's frame at the moment of capture.
     */
    windowShot(windowId: number, tw: number, th: number, minMs: number, maxMs: number): Promise<HelperShot>;
    cursor(): Promise<{
        x: number;
        y: number;
    }>;
    /** The display at tw x th, taken once the screen settles (0/0: at once). */
    shot(displayId: number, tw: number, th: number, minMs: number, maxMs: number): Promise<HelperShot>;
    /**
     * Crop of the full-resolution frame behind the shot with this frameId;
     * region is in that shot's pixels. Null when the helper no longer holds
     * that frame (it restarted, or a later shot replaced it).
     */
    zoom(frameId: number, region: readonly [number, number, number, number], ow: number, oh: number): Promise<Buffer | null>;
    /**
     * What Accessibility reports at a point and within `radius` of it. Never
     * throws: a failed or timed-out lookup is an empty result, so a click can
     * always go ahead without it.
     */
    hit(x: number, y: number, radius: number): Promise<HitResult>;
    /** Move, settle 50ms, click. button: 0 left, 1 right, 2 middle. flags: CGEventFlags. */
    click(button: 0 | 1 | 2, x: number, y: number, count: number, flags: number): Promise<void>;
    move(x: number, y: number): Promise<void>;
    /** Left button down / up at the current cursor position. */
    down(): Promise<void>;
    up(): Promise<void>;
    drag(from: {
        x: number;
        y: number;
    }, to: {
        x: number;
        y: number;
    }): Promise<void>;
    close(): void;
}
export interface HelperTransport {
    request(line: string): Promise<string>;
    close(): void;
}
export declare function helperEnabled(env?: NodeJS.ProcessEnv): boolean;
export declare function createDesktopHelper(t: HelperTransport): DesktopHelper;
/**
 * The shared helper, or null when it is disabled, cannot be built, or has
 * failed twice in a row at the process level.
 */
export declare function getDesktopHelper(): Promise<DesktopHelper | null>;
export declare function closeDesktopHelper(): void;
//# sourceMappingURL=desktopHelper.d.ts.map