/**
 * The computer-use server: session state, the dispatcher, and the MCP wiring.
 *
 * Structure follows the official package: tools.ts owns the schemas, this file
 * owns execution. Every input action passes through `guard()` exactly once, so
 * there is a single place where the frontmost-app gate and the key blocklist
 * are enforced - including per-action inside computer_batch.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';

import { buildComputerUseTools, BATCH_ACTION_ITEM_SCHEMA } from './tools.js';
import {
  detectDisplays,
  preflightPermissions,
  PreflightError,
  type AttachedDisplay,
} from './display.js';
import {
  modelToLogical,
  logicalToModel,
  clampRegion,
  physicalSize,
  type DisplayGeometry,
  type ScreenshotDims,
} from './coords.js';
import * as input from './input.js';
import { scrollAt, closeScrollHelper } from './scroll.js';
import { chooseClickPoint, describeHit, snapEnabled } from './snap.js';
import { capture, captureWindow, zoomRegion, DisplayChangedError, WindowGoneError } from './screen.js';
import { decideAuto, pickWindow, type CaptureDecision, type CaptureTarget } from './target.js';
import { pasteText, readClipboard, writeClipboard } from './clipboard.js';
import {
  listInstalledApps,
  getFrontmostBundleId,
  resolveApp,
  activateApp,
  filterAppsForDescription,
} from './apps.js';
import type { InstalledApp } from './types.js';
import {
  autoScreenshotEnabled,
  withAutoScreenshot,
  AUTO_SCREENSHOT_SETTLE,
  AUTO_SCREENSHOT_SETTLE_MS,
} from './autoScreenshot.js';
import { getDesktopHelper, closeDesktopHelper, type DesktopHelper, type HelperWindow } from './desktopHelper.js';
import {
  newSession,
  assertActionAllowed,
  assertChordAllowed,
  tierForApp,
  PolicyError,
  type SessionState,
} from './policy.js';
import type { ScrollDirection } from './types.js';

const PRIMARY_FALLBACK_VIEWPORT = { logicalWidth: 1512, logicalHeight: 982, scaleFactor: 2 };

/** What a screenshot's pixels map onto. */
export interface ScreenshotBasis {
  /** The captured area in global logical points: a display, or one window's frame. */
  geometry: DisplayGeometry;
  /** Set for a display screenshot: that display's index in ctx.displays. */
  displayIndex?: number;
  /** Set for a window screenshot. */
  window?: { id: number; bundleId: string; title: string };
}

export interface LastScreenshot {
  png: Buffer;
  dims: ScreenshotDims;
  frameId?: number;
  /** Absent in older callers and tests: the active display is the basis. */
  basis?: ScreenshotBasis;
}

/** The last zoom of the current screenshot, for coordinates read from it. */
export interface LastZoom {
  /** [x0, y0, x1, y1] in screenshot pixels. */
  region: [number, number, number, number];
  width: number;
  height: number;
}

