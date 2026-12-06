/** Shared fixtures for the server-level tests. Not a test file itself. */
import type { ServerContext } from './server.js';
import type { DesktopHelper, HelperDisplay } from './desktopHelper.js';
export declare const MAIN: HelperDisplay;
export declare const LEFT: HelperDisplay;
export declare const png: (w: number, h: number) => Promise<Buffer<ArrayBufferLike>>;
export declare function testContext(helper: Partial<DesktopHelper>, displays?: HelperDisplay[]): ServerContext;
//# sourceMappingURL=testSupport.d.ts.map