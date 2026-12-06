/** Shared fixtures for the server-level tests. Not a test file itself. */
import sharp from 'sharp';
import { newSession } from './policy.js';
import { displaysFromHelper } from './display.js';
export const MAIN = {
    id: 1, name: 'Built-in', isMain: true, originX: 0, originY: 0,
    logicalWidth: 1728, logicalHeight: 1117, scaleFactor: 2,
};
export const LEFT = {
    id: 5, name: 'LG', isMain: false, originX: -1085, originY: -1080,
    logicalWidth: 1920, logicalHeight: 1080, scaleFactor: 2,
};
export const png = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#888' } }).png().toBuffer();
export function testContext(helper, displays = [MAIN]) {
    const session = newSession();
    session.allowedBundleIds = new Set(['com.apple.TextEdit']);
    return {
        displays: displaysFromHelper(displays),
        activeDisplayIndex: 1,
        session,
        lastScreenshot: null,
        installed: [],
        installedNames: [],
        autoScreenshot: false,
        helper: helper,
        frontmost: async () => 'com.apple.TextEdit',
    };
}
//# sourceMappingURL=testSupport.js.map