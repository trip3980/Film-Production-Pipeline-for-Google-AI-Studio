# Security Summary

**Reviewed Files**: 127
**Issues Resolved**: 10

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Forged ZIP Bomb Decompression | `src/utils/zipReader.ts` | 150 | `decompressDeflateRaw` relied on the untrusted Central Directory `uncompressedSize` header and buffered the entire decompressed output before enforcing byte limits. | High | Fixed | Stream-read `DecompressionStream('deflate-raw')` via `getReader()` and immediately called `reader.cancel()` + threw if cumulative decoded bytes exceeded `maxBytes`. |
| Unbounded XML Code Point Crash | `src/lib/scriptcraft/scriptDoc.ts` | 440 | `decodeXmlEntities` passed parsed numeric XML entity code points straight to `String.fromCodePoint()`, causing uncaught `RangeError` crashes on malformed `.fdx` entities (`&#x9999999;`). | Medium | Fixed | Added `safeCodePoint` validation requiring finite integers in `0 .. 0x10ffff` and returning the literal entity string when out of range. |
| Broad Iframe `postMessage` Origin | `src/craft/craftWebBridge.ts` | 238 | In `?host=parent` iframe mode, outbound `notifyParentHostSave` and RPC replies sent messages with wildcard `'*'` targetOrigin (including a `?? '*'` fallback on null/opaque origins). | Medium | Fixed | Added `resolveParentTargetOrigin` to pin `event.origin` / `document.referrer` exact origins, verified `event.source === window.parent`, removed the `?? '*'` fallback, and aborted replies/broadcasts when no verified origin exists. |
| Unbounded Desktop IPC & Temp Leak | `desktop/src/main.rs` | 124 | Tauri JSON persistence commands accepted arbitrarily large strings without size checks, and `atomic_write_string` left orphaned `.tmp_atomic` files on failed writes/renames. | Medium | Fixed | Enforced `MAX_TAURI_JSON_PAYLOAD_BYTES` (32 MB) on JSON write commands and cleaned up `.tmp_atomic` files whenever `atomic_write_string` returns an error. |
| Async ObjectURL & Switch Races | `src/components/FlowMasterStitcherModal.tsx` | 305 | Failed image decodes, stale closures during preview replacement, and async folder-link completions after project switches could leak ObjectURLs or overwrite active banner state. | Low | Fixed | Revoked partial ObjectURLs on decode error, tracked active preview URLs via refs/project-switch cleanup, and guarded async sidebar notifications against `latestWorkspaceRef.current.activeProjectId`. |
| Unvalidated MCP Subcommand Execution | `desktop/src/main.rs` | 253 | The desktop MCP `studio.crunch` JSON-RPC handler forwarded `params.subcommand` straight to `npm run studio:crunch -- <subcommand>` without checking an allowlist and hardcoded `"npm"` (failing on Windows). | High | Fixed | Enforced a strict 12-item `ALLOWED_SUBCOMMANDS` allowlist returning JSON-RPC `-32602` for unknown/flag inputs, and selected `"npm.cmd"` on Windows vs `"npm"` on macOS/Linux. |
| Unconfined Headless CLI Output Paths | `src/cli/headlessStudioCrunch.ts` | 192 | Scaffold, editorial turnover, and ZIP ingestion writers joined relative archive/pack paths directly onto `outputDir` without checking that the final resolved path stayed inside `outputDir`. | High | Fixed | Added and exported `resolveConfinedOutputPath(baseDir, relPath)` rejecting NUL bytes, absolute paths, and `..` directory escapes before every disk write. |
| Unvalidated Remote Release URL | `src/craft/craftUpdateService.ts` | 246 | Remote GitHub release check copied `ghData.html_url` directly into `releasePageUrl` without verifying it used `https://github.com/`. | Low | Fixed | Validated `ghData.html_url` with `new URL(...)` requiring `https:` protocol and `github.com` host, falling back safely to the hardcoded GitHub Releases URL. |
| Unescaped Scene Code in Print Table & Raw DOM Clear | `src/services/sceneFacingPageBuilder.ts`, `src/components/SceneStoryboardStageWorkspace.tsx` | 212 / 776 | Empty-plate facing-page print HTML interpolated `sceneCode` unescaped, and WebGL container teardown used `container.innerHTML = ''`. | Low | Fixed | Wrapped `sceneCode` in `escapeXml(sceneCode)` and switched WebGL container teardown to `container.replaceChildren()` (leaving 0 `innerHTML` uses across the codebase). |
| Ephemeral Attachment Leak in Production Bundle | `.gitignore`, `public/assets/aistudio/` | — | Local AI Studio chat attachments inside `public/assets/aistudio/` were copied verbatim into `dist/` and exposed as untracked files before GitHub push. | Medium | Fixed | Removed `public/assets/aistudio/` and added `public/assets/aistudio/` to `.gitignore` so ephemeral prompt files never ship in `dist/` or git commits. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| HTML & XSS Safety | `src/App.tsx`, `src/components/**` | Zero `dangerouslySetInnerHTML`, zero `innerHTML`, zero raw JS `eval(`, and strict React JSX / XML escaping across screenplay, prompt, print facing-page, and plate labels. |
| ZIP Slip & CLI Output Confinement | `src/utils/zipReader.ts`, `src/cli/headlessStudioCrunch.ts` | `sanitizeArchiveEntryPath` rejects `.` / `..` / NUL archive segments and `resolveConfinedOutputPath` guarantees every CLI disk write resolves inside the requested output folder. |
| Desktop CSP & Cross-Platform Workers | `desktop/tauri.conf.json` | Restrictive Tauri CSP with `worker-src 'self' blob:` and `connect-src 'self' https://api.github.com https://generativelanguage.googleapis.com blob: data:` so Three.js WebGL/GLB/PDF workers work cleanly on macOS, Linux, and Windows. |
| Image Decode DoS / MIME Gating | `src/services/plateLinkingService.ts` | Accepts strictly validated `.png`, `.jpg`, `.jpeg`, `.webp` image signatures/types, warns on `> 10 MB` Google Flow limit, and enforces a 4000 ms image decode timeout with ObjectURL revocation. |
| Frozen PDF Builder Boundary | `src/lib/referenceSheetPromptBuilder.ts` | Kept 100% unmodified; produces deterministic copy-ready prompts without browser network or DOM sinks. |
| Dependency & Repository Hygiene | `package.json`, `package-lock.json`, `bun.lock` | `npm audit` reports 0 known vulnerabilities, lockfiles are synced at `v2.3.0` for GitHub Actions `npm ci` across macOS/Linux/Windows, and zero hidden telemetry or disallowed HMR flags exist anywhere. |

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
Verified `event.source === window.parent`, recorded explicit non-opaque origins via `resolveParentTargetOrigin`, removed the `?? '*'` fallback in `onParentMessage`, and skipped outbound `host.exportSaved` broadcasts unless a concrete origin was verified.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Parent frame message arrives at `onParentMessage` (`src/craft/craftWebBridge.ts:273`) | Checks `event.source !== window.parent` |
| 2 | `resolveParentTargetOrigin(event.origin)` runs (`src/craft/craftWebBridge.ts:238`) | Records exact origin (`https://studio.example`) or returns `null` |
| 3 | Outbound RPC reply / `notifyParentHostSave` checks `if (!targetOrigin) return` | Posts strictly to `https://studio.example` (never wildcard `'*'`) |