export interface ServerContext {
  displays: AttachedDisplay[];
  activeDisplayIndex: number;
  session: SessionState;
  /** Pixel space of the last full screenshot - the basis for ALL coordinates. */
  lastScreenshot: LastScreenshot | null;
  /** Cleared by every screenshot: a zoom only maps onto the screenshot it was taken of. */
  lastZoom?: LastZoom | null;
  /** The app window screenshots capture, set by `screenshot` with `app`. */
  captureTarget?: CaptureTarget | null;
  /** switch_display picked a display: screenshots stop following the frontmost app's display. */
  displayPinned?: boolean;
  /** Bring an app to the front; defaults to activateApp. Injected by tests. */
  activate?: (bundleId: string) => Promise<void>;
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

async function helperFor(ctx: ServerContext): Promise<DesktopHelper | null> {
  return ctx.helper === undefined ? getDesktopHelper() : ctx.helper;
}

function activeDisplay(ctx: ServerContext): AttachedDisplay {
  return (
    ctx.displays.find((d) => d.index === ctx.activeDisplayIndex) ?? ctx.displays[0]!
  );
}

/** The area a screenshot maps onto, and the display when it is a display shot. */
function basisOf(
  ctx: ServerContext,
  shot: LastScreenshot | null = ctx.lastScreenshot,
): { geometry: DisplayGeometry; display: AttachedDisplay | null; window: ScreenshotBasis['window'] | null } {
  if (shot?.basis?.window) return { geometry: shot.basis.geometry, display: null, window: shot.basis.window };
  const d =
    (shot?.basis?.displayIndex !== undefined && ctx.displays.find((x) => x.index === shot.basis!.displayIndex)) ||
    activeDisplay(ctx);
  return { geometry: d.geometry, display: d, window: null };
}

/**
 * A coordinate in screenshot pixels. With fromZoom it was read from the last
 * zoom image and is mapped back, keeping the zoom's sub-pixel precision.
 */
export function screenCoord(
  coord: readonly number[],
  fromZoom: boolean,
  zoom: LastZoom | null | undefined,
): [number, number] {
  const [x, y] = [coord[0]!, coord[1]!];
  if (!fromZoom) return [x, y];
  if (!zoom) {
    throw new Error('from_zoom needs a zoom of the current screenshot. Call zoom first, or drop from_zoom.');
  }
  if (x < 0 || y < 0 || x > zoom.width || y > zoom.height) {
    throw new Error(`(${x}, ${y}) is outside the ${zoom.width}x${zoom.height} zoom image.`);
  }
  const [x0, y0, x1, y1] = zoom.region;
  return [x0 + (x * (x1 - x0)) / zoom.width, y0 + (y * (y1 - y0)) / zoom.height];
}

/** A screenshot coordinate for a result line: whole pixels, or one decimal from a zoom. */
function fmtCoord(c: readonly number[]): string {
  return c.map((n) => (Number.isInteger(n) ? String(n) : n.toFixed(1))).join(', ');
}

/** Map model-space coords to cliclick logical points against the last screenshot. */
export function toLogical(
  ctx: ServerContext,
  x: number,
  y: number,
  shot: LastScreenshot | null = ctx.lastScreenshot,
): { x: number; y: number } {
  if (ctx.basisStale) {
    throw new Error(
      'The display configuration changed since the last screenshot. Take a new screenshot before using coordinates.',
    );
  }
  const { geometry, display: d } = basisOf(ctx, shot);
  if (d && !d.isMain && d.geometry.originX === undefined) {
    // Geometry from system_profiler (no desktop helper) has no origin. Mapping
    // with (0, 0) would put this click on the main display instead.
    throw new Error(
      `Coordinates on the secondary display "${d.name}" need the desktop helper, which is not available ` +
        '(CU_NATIVE_HELPER=0, or it could not be compiled). Use switch_display to return to the main display.',
    );
  }
  return modelToLogical(x, y, shot?.dims ?? null, geometry);
}

/**
 * Before coordinates from a window screenshot are used: follow the window if
 * it moved, refuse if it closed or was resized, and bring its app to the
 * front - a click on a covered window would land on whatever covers it.
 * Returns a sentence for the result, or ''.
 */
async function prepareWindowBasis(
  ctx: ServerContext,
  shot: LastScreenshot | null = ctx.lastScreenshot,
): Promise<string> {
  const basis = shot?.basis;
  const win = basis?.window;
  if (!basis || !win) return '';
  const helper = await helperFor(ctx);
  if (!helper) return '';
  const name = win.title ? `"${win.title}" (${win.bundleId})` : win.bundleId;
  const now = (await listWindows(helper, [win.bundleId])).find((w) => w.id === win.id);
  if (!now) {
    throw new WindowGoneError(`The window ${name} from the last screenshot is gone (closed, minimized, or on another Space).`);
  }
  const g = basis.geometry;
  if (Math.abs(now.w - g.logicalWidth) >= 1 || Math.abs(now.h - g.logicalHeight) >= 1) {
    throw new WindowGoneError(`The window ${name} was resized since the last screenshot.`);
  }
  let note = '';
  if (Math.abs(now.x - (g.originX ?? 0)) >= 1 || Math.abs(now.y - (g.originY ?? 0)) >= 1) {
    g.originX = now.x;
    g.originY = now.y;
    note += ' The window had moved since the screenshot; the click followed it.';
  }
  const front = await (ctx.frontmost ?? getFrontmostBundleId)();
  if (front !== win.bundleId && ctx.session.allowedBundleIds?.has(win.bundleId)) {
    await (ctx.activate ?? activateApp)(win.bundleId);
    await input.sleep(ACTIVATE_SETTLE_MS);
    note += ` Brought ${win.bundleId} to the front first.`;
  }
  return note;
}

/** Time for an activated app's window to come forward before the click. */
const ACTIVATE_SETTLE_MS = 150;

/** The helper's window list; empty when it cannot list windows. */
async function listWindows(helper: DesktopHelper, bundleIds: readonly string[]): Promise<HelperWindow[]> {
  try {
    return await helper.windows(bundleIds);
  } catch {
    return [];
  }
}

/** The single enforcement point for every input action. */
async function guard(
  ctx: ServerContext,
  kind: 'read' | 'click' | 'type' | 'key' | 'scroll' | 'clipboard_read' | 'clipboard_write',
): Promise<string | null> {
  const frontmost = await (ctx.frontmost ?? getFrontmostBundleId)();
  assertActionAllowed(ctx.session, frontmost, kind);
  return frontmost;
}

/** How far, in screenshot pixels, a click may be moved onto a nearby control. */
const SNAP_RADIUS_PX = 6;

/**
 * Turn a screenshot coordinate into the point to click, using Accessibility
 * to see what is there. A point in the gap next to a control moves onto the
 * control (see snap.ts); either way `note` says what was hit, so the model
 * learns of a miss from this result instead of from the next screenshot.
 *
 * Without the helper, or when the lookup returns nothing, the point is used
 * as given and the note is empty.
 */
export async function resolveClick(
  ctx: ServerContext,
  model: readonly [number, number],
  helper: DesktopHelper | null,
  frontmostBundleId: string | null,
  shot: LastScreenshot | null = ctx.lastScreenshot,
): Promise<{ point: { x: number; y: number }; note: string; snappedTo: { x: number; y: number } | null }> {
  const dims = shot?.dims ?? null;
  const point = toLogical(ctx, model[0], model[1], shot);
  if (!helper) return { point, note: '', snappedTo: null };

  const g = basisOf(ctx, shot).geometry;
  const radius = dims ? (SNAP_RADIUS_PX * g.logicalWidth) / dims.targetWidth : SNAP_RADIUS_PX;
  const hit = await helper.hit(point.x, point.y, radius);
  const choice = chooseClickPoint(point, hit, {
    frontmostBundleId,
    radius,
    enabled: snapEnabled(),
    bounds: { x: g.originX ?? 0, y: g.originY ?? 0, w: g.logicalWidth, h: g.logicalHeight },
  });
  return {
    point: choice.point,
    note: describeHit(choice),
    snappedTo: choice.snapped ? logicalToModel(choice.point.x, choice.point.y, dims, g) : null,
  };
}

/** The sentence after "Clicked ... at screenshot (x, y)" in a click result. */
function clickOutcome(r: Awaited<ReturnType<typeof resolveClick>>): string {
  if (r.snappedTo) {
    return `: snapped to (${r.snappedTo.x}, ${r.snappedTo.y}), ${r.note.replace(/^snapped to /, '')}`;
  }
  return ` = logical (${r.point.x}, ${r.point.y}).${r.note ? ` ${r.note}` : ''}`;
}

/** MCP content blocks we emit. Typed explicitly so a mixed text+image result
 * is expressible without fighting literal inference at every return site. */
export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string };

