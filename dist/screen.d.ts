/**
 * Screenshot capture. Produces exactly what the model sees, and reports the
 * dimensions it produced so coords.ts has a basis to map against.
 *
 * Capture is by display index (see display.ts) - never implicit, because on a
 * multi-monitor machine the implicit capture is the main display and the model
 * may be reasoning about a different one.
 */
import type { ScreenshotDims } from './coords.js';
import type { AttachedDisplay } from './display.js';
import type { DesktopHelper, HelperWindow } from './desktopHelper.js';
import type { DisplayGeometry } from './coords.js';
export interface CapturedScreenshot {
    /** PNG bytes at exactly targetWidth x targetHeight. */
    data: Buffer;
    dims: ScreenshotDims;
    /** Where it was written if save_to_disk was set. */
    savedPath?: string;
    /**
     * Set when the desktop helper took this screenshot: names the
     * full-resolution frame it kept, for zoom. Absent for a screencapture frame.
     */
    frameId?: number;
}
/**
 * The display being captured is gone, or is no longer where or what the
 * server measured (moved, different resolution or scale). Coordinates mapped
 * with the old geometry would land in the wrong place, so the caller must
 * re-detect displays and require a new screenshot.
 */
export declare class DisplayChangedError extends Error {
    constructor(detail: string);
}
type ScreencaptureFn = (displayIndex: number) => Promise<{
    data: Buffer;
    dims: ScreenshotDims;
}>;
export interface CaptureOptions {
    /**
     * Wait for the screen to stop changing before capturing: at least minMs, at
     * most maxMs. Only the desktop helper can do this; without it the caller
     * sleeps a fixed time instead (see autoScreenshot.ts).
     */
    settle?: {
        minMs: number;
        maxMs: number;
    };
    saveToDiskPath?: string;
}
/**
 * Capture a display at the API's target size, so the server-side transcoder
 * early-returns and the model's pixel space is exactly what we can invert.
 *
 * With the desktop helper this is one in-process capture already scaled to the
 * target size. Without it: screencapture to a file, then sharp to resize.
 * Never upscales: targetImageSize returns the input size when it already fits.
 */
export declare function capture(display: AttachedDisplay, opts?: CaptureOptions, helper?: DesktopHelper | null, screencapture?: ScreencaptureFn): Promise<CapturedScreenshot>;
/** The window being captured closed, was minimized, or left this Space. */
export declare class WindowGoneError extends Error {
    constructor(detail: string);
}
export interface CapturedWindow extends CapturedScreenshot {
    /** The window's frame at capture time: what coordinates map onto. */
    geometry: Required<DisplayGeometry>;
}
/** Target image size for a window of w x h points at this scale. */
export declare function windowTargetSize(w: number, h: number, scale: number): [number, number];
/**
 * Capture one window on its own, at the API's target size for its frame.
 *
 * The frame is read from the reply, not trusted from the listing: when the
 * window was resized between the two, the image is retaken once at the new
 * size so the image's aspect matches the frame it maps onto.
 */
export declare function captureWindow(win: HelperWindow, helper: DesktopHelper, opts?: CaptureOptions): Promise<CapturedWindow>;
/**
 * Higher-resolution view of a region of the last full screenshot, for reading
 * small text. Read-only: it does NOT change the coordinate basis, which stays
 * the full-screen screenshot. Ported from the official `zoom` tool semantics.
 *
 * Given the desktop helper and the id of the frame it kept for that
 * screenshot, the crop comes from that full-resolution frame, so the zoom shows detail the downscaled
 * screenshot does not have. Otherwise (no helper, the helper restarted and
 * lost its frame, or a background mode whose screenshots are not the
 * desktop's) the screenshot itself is cropped and upscaled.
 */
export declare function zoomRegion(fullScreenshotPng: Buffer, region: readonly [number, number, number, number], helper?: DesktopHelper | null, frameId?: number): Promise<{
    data: Buffer;
    width: number;
    height: number;
}>;
export declare function readFileBuffer(path: string): Promise<Buffer>;
export {};
//# sourceMappingURL=screen.d.ts.map