// SPDX-License-Identifier: Apache-2.0
/**
 * Cross-platform Release Manifest, Version Update Checker & Portable Launcher Builder
 * modeled on `storytold/craft-libs` (`craft-update`).
 *
 * Provides honest, deterministic version comparison and OS package resolution for
 * macOS (`.dmg` / `.app.zip`), Windows (`.exe`), and Linux (`.AppImage`), plus 1-click
 * downloadable quick-launcher scripts (`Launch-Mac.command`, `Launch-Windows.bat`, `Launch-Linux.sh`)
 * and optional GitHub Releases API live version checks when a repository slug is configured.
 */

export const STUDIO_CURRENT_VERSION = '2.3.0' as const;

export type DesktopOsPlatform = 'macos' | 'windows' | 'linux';

export interface PlatformReleaseDescriptor {
  platform: DesktopOsPlatform;
  osLabel: string;
  minimumOs: string;
  primaryAsset: string;
  secondaryAsset: string | null;
  launcherFilename: string;
  launcherMimeType: string;
  vaultLocation: string;
  githubPrimaryDownloadUrl: string | null;
  githubSecondaryDownloadUrl: string | null;
}

export interface CraftReleaseManifest {
  schema: 'craft-update-manifest-v1';
  appId: string;
  productName: string;
  version: string;
  tag: string;
  publishedAt: string;
  channel: string;
  notes: string;
  platforms: Record<
    DesktopOsPlatform,
    {
      osLabel: string;
      minimumOs: string;
      primaryAsset: string;
      secondaryAsset: string | null;
      launcherFilename: string;
      vaultLocation: string;
    }
  >;
}

export type CraftUpdateCheckStatus =
  | 'up_to_date'
  | 'update_available'
  | 'local_manifest_verified'
  | 'remote_unreachable';

export interface CraftUpdateCheckResult {
  status: CraftUpdateCheckStatus;
  currentVersion: string;
  latestVersion: string;
  latestTag: string;
  checkedAtIso: string;
  sourceLabel: string;
  releasePageUrl: string | null;
  notes: string;
  platforms: Record<DesktopOsPlatform, PlatformReleaseDescriptor>;
}

export const FALLBACK_RELEASE_MANIFEST: CraftReleaseManifest = {
  schema: 'craft-update-manifest-v1',
  appId: 'google-flow-feature-film-studio',
  productName: 'Google Flow Feature-Film Studio',
  version: STUDIO_CURRENT_VERSION,
  tag: `v${STUDIO_CURRENT_VERSION}`,
  publishedAt: '2026-12-08T00:00:00Z',
  channel: 'stable',
  notes:
    'Photoshop-style Auto-Save & Undo/Redo History, Unexpected-Quit Crash Recovery (craft-quit + craft-atomic), Visual Scene Breakdown & @Ingredients Hub, Git-Diff LCS Screenplay Commits, and Portable Desktop Packaging for macOS, Windows, and Linux.',
  platforms: {
    macos: {
      osLabel: 'macOS (Apple Silicon & Intel)',
      minimumOs: 'macOS 12 Monterey or newer',
      primaryAsset: `Google-Flow-Film-Studio-${STUDIO_CURRENT_VERSION}-macOS.dmg`,
      secondaryAsset: `Google-Flow-Film-Studio-${STUDIO_CURRENT_VERSION}-macOS-App.zip`,
      launcherFilename: 'Launch-Mac.command',
      vaultLocation:
        '~/Library/Application Support/GoogleFlowFilmStudio (or ./flow-studio-data with portable.flag)',
    },
    windows: {
      osLabel: 'Windows 10 / 11 (64-bit Portable)',
      minimumOs: 'Windows 10 64-bit (WebView2 Runtime included on Win 10/11)',
      primaryAsset: `Google-Flow-Film-Studio-${STUDIO_CURRENT_VERSION}-Windows-Portable.exe`,
      secondaryAsset: 'portable.flag',
      launcherFilename: 'Launch-Windows.bat',
      vaultLocation: './flow-studio-data/ (Zero-Install Portable next to .exe)',
    },
    linux: {
      osLabel: 'Linux x86_64 (AppImage)',
      minimumOs: 'Ubuntu 22.04+, Debian 12+, Fedora 39+ (WebKitGTK 4.1)',
      primaryAsset: `Google-Flow-Film-Studio-${STUDIO_CURRENT_VERSION}-Linux-x64.AppImage`,
      secondaryAsset: null,
      launcherFilename: 'Launch-Linux.sh',
      vaultLocation:
        '~/.local/share/GoogleFlowFilmStudio (or ./flow-studio-data with portable.flag)',
    },
  },
};

