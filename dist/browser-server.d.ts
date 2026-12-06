#!/usr/bin/env node
/**
 * Browser mode: the same computer-use tool contract, driving an isolated
 * Chrome through the DevTools protocol (Playwright) instead of the system
 * mouse and keyboard.
 *
 * Input is delivered to the page itself, so it never moves the user's cursor,
 * never needs the window to be frontmost, and keeps working while the window
 * is covered, minimized, or headless. The browser runs with its own profile
 * (~/.cache/computer-use-mcp/browser-profile), so it starts without the user's
 * logins and cookies.
 *
 * Coordinates work as in desktop mode: pixels of the most recent screenshot.
 * The screenshot is the page viewport, resized to the API target size when the
 * viewport is larger, and mapped back to CSS pixels here.
 *
 * Environment:
 *   CU_BROWSER_PATH      Chrome/Chromium executable (default: installed Google Chrome)
 *   CU_BROWSER_HEADLESS  1 to run without a window
 *   CU_BROWSER_VIEWPORT  WIDTHxHEIGHT in CSS pixels (default 1280x800)
 *   CU_BROWSER_PROFILE   profile directory (default ~/.cache/computer-use-mcp/browser-profile)
 *   CU_BROWSER_START_URL page opened on launch (default about:blank)
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { type Tool } from '@modelcontextprotocol/sdk/types.js';
import { type Page } from 'playwright-core';
import { DriverSession, type Driver, type MouseButton, type ToolResult } from './driverServer.js';
import type { ScrollDirection } from './types.js';
export interface BrowserConfig {
    executablePath?: string;
    headless: boolean;
    viewport: {
        width: number;
        height: number;
    };
    profileDir: string;
    startUrl: string;
}
export declare function configFromEnv(env?: NodeJS.ProcessEnv): BrowserConfig;
export declare function buildBrowserTools(): Tool[];
declare class BrowserDriver implements Driver {
    readonly config: BrowserConfig;
    private context;
    private launching;
    constructor(config: BrowserConfig);
    private launch;
    page(): Promise<Page>;
    close(): Promise<void>;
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
    navigate(url: string): Promise<void>;
}
export declare class BrowserSession extends DriverSession {
    readonly config: BrowserConfig;
    readonly driver: BrowserDriver;
    constructor(config: BrowserConfig);
    page(): Promise<Page>;
    close(): Promise<void>;
}
export declare function dispatchBrowser(s: BrowserSession, name: string, args: Record<string, unknown>): Promise<ToolResult>;
export declare function createBrowserServer(config?: BrowserConfig): {
    server: Server;
    session: BrowserSession;
};
export declare function main(): Promise<void>;
export {};
//# sourceMappingURL=browser-server.d.ts.map