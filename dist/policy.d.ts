/**
 * Permission policy: session allowlist, frontmost-app gate, app tiers, and the
 * system-key blocklist.
 *
 * This is the layer the old server had none of. Without it any tool call can
 * act on any application, including apps that execute arbitrary shell commands
 * or manage credentials - so the model's own judgement is the only boundary,
 * which is not a boundary.
 *
 * The gate is enforced on EVERY input action (including each action inside
 * computer_batch), not once per session: a click can open an app that was
 * never granted, and the next action would then be operating on it.
 */
export type AppTier = 'full' | 'click' | 'read';
/**
 * Tiers are opt-in. By default every granted app is fully interactive -
 * browsers included - so the allowlist, the frontmost gate and the system-key
 * blocklist are the boundary. Set CU_STRICT_APP_TIERS=1 to restore the
 * official build's restrictions: browsers view-only, shells click-only.
 */
export declare const STRICT_APP_TIERS: boolean;
export declare function tierForApp(bundleId: string | null, strict?: boolean): AppTier;
export declare function normalizeKeySequence(seq: string): string;
/**
 * True if the chord would fire a blocked OS shortcut.
 *
 * Checks mods + EACH non-modifier key individually, not just the joined
 * string: `cmd+q+a` sends Cmd, then Q (Cmd+Q fires, quitting the app), then A.
 * Matching only "meta+q+a" would miss it.
 */
export declare function isSystemKeyCombo(chord: string): boolean;
export interface GrantFlags {
    clipboardRead: boolean;
    clipboardWrite: boolean;
    systemKeyCombos: boolean;
}
export interface SessionState {
    /** Bundle IDs the user allowed, or null when request_access was never called. */
    allowedBundleIds: Set<string> | null;
    /** Display names the user asked for, kept for reporting. */
    requestedNames: string[];
    grants: GrantFlags;
    /** Resolved bundle ID -> tier, frozen at request_access time. */
    tiers: Map<string, AppTier>;
}
export declare function newSession(): SessionState;
export declare class PolicyError extends Error {
    readonly code: 'not_granted' | 'denied_tier' | 'needs_flag' | 'needs_access' | 'bad_request';
    constructor(message: string, code: 'not_granted' | 'denied_tier' | 'needs_flag' | 'needs_access' | 'bad_request');
}
/**
 * The frontmost-app gate. Called before every input action.
 *
 * `actionKind` decides which tier restriction applies (strict mode only, see
 * tierForApp): a 'read'-tier app refuses every interaction; a 'click'-tier
 * app allows clicking and scrolling but refuses typing and keys.
 */
export declare function assertActionAllowed(session: SessionState, frontmostBundleId: string | null, actionKind: 'read' | 'click' | 'type' | 'key' | 'scroll' | 'clipboard_read' | 'clipboard_write'): void;
/** Key-chord gate, separate from the app gate. */
export declare function assertChordAllowed(session: SessionState, chord: string): void;
//# sourceMappingURL=policy.d.ts.map