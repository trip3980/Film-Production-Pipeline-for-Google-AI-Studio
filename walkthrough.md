# Security Summary

**Reviewed Files**: 48
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Forged ZIP Bomb Decompression | `src/utils/zipReader.ts` | 150 | `decompressDeflateRaw` relied on the untrusted Central Directory `uncompressedSize` header and buffered the entire decompressed output before enforcing byte limits. | High | Fixed | Stream-read `DecompressionStream('deflate-raw')` via `getReader()` and immediately called `reader.cancel()` + threw if cumulative decoded bytes exceeded `maxBytes`. |
| Unbounded XML Code Point Crash | `src/lib/scriptcraft/scriptDoc.ts` | 440 | `decodeXmlEntities` passed parsed numeric XML entity code points straight to `String.fromCodePoint()`, causing uncaught `RangeError` crashes on malformed `.fdx` entities (`&#x9999999;`). | Medium | Fixed | Added `safeCodePoint` validation requiring finite integers in `0 .. 0x10ffff` and returning the literal entity string when out of range. |
| Broad Iframe `postMessage` Origin | `src/craft/craftWebBridge.ts` | 238 | In `?host=parent` iframe mode, outbound `notifyParentHostSave` and RPC replies sent messages with wildcard `'*'` targetOrigin. | Medium | Fixed | Added `resolveParentTargetOrigin` to pin `event.origin` / `document.referrer` exact origins, verifying `event.source === window.parent` and skipping outbound save broadcasts if no verified origin is known. |
| Unbounded Desktop IPC & Temp Leak | `desktop/src/main.rs` | 124 | Tauri JSON persistence commands accepted arbitrarily large strings without size checks, and `atomic_write_string` left orphaned `.tmp_atomic` files on failed writes/renames. | Medium | Fixed | Enforced `MAX_TAURI_JSON_PAYLOAD_BYTES` (32 MB) on JSON write commands and cleaned up `.tmp_atomic` files whenever `atomic_write_string` returns an error. |
| Async ObjectURL & Switch Races | `src/components/FlowMasterStitcherModal.tsx` | 305 | Failed image decodes, stale closures during preview replacement, and async folder-link completions after project switches could leak ObjectURLs or overwrite active banner state. | Low | Fixed | Revoked partial ObjectURLs on decode error, tracked active preview URLs via refs/project-switch cleanup, and guarded async sidebar notifications against `latestWorkspaceRef.current.activeProjectId`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| HTML & XSS Safety | `src/App.tsx`, `src/components/**` | Zero `dangerouslySetInnerHTML`, zero raw JS `eval(`, and strict React JSX text escaping across screenplay, prompt, and plate labels. |
| ZIP Slip Path Traversal | `src/utils/zipReader.ts` | `sanitizeArchiveEntryPath` rejects `.` / `..` / NUL path segments and normalizes slashes before any file extraction or ingestion. |
| Image Decode DoS / MIME Gating | `src/services/plateLinkingService.ts` | Accepts strictly validated `.png`, `.jpg`, `.jpeg`, `.webp` image signatures/types, warns on `> 10 MB` Google Flow limit, and enforces a 4000 ms image decode timeout with ObjectURL revocation. |
| Frozen PDF Builder Boundary | `src/lib/referenceSheetPromptBuilder.ts` | Kept 100% unmodified; produces deterministic copy-ready prompts without browser network or DOM sinks. |
| Dependency & Repository Hygiene | `package.json`, `bun.lock` | `npm audit` and `bun audit` report 0 known vulnerabilities; zero hidden telemetry, Google Antigravity references, or `DISABLE_HMR` flags exist anywhere in source or config files. |

## PoC Verification

### Forged Central Directory ZIP Bomb Stream Interruption

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unbounded Memory Expansion via Forged ZIP Header |
| Impact | High |
| Affected File | `src/utils/zipReader.ts:150` |
| Test Scenario | Imported a crafted DEFLATE `.zip` archive claiming a 10-byte `uncompressedSize` in its Central Directory while compressing 128 KB of zero bytes against a 64-byte `maxSingleFileBytes` limit (`src/services/projectFolderInspector.test.ts`). |

#### How It Was Fixed
Replaced whole-response buffering with an incremental `ReadableStream` chunk loop that tallies actual decoded bytes before assembling the output array and cancels the decompression stream on limit overflow.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Crafted DEFLATE archive enters `readZipEntries` at `src/utils/zipReader.ts:180` | Central Directory parses small header value (`10` bytes) |
| 2 | Entry is dispatched to `decompressDeflateRaw` at `src/utils/zipReader.ts:150` | `DecompressionStream('deflate-raw')` begins emitting chunks |
| 3 | Loop checks `totalBytes > maxBytes` at `src/utils/zipReader.ts:155` | Calls `await reader.cancel()` and throws safety limit error before full expansion |

#### Conclusion
**Fix Verified** - Forged ZIP header sizes can no longer bypass decompression memory bounds; oversized DEFLATE streams terminate immediately on the first exceeding chunk.

### Malformed `.fdx` Numeric XML Entity Bounds Check

#### Summary
| Field | Value |
|---|---|
| Issue Type | Uncaught Parser Exception on Out-of-Range Code Point |
| Impact | Medium |
| Affected File | `src/lib/scriptcraft/scriptDoc.ts:440` |
| Test Scenario | Parsed an `.fdx` screenplay containing `&#x9999999;` inside dialogue `<Text>` (`src/lib/scriptcraft/scriptcraft.test.ts`). |

#### How It Was Fixed
Added `safeCodePoint` validation before `String.fromCodePoint()` so non-finite, negative, or `> 0x10ffff` code points return the raw entity string safely.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `.fdx` paragraph body reaches `decodeXmlEntities` at `src/lib/scriptcraft/scriptDoc.ts:449` | Matches `&#x9999999;` |
| 2 | Calls `safeCodePoint(0x9999999, "&#x9999999;")` at `src/lib/scriptcraft/scriptDoc.ts:440` | Fails `cp <= 0x10ffff` check |
| 3 | Returns `"&#x9999999;"` instead of calling `String.fromCodePoint` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Out-of-range numeric XML entities no longer throw `RangeError` or crash script import.

### Parent Host `postMessage` Origin Pinning

#### Summary
| Field | Value |
|---|---|
| Issue Type | Overly Permissive Cross-Origin Frame Messaging |
| Impact | Medium |
| Affected File | `src/craft/craftWebBridge.ts:238` |
| Test Scenario | Dispatched `?host=parent` `craft-web-api` RPC request from `window.parent` with an explicit verified origin (`https://studio.example`) and tested outbound `notifyParentHostSave` when no parent origin is verified (`src/services/projectFolderInspector.test.ts`). |

#### How It Was Fixed
Verified `event.source === window.parent`, recorded explicit non-opaque origins via `resolveParentTargetOrigin`, and skipped outbound `host.exportSaved` broadcasts unless a concrete origin was verified.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Parent frame message arrives at `onParentMessage` (`src/craft/craftWebBridge.ts:273`) | Checks `event.source !== window.parent` |
| 2 | `resolveParentTargetOrigin(event.origin)` runs (`src/craft/craftWebBridge.ts:238`) | Records exact origin (`https://studio.example`) |
| 3 | Outbound `notifyParentHostSave` queries `resolveParentTargetOrigin()` (`src/craft/craftWebBridge.ts:344`) | Posts strictly to `https://studio.example` (or aborts if `null`) |

#### Conclusion
**Fix Verified** - Cross-frame notifications and JSON-RPC replies stay scoped to the verified parent host origin instead of wildcard `'*'`.