export interface ToolResult {
  content: ContentBlock[];
  isError?: boolean;
}

function text(s: string): ToolResult {
  return { content: [{ type: 'text', text: s }] };
}

function textAndImage(s: string, png: Buffer): ToolResult {
  return {
    content: [
      { type: 'text', text: s },
      { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
    ],
  };
}

function errorResult(e: unknown): ToolResult {
  if (e instanceof PolicyError) {
    return { isError: true, content: [{ type: 'text', text: `${e.code}: ${e.message}` }] };
  }
  if (e instanceof PreflightError) {
    return {
      isError: true,
      content: [{ type: 'text', text: `preflight: ${e.message}\n\nHow to fix: ${e.remedy}` }],
    };
  }
  return {
    isError: true,
    content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }],
  };
}

// ── Screenshot ───────────────────────────────────────────────────────────────

/** What the model may ask of one screenshot call. */
export interface ScreenshotRequest {
  /** Capture only this granted app's window, from now on. */
  app?: string;
  /** Title substring choosing among the app's windows. */
  window?: string;
  /** 'display': the whole display from now on. 'auto': drop the app target. */
  target?: string;
}

async function doScreenshot(
  ctx: ServerContext,
  saveToDisk: boolean,
  settle?: { minMs: number; maxMs: number },
  req: ScreenshotRequest = {},
): Promise<ToolResult> {
  const allowed = ctx.session.allowedBundleIds;
  if (allowed === null) {
    throw new PolicyError(
      'request_access has not been called yet. Call it before taking screenshots.',
      'needs_access',
    );
  }

  // Update the sticky target first, so a refused request changes nothing else.
  const target = req.target?.trim().toLowerCase();
  if (target && target !== 'display' && target !== 'auto') {
    throw new Error(`target must be "auto" or "display", got "${req.target}".`);
  }
  const title = req.window?.trim() || undefined;
  if (req.app?.trim()) {
    const want = req.app.trim().toLowerCase();
    const bundleId =
      [...allowed].find((b) => b.toLowerCase() === want) ?? (await resolveApp(req.app, ctx.installed));
    if (!bundleId) throw new Error(`Could not resolve "${req.app}" to an installed application.`);
    if (!allowed.has(bundleId)) {
      throw new PolicyError(`${bundleId} is not in this session's allowlist. Call request_access first.`, 'not_granted');
    }
    ctx.captureTarget = { bundleId, title };
  } else if (target) {
    ctx.captureTarget = null;
  } else if (title) {
    if (!ctx.captureTarget) throw new Error('window needs app: name the app whose window to capture.');
    ctx.captureTarget = { ...ctx.captureTarget, title };
  }

  const helper = await helperFor(ctx);
  let decision: CaptureDecision | null = null;
  let fallbackNote = '';
  if (target !== 'display') {
    if (ctx.captureTarget && helper) {
      const t = ctx.captureTarget;
      const w = pickWindow(await listWindows(helper, [t.bundleId]), t);
      if (!w) {
        throw new Error(
          `${t.bundleId} has no visible window${t.title ? ` with "${t.title}" in its title` : ''} ` +
            '(not running, minimized, or on another Space). Call open_application first, ' +
            'or screenshot with target: "display" for the whole screen.',
        );
      }
      decision = { kind: 'window', window: w, reason: 'the app you asked for' };
    } else if (ctx.captureTarget) {
      fallbackNote = ' Capturing one window needs the desktop helper, which is not available, so this is the whole display.';
    } else if (helper) {
      const frontmost = await (ctx.frontmost ?? getFrontmostBundleId)();
      decision = decideAuto(await listWindows(helper, [...allowed]), frontmost, allowed);
    }
  }

  if (decision?.kind === 'window') {
    return await doWindowScreenshot(ctx, decision.window, decision.reason, helper!, saveToDisk, settle);
  }
  if (decision?.kind === 'display' && decision.displayId !== null && !ctx.displayPinned) {
    // Follow the frontmost granted app to the monitor it is on.
    const on = ctx.displays.find((x) => x.displayId === decision.displayId);
    if (on) ctx.activeDisplayIndex = on.index;
  }

  const d = activeDisplay(ctx);
  let shot;
  try {
    shot = await capture(
      d,
      { settle, saveToDiskPath: saveToDisk ? `/tmp/cu-shot-${Date.now()}.png` : undefined },
      helper,
    );
  } catch (e) {
    if (e instanceof DisplayChangedError) {
      // A monitor was unplugged, rearranged, or changed resolution. The old
      // geometry would send clicks to the wrong place, so drop it along with
      // the screenshot basis.
      ctx.displays = await detectDisplays(helper);
      ctx.activeDisplayIndex = (ctx.displays.find((x) => x.isMain) ?? ctx.displays[0]!).index;
      ctx.lastScreenshot = null;
      ctx.lastZoom = null;
      ctx.basisStale = true;
    }
    throw e;
  }
  ctx.lastScreenshot = {
    png: shot.data,
    dims: shot.dims,
    frameId: shot.frameId,
    basis: { geometry: { ...d.geometry }, displayIndex: d.index },
  };
  ctx.lastZoom = null;
  ctx.basisStale = false;

  const others = ctx.displays
    .filter((x) => x.index !== d.index)
    .map((x) => `${x.name} (index ${x.index})`)
    .join(', ');

  const note =
    `${shot.dims.targetWidth}x${shot.dims.targetHeight} pixels on "${d.name}" (display ${d.index})` +
    (decision ? `, ${decision.reason}` : '') +
    '. All click coordinates are relative to an image of this size.' +
    (others ? ` Other attached displays: ${others}. Use switch_display to capture one.` : '') +
    (helper && target !== 'display' ? ' To capture only one app\'s window (sharper, and never covered by other windows), pass app.' : '') +
    fallbackNote +
    (shot.savedPath ? ` Saved to ${shot.savedPath}.` : '');

  return textAndImage(note, shot.data);
}

