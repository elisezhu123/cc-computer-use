/**
 * The computer-use server: session state, the dispatcher, and the MCP wiring.
 *
 * Structure follows the official package: tools.ts owns the schemas, this file
 * owns execution. Every input action passes through `guard()` exactly once, so
 * there is a single place where the frontmost-app gate and the key blocklist
 * are enforced - including per-action inside computer_batch.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { type AttachedDisplay } from './display.js';
import { type DisplayGeometry, type ScreenshotDims } from './coords.js';
import { type CaptureTarget } from './target.js';
import type { InstalledApp } from './types.js';
import { type DesktopHelper } from './desktopHelper.js';
import { type SessionState } from './policy.js';
/** What a screenshot's pixels map onto. */
export interface ScreenshotBasis {
    /** The captured area in global logical points: a display, or one window's frame. */
    geometry: DisplayGeometry;
    /** Set for a display screenshot: that display's index in ctx.displays. */
    displayIndex?: number;
    /** Set for a window screenshot. */
    window?: {
        id: number;
        bundleId: string;
        title: string;
    };
}
export interface LastScreenshot {
    png: Buffer;
    dims: ScreenshotDims;
    frameId?: number;
    /** Absent in older callers and tests: the active display is the basis. */
    basis?: ScreenshotBasis;
}
/** The last zoom of the current screenshot, for coordinates read from it. */
export interface LastZoom {
    /** [x0, y0, x1, y1] in screenshot pixels. */
    region: [number, number, number, number];
    width: number;
    height: number;
}
export interface ServerContext {
    displays: AttachedDisplay[];
    activeDisplayIndex: number;
    session: SessionState;
    /** Pixel space of the last full screenshot - the basis for ALL coordinates. */
    lastScreenshot: LastScreenshot | null;
    /** Cleared by every screenshot: a zoom only maps onto the screenshot it was taken of. */
    lastZoom?: LastZoom | null;
    /** The app window screenshots capture, set by `screenshot` with `app`. */
    captureTarget?: CaptureTarget | null;
    /** switch_display picked a display: screenshots stop following the frontmost app's display. */
    displayPinned?: boolean;
    /** Bring an app to the front; defaults to activateApp. Injected by tests. */
    activate?: (bundleId: string) => Promise<void>;
    /**
     * Set when the display configuration changed under the last screenshot.
     * Coordinates are refused until a new screenshot replaces it: without a
     * basis they would be used as raw points on whatever display is now main.
     */
    basisStale?: boolean;
    installed: InstalledApp[];
    installedNames: string[];
    /** Attach a screenshot to screen-changing actions; defaults to CU_AUTO_SCREENSHOT. */
    autoScreenshot?: boolean;
    /**
     * The desktop helper to use: null forces the cliclick/screencapture path,
     * undefined (the default) uses the shared helper when it is available.
     */
    helper?: DesktopHelper | null;
    /** The frontmost app's bundle ID; defaults to asking LaunchServices. Injected by tests. */
    frontmost?: () => Promise<string | null>;
}
/**
 * A coordinate in screenshot pixels. With fromZoom it was read from the last
 * zoom image and is mapped back, keeping the zoom's sub-pixel precision.
 */
export declare function screenCoord(coord: readonly number[], fromZoom: boolean, zoom: LastZoom | null | undefined): [number, number];
/** Map model-space coords to cliclick logical points against the last screenshot. */
export declare function toLogical(ctx: ServerContext, x: number, y: number, shot?: LastScreenshot | null): {
    x: number;
    y: number;
};
/**
 * Turn a screenshot coordinate into the point to click, using Accessibility
 * to see what is there. A point in the gap next to a control moves onto the
 * control (see snap.ts); either way `note` says what was hit, so the model
 * learns of a miss from this result instead of from the next screenshot.
 *
 * Without the helper, or when the lookup returns nothing, the point is used
 * as given and the note is empty.
 */
export declare function resolveClick(ctx: ServerContext, model: readonly [number, number], helper: DesktopHelper | null, frontmostBundleId: string | null, shot?: LastScreenshot | null): Promise<{
    point: {
        x: number;
        y: number;
    };
    note: string;
    snappedTo: {
        x: number;
        y: number;
    } | null;
}>;
/** MCP content blocks we emit. Typed explicitly so a mixed text+image result
 * is expressible without fighting literal inference at every return site. */
export type ContentBlock = {
    type: 'text';
    text: string;
} | {
    type: 'image';
    data: string;
    mimeType: string;
};
export interface ToolResult {
    content: ContentBlock[];
    isError?: boolean;
}
/** What the model may ask of one screenshot call. */
export interface ScreenshotRequest {
    /** Capture only this granted app's window, from now on. */
    app?: string;
    /** Title substring choosing among the app's windows. */
    window?: string;
    /** 'display': the whole display from now on. 'auto': drop the app target. */
    target?: string;
}
export declare function dispatch(ctx: ServerContext, name: string, args: Record<string, unknown>): Promise<ToolResult>;
/** Machine facts shared by every session: measured once, never per request. */
export interface ServerEnvironment {
    displays: AttachedDisplay[];
    installed: InstalledApp[];
}
export declare function loadEnvironment(): Promise<ServerEnvironment>;
/**
 * One MCP Server with its own session state (allowlist, grants, screenshot
 * basis). The HTTP gateway calls this once per client session with a shared
 * environment, so no client inherits another's grants.
 */
export declare function createServer(env?: ServerEnvironment): Promise<{
    server: Server;
    ctx: ServerContext;
}>;
export declare function main(): Promise<void>;
//# sourceMappingURL=server.d.ts.map