export function detectHostDesktopOs(userAgentOverride?: string): DesktopOsPlatform {
  const ua =
    userAgentOverride ??
    (typeof navigator !== 'undefined'
      ? `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`
      : '');
  if (/Win/i.test(ua)) return 'windows';
  if (/Mac|iPhone|iPad|iPod/i.test(ua)) return 'macos';
  return 'linux';
}

function parseSemverTuple(rawVersion: string): [number, number, number] | null {
  const cleaned = rawVersion.trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.');
  if (parts.length < 2) return null;
  const major = Number(parts[0]);
  const minor = Number(parts[1]);
  const patch = parts.length >= 3 ? Number(parts[2]) : 0;
  if (
    !Number.isInteger(major) ||
    !Number.isInteger(minor) ||
    !Number.isInteger(patch) ||
    major < 0 ||
    minor < 0 ||
    patch < 0
  ) {
    return null;
  }
  return [major, minor, patch];
}

/**
 * Compares two semantic version strings (`a` vs `b`):
 * - Returns `-1` if `a < b` (an update is available when `a` is current and `b` is latest)
 * - Returns `0` if `a === b`
 * - Returns `1` if `a > b`
 */
export function compareSemver(versionA: string, versionB: string): -1 | 0 | 1 {
  const tupleA = parseSemverTuple(versionA);
  const tupleB = parseSemverTuple(versionB);
  if (!tupleA || !tupleB) {
    return versionA.trim() === versionB.trim() ? 0 : -1;
  }
  for (let i = 0; i < 3; i += 1) {
    if (tupleA[i] < tupleB[i]) return -1;
    if (tupleA[i] > tupleB[i]) return 1;
  }
  return 0;
}

export function normalizeGitHubRepoSlug(rawInput: string | null | undefined): string | null {
  if (!rawInput) return null;
  const trimmed = rawInput
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (!trimmed) return null;
  const segments = trimmed.split('/');
  if (segments.length < 2) return null;
  const owner = segments[0].trim();
  const repo = segments[1].trim();
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) {
    return null;
  }
  return `${owner}/${repo}`;
}

export function buildPlatformReleaseDescriptors(
  manifest: CraftReleaseManifest,
  githubRepoSlug: string | null,
): Record<DesktopOsPlatform, PlatformReleaseDescriptor> {
  const normalizedSlug = normalizeGitHubRepoSlug(githubRepoSlug);
  const tag = manifest.tag || `v${manifest.version}`;
  const baseDownloadUrl = normalizedSlug
    ? `https://github.com/${normalizedSlug}/releases/download/${encodeURIComponent(tag)}`
    : null;

  const buildOne = (
    platform: DesktopOsPlatform,
    launcherMimeType: string,
  ): PlatformReleaseDescriptor => {
    const spec = manifest.platforms[platform];
    return {
      platform,
      osLabel: spec.osLabel,
      minimumOs: spec.minimumOs,
      primaryAsset: spec.primaryAsset,
      secondaryAsset: spec.secondaryAsset,
      launcherFilename: spec.launcherFilename,
      launcherMimeType,
      vaultLocation: spec.vaultLocation,
      githubPrimaryDownloadUrl: baseDownloadUrl
        ? `${baseDownloadUrl}/${encodeURIComponent(spec.primaryAsset)}`
        : null,
      githubSecondaryDownloadUrl:
        baseDownloadUrl && spec.secondaryAsset
          ? `${baseDownloadUrl}/${encodeURIComponent(spec.secondaryAsset)}`
          : null,
    };
  };

  return {
    macos: buildOne('macos', 'application/x-sh;charset=utf-8'),
    windows: buildOne('windows', 'application/x-bat;charset=utf-8'),
    linux: buildOne('linux', 'application/x-sh;charset=utf-8'),
  };
}

/**
 * Generates the exact 1-click local quick-launcher script (`Launch-Mac.command`,
 * `Launch-Windows.bat`, or `Launch-Linux.sh`) matching `scripts/` in the repository.
 */