async function doWindowScreenshot(
  ctx: ServerContext,
  win: HelperWindow,
  reason: string,
  helper: DesktopHelper,
  saveToDisk: boolean,
  settle?: { minMs: number; maxMs: number },
): Promise<ToolResult> {
  const shot = await captureWindow(win, helper, {
    settle,
    saveToDiskPath: saveToDisk ? `/tmp/cu-shot-${Date.now()}.png` : undefined,
  });
  ctx.lastScreenshot = {
    png: shot.data,
    dims: shot.dims,
    frameId: shot.frameId,
    basis: { geometry: shot.geometry, window: { id: win.id, bundleId: win.bundleId, title: win.title } },
  };
  ctx.lastZoom = null;
  ctx.basisStale = false;

  const sticky = ctx.captureTarget?.bundleId === win.bundleId;
  const name = win.title ? `the window "${win.title}" of ${win.bundleId}` : `the front window of ${win.bundleId}`;
  const note =
    `${shot.dims.targetWidth}x${shot.dims.targetHeight} pixels: only ${name} (${reason}). ` +
    'Other windows and the desktop are not in it, and neither are menus or popovers outside the window. ' +
    `All click coordinates are relative to this image; a click brings ${win.bundleId} to the front first.` +
    (sticky
      ? ' Screenshots keep capturing this window until you pass target: "display" or another app.'
      : ` Pass app: "${win.bundleId}" to keep capturing it, or target: "display" for the whole screen.`) +
    (shot.savedPath ? ` Saved to ${shot.savedPath}.` : '');
  return textAndImage(note, shot.data);
}

// ── Single actions ───────────────────────────────────────────────────────────

async function doClick(
  ctx: ServerContext,
  button: 'left' | 'right' | 'middle',
  count: 1 | 2 | 3,
  coord: number[],
  modifiers: string,
  fromZoom = false,
): Promise<ToolResult> {
  const c = screenCoord(coord, fromZoom, ctx.lastZoom);
  const prep = await prepareWindowBasis(ctx);
  const frontmost = await guard(ctx, 'click');
  const mods = modifiers ? input.chordModifiers(modifiers) : [];
  if (button === 'middle' && mods.length > 0) {
    throw new PolicyError(
      'Modifiers are not supported with middle_click. Use left_click with modifiers instead.',
      'bad_request',
    );
  }

  const helper = await helperFor(ctx);
  const r = await resolveClick(ctx, c, helper, frontmost);
  await input.moveAndClick(r.point.x, r.point.y, button, count, mods, helper);
  const what = button === 'middle' ? 'Middle-clicked' : `Clicked ${button}`;
  return text(
    `${what}${count > 1 ? ` x${count}` : ''} at screenshot (${fmtCoord(c)})` +
      (fromZoom ? ` [zoom (${fmtCoord(coord)})]` : '') +
      `${clickOutcome(r)}${prep}`,
  );
}

/** Above this length, pasting is much faster than cliclick typing each character. */
const PASTE_THRESHOLD_CHARS = 200;

/**
 * Type text. Multi-line text goes through the clipboard: cliclick's `t:` does
 * not translate newlines into Return, so a multi-line string would arrive as
 * one line. Requires the clipboardWrite grant. Long single-line text also
 * takes the clipboard path when that grant exists, for speed.
 */
async function doType(ctx: ServerContext, value: string): Promise<ToolResult> {
  await guard(ctx, 'type');

  if (!value.includes('\n') && value.length > PASTE_THRESHOLD_CHARS && ctx.session.grants.clipboardWrite) {
    await pasteText(value, async () => {
      await input.pressChord('cmd+v');
    });
    return text(`Typed ${value.length} characters via the clipboard.`);
  }

  if (value.includes('\n')) {
    if (!ctx.session.grants.clipboardWrite) {
      throw new PolicyError(
        'This text contains newlines, which requires the clipboard fast path, but clipboardWrite was not granted. ' +
          'Re-call request_access with clipboardWrite: true, or type the lines separately.',
        'needs_flag',
      );
    }
    const parts = value.split('\n');
    await pasteText(value, async () => {
      await input.pressChord('cmd+v');
    });
    return text(`Typed ${value.length} characters (${parts.length} lines) via the clipboard.`);
  }

  await input.typeText(value);
  return text(`Typed ${value.length} characters.`);
}

