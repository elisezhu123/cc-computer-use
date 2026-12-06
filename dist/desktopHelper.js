/**
 * Typed access to native/desktop.swift, the desktop helper that does screen
 * capture, display geometry, mouse input and Accessibility hit testing in one long-lived process.
 *
 * The helper is an optimization, never a requirement: getDesktopHelper()
 * returns null when it is disabled (CU_NATIVE_HELPER=0), cannot be compiled,
 * or keeps dying, and every caller then uses the original cliclick /
 * screencapture path. (The frontmost-app check always uses lsappinfo: see
 * the note at the end of desktop.swift.)
 */
import { NativeHelper } from './nativeHelper.js';
import { sanitizeLabel } from './snap.js';
export function helperEnabled(env = process.env) {
    return env.CU_NATIVE_HELPER !== '0';
}
/** Global logical points as integers; rejects NaN/Infinity before they reach the helper. */
function pt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y))
        throw new Error('A finite coordinate is required.');
    return `${Math.round(x)} ${Math.round(y)}`;
}
/**
 * Everything in a hit element is supplied by whatever app is under the
 * pointer, including apps the session never granted, and the role and label
 * end up in tool results the model reads. Roles must look like roles, labels
 * are sanitized, and an element without a usable frame is dropped.
 */
function cleanElement(raw) {
    if (typeof raw !== 'object' || raw === null)
        return null;
    const el = raw;
    const f = el.frame;
    if (typeof f !== 'object' || f === null)
        return null;
    const nums = [f.x, f.y, f.w, f.h];
    if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n)))
        return null;
    const role = typeof el.role === 'string' && /^AX[A-Za-z]{1,40}$/.test(el.role) ? el.role : 'AXUnknown';
    const out = {
        role,
        label: sanitizeLabel(typeof el.label === 'string' ? el.label : ''),
        frame: { x: f.x, y: f.y, w: f.w, h: f.h },
        bundleId: typeof el.bundleId === 'string' ? el.bundleId : null,
    };
    if (el.inWeb === true)
        out.inWeb = true;
    return out;
}
/** Reverse-DNS bundle IDs only: they travel in a space-separated request. */
const BUNDLE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
function cleanWindow(raw) {
    if (typeof raw !== 'object' || raw === null)
        return null;
    const w = raw;
    const nums = [w.id, w.pid, w.x, w.y, w.w, w.h, w.scale, w.displayId];
    if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n)))
        return null;
    if (typeof w.bundleId !== 'string')
        return null;
    return {
        id: w.id,
        bundleId: w.bundleId,
        pid: w.pid,
        title: sanitizeLabel(typeof w.title === 'string' ? w.title : ''),
        x: w.x, y: w.y, w: w.w, h: w.h,
        scale: w.scale,
        displayId: w.displayId,
    };
}
function parseShotReply(reply) {
    const parts = reply.split(' ');
    const [frameId, originX, originY, logicalWidth, logicalHeight, scaleFactor] = parts.slice(0, 6).map(Number);
    if (parts.length !== 7 || [frameId, originX, originY, logicalWidth, logicalHeight, scaleFactor].some((n) => !Number.isFinite(n))) {
        throw new Error('Desktop helper returned an unparseable screenshot reply.');
    }
    return {
        png: Buffer.from(parts[6], 'base64'),
        frameId: frameId,
        geometry: {
            originX: originX, originY: originY,
            logicalWidth: logicalWidth, logicalHeight: logicalHeight, scaleFactor: scaleFactor,
        },
    };
}
export function createDesktopHelper(t) {
    return {
        async displays() {
            return JSON.parse(await t.request('displays'));
        },
        async windows(bundleIds) {
            const ids = bundleIds.filter((b) => BUNDLE_ID.test(b));
            if (ids.length === 0)
                return [];
            const raw = JSON.parse(await t.request(`windows ${ids.join(',')}`));
            return Array.isArray(raw) ? raw.map(cleanWindow).filter((w) => w !== null) : [];
        },
        async windowShot(windowId, tw, th, minMs, maxMs) {
            return parseShotReply(await t.request(`wshot ${windowId} ${tw} ${th} ${minMs} ${maxMs}`));
        },
        async cursor() {
            const [x, y] = (await t.request('pos')).split(' ').map(Number);
            if (x === undefined || y === undefined || Number.isNaN(x) || Number.isNaN(y)) {
                throw new Error('Desktop helper returned an unparseable cursor position.');
            }
            return { x, y };
        },
        async shot(displayId, tw, th, minMs, maxMs) {
            return parseShotReply(await t.request(`shot ${displayId} ${tw} ${th} ${minMs} ${maxMs}`));
        },
        async zoom(frameId, region, ow, oh) {
            try {
                return Buffer.from(await t.request(`zoom ${frameId} ${region.join(' ')} ${ow} ${oh}`), 'base64');
            }
            catch (e) {
                if (e instanceof Error && /no frame/.test(e.message))
                    return null;
                throw e;
            }
        },
        async hit(x, y, radius) {
            try {
                const raw = JSON.parse(await t.request(`hit ${pt(x, y)} ${radius.toFixed(2)}`));
                const nearby = Array.isArray(raw.nearby) ? raw.nearby : [];
                return {
                    at: cleanElement(raw.at),
                    nearby: nearby.map(cleanElement).filter((e) => e !== null),
                };
            }
            catch {
                return { at: null, nearby: [] };
            }
        },
        async click(button, x, y, count, flags) {
            await t.request(`click ${button} ${pt(x, y)} ${count} ${flags}`);
        },
        async move(x, y) {
            await t.request(`move ${pt(x, y)}`);
        },
        async down() {
            await t.request('down');
        },
        async up() {
            await t.request('up');
        },
        async drag(from, to) {
            await t.request(`drag ${pt(from.x, from.y)} ${pt(to.x, to.y)}`);
        },
        close() {
            t.close();
        },
    };
}
/** Process-level failures (exit, timeout), as opposed to an "err" reply. */
function isTransportFailure(e) {
    return e instanceof Error && /exited with code|did not respond|could not be started|not accepting input|Failed to compile|source is missing/.test(e.message);
}
const MAX_CONSECUTIVE_FAILURES = 2;
let shared = null;
let sharedTransport = null;
let disabled = false;
function disable(reason) {
    if (disabled)
        return;
    disabled = true;
    sharedTransport?.close();
    sharedTransport = null;
    process.stderr.write(`[computer-use] desktop helper unavailable, using cliclick/screencapture: ${reason}\n`);
}
/**
 * The shared helper, or null when it is disabled, cannot be built, or has
 * failed twice in a row at the process level.
 */
export function getDesktopHelper() {
    if (disabled || !helperEnabled())
        return Promise.resolve(null);
    shared ??= (async () => {
        const native = new NativeHelper({ source: 'desktop.swift', binPrefix: 'cudesk', label: 'Desktop' });
        let failures = 0;
        const transport = {
            close: () => native.close(),
            async request(line) {
                try {
                    const out = await native.request(line);
                    failures = 0;
                    return out;
                }
                catch (e) {
                    if (isTransportFailure(e) && ++failures >= MAX_CONSECUTIVE_FAILURES) {
                        disable(e instanceof Error ? e.message : String(e));
                    }
                    throw e;
                }
            },
        };
        sharedTransport = transport;
        const helper = createDesktopHelper(transport);
        try {
            await helper.displays();
        }
        catch (e) {
            disable(e instanceof Error ? e.message : String(e));
            return null;
        }
        return helper;
    })();
    return shared.then((h) => (disabled ? null : h));
}
export function closeDesktopHelper() {
    sharedTransport?.close();
    sharedTransport = null;
    shared = null;
}
//# sourceMappingURL=desktopHelper.js.map