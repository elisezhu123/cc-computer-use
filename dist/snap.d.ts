/**
 * Where a click should actually land, given what Accessibility says is under
 * and around the requested point.
 *
 * The model picks coordinates on a screenshot scaled to well under half the
 * screen's resolution, so on dense UI it is routinely a few pixels off and
 * lands in the gap between two controls. When that happens - the point is on
 * a bare container and a clickable control is within a few pixels - the click
 * moves onto that control, and the result says so.
 *
 * Pure: the Accessibility lookup itself lives in the desktop helper.
 */
export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}
export interface HitElement {
    role: string;
    /** Title or description, already passed through sanitizeLabel. */
    label: string;
    /** Global logical points. */
    frame: Rect;
    bundleId: string | null;
    /** Inside a web page or an Electron UI (an AXWebArea is among its ancestors). */
    inWeb?: boolean;
}
export interface HitResult {
    /** The element under the point, or null when the lookup failed. */
    at: HitElement | null;
    /** Other elements found within the search radius. */
    nearby: HitElement[];
}
export interface SnapOptions {
    frontmostBundleId: string | null;
    /** Logical points. */
    radius: number;
    enabled: boolean;
    /** The active display, in global logical points. */
    bounds: Rect;
}
export interface ClickChoice {
    point: {
        x: number;
        y: number;
    };
    snapped: boolean;
    element: HitElement | null;
}
/** Controls that do something when clicked. */
export declare const ACTIONABLE_ROLES: ReadonlySet<string>;
/**
 * Bare layout containers: a click that lands on one of these hit a gap.
 * Deliberately excludes web areas, text, images and canvases, where the exact
 * point is meaningful and must not be second-guessed.
 */
export declare const CONTAINER_ROLES: ReadonlySet<string>;
export declare function snapEnabled(env?: NodeJS.ProcessEnv): boolean;
/**
 * Control titles are set by whatever app or web page is on screen, and they
 * end up in tool results the model reads. Same treatment as app names in
 * apps.ts: a short length cap and a character allowlist, so a title cannot
 * carry markup or instructions.
 */
export declare function sanitizeLabel(raw: string): string;
export declare function chooseClickPoint(point: {
    x: number;
    y: number;
}, hit: HitResult, opts: SnapOptions): ClickChoice;
/** One sentence for the tool result; empty when nothing is known. */
export declare function describeHit(choice: ClickChoice): string;
//# sourceMappingURL=snap.d.ts.map