async function doScroll(
  ctx: ServerContext,
  coord: number[],
  direction: ScrollDirection,
  amount: number,
  fromZoom = false,
  shot: LastScreenshot | null = ctx.lastScreenshot,
  zoom: LastZoom | null | undefined = ctx.lastZoom,
  prepared = false,
): Promise<ToolResult> {
  const c = screenCoord(coord, fromZoom, zoom);
  const prep = prepared ? '' : await prepareWindowBasis(ctx, shot);
  await guard(ctx, 'scroll');
  const p = toLogical(ctx, c[0], c[1], shot);
  await scrollAt(p.x, p.y, direction, amount);
  return text(`Scrolled ${direction} by ${amount} ticks at screenshot (${fmtCoord(c)}).${prep}`);
}

// ── Batch ────────────────────────────────────────────────────────────────────

/**
 * Execute actions sequentially, stopping at the first error.
 *
 * Coordinates for every action resolve against the pre-batch screenshot, and a
 * mid-batch `screenshot` action updates `lastScreenshot` for the MODEL's next
 * decision but does not retroactively change this batch's basis - so a batch is
 * one predictable unit, matching the official semantics.
 */
async function doBatch(
  ctx: ServerContext,
  actions: readonly Record<string, unknown>[],
): Promise<ToolResult> {
  // The basis every coordinate in this batch resolves against.
  const frozen = ctx.lastScreenshot;
  const frozenZoom = ctx.lastZoom;
  const results: string[] = [];
  let image: { data: string; mimeType: string } | null = null;
  const COORD_ACTIONS = new Set([
    'left_click', 'right_click', 'double_click', 'triple_click', 'mouse_move', 'left_click_drag', 'scroll',
  ]);
  let prepared = false;

  for (let i = 0; i < actions.length; i++) {
    const a = actions[i]!;
    const action = String(a.action ?? '');
    const coord = a.coordinate as number[] | undefined;
    const fz = a.from_zoom === true;

    try {
      let line: string;
      // Once per batch, before its first coordinate: follow or raise the screenshot's window.
      let prep = '';
      if (!prepared && COORD_ACTIONS.has(action)) {
        prepared = true;
        prep = await prepareWindowBasis(ctx, frozen);
      }
      switch (action) {
        case 'left_click':
        case 'right_click':
        case 'double_click':
        case 'triple_click': {
          const button = action === 'right_click' ? 'right' : 'left';
          const count = action === 'double_click' ? 2 : action === 'triple_click' ? 3 : 1;
          const frontmost = await guard(ctx, 'click');
          if (!coord) throw new Error(`${action} requires a coordinate.`);
          const c = screenCoord(coord, fz, frozenZoom);
          const helper = await helperFor(ctx);
          const r = await resolveClick(ctx, c, helper, frontmost, frozen);
          await input.moveAndClick(
            r.point.x,
            r.point.y,
            button,
            count as 1 | 2 | 3,
            a.text ? input.chordModifiers(String(a.text)) : [],
            helper,
          );
          line =
            `${action} at (${fmtCoord(c)})` +
            (r.snappedTo ? clickOutcome(r) : r.note ? `: ${r.note}` : '');
          break;
        }
        case 'mouse_move': {
          await guard(ctx, 'click');
          if (!coord) throw new Error('mouse_move requires a coordinate.');
          const c = screenCoord(coord, fz, frozenZoom);
          const p = toLogical(ctx, c[0], c[1], frozen);
          await input.moveMouse(p.x, p.y, await helperFor(ctx));
          line = `mouse_move to (${fmtCoord(c)})`;
          break;
        }
        case 'left_click_drag': {
          await guard(ctx, 'click');
          if (!coord) throw new Error('left_click_drag requires a coordinate (end point).');
          const start = a.start_coordinate as number[] | undefined;
          const c = screenCoord(coord, fz, frozenZoom);
          const s0 = start ? screenCoord(start, fz, frozenZoom) : null;
          const to = toLogical(ctx, c[0], c[1], frozen);
          const from = s0 ? toLogical(ctx, s0[0], s0[1], frozen) : null;
          await input.drag(from, to, await helperFor(ctx));
          line = `left_click_drag to (${fmtCoord(c)})`;
          break;
        }
        case 'type': {
          line = firstText(await doType(ctx, String(a.text ?? '')));
          break;
        }
        case 'key': {
          await guard(ctx, 'key');
          const chord = String(a.text ?? '');
          assertChordAllowed(ctx.session, chord);
          await input.pressChord(chord, Number(a.repeat ?? 1));
          line = `key ${chord}`;
          break;
        }
        case 'hold_key': {
          await guard(ctx, 'key');
          const chord = String(a.text ?? '');
          assertChordAllowed(ctx.session, chord);
          await input.holdChord(chord, Number(a.duration ?? 1) * 1000);
          line = `hold_key ${chord}`;
          break;
        }
        case 'scroll': {
          if (!coord) throw new Error('scroll requires a coordinate.');
          line = firstText(
            await doScroll(
              ctx,
              coord,
              String(a.scroll_direction ?? 'down') as ScrollDirection,
              Number(a.scroll_amount ?? 1),
              fz,
              frozen,
              frozenZoom,
              true,
            ),
          );
          break;
        }
        case 'wait': {
          const ms = Number(a.duration ?? 0) * 1000;
          await input.sleep(Math.min(Math.max(ms, 0), 100_000));
          line = `wait ${a.duration}s`;
          break;
        }
        case 'cursor_position': {
          const p = await input.getMousePosition(await helperFor(ctx));
          line = `cursor_position (${p.x}, ${p.y}) logical`;
          break;
        }
        case 'left_mouse_down': {
          await guard(ctx, 'click');
          await input.mouseDown(await helperFor(ctx));
          line = 'left_mouse_down';
          break;
        }
        case 'left_mouse_up': {
          await guard(ctx, 'click');
          await input.mouseUp(await helperFor(ctx));
          line = 'left_mouse_up';
          break;
        }
        case 'screenshot': {
          const shot = await doScreenshot(ctx, false);
          const img = shot.content.find((c): c is { type: 'image'; data: string; mimeType: string } => c.type === 'image');
          const txt = shot.content.find((c): c is { type: 'text'; text: string } => c.type === 'text');
          if (img) image = { data: img.data, mimeType: img.mimeType };
          line = `screenshot ${txt?.text ?? ''}`;
          break;
        }
        default:
          throw new Error(
            `Unknown action "${action}". Valid actions: ${(BATCH_ACTION_ITEM_SCHEMA.properties.action.enum as readonly string[]).join(', ')}.`,
          );
      }
      results.push(`${i + 1}. ${line}${prep}`);
    } catch (e) {
      // ctx.lastScreenshot is restored so the batch's coordinate basis is not
      // corrupted by a mid-batch screenshot when we bail out.
      // The model sees no image from a failed batch, so the pre-batch
      // screenshot is still its basis.
      ctx.lastScreenshot = frozen;
      ctx.lastZoom = frozenZoom;
      const msg = e instanceof Error ? e.message : String(e);
      return {
        isError: true,
        content: [
          {
            type: 'text' as const,
            text:
              `Batch stopped at action ${i + 1} of ${actions.length} (${action}): ${msg}\n\n` +
              `Completed before the failure:\n${results.join('\n') || '(none)'}`,
          },
        ],
      };
    }
  }

  if (!image) {
    // No screenshot reached the model: keep its basis. (A mid-batch
    // screenshot, when returned, is what the model sees and becomes the basis.)
    ctx.lastScreenshot = frozen;
    ctx.lastZoom = frozenZoom;
  }

  const summary = `Completed all ${actions.length} actions:\n${results.join('\n')}`;
  if (image) {
    return { content: [{ type: 'text', text: summary }, { type: 'image', ...image }] };
  }
  return text(summary);
}

