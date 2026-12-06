/**
 * Runs a Swift helper from native/ as a long-lived child process: compiled with
 * swiftc on first use, then one request line in, one "ok ..."/"err ..." line
 * out. Requests are serialized, so replies always match their request.
 *
 * The binary name includes a hash of the Swift source, so an updated helper
 * is recompiled instead of silently reusing a stale cached build.
 */
export interface NativeHelperOptions {
    /** File name under native/, e.g. "background.swift". */
    source: string;
    /** Cached binary name prefix, e.g. "cubg". */
    binPrefix: string;
    /** Name used in error messages and the stderr prefix. */
    label: string;
    /** Run this argv instead of compiling `source`. For tests. */
    command?: string[];
    /** How long one request may take before the helper is restarted. Default 10s. */
    timeoutMs?: number;
}
/**
 * Split buffered stdout into complete lines plus the unterminated remainder.
 * A single reply can be far larger than one pipe chunk (a screenshot is
 * ~750KB of base64), so a line is only complete once its newline arrives.
 */
export declare function splitLines(buffer: string): {
    lines: string[];
    rest: string;
};
export declare class NativeHelper {
    private readonly opts;
    constructor(opts?: NativeHelperOptions);
    private child;
    private binary;
    private waiting;
    private queue;
    private compile;
    /** Reject every request written to `child`, and forget it if it is current. */
    private retire;
    private process;
    /** Send one request; resolves with the payload after "ok", rejects on "err". */
    request(line: string): Promise<string>;
    close(): void;
}
//# sourceMappingURL=nativeHelper.d.ts.map