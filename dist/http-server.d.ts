#!/usr/bin/env node
/**
 * HTTP gateway: the same computer-use server as index.ts, over HTTP instead of
 * stdio. Only the transport differs - tools, policy and coordinate handling all
 * come from server.ts, so the gateway cannot drift from the stdio server or
 * bypass its allowlist and key blocklist.
 *
 * Endpoints:
 *   POST/GET/DELETE /mcp       Streamable HTTP (current MCP transport)
 *   GET /sse + POST /messages  SSE (legacy transport)
 *   GET /health                liveness probe
 *
 * Each client session gets its own Server and SessionState, so one client's
 * request_access grants never leak to another. Display geometry and the
 * installed-app list are measured once at startup and shared.
 *
 * Binds 127.0.0.1 by default, with DNS-rebinding protection from the SDK's
 * createMcpExpressApp. There is no authentication: anything that can reach the
 * port can drive this Mac's mouse and keyboard, so do not expose it beyond
 * localhost without putting authentication in front of it.
 */
import { type ServerEnvironment } from './server.js';
export declare function startHttpServer(env: ServerEnvironment): Promise<void>;
//# sourceMappingURL=http-server.d.ts.map