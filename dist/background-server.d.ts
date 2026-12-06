#!/usr/bin/env node
/**
 * Native background mode (experimental): drive one granted macOS app without
 * moving the user's cursor or needing the app in front.
 *
 * Input goes straight to the target process (CGEventPostToPid via
 * native/background.swift; buttons and other controls are pressed through
 * Accessibility), and an agent cursor overlay shows where the agent acts
 * while the user's own cursor stays put. Screenshots capture just that app's window
 * (`screencapture -l`), even while other windows cover it. Coordinates are
 * pixels of that window screenshot.
 *
 * Limits: whether an app acts on events it receives while in the background is
 * up to the app. Keyboard input and typing work in many apps; clicks are often
 * ignored by apps that only accept mouse events for their key window. Use
 * browser mode for web pages, or a virtual machine for full reliability.
 *
 * The session allowlist, strict tiers (CU_STRICT_APP_TIERS) and the system-key
 * blocklist apply as in desktop mode, checked against the target app rather
 * than the frontmost one.
 */
import { type Tool } from '@modelcontextprotocol/sdk/types.js';
import { DriverSession, type Driver, type MouseButton, type ToolResult } from './driverServer.js';
import { type SessionState } from './policy.js';
import type { InstalledApp, ScrollDirection } from './types.js';
export interface HelperLike {
    request(line: string): Promise<string>;
    close(): void;
}
interface Target {
    bundleId: string;
    pid: number;
}
type ActionKind = 'click' | 'type' | 'key' | 'scroll';
export declare class NativeDriver implements Driver {
    readonly helper: HelperLike;
    private readonly captureWindow;
    target: Target | null;
    /** Called before every input with its kind; throws to refuse. */
    gate: (kind: ActionKind, chord?: string) => void;
    constructor(helper: HelperLike, captureWindow?: (windowId: number) => Promise<Buffer>);
    private requireTarget;
    /** The target's front window: id and global origin/size in points. */
    window(): Promise<{
        id: number;
        x: number;
        y: number;
        w: number;
        h: number;
    }>;
    /** Window-local point -> global point, against the window's current position. */
    private global;
    private mouse;
    private keyEvent;
    capture(): Promise<{
        png: Buffer<ArrayBufferLike>;
        width: number;
        height: number;
        label: string;
    }>;
    click(x: number, y: number, button: MouseButton, count: number, chord: string): Promise<void>;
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
    type(value: string): Promise<void>;
    key(chord: string, repeat: number): Promise<void>;
    hold(chord: string, seconds: number): Promise<void>;
    scroll(x: number, y: number, direction: ScrollDirection, ticks: number): Promise<void>;
}
export declare function buildBackgroundTools(installedAppNames?: readonly string[]): Tool[];
export declare class BackgroundSession extends DriverSession {
    readonly installed: InstalledApp[];
    private readonly launchHidden;
    readonly driver: NativeDriver;
    readonly policy: SessionState;
    constructor(helper: HelperLike, installed?: InstalledApp[], captureWindow?: (windowId: number) => Promise<Buffer>, launchHidden?: (bundleId: string) => Promise<void>);
    openApplication(want: string): Promise<string>;
    dispatchAll(name: string, args: Record<string, unknown>): Promise<ToolResult>;
}
export declare function main(): Promise<void>;
export {};
//# sourceMappingURL=background-server.d.ts.map