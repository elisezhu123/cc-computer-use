/**
 * Shared layer for the background modes (browser, native app). Each mode
 * supplies a Driver - the few primitives that actually deliver input to its
 * target - and this module provides the rest of the tool contract on top:
 * screenshot-relative coordinates, zoom, cursor tracking, computer_batch, and
 * result formatting. The desktop server (server.ts) predates this and keeps
 * its own dispatcher.
 */
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { type ScreenshotDims } from './coords.js';
import type { ScrollDirection } from './types.js';
export type MouseButton = 'left' | 'right' | 'middle';
/** Input primitives in the driver's own coordinate units (CSS px, window points). */
export interface Driver {
    /** A PNG of the target plus its size in driver units, and a label for the note. */
    capture(): Promise<{
        png: Buffer;
        width: number;
        height: number;
        label: string;
    }>;
    click(x: number, y: number, button: MouseButton, count: number, modifiersChord: string): Promise<void>;
    move(x: number, y: number): Promise<void>;
    mouseDown(x: number, y: number): Promise<void>;
    mouseUp(x: number, y: number): Promise<void>;
    drag(from: {
        x: number;
        y: number;
    }, to: {
        x: number;
        y: number;
    }): Promise<void>;
    type(text: string): Promise<void>;
    key(chord: string, repeat: number): Promise<void>;
    hold(chord: string, seconds: number): Promise<void>;
    scroll(x: number, y: number, direction: ScrollDirection, ticks: number): Promise<void>;
}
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
/** Tools every driver supports. */
export declare const DRIVER_TOOL_NAMES: ReadonlySet<string>;
/**
 * The desktop tool schemas, restricted to `names`, with the desktop-only
 * frontmost-gate wording removed (a background mode has no frontmost app).
 */
export declare function buildDriverTools(names: ReadonlySet<string>, installedAppNames?: readonly string[]): Tool[];
export declare function text(s: string): ToolResult;
export declare class DriverSession {
    readonly driver: Driver;
    /** The last screenshot, and the driver-unit size it was taken at. */
    lastScreenshot: {
        png: Buffer;
        dims: ScreenshotDims;
        width: number;
        height: number;
    } | null;
    /** Last pointer position in driver units. */
    cursor: {
        x: number;
        y: number;
    };
    /** Attach a screenshot to each screen-changing action (see autoScreenshot.ts). */
    autoScreenshot: boolean;
    autoScreenshotSettleMs: number;
    constructor(driver: Driver);
    /** Model-space (screenshot pixels) -> driver units. */
    toUnits(x: number, y: number): {
        x: number;
        y: number;
    };
    toModel(x: number, y: number): {
        x: number;
        y: number;
    };
    screenshot(): Promise<ToolResult>;
    /** One action; returns a one-line summary. Shared by single tools and computer_batch. */
    run(action: string, a: Record<string, unknown>): Promise<string>;
    /** Handles the DRIVER_TOOL_NAMES tools. Errors come back as isError results. */
    dispatch(name: string, args: Record<string, unknown>): Promise<ToolResult>;
    /** Adds the after-action screenshot when enabled. */
    withScreenshot(name: string, args: Record<string, unknown>, result: ToolResult): Promise<ToolResult>;
    private dispatchAction;
}
/** Policy errors keep their code prefix ("not_granted: ..."), as in desktop mode. */
export declare function errorResult(e: unknown): ToolResult;
//# sourceMappingURL=driverServer.d.ts.map