export function buildPortableLauncherScriptContent(
  platform: DesktopOsPlatform,
  version: string = STUDIO_CURRENT_VERSION,
): { filename: string; content: string; mimeType: string } {
  if (platform === 'windows') {
    return {
      filename: 'Launch-Windows.bat',
      mimeType: 'text/plain;charset=utf-8',
      content: [
        '@echo off',
        'setlocal',
        'cd /d "%~dp0"',
        'if exist "..\\package.json" cd /d "%~dp0.."',
        'echo ============================================================================',
        `echo   Google Flow Feature-Film Studio v${version} — Windows Quick Launcher`,
        'echo ============================================================================',
        '',
        'if not exist "dist\\index.html" (',
        '  where npm >nul 2>nul',
        '  if %ERRORLEVEL% neq 0 (',
        `    echo For zero-install portable mode, download Google-Flow-Film-Studio-${version}-Windows-Portable.exe from GitHub Releases.`,
        '    pause',
        '    exit /b 1',
        '  )',
        '  if not exist "node_modules" (',
        '    echo Installing studio web dependencies once...',
        '    call npm install',
        '  )',
        '  echo Building static studio bundle...',
        '  call npm run build',
        ')',
        '',
        'where npx >nul 2>nul',
        'if %ERRORLEVEL% equ 0 (',
        '  echo Launching Google Flow Feature-Film Studio at http://127.0.0.1:4173 ...',
        '  start "" "http://127.0.0.1:4173"',
        '  call npx vite preview --port 4173 --host 127.0.0.1',
        ') else (',
        '  start "" "dist\\index.html"',
        ')',
        '',
      ].join('\r\n'),
    };
  }

  if (platform === 'macos') {
    return {
      filename: 'Launch-Mac.command',
      mimeType: 'text/plain;charset=utf-8',
      content: [
        '#!/usr/bin/env bash',
        'set -euo pipefail',
        'cd "$(dirname "$0")"',
        'if [ -f "../package.json" ]; then cd ..; fi',
        '',
        'echo "============================================================================"',
        `echo "  Google Flow Feature-Film Studio v${version} — macOS Quick Launcher"`,
        'echo "============================================================================"',
        '',
        'if [ ! -f "dist/index.html" ]; then',
        '  if ! command -v npm >/dev/null 2>&1; then',
        `    echo "For zero-install portable mode, download Google-Flow-Film-Studio-${version}-macOS.dmg from GitHub Releases."`,
        '    exit 1',
        '  fi',
        '  if [ ! -d "node_modules" ]; then',
        '    npm install',
        '  fi',
        '  npm run build',
        'fi',
        '',
        'if command -v npx >/dev/null 2>&1; then',
        '  (sleep 1 && open "http://127.0.0.1:4173") &',
        '  npx vite preview --port 4173 --host 127.0.0.1',
        'else',
        '  open "dist/index.html"',
        'fi',
        '',
      ].join('\n'),
    };
  }

  return {
    filename: 'Launch-Linux.sh',
    mimeType: 'text/plain;charset=utf-8',
    content: [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      'cd "$(dirname "$0")"',
      'if [ -f "../package.json" ]; then cd ..; fi',
      '',
      'echo "============================================================================"',
      `echo "  Google Flow Feature-Film Studio v${version} — Linux Quick Launcher"`,
      'echo "============================================================================"',
      '',
      'if [ ! -f "dist/index.html" ]; then',
      '  if ! command -v npm >/dev/null 2>&1; then',
      `    echo "For zero-install portable mode, download Google-Flow-Film-Studio-${version}-Linux-x64.AppImage from GitHub Releases."`,
      '    exit 1',
      '  fi',
      '  if [ ! -d "node_modules" ]; then',
      '    npm install',
      '  fi',
      '  npm run build',
      'fi',
      '',
      'if command -v npx >/dev/null 2>&1; then',
      '  if command -v xdg-open >/dev/null 2>&1; then',
      '    (sleep 1 && xdg-open "http://127.0.0.1:4173" >/dev/null 2>&1 || true) &',
      '  fi',
      '  npx vite preview --port 4173 --host 127.0.0.1',
      'elif command -v xdg-open >/dev/null 2>&1; then',
      '  xdg-open "dist/index.html"',
      'fi',
      '',
    ].join('\n'),
  };
}

/**
 * Checks for Studio updates (`craft-update` contract):
 * 1. When a GitHub repository slug (`owner/repo`) is provided, queries GitHub's latest release API
 *    (`https://api.github.com/repos/<owner>/<repo>/releases/latest`) and compares semver honestly.
 * 2. Otherwise (or as fallback), reads the bundled `/release-manifest.json` so offline workstations
 *    always get accurate platform filenames without fabricated network statuses.
 */
