/**
 * Key names for browser mode: the model-facing chord vocabulary (the same one
 * input.ts maps onto cliclick) translated to Playwright's KeyboardEvent.key
 * names. "cmd+shift+Down" -> modifiers ["Meta", "Shift"], keys ["ArrowDown"].
 */
export interface BrowserChord {
    modifiers: string[];
    keys: string[];
}
export declare function toBrowserKey(key: string): string;
export declare function parseBrowserChord(chord: string): BrowserChord;
//# sourceMappingURL=browserKeys.d.ts.map