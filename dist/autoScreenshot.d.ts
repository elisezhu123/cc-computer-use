/**
 * Screenshot after every action. Without it the model calls `screenshot`
 * after nearly every click to see what happened, which doubles the number of
 * model round trips - the slow part of each step. With it, the action's own
 * result carries the new screen state.
 *
 * On by default in every mode; CU_AUTO_SCREENSHOT=0 turns it off.
 */
/** Actions whose result changes what is on screen. */
export declare const AUTO_SCREENSHOT_ACTIONS: ReadonlySet<string>;
/**
 * Fixed time for the UI to react (menus opening, pages scrolling) before
 * capture. Used when nothing can watch the screen: the background modes, and
 * desktop mode without the desktop helper.
 */
export declare const AUTO_SCREENSHOT_SETTLE_MS = 250;
/**
 * With the desktop helper the capture itself waits until the screen stops
 * changing: no sooner than minMs, and no later than maxMs (a blinking cursor
 * or a video never settles). Usually faster than the fixed wait, and it does
 * not capture a menu halfway through opening.
 */
export declare const AUTO_SCREENSHOT_SETTLE: {
    readonly minMs: 80;
    readonly maxMs: 600;
};
export declare function autoScreenshotEnabled(env?: NodeJS.ProcessEnv): boolean;
type Block = {
    type: 'text';
    text: string;
} | {
    type: 'image';
    data: string;
    mimeType: string;
};
interface Result {
    content: Block[];
    isError?: boolean;
}
/**
 * Append a fresh screenshot to a successful action result. A batch whose last
 * action already was a screenshot is left alone, and so is any result when
 * the capture itself fails - the action did happen, and that is what the
 * result reports.
 */
export declare function withAutoScreenshot<R extends Result>(name: string, args: Record<string, unknown>, result: R, take: () => Promise<Result>, settleMs?: number): Promise<R>;
export {};
//# sourceMappingURL=autoScreenshot.d.ts.map