export async function checkForStudioUpdates(options?: {
  currentVersion?: string;
  githubRepoSlug?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<CraftUpdateCheckResult> {
  const currentVersion = options?.currentVersion ?? STUDIO_CURRENT_VERSION;
  const repoSlug = normalizeGitHubRepoSlug(options?.githubRepoSlug);
  const fetcher = options?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  const checkedAtIso = new Date().toISOString();

  // First load local manifest if available
  let manifest: CraftReleaseManifest = FALLBACK_RELEASE_MANIFEST;
  if (fetcher && typeof window !== 'undefined') {
    try {
      const localResp = await fetcher('./release-manifest.json', { cache: 'no-store' });
      if (localResp.ok) {
        const parsed = (await localResp.json()) as Partial<CraftReleaseManifest>;
        if (parsed && parsed.schema === 'craft-update-manifest-v1' && parsed.platforms) {
          manifest = parsed as CraftReleaseManifest;
        }
      }
    } catch {
      // Keep fallback manifest in restricted/file:// contexts
    }
  }

  if (repoSlug && fetcher) {
    const releasePageUrl = `https://github.com/${repoSlug}/releases`;
    try {
      const apiResp = await fetcher(
        `https://api.github.com/repos/${repoSlug}/releases/latest`,
        {
          headers: { Accept: 'application/vnd.github+json' },
        },
      );
      if (apiResp.ok) {
        const ghData = (await apiResp.json()) as {
          tag_name?: string;
          name?: string;
          body?: string;
          html_url?: string;
        };
        const remoteTag = (ghData.tag_name ?? '').trim() || manifest.tag;
        const remoteVersion = remoteTag.replace(/^v/i, '') || manifest.version;
        const cmp = compareSemver(currentVersion, remoteVersion);

        const remoteManifest: CraftReleaseManifest = {
          ...manifest,
          version: remoteVersion,
          tag: remoteTag,
          notes:
            typeof ghData.body === 'string' && ghData.body.trim()
              ? ghData.body.trim().slice(0, 360)
              : manifest.notes,
          platforms: {
            macos: {
              ...manifest.platforms.macos,
              primaryAsset: `Google-Flow-Film-Studio-${remoteVersion}-macOS.dmg`,
              secondaryAsset: `Google-Flow-Film-Studio-${remoteVersion}-macOS-App.zip`,
            },
            windows: {
              ...manifest.platforms.windows,
              primaryAsset: `Google-Flow-Film-Studio-${remoteVersion}-Windows-Portable.exe`,
            },
            linux: {
              ...manifest.platforms.linux,
              primaryAsset: `Google-Flow-Film-Studio-${remoteVersion}-Linux-x64.AppImage`,
            },
          },
        };

        const validatedHtmlUrl = (() => {
          if (typeof ghData.html_url !== 'string') return releasePageUrl;
          try {
            const parsed = new URL(ghData.html_url);
            if (parsed.protocol === 'https:' && parsed.hostname === 'github.com') {
              return parsed.toString();
            }
          } catch {
            // Ignore malformed URLs
          }
          return releasePageUrl;
        })();

        return {
          status: cmp < 0 ? 'update_available' : 'up_to_date',
          currentVersion,
          latestVersion: remoteVersion,
          latestTag: remoteTag,
          checkedAtIso,
          sourceLabel: `GitHub Releases (${repoSlug})`,
          releasePageUrl: validatedHtmlUrl,
          notes: remoteManifest.notes,
          platforms: buildPlatformReleaseDescriptors(remoteManifest, repoSlug),
        };
      }

      return {
        status: 'remote_unreachable',
        currentVersion,
        latestVersion: manifest.version,
        latestTag: manifest.tag,
        checkedAtIso,
        sourceLabel: `GitHub Releases (${repoSlug} — no published release tag yet or rate-limited)`,
        releasePageUrl,
        notes: manifest.notes,
        platforms: buildPlatformReleaseDescriptors(manifest, repoSlug),
      };
    } catch {
      return {
        status: 'remote_unreachable',
        currentVersion,
        latestVersion: manifest.version,
        latestTag: manifest.tag,
        checkedAtIso,
        sourceLabel: `Offline / GitHub API unreachable (${repoSlug})`,
        releasePageUrl,
        notes: manifest.notes,
        platforms: buildPlatformReleaseDescriptors(manifest, repoSlug),
      };
    }
  }

  const localCmp = compareSemver(currentVersion, manifest.version);
  return {
    status: localCmp < 0 ? 'update_available' : 'local_manifest_verified',
    currentVersion,
    latestVersion: manifest.version,
    latestTag: manifest.tag,
    checkedAtIso,
    sourceLabel: `Local Release Manifest (v${manifest.version})`,
    releasePageUrl: null,
    notes: manifest.notes,
    platforms: buildPlatformReleaseDescriptors(manifest, null),
  };
}