// ── Dispatch ─────────────────────────────────────────────────────────────────

export async function dispatch(
  ctx: ServerContext,
  name: string,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  const result = await dispatchAction(ctx, name, args);
  if (!(ctx.autoScreenshot ?? autoScreenshotEnabled())) return result;
  // The helper waits for the screen to settle as part of the capture; without
  // it, sleep a fixed time first.
  const watched = (await helperFor(ctx)) !== null;
  let displayChanged: string | null = null;
  const out = await withAutoScreenshot(
    name,
    args,
    result,
    () =>
      doScreenshot(ctx, false, watched ? AUTO_SCREENSHOT_SETTLE : undefined).catch((e) => {
        if (e instanceof DisplayChangedError) displayChanged = e.message;
        return errorResult(e);
      }),
    watched ? 0 : AUTO_SCREENSHOT_SETTLE_MS,
  );
  // The action happened, but its screenshot did not: say why, or the model
  // carries on with coordinates from a screen that no longer exists.
  if (displayChanged) {
    return { ...out, content: [...out.content, { type: 'text', text: `No screenshot after the action: ${displayChanged}` }] };
  }
  return out;
}

async function dispatchAction(
  ctx: ServerContext,
  name: string,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  try {
    switch (name) {
      case 'request_access': {
        const requested = (args.apps as string[] | undefined) ?? [];
        const reason = String(args.reason ?? '');
        const resolved: string[] = [];
        const unresolved: string[] = [];

        for (const req of requested) {
          const bundleId = await resolveApp(req, ctx.installed);
          if (bundleId) resolved.push(bundleId);
          else unresolved.push(req);
        }

        const existing = ctx.session.allowedBundleIds ?? new Set<string>();
        for (const id of resolved) existing.add(id);
        ctx.session.allowedBundleIds = existing;
        ctx.session.requestedNames.push(...requested);
        for (const id of resolved) {
          ctx.session.tiers.set(id, tierForApp(id));
        }

        const g = ctx.session.grants;
        if (args.clipboardRead === true) g.clipboardRead = true;
        if (args.clipboardWrite === true) g.clipboardWrite = true;
        if (args.systemKeyCombos === true) g.systemKeyCombos = true;

        const lines = [
          `Reason given: ${reason}`,
          `Granted (${existing.size}): ${[...existing].join(', ') || '(none)'}`,
        ];
        if (unresolved.length > 0) {
          lines.push(
            `Could not resolve (${unresolved.length}): ${unresolved.join(', ')}. ` +
              'These are neither installed app names nor known bundle IDs - check the spelling against the app list in this tool\'s description.',
          );
        }
        const restricted = [...existing].filter((id) => tierForApp(id) !== 'full');
        if (restricted.length > 0) {
          lines.push(
            `Restricted tiers: ${restricted.map((id) => `${id}=${tierForApp(id)}`).join(', ')}. ` +
              'read = visible only, click = clickable but not typable.',
          );
        }
        lines.push(
          `Flags: clipboardRead=${g.clipboardRead}, clipboardWrite=${g.clipboardWrite}, systemKeyCombos=${g.systemKeyCombos}`,
        );
        return text(lines.join('\n'));
      }

      case 'list_granted_applications': {
        const d = activeDisplay(ctx);
        const dims = ctx.lastScreenshot?.dims;
        return text(
          JSON.stringify(
            {
              granted: ctx.session.allowedBundleIds ? [...ctx.session.allowedBundleIds] : null,
              requestedNames: ctx.session.requestedNames,
              grants: ctx.session.grants,
              activeDisplay: { index: d.index, name: d.name, ...d.geometry },
              captureTarget: ctx.captureTarget ?? null,
              lastScreenshot: dims
                ? { ...dims, window: ctx.lastScreenshot?.basis?.window ?? null }
                : null,
            },
            null,
            2,
          ),
        );
      }

      case 'screenshot':
        return await doScreenshot(ctx, args.save_to_disk === true, undefined, {
          app: typeof args.app === 'string' ? args.app : undefined,
          window: typeof args.window === 'string' ? args.window : undefined,
          target: typeof args.target === 'string' ? args.target : undefined,
        });

      case 'zoom': {
        const region = args.region as number[] | undefined;
        if (!region || region.length !== 4) throw new Error('zoom requires a region of [x0, y0, x1, y1].');
        if (!ctx.lastScreenshot) throw new Error('Take a screenshot before zooming.');
        const clamped = clampRegion(region, ctx.lastScreenshot.dims);
        const out = await zoomRegion(
          ctx.lastScreenshot.png,
          clamped,
          await helperFor(ctx),
          ctx.lastScreenshot.frameId,
        );
        ctx.lastZoom = { region: clamped, width: out.width, height: out.height };
        const note =
          `Zoomed ${clamped[2] - clamped[0]}x${clamped[3] - clamped[1]} of screenshot space ` +
          `(${clamped.join(', ')}) to ${out.width}x${out.height}. ` +
          'Coordinates still refer to the full screenshot unless you pass from_zoom: true - then give the point as read ' +
          'from THIS image and it is mapped back precisely. Prefer that for small targets.' +
          (args.save_to_disk === true ? ` Saved to /tmp/cu-zoom-${Date.now()}.png.` : '');
        return {
          content: [
            { type: 'text' as const, text: note },
            { type: 'image' as const, data: out.data.toString('base64'), mimeType: 'image/png' },
          ],
        };
      }

      case 'switch_display': {
        const want = String(args.display ?? '').trim();
        if (want.toLowerCase() === 'auto') {
          const main = ctx.displays.find((d) => d.isMain) ?? ctx.displays[0]!;
          ctx.activeDisplayIndex = main.index;
          ctx.displayPinned = false;
          ctx.captureTarget = null;
          return text(`Screenshots now capture the main display: "${main.name}" (${main.index}), or follow the frontmost granted app.`);
        }
        const numeric = Number(want);
        const found = Number.isFinite(numeric)
          ? ctx.displays.find((d) => d.index === numeric)
          : ctx.displays.find((d) => d.name.toLowerCase() === want.toLowerCase());
        if (!found) {
          throw new Error(
            `No display matches "${want}". Attached: ${ctx.displays.map((d) => `${d.name} (${d.index})`).join(', ')}.`,
          );
        }
        ctx.activeDisplayIndex = found.index;
        ctx.displayPinned = true;
        ctx.captureTarget = null;
        return text(`Screenshots now capture "${found.name}" (${found.index}). Call screenshot to see it.`);
      }

      case 'cursor_position': {
        const p = await input.getMousePosition(await helperFor(ctx));
        const inModel = logicalToModel(p.x, p.y, ctx.lastScreenshot?.dims ?? null, basisOf(ctx).geometry);
        return text(
          `Cursor at screenshot (${inModel.x}, ${inModel.y})` +
            (ctx.lastScreenshot ? '' : ' - logical points, no screenshot taken yet') +
            ` [logical (${p.x}, ${p.y})]`,
        );
      }

      case 'left_click': return await doClick(ctx, 'left', 1, reqCoord(args), String(args.text ?? ''), args.from_zoom === true);
      case 'double_click': return await doClick(ctx, 'left', 2, reqCoord(args), String(args.text ?? ''), args.from_zoom === true);
      case 'triple_click': return await doClick(ctx, 'left', 3, reqCoord(args), String(args.text ?? ''), args.from_zoom === true);
      case 'right_click': return await doClick(ctx, 'right', 1, reqCoord(args), String(args.text ?? ''), args.from_zoom === true);
      case 'middle_click': return await doClick(ctx, 'middle', 1, reqCoord(args), '', args.from_zoom === true);

      case 'mouse_move': {
        const c = screenCoord(reqCoord(args), args.from_zoom === true, ctx.lastZoom);
        const prep = await prepareWindowBasis(ctx);
        await guard(ctx, 'click');
        const p = toLogical(ctx, c[0], c[1]);
        await input.moveMouse(p.x, p.y, await helperFor(ctx));
        return text(`Moved to screenshot (${fmtCoord(c)}) = logical (${p.x}, ${p.y}).${prep}`);
      }

      case 'left_click_drag': {
        const fz = args.from_zoom === true;
        const c = screenCoord(reqCoord(args), fz, ctx.lastZoom);
        const start = args.start_coordinate as number[] | undefined;
        const s0 = start ? screenCoord(start, fz, ctx.lastZoom) : null;
        const prep = await prepareWindowBasis(ctx);
        await guard(ctx, 'click');
        const to = toLogical(ctx, c[0], c[1]);
        const from = s0 ? toLogical(ctx, s0[0], s0[1]) : null;
        await input.drag(from, to, await helperFor(ctx));
        return text(`Dragged ${from ? `from logical (${from.x}, ${from.y}) ` : ''}to logical (${to.x}, ${to.y}).${prep}`);
      }

      case 'left_mouse_down': await guard(ctx, 'click'); await input.mouseDown(await helperFor(ctx)); return text('Left button is down.');
      case 'left_mouse_up': await guard(ctx, 'click'); await input.mouseUp(await helperFor(ctx)); return text('Left button is up.');

      case 'type': return await doType(ctx, String(args.text ?? ''));

      case 'key': {
        await guard(ctx, 'key');
        const chord = String(args.text ?? '');
        assertChordAllowed(ctx.session, chord);
        await input.pressChord(chord, Number(args.repeat ?? 1));
        return text(`Pressed ${chord}${Number(args.repeat ?? 1) > 1 ? ` x${args.repeat}` : ''}.`);
      }

      case 'hold_key': {
        await guard(ctx, 'key');
        const chord = String(args.text ?? '');
        assertChordAllowed(ctx.session, chord);
        const seconds = Math.min(Math.max(Number(args.duration ?? 0), 0), 100);
        await input.holdChord(chord, seconds * 1000);
        return text(`Held ${chord} for ${seconds}s.`);
      }

      case 'scroll': {
        const c = reqCoord(args);
        return await doScroll(
          ctx,
          c,
          String(args.scroll_direction ?? 'down') as ScrollDirection,
          Number(args.scroll_amount ?? 1),
          args.from_zoom === true,
        );
      }

      case 'open_application': {
        const want = String(args.app ?? '');
        const bundleId = await resolveApp(want, ctx.installed);
        if (!bundleId) throw new Error(`Could not resolve "${want}" to an installed application.`);
        if (ctx.session.allowedBundleIds === null || !ctx.session.allowedBundleIds.has(bundleId)) {
          throw new PolicyError(
            `${bundleId} is not in this session's allowlist. Call request_access first.`,
            'not_granted',
          );
        }
        await (ctx.activate ?? activateApp)(bundleId);
        const dropped = ctx.captureTarget && ctx.captureTarget.bundleId !== bundleId;
        if (dropped) ctx.captureTarget = null;
        return text(
          `Brought ${bundleId} to the front.` +
            (dropped ? ' Screenshots no longer capture only the previous app\'s window.' : ''),
        );
      }

      case 'read_clipboard': {
        await guard(ctx, 'clipboard_read');
        return text(await readClipboard());
      }

      case 'write_clipboard': {
        await guard(ctx, 'clipboard_write');
        await writeClipboard(String(args.text ?? ''));
        return text(`Wrote ${String(args.text ?? '').length} characters to the clipboard.`);
      }

      case 'wait': {
        const seconds = Math.min(Math.max(Number(args.duration ?? 0), 0), 100);
        await input.sleep(seconds * 1000);
        return text(`Waited ${seconds}s.`);
      }

      case 'computer_batch': {
        const actions = args.actions as Record<string, unknown>[] | undefined;
        if (!actions || actions.length === 0) throw new Error('computer_batch requires a non-empty actions array.');
        return await doBatch(ctx, actions);
      }

      default:
        throw new Error(`Unknown tool "${name}".`);
    }
  } catch (e) {
    return errorResult(e);
  }
}

