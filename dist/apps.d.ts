/**
 * App enumeration, frontmost detection, and activation.
 *
 * Enumeration and activation use different mechanisms on purpose. mdfind
 * (Spotlight) gives the full installed set across /Applications and
 * ~/Applications, which is what request_access needs to resolve display names.
 * But Spotlight is often slow or disabled, so the frontmost check - which runs
 * before EVERY input action - asks LaunchServices directly via lsappinfo,
 * falling back to System Events.
 */
import type { InstalledApp, RunningApp } from './types.js';
/**
 * Parse `mdfind -attr kMDItemCFBundleIdentifier` output. Each line is
 * "<path>   kMDItemCFBundleIdentifier = <id>", with "(null)" when Spotlight
 * has no bundle ID for the item.
 */
export declare function parseMdfindBundleIds(stdout: string): {
    path: string;
    bundleId: string | null;
}[];
/**
 * Enumerate installed applications. Timed by the caller (the tool description
 * is a nice-to-have, not a startup dependency).
 *
 * One mdfind per root returns paths and bundle IDs together; `defaults read`
 * is only spawned for the few bundles Spotlight has no ID for, and those run
 * concurrently. Reading every bundle with `defaults` serially cost one process
 * per installed app at startup.
 */
export declare function listInstalledApps(): Promise<InstalledApp[]>;
/** Parse `lsappinfo info -only bundleid` output: "CFBundleIdentifier"="com.x". */
export declare function parseLsappinfoBundleId(stdout: string): string | null;
/** Bundle ID of the frontmost application, or null if undeterminable. */
export declare function getFrontmostBundleId(): Promise<string | null>;
export declare function listRunningApps(): Promise<RunningApp[]>;
/**
 * Resolve a requested app to a bundle ID.
 *
 * Enumerated apps are checked first (fast, exact). On a miss the request is
 * treated as a bundle ID and looked up in Spotlight directly - this is what
 * finds system apps outside the enumeration roots, Finder being the one that
 * matters in practice (it lives in /System/Library/CoreServices).
 *
 * A name that matches nothing returns null so the caller can report which
 * requests failed, rather than silently granting an empty set.
 */
export declare function resolveApp(request: string, installed: readonly InstalledApp[]): Promise<string | null>;
/** Bring an app to the front, launching it if necessary. */
export declare function activateApp(bundleId: string): Promise<void>;
/**
 * Sanitize the app list for inclusion in the request_access tool description.
 *
 * Two concerns: noise (Spotlight returns XPC helpers and daemons) and
 * prompt-injection hardening - app display names are attacker-controlled,
 * anyone can ship an app called anything. Names are length-capped and stripped
 * to a character allowlist, so a name cannot smuggle instructions.
 */
export declare function filterAppsForDescription(apps: readonly InstalledApp[]): string[];
//# sourceMappingURL=apps.d.ts.map