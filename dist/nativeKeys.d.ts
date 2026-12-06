/**
 * Key names for native background mode: chords translated to macOS virtual
 * key codes (Carbon kVK_*, ANSI layout) and CGEventFlags modifier bits, which
 * is what CGEventPostToPid needs. Characters with no key code on the ANSI
 * layout (CJK, emoji, accented letters) are typed as Unicode instead.
 */
export declare const FLAG_SHIFT = 131072;
export declare const FLAG_CONTROL = 262144;
export declare const FLAG_ALT = 524288;
export declare const FLAG_COMMAND = 1048576;
export interface NativeKey {
    code: number;
    flags: number;
}
/** A single key (no modifiers) as code + implied shift, or null when it has no ANSI key code. */
export declare function nativeKeyFor(key: string): NativeKey | null;
/** A chord as a list of key presses sharing one modifier mask. */
export declare function parseNativeChord(chord: string): {
    flags: number;
    keys: NativeKey[];
};
/** Key codes of the modifiers set in `flags`, in press order. */
export declare function modifierCodes(flags: number): number[];
//# sourceMappingURL=nativeKeys.d.ts.map