function firstText(r: ToolResult): string {
  const t = r.content.find((c): c is { type: 'text'; text: string } => c.type === 'text');
  return t?.text ?? '';
}

function reqCoord(args: Record<string, unknown>): number[] {
  const c = args.coordinate as number[] | undefined;
  if (!c || c.length !== 2 || c.some((n) => typeof n !== 'number' || Number.isNaN(n))) {
    throw new Error('A coordinate of [x, y] is required.');
  }
  return c;
}

// ── Wiring ───────────────────────────────────────────────────────────────────

/** Machine facts shared by every session: measured once, never per request. */
export interface ServerEnvironment {
  displays: AttachedDisplay[];
  installed: InstalledApp[];
}

export async function loadEnvironment(): Promise<ServerEnvironment> {
  await preflightPermissions();
  const displays = await detectDisplays();
  const installed = await listInstalledApps();
  return { displays, installed };
}

/**
 * One MCP Server with its own session state (allowlist, grants, screenshot
 * basis). The HTTP gateway calls this once per client session with a shared
 * environment, so no client inherits another's grants.
 */
export async function createServer(
  env?: ServerEnvironment,
): Promise<{ server: Server; ctx: ServerContext }> {
  const { displays, installed } = env ?? (await loadEnvironment());
  const main = displays.find((d) => d.isMain) ?? displays[0]!;

  const ctx: ServerContext = {
    displays,
    activeDisplayIndex: main.index,
    session: newSession(),
    lastScreenshot: null,
    installed,
    installedNames: filterAppsForDescription(installed),
  };

  const tools: Tool[] = buildComputerUseTools(ctx.installedNames);

  // Low-level Server with the tools capability declared explicitly. The
  // high-level McpServer only advertises `tools` when registerTool() is used;
  // registering handlers directly on it leaves the capability unset, and the
  // SDK then rejects tools/list with "Server does not support tools".
  const server = new Server(
    { name: 'computer-use', version: '3.1.0' },
    { capabilities: { tools: {}, logging: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    return (await dispatch(ctx, name, (args ?? {}) as Record<string, unknown>)) as never;
  });

  return { server, ctx };
}

export async function main(): Promise<void> {
  const { server } = await createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(
    `computer-use MCP server running on stdio ` +
      `(viewport ${PRIMARY_FALLBACK_VIEWPORT.logicalWidth}x${PRIMARY_FALLBACK_VIEWPORT.logicalHeight})\n`,
  );

  const shutdown = async () => {
    closeScrollHelper();
    closeDesktopHelper();
    await server.close().catch(() => {});
    process.exit(0);
  };
  process.stdin.on('end', () => void shutdown());
  process.stdin.on('error', () => void shutdown());
}
