// SPDX-License-Identifier: Apache-2.0
import rawManifest from '../../public/reference_manifest.json';

export interface RoomManifestEntry {
  filePath: string;
  description: string;
  handle?: string;
  sourcePdf?: string | null;
  pdfPage?: number;
}

export interface CharacterManifestEntry {
  filePath: string;
  characterKey: string;
  visualDescriptor: string;
  sourcePdf: string | null;
  handle?: string;
  pdfPage?: number;
}

export interface PropManifestEntry {
  filePath: string;
  description: string;
  handle?: string;
  sourcePdf?: string | null;
  pdfPage?: number;
}

export interface KeyframeManifestEntry {
  filePath: string;
  cutId: string;
}

export interface ReferenceManifest {
  version: string;
  engineeringProtocol?: {
    strict4k15s24fpsOnly: boolean;
    currentSceneNumber: number;
    lockedScenes: number[];
  };
  keyframePathTemplate: string;
  clipPathTemplate: string;
  rooms: Record<string, RoomManifestEntry>;
  characters: Record<string, CharacterManifestEntry>;
  props: Record<string, PropManifestEntry>;
  keyframes: Record<string, KeyframeManifestEntry>;
}

export const REFERENCE_MANIFEST: ReferenceManifest = rawManifest as ReferenceManifest;

export interface ResolvedCutReferences {
  sceneDir: string;
  scFolder: string;
  roomFilePath: string;
  characterFilePaths: string[];
  propFilePaths: string[];
  characterEntries: { refId: string; filePath: string; visualDescriptor: string }[];
  propEntries: { refId: string; filePath: string }[];
  stage1ReferencePaths: string[];
  frame0KeyframePath: string;
  keyframeFilePath: string;
  outputClipPath: string;
  renderedClipFilePath: string;
}

function slugifyRef(id: string): string {
  return id
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function resolveRoomReferencePath(canonicalRoomRef: string): string {
  const entry = REFERENCE_MANIFEST.rooms[canonicalRoomRef];
  if (entry) {
    return entry.filePath;
  }
  return `public/references/rooms/${slugifyRef(canonicalRoomRef || 'default-room')}.png`;
}

export function resolveCharacterReferenceEntry(refId: string): {
  refId: string;
  filePath: string;
  visualDescriptor: string;
} {
  const entry = REFERENCE_MANIFEST.characters[refId];
  if (entry) {
    return {
      refId,
      filePath: entry.filePath,
      visualDescriptor: entry.visualDescriptor,
    };
  }
  return {
    refId,
    filePath: `public/references/characters/${slugifyRef(refId)}.png`,
    visualDescriptor: '',
  };
}

export function resolvePropReferencePath(propRef: string): string {
  const entry = REFERENCE_MANIFEST.props[propRef];
  if (entry) {
    return entry.filePath;
  }
  return `public/references/props/${slugifyRef(propRef)}.png`;
}

export interface CutReferenceLookupInput {
  cutId: string;
  canonicalRoomRef: string;
  characterLookRefs: string[];
  canonicalPropRefs: string[];
  singleKeyframeRef?: string;
}

export function resolveCutReferenceFiles(
  cutOrParams: CutReferenceLookupInput & {
    sceneNumber?: number;
    driveRoot?: string;
    codec?: 'prores_lt' | 'prores' | 'h264';
  },
  maybeSceneNumber?: number,
  options?: { driveRoot?: string; codec?: 'prores_lt' | 'prores' | 'h264' },
): ResolvedCutReferences {
  const sceneNumber = maybeSceneNumber ?? cutOrParams.sceneNumber ?? 1;
  const pad3 = String(sceneNumber).padStart(3, '0');
  const sceneDir = `scene_${pad3}`;
  const scFolder = `SC_${pad3}`;
  const rawDriveRoot = (options?.driveRoot ?? cutOrParams.driveRoot ?? 'production_drive').trim().replace(/\/+$/, '');
  const driveRoot = rawDriveRoot || 'production_drive';
  const codec = options?.codec ?? cutOrParams.codec ?? 'prores_lt';
  const clipExt = codec === 'h264' ? '.mp4' : '.mov';

  const applyTemplate = (tpl: string): string => {
    let out = tpl
      .replace(/\{driveRoot\}/g, driveRoot)
      .replace(/\{scFolder\}/g, scFolder)
      .replace(/\{sceneDir\}/g, sceneDir)
      .replace(/\{cutId\}/g, cutOrParams.cutId);
    if (driveRoot !== 'production_drive' && out.startsWith('production_drive/')) {
      out = `${driveRoot}/${out.slice('production_drive/'.length)}`;
    }
    return out;
  };

  const roomFilePath = resolveRoomReferencePath(cutOrParams.canonicalRoomRef);
  const characterEntries = (cutOrParams.characterLookRefs ?? [])
    .filter((r) => Boolean(r?.trim()))
    .map((r) => resolveCharacterReferenceEntry(r.trim()));
  const propEntries = (cutOrParams.canonicalPropRefs ?? [])
    .filter((r) => Boolean(r?.trim()))
    .map((r) => ({
      refId: r.trim(),
      filePath: resolvePropReferencePath(r.trim()),
    }));

  const characterFilePaths = characterEntries.map((c) => c.filePath);
  const propFilePaths = propEntries.map((p) => p.filePath);

  const explicitKeyframe =
    cutOrParams.singleKeyframeRef && REFERENCE_MANIFEST.keyframes[cutOrParams.singleKeyframeRef]
      ? applyTemplate(REFERENCE_MANIFEST.keyframes[cutOrParams.singleKeyframeRef].filePath)
      : null;

  const frame0KeyframePath =
    explicitKeyframe ?? applyTemplate(REFERENCE_MANIFEST.keyframePathTemplate);

  const rawClipPath = applyTemplate(REFERENCE_MANIFEST.clipPathTemplate);
  const outputClipPath = rawClipPath.replace(/\.(mov|mp4)$/i, clipExt);

  const stage1ReferencePaths = Array.from(
    new Set([
      roomFilePath,
      ...characterFilePaths,
      ...propFilePaths,
    ]),
  );

  return {
    sceneDir,
    scFolder,
    roomFilePath,
    characterFilePaths,
    propFilePaths,
    characterEntries,
    propEntries,
    stage1ReferencePaths,
    frame0KeyframePath,
    keyframeFilePath: frame0KeyframePath,
    outputClipPath,
    renderedClipFilePath: outputClipPath,
  };
}
