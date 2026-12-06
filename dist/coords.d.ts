/**
 * Coordinate mapping: model-space (screenshot pixels) -> cliclick-space
 * (Cocoa logical points).
 *
 * The chain is:
 *
 *   cliclick  <- logical points      (input space)
 *   screencapture <- physical pixels (logical * scaleFactor)
 *   model     <- apiTarget pixels    (targetImageSize(physical))
 *
 * Because the screenshot handed to the model IS apiTarget-sized, the
 * model->physical step is identity, and the mapping to cliclick space is:
 *
 *   logical = origin + model * (logicalW / targetW)
 *
 * The origin is the display's top-left in global points: (0, 0) for the main
 * display, and often negative for a display placed to its left or above it.
 * Both dimensions are required. It is NOT `1 / scaleFactor` - that mistake
 * produces a ~21% click offset on a 14" MBP (logical 1512, target 1372).
 *
 * Rounding: `Math.round` on the final value only. Intermediate rounding on a
 * Retina 2x display would quantize to even logical points and make >1px
 * targets unclickable.
 */
export interface DisplayGeometry {
    /** Cocoa points - what cliclick consumes. */
    logicalWidth: number;
    logicalHeight: number;
    /** logical -> physical multiplier. 2 on Retina, 1 on non-Retina. */
    scaleFactor: number;
    /** Top-left of this display in global points. Omitted means (0, 0), the main display. */
    originX?: number;
    originY?: number;
}
export interface ScreenshotDims {
    /** Dimensions of the image actually shown to the model. */
    targetWidth: number;
    targetHeight: number;
}
/** Sentinel screenshot dims for calls made before any screenshot exists. */
export declare const NO_SCREENSHOT: ScreenshotDims | null;
export declare function physicalSize(d: DisplayGeometry): [number, number];
/**
 * Map a model-space screenshot pixel to cliclick logical points.
 *
 * If no screenshot has been taken yet, dims is null and the value is passed
 * through unchanged - the caller is then responsible for having taken a
 * screenshot first. Every coordinate-bearing tool takes a screenshot, so this
 * path only matters for cursor_position on a cold session.
 */
export declare function modelToLogical(x: number, y: number, dims: ScreenshotDims | null, display: DisplayGeometry): {
    x: number;
    y: number;
};
/** Inverse of modelToLogical - for cursor_position reporting. */
export declare function logicalToModel(x: number, y: number, dims: ScreenshotDims | null, display: DisplayGeometry): {
    x: number;
    y: number;
};
/** Crop a region from model-space into model-space [x0,y0,x1,y1], clamped. */
export declare function clampRegion(region: readonly number[], dims: ScreenshotDims): [number, number, number, number];
//# sourceMappingURL=coords.d.ts.map