#### Conclusion
**Fix Verified** - Cross-frame notifications and JSON-RPC replies stay scoped to the verified parent host origin instead of wildcard `'*'`.

### Headless CLI Directory Confinement

#### Summary
| Field | Value |
|---|---|
| Issue Type | Output Path Escape on Unsanitized Relative Paths |
| Impact | High |
| Affected File | `src/cli/headlessStudioCrunch.ts:192` |
| Test Scenario | Invoked `resolveConfinedOutputPath` with valid nested paths (`07_ARTCRAFT_NATIVE/Timeline/SC001_ArtCraft_Timeline.json`) alongside `../../etc/passwd`, `/etc/passwd`, and `01_INBOX/plate\0.png` (`src/lib/stagecraft/headlessAndMcp.test.ts`). |

#### How It Was Fixed
Implemented `resolveConfinedOutputPath(baseDir, relPath)` to reject NUL bytes, resolve canonical paths, and confirm the target starts with `resolvedBase + path.sep` across all scaffold, turnover, and approved-ZIP writers.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Writer calls `resolveConfinedOutputPath(outDir, relPath)` | Checks `relPath.includes('\0')` |
| 2 | Resolves `resolvedBase` and `resolvedTarget` with `path.resolve` | Compares against `resolvedBase + path.sep` |
| 3 | Traversal (`../../etc/passwd`) or absolute path fails prefix match | Throws `Refusing to write path that escapes output directory` |

#### Conclusion
**Fix Verified** - Automated unit tests confirm all headless CLI writers stay strictly confined inside the target output directory.

### Desktop MCP `studio.crunch` Subcommand Allowlist

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Subcommand Argument Passed to Local Subprocess |
| Impact | High |
| Affected File | `desktop/src/main.rs:253` |
| Test Scenario | Audited `handle_mcp_studio_crunch` handling of untrusted `params.subcommand` strings (e.g., `--help`, arbitrary flags, or shell metacharacters) across macOS, Linux, and Windows. |

#### How It Was Fixed
Added a compile-time `ALLOWED_SUBCOMMANDS` allowlist of the 12 documented CLI subcommands before spawning `Command::new(npm_bin)`, returning JSON-RPC `-32602` on any non-allowlisted value, and selecting `npm.cmd` on Windows.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | JSON-RPC `studio.crunch` extracts `subcommand` in `desktop/src/main.rs:254` | Reads string parameter |
| 2 | Checks `ALLOWED_SUBCOMMANDS.contains(&subcommand)` | Non-allowlisted subcommand or CLI flag is rejected immediately |
| 3 | Returns JSON-RPC `-32602` error without spawning a child process | **Blocked Before Execution** |

#### Conclusion
**Fix Verified** - Only the 12 documented `studio:crunch` subcommands can be invoked through the desktop MCP server, and Windows uses `npm.cmd` cleanly without shell expansion.

