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
import { type ScreenshotDims } from './coords.js';
import type { InstalledApp } from './types.js';
import { type DesktopHelper } from './desktopHelper.js';
import { type SessionState } from './policy.js';
export interface ServerContext {
    displays: AttachedDisplay[];
    activeDisplayIndex: number;
    session: SessionState;
    /** Pixel space of the last full screenshot - the basis for ALL coordinates. */
    lastScreenshot: {
        png: Buffer;
        dims: ScreenshotDims;
        frameId?: number;
    } | null;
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
/** Map model-space coords to cliclick logical points against the last screenshot. */
export declare function toLogical(ctx: ServerContext, x: number, y: number): {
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
export declare function resolveClick(ctx: ServerContext, model: readonly [number, number], helper: DesktopHelper | null, frontmostBundleId: string | null): Promise<{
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