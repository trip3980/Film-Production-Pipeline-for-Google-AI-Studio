// SPDX-License-Identifier: Apache-2.0
/**
 * Lazy-Loaded Interactive Three.js Storyboard & `#FAF5E8` Blueprint Stage Workspace (`React.lazy`).
 *
 * Standardized on Blender 4.x `SPACE_VIEW3D` (`https://github.com/blender/blender`) + official Three.js addons
 * (`OrbitControls`, `TransformControls`, `ViewHelper`, `Box3Helper`, `GridHelper`) and `storytold/artcraft` +
 * `storytold/craft-libs` Studio UI Discipline:
 * - Isolated `<div ref={canvasMountRef} />` WebGL container (`useEffect(..., [])` mounted once, `ResizeObserver`
 *   Passepartout sync, `cancelAnimationFrame` + `clearTimeout` + `renderer.dispose()` on unmount, `webglcontextlost` recovery).
 * - Zero CSS `backdrop-filter` / `backdrop-blur` over WebGL, zero decorative pulsing dots, solid `#0b0c0e` / `#121417` / `#171a1f`
 *   surfaces, `1px border-white/15`, `rounded-[3px]`, `tabular-nums`, and strictly ONE `#2d81ff` primary CTA in the top bar.
 * - True `16:9` Blender Camera Passepartout gate (`computeCameraPassepartoutGate`) with dimmed overscan matte so framing never
 *   stretches regardless of sidebar width, paired with `Camera View (0)` / `Lock Camera to View` and clickable `ViewHelper` X/Y/Z gizmo.
 * - Unified `256px` Outliner + `N`-Panel Properties Drawer (`Scene` Outliner + numeric `X/Y/Z/Yaw°` Transform + 2-column 10-Pose Grid
 *   + Camera Lens properties; `+ Add` `Shift+A` Asset Browser) and slim vertical `T`-Toolbar (`Select V`, `Move G`, `Rotate R`, `Mark M`).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import * as THREE from 'three';
import type { ProjectPack } from '../types/projectPack';
import type {
  AnimeEnvironmentClusterRecord,
  BlueprintViewAngleId,
  LockedShotStageRecord,
  StageActorDisplayMode,
  StageBucketKind,
  StageDirectorArrowStroke,
  StageLocationLayoutSpec,
  StageViewCameraMode,
  TwoShotNaturalTransitionBridge,
} from '../lib/stagecraft/stageTypes';
import {
  STAGE_POSE_PRESETS,
  buildEnvironmentLineageGraph,
  computeBlueprintViewCameraSpec,
  computeCubicHermiteScrub,
  createStageUndoHistoryRing,
  enforceSingletonSnoopyPropList,
  formatStageSmpteTimecode,
  normalizeStagePoseId,
  resolveSupportSurfaceElevation,
  searchStageShelfCatalog,
  seedDefaultLockedShotStageRecord,
  seedStageLocationForScene,
  serializeArtCraftStage3dJson,
  type StageShelfCatalogItem,
} from '../lib/stagecraft/stageCatalogAndSearch';
import {
  BLENDER_VIEWPORT_TOOLS,
  DIRECTOR_SHOT_PRESETS,
  computeCameraPassepartoutGate,
  computeDirectorShotPreset,
  computeYawFacingPointDeg,
  resolveBlenderViewportShortcut,
  resolveRoomLinkedSetPlate,
  type AlignedViewportAxisId,
  type BlenderViewportToolId,
  type CameraPassepartoutGateSpec,
  type DirectorShotPresetId,
  type StageSidebarTabId,
} from '../lib/stagecraft/stageViewportStandard';
import {
  buildSceneFrameBakeZipPacket,
  lookupCanonicalBibleTransitionBridge,
  validateTwoShotNaturalTransitionBridge,
} from '../lib/stagecraft/craftStageProductionEngine';
import {
  buildCanonicalArtCraftSceneRelPath,
  buildCanonicalPlateRelPath,
  buildCanonicalStageRefRelPath,
} from '../lib/craftNaming';
import { copyTextSafe, downloadBinaryBytes } from '../utils/exportSafe';
import {
  applyStudioRoomEnvironment,
  createStageCinemaControlsRig,
  detectSoftwareWebGl,
  mountApprovedEnvironmentLayers,
  primeFocalMmToVerticalFovDeg,
  type MountedAtmosphereHandle,
  type StageCinemaControlsRig,
} from '../lib/stagecraft/stageControlsAndAtmosphere';
import {
  buildProceduralUrbanCorridorWorld,
  type BuiltUrbanCorridorResult,
} from '../lib/stagecraft/proceduralUrbanAndRoadWorlds';
import {
  applyPoseToActorRigGroup,
  billboardStageStandeesToCamera,
  buildMultiRoomStageSceneGraph,
  canvasToPngBytes,
  captureStageShotPngBlob,
  captureStageShotPngCanvases,
  compileLiveScreenSpaceBlockingLine,
  createLayer1DirectorStageHelpers,
  exportStageSceneToGlbBlob,
  renderFiveViewLocationBlueprintCanvas,
  updateGravityTissueDropMesh,
  updateSmartWallCutaway,
  type BuiltMultiRoomStageHandle,
  type Layer1DirectorStageHelpers,
} from '../lib/stagecraft/stageEngineAndExporter';

const PRIME_FOCAL_LENGTHS: ReadonlyArray<24 | 28 | 35 | 50 | 65 | 85> = [
  24, 28, 35, 50, 65, 85,
];

const BLUEPRINT_VIEW_BUTTONS: ReadonlyArray<{
  id: BlueprintViewAngleId;
  label: string;
}> = [
  { id: 'top', label: '1. Top-Down Plan' },
  { id: 'north', label: '2. North 0°' },
  { id: 'east', label: '3. East 90°' },
  { id: 'south', label: '4. South 180°' },
  { id: 'west', label: '5. West 270°' },
];

interface StageUndoSnapshot {
  shotId: string;
  shotRecord: LockedShotStageRecord;
  locationSpec: StageLocationLayoutSpec;
}

interface SelectedStageEntitySummary {
  stageKind: 'actor' | 'prop';
  id: string;
  label: string;
  isHumanActor: boolean;
  isFixedProp: boolean;
  pose: string;
  x: number;
  y: number;
  z: number;
  yawDeg: number;
}

export interface SceneStoryboardStageWorkspaceProps {
  project: ProjectPack;
  activeSceneNumber: number;
  initialShotNumber?: number;
  sceneShotCount: number;
  shotCharacterNamesByShotNumber?: Record<number, string[]>;
  onClose: () => void;
  onSaveStageState: (patch: {
    locationKey: string;
    locationSpec: StageLocationLayoutSpec;
    lockedShotsByShotId: Record<string, LockedShotStageRecord>;
    transitionBridgesByShotId?: Record<string, TwoShotNaturalTransitionBridge>;
    artCraftStage3dRelPath?: string;
    artCraftStage3dJson?: string;
    blueprintPngDataUrl?: string;
    blueprintCanonicalRelPath?: string;
  }) => void;
  onOpenStageMasteringDrawer?: () => void;
}

export const SceneStoryboardStageWorkspace: React.FC<SceneStoryboardStageWorkspaceProps> = ({
  project,
  activeSceneNumber,
  initialShotNumber = 1,
  sceneShotCount,
  shotCharacterNamesByShotNumber,
  onClose,
  onSaveStageState,
  onOpenStageMasteringDrawer,
}) => {
  const activeSceneSpec = useMemo(
    () =>
      project.scenes.find((s) => s.sceneNumber === activeSceneNumber) ??
      project.scenes[0],
    [project.scenes, activeSceneNumber],
  );

  const initialLocation = useMemo<StageLocationLayoutSpec>(() => {
    const locKey = activeSceneSpec?.locationKey;
    if (locKey && project.stageLocationsByKey?.[locKey]) {
      return project.stageLocationsByKey[locKey]!;
    }
    const seeded = seedStageLocationForScene({
      sceneNumber: activeSceneNumber,
      locationKey: locKey,
      sceneHeading:
        activeSceneSpec?.slugline ||
        activeSceneSpec?.title ||
        `SCENE ${activeSceneNumber}`,
    });
    return project.stageLocationsByKey?.[seeded.locationKey] ?? seeded;
  }, [activeSceneNumber, activeSceneSpec, project.stageLocationsByKey]);

  const [locationSpec, setLocationSpec] = useState<StageLocationLayoutSpec>(initialLocation);
  const [selectedShotNumber, setSelectedShotNumber] = useState<number>(
    Math.max(1, Math.min(Math.max(1, sceneShotCount), initialShotNumber)),
  );

  const totalCuts = Math.max(1, sceneShotCount);
  const scCode = `SC${String(activeSceneNumber).padStart(3, '0')}`;
  const activeShotId = `${scCode}_SH${String(selectedShotNumber).padStart(2, '0')}`;

  const buildFreshSeededShot = useCallback(
    (shotNum: number, loc: StageLocationLayoutSpec): LockedShotStageRecord =>
      seedDefaultLockedShotStageRecord({
        sceneNumber: activeSceneNumber,
        shotNumber: shotNum,
        location: loc,
        characterNames: shotCharacterNamesByShotNumber?.[shotNum] ?? ['Freddie Flores'],
        isGoldStandardProject: project.isBuiltInGoldStandard,
      }),
    [
      activeSceneNumber,
      shotCharacterNamesByShotNumber,
      project.isBuiltInGoldStandard,
    ],
  );

  const [sceneShotsById, setSceneShotsById] = useState<Record<string, LockedShotStageRecord>>(
    () => {
      const map: Record<string, LockedShotStageRecord> = {};
      for (let sh = 1; sh <= totalCuts; sh += 1) {
        const shId = `${scCode}_SH${String(sh).padStart(2, '0')}`;
        const existing = project.lockedStageShotsByShotId?.[shId];
        map[shId] = existing ?? buildFreshSeededShot(sh, initialLocation);
      }
      return map;
    },
  );

  const activeShotRecord = useMemo<LockedShotStageRecord>(() => {
    return sceneShotsById[activeShotId] ?? buildFreshSeededShot(selectedShotNumber, locationSpec);
  }, [sceneShotsById, activeShotId, buildFreshSeededShot, selectedShotNumber, locationSpec]);

  // Lookup any user-linked character/pet reference plate thumbnails from `project.linkedPlatesById`
  const userLinkedStandeeByHandle = useMemo<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const plate of Object.values(project.linkedPlatesById ?? {})) {
      if (
        (plate.assetType === 'character' || plate.assetType === 'pet') &&
        plate.matchedHandle &&
        plate.thumbnailDataUrl
      ) {
        out[plate.matchedHandle.toLowerCase()] = plate.thumbnailDataUrl;
      }
    }
    return out;
  }, [project.linkedPlatesById]);

  const [peopleVisible, setPeopleVisible] = useState<boolean>(true);
  const [actorDisplayMode, setActorDisplayMode] = useState<StageActorDisplayMode>('rig');
  const [viewCameraMode, setViewCameraMode] = useState<StageViewCameraMode>('lens');
  const [lockCameraToView, setLockCameraToView] = useState<boolean>(true);
  const [activeTool, setActiveTool] = useState<BlenderViewportToolId>('translate');
  const [snapEnabled, setSnapEnabled] = useState<boolean>(false);
  const [setFurnitureLocked, setSetFurnitureLocked] = useState<boolean>(true);
  const [plateOverlayMode, setPlateOverlayMode] = useState<'off' | '35' | '65'>('off');
  const [snapshotBusy, setSnapshotBusy] = useState<boolean>(false);
  const [overlaysVisible, setOverlaysVisible] = useState<boolean>(true);
  const [viewMenuOpen, setViewMenuOpen] = useState<boolean>(false);
  const [liveArrowPoints, setLiveArrowPoints] = useState<Array<[number, number]> | null>(null);
  const viewMenuRef = useRef<HTMLDivElement | null>(null);
  const [cutawayEnabled, setCutawayEnabled] = useState<boolean>(
    activeShotRecord.camera.cutawayEnabled,
  );
  const [markScrubT, setMarkScrubT] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [shelfOpen, setShelfOpen] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<StageSidebarTabId>('scene');
  const [showFurnitureInOutliner, setShowFurnitureInOutliner] = useState<boolean>(false);
  const [activeBucket, setActiveBucket] = useState<StageBucketKind>('characters');
  const [shelfQuery, setShelfQuery] = useState<string>('');
  const [selectedEntity, setSelectedEntity] = useState<SelectedStageEntitySummary | null>(null);
  const [passepartoutGate, setPassepartoutGate] = useState<CameraPassepartoutGateSpec>(() =>
    computeCameraPassepartoutGate({
      viewportWidth: 1184,
      viewportHeight: 760,
      trueGateVfovDeg: primeFocalMmToVerticalFovDeg(35),
      marginPx: 14,
    }),
  );

  // Blueprint inspector state (`People: OFF`)
  const [blueprintZoneTarget, setBlueprintZoneTarget] = useState<string>('all');
  const [activeBlueprintAngle, setActiveBlueprintAngle] = useState<BlueprintViewAngleId>('top');
  const [blueprintPreviewModal, setBlueprintPreviewModal] = useState<{
    dataUrl: string;
    canonicalRelPath: string;
    tracePrompt: string;
    zoneLabel: string;
  } | null>(null);

  const [statusMessage, setStatusMessage] = useState<string>(
    `${activeShotId} · ${initialLocation.locationName}`,
  );
  const [copiedShotName, setCopiedShotName] = useState<boolean>(false);
  const copyShotNameTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (copyShotNameTimerRef.current !== null) {
        window.clearTimeout(copyShotNameTimerRef.current);
      }
    };
  }, []);
  const handleCopyActiveShotName = useCallback(async () => {
    const ok = await copyTextSafe(activeShotId);
    if (copyShotNameTimerRef.current !== null) {
      window.clearTimeout(copyShotNameTimerRef.current);
    }
    if (ok) {
      setCopiedShotName(true);
      setStatusMessage(`Copied clip name ${activeShotId}`);
      copyShotNameTimerRef.current = window.setTimeout(() => {
        copyShotNameTimerRef.current = null;
        setCopiedShotName(false);
      }, 1500);
    }
  }, [activeShotId]);
  const [webglLost, setWebglLost] = useState<boolean>(false);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [glbBusy, setGlbBusy] = useState<boolean>(false);
  const [liveBlockingLine, setLiveBlockingLine] = useState<string>(
    activeShotRecord.plainStagingOverrideLine,
  );

  const effectiveFocalMm =
    !activeShotRecord.camera.noCutInClampEnabled &&
    activeShotRecord.camera.legacyMacroFocalMm
      ? activeShotRecord.camera.legacyMacroFocalMm
      : activeShotRecord.camera.focalMm;
  const effectiveFocalMmRef = useRef<number>(effectiveFocalMm);
  effectiveFocalMmRef.current = effectiveFocalMm;

  // 64-step stage Undo/Redo ring (`craft-history` discipline)
  const historyRingRef = useRef(createStageUndoHistoryRing<StageUndoSnapshot>(64));
  const [historyCounts, setHistoryCounts] = useState<{ undoCount: number; redoCount: number }>({
    undoCount: 0,
    redoCount: 0,
  });

  const recordUndoSnapshot = useCallback(() => {
    historyRingRef.current.push({
      shotId: activeShotId,
      shotRecord: activeShotRecord,
      locationSpec,
    });
    setHistoryCounts(historyRingRef.current.size());
  }, [activeShotId, activeShotRecord, locationSpec]);

  const handleStageUndo = useCallback(() => {
    const snap = historyRingRef.current.undo({
      shotId: activeShotId,
      shotRecord: activeShotRecord,
      locationSpec,
    });
    setHistoryCounts(historyRingRef.current.size());
    if (!snap) return;
    setLocationSpec(snap.locationSpec);
    setSceneShotsById((prev) => ({ ...prev, [snap.shotId]: snap.shotRecord }));
    const shMatch = snap.shotId.match(/_SH(\d+)$/);
    if (shMatch) {
      setSelectedShotNumber(Number(shMatch[1]));
    }
    setStatusMessage(`Undid stage change on ${snap.shotId}`);
  }, [activeShotId, activeShotRecord, locationSpec]);

  const handleStageRedo = useCallback(() => {
    const snap = historyRingRef.current.redo({
      shotId: activeShotId,
      shotRecord: activeShotRecord,
      locationSpec,
    });
    setHistoryCounts(historyRingRef.current.size());
    if (!snap) return;
    setLocationSpec(snap.locationSpec);
    setSceneShotsById((prev) => ({ ...prev, [snap.shotId]: snap.shotRecord }));
    const shMatch = snap.shotId.match(/_SH(\d+)$/);
    if (shMatch) {
      setSelectedShotNumber(Number(shMatch[1]));
    }
    setStatusMessage(`Redid stage change on ${snap.shotId}`);
  }, [activeShotId, activeShotRecord, locationSpec]);

  // Pause playback & reset scrub to Mark A (Frame 0) when switching cuts
  useEffect(() => {
    setIsPlaying(false);
    setMarkScrubT(0);
    setSelectedEntity(null);
    selectedThreeObjRef.current = null;
    engineRef.current?.controlsRig.transform.detach();
  }, [activeShotId]);

  const activeCluster = useMemo<AnimeEnvironmentClusterRecord | null>(() => {
    const clusters = Object.values(project.environmentClustersById ?? {});
    return (
      clusters.find((c) => c.sceneNumbers.includes(activeSceneNumber)) ??
      clusters[0] ??
      null
    );
  }, [project.environmentClustersById, activeSceneNumber]);

  const lineageNode = useMemo(() => {
    const allLocs: Record<string, StageLocationLayoutSpec> = {
      ...(project.stageLocationsByKey ?? {}),
      [locationSpec.locationKey]: locationSpec,
    };
    const graph = buildEnvironmentLineageGraph(allLocs);
    return graph[locationSpec.locationKey] ?? null;
  }, [project.stageLocationsByKey, locationSpec]);

  const shelfResults = useMemo(
    () =>
      searchStageShelfCatalog({
        query: shelfQuery,
        bucket: activeBucket,
      }),
    [shelfQuery, activeBucket],
  );

  const combinedStageProps = useMemo(
    () =>
      enforceSingletonSnoopyPropList(
        [
          ...locationSpec.fixedProps.filter(
            (fp) => !activeShotRecord.stageProps.some((sp) => sp.propId === fp.propId),
          ),
          ...activeShotRecord.stageProps,
        ],
        locationSpec.maxSnoopyPlushCount ?? 1,
      ),
    [locationSpec.fixedProps, locationSpec.maxSnoopyPlushCount, activeShotRecord.stageProps],
  );

  const stageStructureKey = useMemo(() => {
    const actorSig = activeShotRecord.actors
      .map((a) => `${a.actorId}:${a.catalogItemId}:${a.kind}:${a.tintHex}:${a.heightM}`)
      .join('|');
    const propSig = combinedStageProps
      .map((p) => `${p.propId}:${p.catalogItemId}:${p.colorHex}:${p.widthM}x${p.heightM}x${p.depthM}`)
      .join('|');
    return `${locationSpec.locationKey}::${locationSpec.worldArchetype}::${peopleVisible}::${actorDisplayMode}::${actorSig}::${propSig}`;
  }, [
    locationSpec.locationKey,
    locationSpec.worldArchetype,
    peopleVisible,
    actorDisplayMode,
    activeShotRecord.actors,
    combinedStageProps,
  ]);

  const nextThresholdCandidate = useMemo(() => {
    const canonical = project.isBuiltInGoldStandard
      ? lookupCanonicalBibleTransitionBridge(activeShotId)
      : null;
    if (canonical) {
      return canonical;
    }
    const nextShotNum = selectedShotNumber + 1;
    if (nextShotNum <= totalCuts) {
      const nextId = `${scCode}_SH${String(nextShotNum).padStart(2, '0')}`;
      const nextShot = sceneShotsById[nextId];
      if (nextShot && nextShot.activeZoneKey !== activeShotRecord.activeZoneKey) {
        const zoneObj = locationSpec.zones.find(
          (z) => z.zoneKey === activeShotRecord.activeZoneKey,
        );
        const portal =
          zoneObj?.portals.find((p) => p.connectsToZoneKey === nextShot.activeZoneKey) ??
          zoneObj?.portals[0];
        return {
          bridgeId: `CUSTOM_${activeShotId}_${nextId}`,
          scope: 'intra_scene' as const,
          departureShotId: activeShotId,
          departureSceneNumber: activeSceneNumber,
          departureShotNumber: selectedShotNumber,
          departureLocationZoneKey: activeShotRecord.activeZoneKey,
          departureStageRefRelPath: buildCanonicalStageRefRelPath(
            activeSceneNumber,
            selectedShotNumber,
            'start',
          ),
          departureActionBeat: activeShotRecord.plainStagingOverrideLine,
          arrivalShotId: nextId,
          arrivalSceneNumber: activeSceneNumber,
          arrivalShotNumber: nextShotNum,
          arrivalLocationZoneKey: nextShot.activeZoneKey,
          arrivalStageRefRelPath: buildCanonicalStageRefRelPath(
            activeSceneNumber,
            nextShotNum,
            'start',
          ),
          arrivalActionBeat: nextShot.plainStagingOverrideLine,
          naturalThresholdPortalLabel:
            portal?.label ??
            `${activeShotRecord.activeZoneKey} doorway into ${nextShot.activeZoneKey}`,
        } satisfies TwoShotNaturalTransitionBridge;
      }
    }
    return null;
  }, [
    project.isBuiltInGoldStandard,
    activeShotId,
    selectedShotNumber,
    totalCuts,
    scCode,
    activeSceneNumber,
    sceneShotsById,
    activeShotRecord,
    locationSpec.zones,
  ]);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const arrowSvgRef = useRef<SVGSVGElement | null>(null);
  const drawingStrokeRef = useRef<Array<[number, number]> | null>(null);
  const selectedThreeObjRef = useRef<THREE.Object3D | null>(null);
  const lastLiveDragStateMsRef = useRef<number>(0);
  const markScrubTRef = useRef<number>(markScrubT);
  markScrubTRef.current = markScrubT;
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;

  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controlsRig: StageCinemaControlsRig;
    layer1Helpers: Layer1DirectorStageHelpers;
    atmosphere: MountedAtmosphereHandle | null;
    urbanWorld: BuiltUrbanCorridorResult | null;
    stageGraph: BuiltMultiRoomStageHandle | null;
    envTex: THREE.Texture | null;
    isSoftwareGl: boolean;
    maxAnisotropy: number;
    requestRender: () => void;
    syncCanvasSize: () => void;
  } | null>(null);

  const summarizeObjectSelection = useCallback(
    (obj: THREE.Object3D | null): SelectedStageEntitySummary | null => {
      if (!obj || !obj.userData?.stageKind) return null;
      const ud = obj.userData;
      const yawDeg = Number(((obj.rotation.y * 180) / Math.PI).toFixed(1));
      if (ud.stageKind === 'actor') {
        return {
          stageKind: 'actor',
          id: String(ud.actorId),
          label: String(ud.displayName || obj.name),
          isHumanActor: ud.actorKind !== 'pet',
          isFixedProp: false,
          pose: normalizeStagePoseId(String(ud.pose || 'stand')),
          x: Number(obj.position.x.toFixed(2)),
          y: Number(obj.position.y.toFixed(2)),
          z: Number(obj.position.z.toFixed(2)),
          yawDeg,
        };
      }
      const propId = String(ud.propId);
      const isFixed = locationSpec.fixedProps.some((fp) => fp.propId === propId);
      return {
        stageKind: 'prop',
        id: propId,
        label: String(ud.label || obj.name),
        isHumanActor: false,
        isFixedProp: isFixed,
        pose: 'stand',
        x: Number(obj.position.x.toFixed(2)),
        y: Number(obj.position.y.toFixed(2)),
        z: Number(obj.position.z.toFixed(2)),
        yawDeg,
      };
    },
    [locationSpec.fixedProps],
  );

  const handleActorOrPropMoved = useCallback(
    (obj: THREE.Object3D) => {
      const ud = obj.userData ?? {};
      const yawDeg = Number(((obj.rotation.y * 180) / Math.PI).toFixed(1));
      const nx = Number(obj.position.x.toFixed(2));
      const ny = Number(obj.position.y.toFixed(2));
      const nz = Number(obj.position.z.toFixed(2));
      const editMarkB = markScrubTRef.current >= 0.5;

      if (ud.stageKind === 'actor' && typeof ud.actorId === 'string') {
        setSceneShotsById((prev) => {
          const cur = prev[activeShotId];
          if (!cur) return prev;
          const updatedActors = cur.actors.map((a) => {
            if (a.actorId !== ud.actorId) return a;
            if (editMarkB) {
              return {
                ...a,
                markB: { ...a.markB, x: nx, y: ny, z: nz, yawDeg },
              };
            }
            const stationary =
              Math.hypot(a.markB.x - a.markA.x, a.markB.z - a.markA.z) < 0.04;
            return {
              ...a,
              markA: { ...a.markA, x: nx, y: ny, z: nz, yawDeg },
              markB: stationary ? { ...a.markB, x: nx, y: ny, z: nz, yawDeg } : a.markB,
            };
          });
          return { ...prev, [activeShotId]: { ...cur, actors: updatedActors } };
        });
      } else if (ud.stageKind === 'prop' && typeof ud.propId === 'string') {
        setSceneShotsById((prev) => {
          const cur = prev[activeShotId];
          if (!cur) return prev;
          const existsInShot = cur.stageProps.some((p) => p.propId === ud.propId);
          let updatedProps = cur.stageProps.map((p) => {
            if (p.propId !== ud.propId) return p;
            if (editMarkB) {
              return { ...p, endX: nx, endY: ny, endZ: nz, endYawDeg: yawDeg };
            }
            return { ...p, x: nx, y: ny, z: nz, yawDeg };
          });
          if (!existsInShot) {
            const fixedMatch = locationSpec.fixedProps.find((fp) => fp.propId === ud.propId);
            if (fixedMatch) {
              updatedProps = [
                ...updatedProps,
                editMarkB
                  ? { ...fixedMatch, endX: nx, endY: ny, endZ: nz, endYawDeg: yawDeg }
                  : { ...fixedMatch, x: nx, y: ny, z: nz, yawDeg },
              ];
            }
          }
          return {
            ...prev,
            [activeShotId]: {
              ...cur,
              stageProps: enforceSingletonSnoopyPropList(
                updatedProps,
                locationSpec.maxSnoopyPlushCount ?? 1,
              ),
            },
          };
        });
      }

      setSelectedEntity(summarizeObjectSelection(obj));
    },
    [
      activeShotId,
      locationSpec.fixedProps,
      locationSpec.maxSnoopyPlushCount,
      summarizeObjectSelection,
    ],
  );

  const handleShotCameraCommitted = useCallback(
    (pos: [number, number, number], target: [number, number, number]) => {
      if (!peopleVisible) return;
      const editMarkB = markScrubTRef.current >= 0.5;
      const roundedPos: [number, number, number] = [
        Number(pos[0].toFixed(2)),
        Number(pos[1].toFixed(2)),
        Number(pos[2].toFixed(2)),
      ];
      const roundedTgt: [number, number, number] = [
        Number(target[0].toFixed(2)),
        Number(target[1].toFixed(2)),
        Number(target[2].toFixed(2)),
      ];
      setSceneShotsById((prev) => {
        const cur = prev[activeShotId];
        if (!cur) return prev;
        const cam = cur.camera;
        if (editMarkB) {
          return {
            ...prev,
            [activeShotId]: {
              ...cur,
              camera: { ...cam, markB: { pos: roundedPos, target: roundedTgt } },
            },
          };
        }
        const stationaryCam =
          Math.hypot(
            cam.markB.pos[0] - cam.markA.pos[0],
            cam.markB.pos[1] - cam.markA.pos[1],
            cam.markB.pos[2] - cam.markA.pos[2],
          ) < 0.08;
        return {
          ...prev,
          [activeShotId]: {
            ...cur,
            camera: {
              ...cam,
              noCutInClampEnabled: true,
              markA: { pos: roundedPos, target: roundedTgt },
              markB: stationaryCam ? { pos: roundedPos, target: roundedTgt } : cam.markB,
            },
          },
        };
      });
    },
    [activeShotId, peopleVisible],
  );

  const syncInterpolatedEntitiesInPlace = useCallback(
    (scrubT: number, shot: LockedShotStageRecord, propsList: typeof combinedStageProps) => {
      const eng = engineRef.current;
      if (!eng?.stageGraph) return;
      const eased = computeCubicHermiteScrub(scrubT);

      for (const child of eng.stageGraph.actorsGroup.children) {
        const actorId = child.userData?.actorId as string | undefined;
        const spec = shot.actors.find((a) => a.actorId === actorId);
        if (!spec) continue;
        const ax = spec.markA.x + (spec.markB.x - spec.markA.x) * eased;
        const ay = (spec.markA.y ?? 0) + ((spec.markB.y ?? 0) - (spec.markA.y ?? 0)) * eased;
        const az = spec.markA.z + (spec.markB.z - spec.markA.z) * eased;
        const ayaw = spec.markA.yawDeg + (spec.markB.yawDeg - spec.markA.yawDeg) * eased;
        child.position.set(ax, ay, az);
        child.rotation.y = (ayaw * Math.PI) / 180;
        const targetPose = eased >= 0.55 ? spec.markB.pose : spec.markA.pose;
        if (child.userData.pose !== normalizeStagePoseId(targetPose)) {
          applyPoseToActorRigGroup(child, targetPose);
        }
      }

      for (const child of eng.stageGraph.propsGroup.children) {
        const propId = child.userData?.propId as string | undefined;
        const spec = propsList.find((p) => p.propId === propId);
        if (!spec) continue;
        const px = spec.endX !== undefined ? spec.x + (spec.endX - spec.x) * eased : spec.x;
        const py = spec.endY !== undefined ? spec.y + (spec.endY - spec.y) * eased : spec.y;
        const pz = spec.endZ !== undefined ? spec.z + (spec.endZ - spec.z) * eased : spec.z;
        const pyaw =
          spec.endYawDeg !== undefined
            ? spec.yawDeg + (spec.endYawDeg - spec.yawDeg) * eased
            : spec.yawDeg;
        child.position.set(px, py, pz);
        child.rotation.y = (pyaw * Math.PI) / 180;
      }

      updateGravityTissueDropMesh(
        eng.stageGraph,
        Boolean(shot.hasTissueGravityDrop) && peopleVisible,
        scrubT,
      );
    },
    [peopleVisible],
  );

  const handleFrameSelectedOrZone = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (selectedThreeObjRef.current && selectedThreeObjRef.current.visible) {
      eng.controlsRig.frameObject(selectedThreeObjRef.current);
      setStatusMessage(`Framed ${selectedEntity?.label ?? 'selection'}`);
      return;
    }
    const zone =
      locationSpec.zones.find((z) => z.zoneKey === activeShotRecord.activeZoneKey) ??
      locationSpec.zones[0];
    if (zone) {
      eng.controlsRig.frameZonePoint(
        [zone.centerX, 1.15, zone.centerZ],
        Math.max(4.5, Math.max(zone.widthM, zone.depthM) * 0.85),
      );
      setStatusMessage(`Framed ${zone.zoneLabel}`);
    }
  }, [activeShotRecord.activeZoneKey, locationSpec.zones, selectedEntity?.label]);

  const handleResetSelectedLocation = useCallback(() => {
    const obj = selectedThreeObjRef.current;
    if (!obj) return;
    recordUndoSnapshot();
    const zone =
      locationSpec.zones.find((z) => z.zoneKey === activeShotRecord.activeZoneKey) ??
      locationSpec.zones[0];
    const cx = zone?.centerX ?? 0;
    const cz = zone?.centerZ ?? 0;
    const cy = resolveSupportSurfaceElevation({
      x: cx,
      z: cz,
      surfaces: locationSpec.supportSurfaces,
      entityKind: obj.userData?.stageKind === 'actor' ? 'actor_human' : 'prop_small',
    });
    obj.position.set(cx, cy, cz);
    handleActorOrPropMoved(obj);
    engineRef.current?.requestRender();
    setStatusMessage(`Reset position to ${zone?.zoneLabel ?? 'zone center'}`);
  }, [
    activeShotRecord.activeZoneKey,
    handleActorOrPropMoved,
    locationSpec.supportSurfaces,
    locationSpec.zones,
    recordUndoSnapshot,
  ]);

  const handleResetSelectedRotation = useCallback(() => {
    const obj = selectedThreeObjRef.current;
    if (!obj) return;
    recordUndoSnapshot();
    obj.rotation.y = 0;
    handleActorOrPropMoved(obj);
    engineRef.current?.requestRender();
    setStatusMessage('Reset yaw rotation to 0°');
  }, [handleActorOrPropMoved, recordUndoSnapshot]);

  const handleRemoveSelectedEntity = useCallback(() => {
    if (!selectedEntity || selectedEntity.isFixedProp) return;
    recordUndoSnapshot();
    if (selectedEntity.stageKind === 'actor') {
      setSceneShotsById((prev) => {
        const cur = prev[activeShotId] ?? activeShotRecord;
        return {
          ...prev,
          [activeShotId]: {
            ...cur,
            actors: cur.actors.filter((a) => a.actorId !== selectedEntity.id),
          },
        };
      });
    } else {
      setSceneShotsById((prev) => {
        const cur = prev[activeShotId] ?? activeShotRecord;
        return {
          ...prev,
          [activeShotId]: {
            ...cur,
            stageProps: cur.stageProps.filter((p) => p.propId !== selectedEntity.id),
          },
        };
      });
    }
    engineRef.current?.controlsRig.transform.detach();
    selectedThreeObjRef.current = null;
    setSelectedEntity(null);
    setStatusMessage(`Removed ${selectedEntity.label} from ${activeShotId}`);
  }, [activeShotId, activeShotRecord, recordUndoSnapshot, selectedEntity]);

  const handleCaptureCameraMark = useCallback(
    (which: 'A' | 'B') => {
      const eng = engineRef.current;
      if (!eng) return;
      recordUndoSnapshot();
      const usingDirector = eng.controlsRig.getViewMode() === 'director';
      const srcCam = usingDirector ? eng.controlsRig.directorCamera : eng.controlsRig.shotCamera;
      const srcTgt = usingDirector ? eng.controlsRig.directorTarget : eng.controlsRig.shotTarget;
      const camPos: [number, number, number] = [
        Number(srcCam.position.x.toFixed(2)),
        Number(srcCam.position.y.toFixed(2)),
        Number(srcCam.position.z.toFixed(2)),
      ];
      const tgtPos: [number, number, number] = [
        Number(srcTgt.x.toFixed(2)),
        Number(srcTgt.y.toFixed(2)),
        Number(srcTgt.z.toFixed(2)),
      ];
      if (usingDirector) {
        eng.controlsRig.shotCamera.position.set(camPos[0], camPos[1], camPos[2]);
        eng.controlsRig.shotTarget.set(tgtPos[0], tgtPos[1], tgtPos[2]);
        eng.controlsRig.shotCamera.lookAt(eng.controlsRig.shotTarget);
        setViewCameraMode('lens');
      }
      setSceneShotsById((prev) => {
        const cur = prev[activeShotId] ?? activeShotRecord;
        return {
          ...prev,
          [activeShotId]: {
            ...cur,
            camera:
              which === 'A'
                ? { ...cur.camera, markA: { pos: camPos, target: tgtPos } }
                : { ...cur.camera, markB: { pos: camPos, target: tgtPos } },
          },
        };
      });
      setMarkScrubT(which === 'A' ? 0 : 1);
      setStatusMessage(`Captured live lens into Mark ${which} for ${activeShotId}`);
    },
    [activeShotId, activeShotRecord, recordUndoSnapshot],
  );

  const handleToggleCutaway = useCallback(() => {
    setCutawayEnabled((prev) => {
      const next = !prev;
      setSceneShotsById((shots) => {
        const cur = shots[activeShotId];
        if (!cur) return shots;
        return {
          ...shots,
          [activeShotId]: {
            ...cur,
            camera: { ...cur.camera, cutawayEnabled: next },
          },
        };
      });
      setStatusMessage(`Wall Cutaway ${next ? 'ON' : 'OFF'}`);
      return next;
    });
    engineRef.current?.requestRender();
  }, [activeShotId]);

  useEffect(() => {
    if (!viewMenuOpen) return;
    const onDocPointerDown = (ev: PointerEvent) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(ev.target as Node)) {
        setViewMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDocPointerDown);
    return () => window.removeEventListener('pointerdown', onDocPointerDown);
  }, [viewMenuOpen]);

  const latestCallbacksRef = useRef<{
    cutawayEnabled: boolean;
    overlaysVisible: boolean;
    peopleVisible: boolean;
    blueprintModalOpen: boolean;
    hasSelection: boolean;
    activeShotRecord: LockedShotStageRecord;
    combinedStageProps: typeof combinedStageProps;
    locationSpec: StageLocationLayoutSpec;
    recordUndoSnapshot: () => void;
    onSelectObject: (obj: THREE.Object3D | null) => void;
    onObjectLiveDrag: (obj: THREE.Object3D) => void;
    onActorOrPropMoved: (obj: THREE.Object3D) => void;
    onShotCameraCommitted: (
      pos: [number, number, number],
      target: [number, number, number],
    ) => void;
    onViewModeAutoChanged: (mode: StageViewCameraMode) => void;
    onLockedObjectClicked: (label: string) => void;
    handleToggleCutaway: () => void;
    syncInterpolatedEntitiesInPlace: typeof syncInterpolatedEntitiesInPlace;
    handleStageUndo: () => void;
    handleStageRedo: () => void;
    handleSetTool: (tool: BlenderViewportToolId) => void;
    handleToggleCameraView: () => void;
    handleAlignAxis: (axis: AlignedViewportAxisId) => void;
    handleFrameSelectedOrZone: () => void;
    handleToggleSidebar: (tab?: StageSidebarTabId) => void;
    handleResetSelectedLocation: () => void;
    handleResetSelectedRotation: () => void;
    handleRemoveSelectedEntity: () => void;
    handleInsertKeyframeMark: () => void;
    stepPrevShot: () => void;
    stepNextShot: () => void;
    togglePlay: () => void;
    closeBlueprintModal: () => void;
    closeViewMenu: () => void;
    viewMenuOpen: boolean;
    onClose: () => void;
  }>({
    cutawayEnabled,
    overlaysVisible,
    peopleVisible,
    blueprintModalOpen: Boolean(blueprintPreviewModal),
    hasSelection: Boolean(selectedEntity),
    activeShotRecord,
    combinedStageProps,
    locationSpec,
    recordUndoSnapshot,
    onSelectObject: () => {},
    onObjectLiveDrag: () => {},
    onActorOrPropMoved: handleActorOrPropMoved,
    onShotCameraCommitted: handleShotCameraCommitted,
    onViewModeAutoChanged: () => {},
    onLockedObjectClicked: () => {},
    handleToggleCutaway,
    syncInterpolatedEntitiesInPlace,
    handleStageUndo,
    handleStageRedo,
    handleSetTool: () => {},
    handleToggleCameraView: () => {},
    handleAlignAxis: () => {},
    handleFrameSelectedOrZone,
    handleToggleSidebar: () => {},
    handleResetSelectedLocation,
    handleResetSelectedRotation,
    handleRemoveSelectedEntity,
    handleInsertKeyframeMark: () => {},
    stepPrevShot: () => {},
    stepNextShot: () => {},
    togglePlay: () => {},
    closeBlueprintModal: () => {},
    closeViewMenu: () => {},
    viewMenuOpen,
    onClose,
  });

  latestCallbacksRef.current = {
    cutawayEnabled,
    overlaysVisible,
    peopleVisible,
    blueprintModalOpen: Boolean(blueprintPreviewModal),
    hasSelection: Boolean(selectedEntity),
    activeShotRecord,
    combinedStageProps,
    locationSpec,
    recordUndoSnapshot,
    onSelectObject: (obj) => {
      selectedThreeObjRef.current = obj;
      const summary = summarizeObjectSelection(obj);
      setSelectedEntity(summary);
      if (summary) {
        setStatusMessage(
          `Selected ${summary.label.split('(')[0]?.trim() ?? summary.label} — drag colored arrows to move`,
        );
      }
    },
    onObjectLiveDrag: (obj) => {
      // Throttle live React state sync to <= 12Hz so 3D dragging never triggers 60Hz React re-render stutter
      const now = performance.now();
      if (now - lastLiveDragStateMsRef.current < 85) return;
      lastLiveDragStateMsRef.current = now;
      setSelectedEntity(summarizeObjectSelection(obj));
    },
    onActorOrPropMoved: handleActorOrPropMoved,
    onShotCameraCommitted: handleShotCameraCommitted,
    onViewModeAutoChanged: (mode) => {
      setViewCameraMode(mode);
      setStatusMessage(
        mode === 'director'
          ? 'Free View — press 0 for Camera View'
          : `Camera View (0) · ${activeShotId}`,
      );
    },
    onLockedObjectClicked: (label) => {
      setStatusMessage(`${label} is locked (Set Furniture) — unlock Set in Outliner or View menu to move`);
    },
    handleToggleCutaway,
    syncInterpolatedEntitiesInPlace,
    handleStageUndo,
    handleStageRedo,
    handleSetTool: (tool) => {
      setActiveTool(tool);
    },
    handleToggleCameraView: () => {
      setViewCameraMode((prev) => (prev === 'lens' ? 'director' : 'lens'));
    },
    handleAlignAxis: (axis) => {
      engineRef.current?.controlsRig.alignToAxis(axis);
      setStatusMessage(`Aligned view to ${axis.toUpperCase()} axis`);
    },
    handleFrameSelectedOrZone,
    handleToggleSidebar: (tab) => {
      if (tab) {
        setShelfOpen((prev) => (prev && sidebarTab === tab ? false : true));
        setSidebarTab(tab);
      } else {
        setShelfOpen((prev) => !prev);
      }
    },
    handleResetSelectedLocation,
    handleResetSelectedRotation,
    handleRemoveSelectedEntity,
    handleInsertKeyframeMark: () => {
      handleCaptureCameraMark(markScrubTRef.current >= 0.5 ? 'B' : 'A');
    },
    stepPrevShot: () => setSelectedShotNumber((n) => Math.max(1, n - 1)),
    stepNextShot: () => setSelectedShotNumber((n) => Math.min(totalCuts, n + 1)),
    togglePlay: () => {
      if (!peopleVisible) return;
      setIsPlaying((prev) => {
        if (!prev && markScrubTRef.current >= 0.99) {
          markScrubTRef.current = 0;
          setMarkScrubT(0);
        }
        return !prev;
      });
      engineRef.current?.requestRender();
    },
    closeBlueprintModal: () => setBlueprintPreviewModal(null),
    closeViewMenu: () => setViewMenuOpen(false),
    viewMenuOpen,
    onClose,
  };

  // Mount WebGLRenderer & Scene ONCE (`useEffect(..., [])`)
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGl();
    const width = Math.max(320, container.clientWidth || 1280);
    const height = Math.max(240, container.clientHeight || 720);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
    } catch {
      setWebglLost(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.replaceChildren();
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = applyStudioRoomEnvironment(renderer, scene);
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const initCamSpec = latestCallbacksRef.current.activeShotRecord.camera;
    const camera = new THREE.PerspectiveCamera(
      primeFocalMmToVerticalFovDeg(initCamSpec.focalMm),
      width / height,
      0.15,
      260,
    );
    camera.position.set(
      initCamSpec.markA.pos[0],
      initCamSpec.markA.pos[1],
      initCamSpec.markA.pos[2],
    );

    let frameId = 0;
    let timerId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTickMs = performance.now();
    let lastHudScrubSyncMs = 0;
    let lastCanvasW = width;
    let lastCanvasH = height;

    const controlsRig = createStageCinemaControlsRig({
      camera,
      domElement: renderer.domElement,
      isSoftwareGl,
      getInteractables: () => engineRef.current?.stageGraph?.interactables ?? [],
      getSupportSurfaces: () => latestCallbacksRef.current.locationSpec.supportSurfaces ?? [],
      onRequestRender: () => requestRender(),
      onSelectObject: (obj) => latestCallbacksRef.current.onSelectObject(obj),
      onBeforeDragStart: () => latestCallbacksRef.current.recordUndoSnapshot(),
      onObjectLiveDrag: (obj) => latestCallbacksRef.current.onObjectLiveDrag(obj),
      onTransformCommit: (obj) => latestCallbacksRef.current.onActorOrPropMoved(obj),
      onBeforeCameraEdit: () => latestCallbacksRef.current.recordUndoSnapshot(),
      onShotCameraCommitted: (pos, tgt) =>
        latestCallbacksRef.current.onShotCameraCommitted(pos, tgt),
      onViewModeAutoChanged: (mode) => latestCallbacksRef.current.onViewModeAutoChanged(mode),
      onLockedObjectClicked: (label) => latestCallbacksRef.current.onLockedObjectClicked(label),
    });
    controlsRig.shotTarget.set(
      initCamSpec.markA.target[0],
      initCamSpec.markA.target[1],
      initCamSpec.markA.target[2],
    );
    camera.lookAt(controlsRig.shotTarget);
    controlsRig.orbit.target.copy(controlsRig.shotTarget);
    const initGate = controlsRig.syncViewportSize(width, height, effectiveFocalMmRef.current);
    setPassepartoutGate(initGate);
    scene.add(controlsRig.transformHelperObject);

    const layer1Helpers = createLayer1DirectorStageHelpers(scene);

    function drawStageFrame(nowMs: number): boolean {
      const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - lastTickMs) / 1000));
      lastTickMs = nowMs;

      const cb = latestCallbacksRef.current;
      let needsAnotherFrame = false;

      // Advance Mark A -> Mark B blocking playback if active
      if (isPlayingRef.current && cb.peopleVisible) {
        const nextT = Math.min(1, markScrubTRef.current + dtSec / 4.2);
        markScrubTRef.current = nextT;
        cb.syncInterpolatedEntitiesInPlace(nextT, cb.activeShotRecord, cb.combinedStageProps);

        const eased = computeCubicHermiteScrub(nextT);
        const camSpec = cb.activeShotRecord.camera;
        const baseMarkA =
          !camSpec.noCutInClampEnabled && camSpec.legacyMacroMark
            ? camSpec.legacyMacroMark
            : camSpec.markA;
        controlsRig.shotCamera.position.set(
          baseMarkA.pos[0] + (camSpec.markB.pos[0] - baseMarkA.pos[0]) * eased,
          baseMarkA.pos[1] + (camSpec.markB.pos[1] - baseMarkA.pos[1]) * eased,
          baseMarkA.pos[2] + (camSpec.markB.pos[2] - baseMarkA.pos[2]) * eased,
        );
        controlsRig.shotTarget.set(
          baseMarkA.target[0] + (camSpec.markB.target[0] - baseMarkA.target[0]) * eased,
          baseMarkA.target[1] + (camSpec.markB.target[1] - baseMarkA.target[1]) * eased,
          baseMarkA.target[2] + (camSpec.markB.target[2] - baseMarkA.target[2]) * eased,
        );
        controlsRig.shotCamera.lookAt(controlsRig.shotTarget);
        if (controlsRig.getViewMode() === 'lens' && controlsRig.getLockCameraToView()) {
          controlsRig.orbit.target.copy(controlsRig.shotTarget);
        }

        if (nowMs - lastHudScrubSyncMs > 75 || nextT >= 1) {
          lastHudScrubSyncMs = nowMs;
          setMarkScrubT(Number(nextT.toFixed(3)));
        }
        if (nextT >= 1) {
          isPlayingRef.current = false;
          setIsPlaying(false);
        } else {
          needsAnotherFrame = true;
        }
      }

      const stillNavigating = controlsRig.stepNavigation(dtSec);
      const activeCam = controlsRig.getActiveCamera();
      const activeTarget = controlsRig.getActiveTarget();

      const eng = engineRef.current;
      if (eng?.stageGraph) {
        billboardStageStandeesToCamera(eng.stageGraph.root, activeCam);
        updateSmartWallCutaway({
          walls: eng.stageGraph.walls,
          camera: activeCam,
          orbitTarget: activeTarget,
          cutawayEnabled: cb.cutawayEnabled,
        });
      }

      layer1Helpers.syncHelpers({
        visible: cb.peopleVisible,
        overlaysVisible: cb.overlaysVisible,
        isDirectorView: controlsRig.getViewMode() === 'director',
        shotCamera: controlsRig.shotCamera,
        shotTarget: controlsRig.shotTarget,
        trueShotVfovDeg: controlsRig.getTrueShotVfovDeg(),
        selectedObject: selectedThreeObjRef.current,
        activeShot: cb.activeShotRecord,
      });

      renderer.render(scene, activeCam);
      if (cb.overlaysVisible && cb.peopleVisible) {
        controlsRig.renderViewHelper(renderer);
      }

      return needsAnotherFrame || stillNavigating;
    }

    function requestRender(): void {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((nowMs) => {
        renderDirty = false;
        const keepGoing = drawStageFrame(nowMs);
        if (keepGoing) {
          renderDirty = true;
        }

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) {
          timerId = window.setTimeout(done, 24);
        } else {
          done();
        }
      });
    }

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => {
      setWebglLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const syncCanvasSize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      if (w === lastCanvasW && h === lastCanvasH) return;
      lastCanvasW = w;
      lastCanvasH = h;
      renderer.setSize(w, h);
      const nextGate = controlsRig.syncViewportSize(w, h, effectiveFocalMmRef.current);
      setPassepartoutGate(nextGate);
      // Redraw synchronously right after setSize so resizing panels/docks never flashes a cleared black canvas
      drawStageFrame(performance.now());
      requestRender();
    };
    window.addEventListener('resize', syncCanvasSize);

    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(() => {
        syncCanvasSize();
      });
      resizeObs.observe(container);
    }

    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target;
      const inForm =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;

      const cmd = resolveBlenderViewportShortcut({
        key: ev.key,
        code: ev.code,
        ctrlKey: ev.ctrlKey,
        metaKey: ev.metaKey,
        shiftKey: ev.shiftKey,
        altKey: ev.altKey,
        inFormElement: inForm,
        hasSelection: Boolean(selectedThreeObjRef.current),
      });
      if (!cmd) return;

      const cb = latestCallbacksRef.current;

      switch (cmd.type) {
        case 'undo':
          ev.preventDefault();
          cb.handleStageUndo();
          break;
        case 'redo':
          ev.preventDefault();
          cb.handleStageRedo();
          break;
        case 'set_tool':
          ev.preventDefault();
          cb.handleSetTool(cmd.tool);
          break;
        case 'toggle_camera_view':
          ev.preventDefault();
          cb.handleToggleCameraView();
          break;
        case 'align_axis':
          ev.preventDefault();
          cb.handleAlignAxis(cmd.axis);
          break;
        case 'frame_selected':
        case 'frame_zone':
          ev.preventDefault();
          cb.handleFrameSelectedOrZone();
          break;
        case 'toggle_sidebar':
          ev.preventDefault();
          cb.handleToggleSidebar(cmd.tab);
          break;
        case 'toggle_timeline_dock':
          ev.preventDefault();
          setDockCollapsed((prev) => !prev);
          break;
        case 'toggle_cutaway_xray':
          ev.preventDefault();
          cb.handleToggleCutaway();
          break;
        case 'toggle_overlays':
          ev.preventDefault();
          setOverlaysVisible((prev) => !prev);
          requestRender();
          break;
        case 'insert_keyframe_mark':
          ev.preventDefault();
          cb.handleInsertKeyframeMark();
          break;
        case 'delete_selected':
          ev.preventDefault();
          cb.handleRemoveSelectedEntity();
          break;
        case 'reset_location':
          ev.preventDefault();
          cb.handleResetSelectedLocation();
          break;
        case 'reset_rotation':
          ev.preventDefault();
          cb.handleResetSelectedRotation();
          break;
        case 'prev_shot':
          ev.preventDefault();
          cb.stepPrevShot();
          break;
        case 'next_shot':
          ev.preventDefault();
          cb.stepNextShot();
          break;
        case 'toggle_play':
          ev.preventDefault();
          cb.togglePlay();
          break;
        case 'escape':
          if (document.querySelector('[data-testid="stage-production-mastering-drawer"]')) {
            return;
          }
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation();
          if (cb.viewMenuOpen) {
            cb.closeViewMenu();
            return;
          }
          if (cb.blueprintModalOpen) {
            cb.closeBlueprintModal();
            return;
          }
          if (controlsRig.getActiveTool() === 'annotate') {
            cb.handleSetTool('translate');
            return;
          }
          if (selectedThreeObjRef.current || controlsRig.transform.object) {
            controlsRig.transform.detach();
            selectedThreeObjRef.current = null;
            cb.onSelectObject(null);
            requestRender();
          } else {
            cb.onClose();
          }
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    engineRef.current = {
      renderer,
      scene,
      camera,
      controlsRig,
      layer1Helpers,
      atmosphere: null,
      urbanWorld: null,
      stageGraph: null,
      envTex,
      isSoftwareGl,
      maxAnisotropy,
      requestRender,
      syncCanvasSize,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(timerId);
      resizeObs?.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
      window.removeEventListener('keydown', onKeyDown, true);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      const eng = engineRef.current;
      eng?.stageGraph?.dispose();
      eng?.urbanWorld?.dispose();
      eng?.atmosphere?.dispose();
      eng?.layer1Helpers?.dispose();
      eng?.envTex?.dispose();
      controlsRig.dispose();
      renderer.dispose();
      engineRef.current = null;
    };
  }, []);

  // Build / Rebuild Atmosphere, Urban Corridor & Multi-Room Stage Graph ONLY when structural entities or display modes change
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    eng.atmosphere?.dispose();
    eng.atmosphere = mountApprovedEnvironmentLayers({
      scene: eng.scene,
      cluster: activeCluster,
      isSoftwareGl: eng.isSoftwareGl,
      maxAnisotropy: eng.maxAnisotropy,
      blueprintPaperMode: !peopleVisible,
    });

    eng.urbanWorld?.dispose();
    eng.urbanWorld = null;
    if (peopleVisible && locationSpec.urbanCorridor) {
      eng.urbanWorld = buildProceduralUrbanCorridorWorld({
        spec: locationSpec.urbanCorridor,
        isNight: activeCluster?.lightingClock === 'NIGHT',
        maxAnisotropy: eng.maxAnisotropy,
      });
      eng.scene.add(eng.urbanWorld.group);
    }

    const prevSelectedKind = selectedThreeObjRef.current?.userData?.stageKind;
    const prevSelectedId =
      prevSelectedKind === 'actor'
        ? selectedThreeObjRef.current?.userData?.actorId
        : selectedThreeObjRef.current?.userData?.propId;

    eng.controlsRig.transform.detach();
    selectedThreeObjRef.current = null;

    if (eng.stageGraph) {
      eng.scene.remove(eng.stageGraph.root);
      eng.stageGraph.dispose();
    }

    const hydratedActors = activeShotRecord.actors.map((actor) => ({
      ...actor,
      standeePlateDataUrl:
        actor.standeePlateDataUrl ??
        userLinkedStandeeByHandle[actor.handle.toLowerCase()],
    }));

    eng.stageGraph = buildMultiRoomStageSceneGraph({
      location: locationSpec,
      actors: hydratedActors,
      props: combinedStageProps,
      actorDisplayMode,
      peopleVisible,
      maxAnisotropy: eng.maxAnisotropy,
      onAsyncTextureReady: () => eng.requestRender(),
    });
    eng.scene.add(eng.stageGraph.root);

    if (prevSelectedId && peopleVisible) {
      const match = eng.stageGraph.interactables.find((o) =>
        prevSelectedKind === 'actor'
          ? o.userData?.actorId === prevSelectedId
          : o.userData?.propId === prevSelectedId,
      );
      if (match) {
        selectedThreeObjRef.current = match;
        eng.controlsRig.transform.attach(match);
        eng.controlsRig.setActiveTool(activeTool);
      }
    }

    syncInterpolatedEntitiesInPlace(markScrubTRef.current, activeShotRecord, combinedStageProps);
    if (!eng.isSoftwareGl) {
      eng.renderer.compile(eng.scene, eng.controlsRig.getActiveCamera());
    }
    eng.requestRender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageStructureKey, activeCluster, userLinkedStandeeByHandle]);

  // Apply in-place transform/pose updates & live 2D blocking line whenever scrub, coordinates, or poses update
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng?.stageGraph) return;
    syncInterpolatedEntitiesInPlace(markScrubT, activeShotRecord, combinedStageProps);

    const zoneObj =
      locationSpec.zones.find((z) => z.zoneKey === activeShotRecord.activeZoneKey) ??
      locationSpec.zones[0];
    setLiveBlockingLine(
      compileLiveScreenSpaceBlockingLine({
        camera: eng.controlsRig.shotCamera,
        focalMm: effectiveFocalMm,
        zoneLabel: zoneObj?.zoneLabel ?? locationSpec.locationName,
        actorsGroup: eng.stageGraph.actorsGroup,
        peopleVisible,
      }),
    );
    eng.requestRender();
  }, [
    markScrubT,
    activeShotRecord,
    combinedStageProps,
    effectiveFocalMm,
    locationSpec.zones,
    locationSpec.locationName,
    peopleVisible,
    syncInterpolatedEntitiesInPlace,
  ]);

  // Glide shot camera & sync Passepartout gate when switching shot, Mark A/B scrubber, prime lens, or No-Cut-In Clamp
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || isPlayingRef.current || !peopleVisible) return;
    const cam = activeShotRecord.camera;
    const eased = computeCubicHermiteScrub(markScrubT);
    const baseMarkA =
      !cam.noCutInClampEnabled && cam.legacyMacroMark ? cam.legacyMacroMark : cam.markA;

    const pos: [number, number, number] = [
      baseMarkA.pos[0] + (cam.markB.pos[0] - baseMarkA.pos[0]) * eased,
      baseMarkA.pos[1] + (cam.markB.pos[1] - baseMarkA.pos[1]) * eased,
      baseMarkA.pos[2] + (cam.markB.pos[2] - baseMarkA.pos[2]) * eased,
    ];
    const tgt: [number, number, number] = [
      baseMarkA.target[0] + (cam.markB.target[0] - baseMarkA.target[0]) * eased,
      baseMarkA.target[1] + (cam.markB.target[1] - baseMarkA.target[1]) * eased,
      baseMarkA.target[2] + (cam.markB.target[2] - baseMarkA.target[2]) * eased,
    ];
    setCutawayEnabled(cam.cutawayEnabled);
    const container = canvasMountRef.current;
    if (container) {
      const nextGate = eng.controlsRig.syncViewportSize(
        Math.max(320, container.clientWidth),
        Math.max(240, container.clientHeight),
        effectiveFocalMm,
      );
      setPassepartoutGate(nextGate);
    }
    eng.controlsRig.startCameraGlide(pos, tgt, effectiveFocalMm);
  }, [activeShotId, activeShotRecord.camera, effectiveFocalMm, markScrubT, peopleVisible]);

  // Sync camera view mode, lockCameraToView, activeTool, snapEnabled, setFurnitureLocked, and gizmo visibility
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.controlsRig.setLockCameraToView(lockCameraToView);
    eng.controlsRig.setViewMode(viewCameraMode);
    eng.controlsRig.setGizmosVisible(peopleVisible && overlaysVisible);
    eng.controlsRig.setActiveTool(activeTool);
    eng.controlsRig.setSnapEnabled(snapEnabled);
    eng.controlsRig.setSetLocked(setFurnitureLocked);
    eng.requestRender();
  }, [
    viewCameraMode,
    lockCameraToView,
    peopleVisible,
    overlaysVisible,
    activeTool,
    snapEnabled,
    setFurnitureLocked,
  ]);

  // When switching to `People: OFF (Blueprint)`, glide camera cleanly to the active architectural elevation
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || peopleVisible) return;
    setIsPlaying(false);
    const solved = computeBlueprintViewCameraSpec({
      location: locationSpec,
      zoneKey: blueprintZoneTarget,
      angle: activeBlueprintAngle,
    });
    eng.controlsRig.setViewMode('lens');
    setViewCameraMode('lens');
    eng.controlsRig.startCameraGlide(solved.pos, solved.target, solved.focalMm);
    setStatusMessage(`Blueprint Inspector · ${solved.label}`);
  }, [peopleVisible, blueprintZoneTarget, activeBlueprintAngle, locationSpec]);

  const handleSelectEntityById = (
    stageKind: 'actor' | 'prop',
    id: string,
    autoFrame = false,
  ) => {
    const eng = engineRef.current;
    if (!eng?.stageGraph) return;
    const found = eng.stageGraph.interactables.find((o) =>
      stageKind === 'actor' ? o.userData?.actorId === id : o.userData?.propId === id,
    );
    if (found) {
      const ud = found.userData ?? {};
      const isLockedFurn = Boolean(
        ud.isFurnitureBase && !ud.isSingletonSnoopy && !ud.isHeroVehicle,
      );
      if (isLockedFurn && setFurnitureLocked) {
        setSetFurnitureLocked(false);
        eng.controlsRig.setSetLocked(false);
      }
      selectedThreeObjRef.current = found;
      eng.controlsRig.transform.attach(found);
      const nextTool: BlenderViewportToolId =
        activeTool === 'annotate' ? 'translate' : activeTool;
      if (nextTool !== activeTool) {
        setActiveTool(nextTool);
      }
      eng.controlsRig.setActiveTool(nextTool);
      const summary = summarizeObjectSelection(found);
      setSelectedEntity(summary);
      if (autoFrame) {
        eng.controlsRig.frameObject(found);
        setStatusMessage(`Framed ${summary?.label.split('(')[0]?.trim() ?? 'selection'}`);
      } else if (isLockedFurn && setFurnitureLocked) {
        setStatusMessage(`Selected ${summary?.label ?? 'furniture'} (Set Furniture unlocked)`);
      }
      eng.requestRender();
    }
  };

  const handleDeselectEntity = () => {
    engineRef.current?.controlsRig.transform.detach();
    selectedThreeObjRef.current = null;
    setSelectedEntity(null);
    engineRef.current?.requestRender();
  };

  const handleNumericTransformChange = (
    field: 'x' | 'y' | 'z' | 'yawDeg',
    rawValue: string,
  ) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const obj = selectedThreeObjRef.current;
    if (!obj) return;
    recordUndoSnapshot();
    if (field === 'x') obj.position.x = Math.max(-28, Math.min(28, parsed));
    if (field === 'y') obj.position.y = Math.max(0, Math.min(12, parsed));
    if (field === 'z') obj.position.z = Math.max(-32, Math.min(32, parsed));
    if (field === 'yawDeg') obj.rotation.y = (parsed * Math.PI) / 180;
    handleActorOrPropMoved(obj);
    engineRef.current?.requestRender();
  };

  const handleApplyActorPose = (poseId: string) => {
    if (!selectedEntity || selectedEntity.stageKind !== 'actor') return;
    recordUndoSnapshot();
    const editMarkB = markScrubT >= 0.5;
    setSceneShotsById((prev) => {
      const cur = prev[activeShotId] ?? activeShotRecord;
      const updatedActors = cur.actors.map((a) => {
        if (a.actorId !== selectedEntity.id) return a;
        if (editMarkB) {
          return { ...a, markB: { ...a.markB, pose: poseId } };
        }
        return {
          ...a,
          markA: { ...a.markA, pose: poseId },
          markB: a.markB.pose === a.markA.pose ? { ...a.markB, pose: poseId } : a.markB,
        };
      });
      return { ...prev, [activeShotId]: { ...cur, actors: updatedActors } };
    });

    if (selectedThreeObjRef.current) {
      applyPoseToActorRigGroup(selectedThreeObjRef.current, poseId);
      setSelectedEntity(summarizeObjectSelection(selectedThreeObjRef.current));
      engineRef.current?.requestRender();
    }
    setStatusMessage(`Pose -> ${poseId} on ${selectedEntity.label}`);
  };

  const handleRotateSelectedEntity = (deltaDeg: number) => {
    const obj = selectedThreeObjRef.current;
    if (!obj) return;
    recordUndoSnapshot();
    obj.rotation.y += (deltaDeg * Math.PI) / 180;
    handleActorOrPropMoved(obj);
    engineRef.current?.requestRender();
  };

  const handleAimCameraAtSelected = () => {
    const obj = selectedThreeObjRef.current;
    const eng = engineRef.current;
    if (!obj || !eng) return;
    recordUndoSnapshot();
    const targetH =
      obj.userData?.stageKind === 'actor'
        ? (Number(obj.userData?.heightM) || 1.7) * 0.72
        : 0.45;
    const aimVec = new THREE.Vector3(obj.position.x, obj.position.y + targetH, obj.position.z);
    eng.controlsRig.aimShotCameraAt(aimVec);
    setStatusMessage(`Aimed ${activeShotId} lens at ${selectedEntity?.label ?? 'selection'}`);
  };

  const handleResetActiveShot = () => {
    recordUndoSnapshot();
    const fresh = buildFreshSeededShot(selectedShotNumber, locationSpec);
    setSceneShotsById((prev) => ({ ...prev, [activeShotId]: fresh }));
    setMarkScrubT(0);
    setIsPlaying(false);
    setSelectedEntity(null);
    selectedThreeObjRef.current = null;
    engineRef.current?.controlsRig.transform.detach();
    setStatusMessage(`Reset ${activeShotId} to canonical blocking marks`);
  };

  const handleToggleNoCutInClamp = () => {
    recordUndoSnapshot();
    setSceneShotsById((prev) => {
      const cur = prev[activeShotId] ?? activeShotRecord;
      const nextClamp = !cur.camera.noCutInClampEnabled;
      return {
        ...prev,
        [activeShotId]: {
          ...cur,
          camera: { ...cur.camera, noCutInClampEnabled: nextClamp },
        },
      };
    });
  };

  const handleSetPrimeFocal = (focalMm: 24 | 28 | 35 | 50 | 65 | 85) => {
    recordUndoSnapshot();
    setSceneShotsById((prev) => {
      const cur = prev[activeShotId] ?? activeShotRecord;
      return {
        ...prev,
        [activeShotId]: {
          ...cur,
          camera: { ...cur.camera, focalMm, noCutInClampEnabled: true },
        },
      };
    });
  };

  const handleSetActiveZone = (zoneKey: string) => {
    const zone = locationSpec.zones.find((z) => z.zoneKey === zoneKey);
    if (!zone) return;
    recordUndoSnapshot();
    setSceneShotsById((prev) => {
      const cur = prev[activeShotId] ?? activeShotRecord;
      return {
        ...prev,
        [activeShotId]: {
          ...cur,
          activeZoneKey: zone.zoneKey,
          camera: {
            ...cur.camera,
            markA: {
              pos: [zone.centerX - 1.3, 1.52, zone.centerZ + zone.depthM * 0.42],
              target: [zone.centerX, 1.25, zone.centerZ - 0.25],
            },
            markB: {
              pos: [zone.centerX - 1.05, 1.52, zone.centerZ + zone.depthM * 0.36],
              target: [zone.centerX + 0.12, 1.25, zone.centerZ - 0.3],
            },
          },
        },
      };
    });
    setStatusMessage(`Moved camera to ${zone.zoneLabel}`);
  };

  const handleSpawnShelfItem = (item: StageShelfCatalogItem) => {
    const zone =
      locationSpec.zones.find((z) => z.zoneKey === activeShotRecord.activeZoneKey) ??
      locationSpec.zones[0]!;

    if (item.bucket === 'characters') {
      recordUndoSnapshot();
      const idx = activeShotRecord.actors.length;
      const sx = Number((zone.centerX + (idx - 0.5) * 0.65).toFixed(2));
      const sz = Number((zone.centerZ - 0.2).toFixed(2));
      const sy = resolveSupportSurfaceElevation({
        x: sx,
        z: sz,
        surfaces: locationSpec.supportSurfaces,
        entityKind: item.kind === 'pet' ? 'actor_pet' : 'actor_human',
      });
      const newActor = {
        actorId: `${activeShotId}_actor_${Date.now().toString(36)}`,
        catalogItemId: item.id,
        displayName: item.label,
        handle: item.handle,
        kind: item.kind === 'pet' ? ('pet' as const) : ('human' as const),
        zoneKey: zone.zoneKey,
        markA: { x: sx, y: sy, z: sz, yawDeg: 0, pose: 'stand' },
        markB: {
          x: Number((sx + 0.12).toFixed(2)),
          y: sy,
          z: Number((sz + 0.08).toFixed(2)),
          yawDeg: 0,
          pose: 'stand',
        },
        heightM: item.defaultHeightM,
        tintHex: item.tintHex,
      };
      setSceneShotsById((prev) => ({
        ...prev,
        [activeShotId]: {
          ...activeShotRecord,
          actors: [...activeShotRecord.actors, newActor],
        },
      }));
      setSidebarTab('scene');
      setStatusMessage(`Placed ${item.label} in ${zone.zoneLabel}`);
    } else if (item.bucket === 'objects') {
      if (item.isSingletonSnoopy) {
        const alreadyHasSnoopy = combinedStageProps.some((p) => p.isSingletonSnoopy);
        if (alreadyHasSnoopy) {
          recordUndoSnapshot();
          const sx = Number((zone.centerX + 0.25).toFixed(2));
          const sz = Number((zone.centerZ - 0.2).toFixed(2));
          const sy = resolveSupportSurfaceElevation({
            x: sx,
            z: sz,
            surfaces: locationSpec.supportSurfaces,
            entityKind: 'prop_small',
          });
          const existingSnoopy = combinedStageProps.find((p) => p.isSingletonSnoopy)!;
          setSceneShotsById((prev) => ({
            ...prev,
            [activeShotId]: {
              ...activeShotRecord,
              stageProps: enforceSingletonSnoopyPropList(
                [
                  ...activeShotRecord.stageProps.filter((p) => !p.isSingletonSnoopy),
                  {
                    ...existingSnoopy,
                    zoneKey: zone.zoneKey,
                    x: sx,
                    y: sy,
                    z: sz,
                    endX: undefined,
                    endY: undefined,
                    endZ: undefined,
                  },
                ],
                locationSpec.maxSnoopyPlushCount ?? 1,
              ),
            },
          }));
          setSidebarTab('scene');
          setStatusMessage(
            `Singleton Continuity Guard (1/1): Relocated Aviator Snoopy Plush to ${zone.zoneLabel}.`,
          );
          return;
        }
      }
      recordUndoSnapshot();
      const px = Number((zone.centerX + 0.4).toFixed(2));
      const pz = Number((zone.centerZ - 0.3).toFixed(2));
      const py = resolveSupportSurfaceElevation({
        x: px,
        z: pz,
        surfaces: locationSpec.supportSurfaces,
        entityKind: item.isHeroVehicle ? 'vehicle' : 'prop_small',
      });
      const newProp = {
        propId: `${activeShotId}_prop_${Date.now().toString(36)}`,
        catalogItemId: item.id,
        label: item.label,
        handle: item.handle,
        zoneKey: zone.zoneKey,
        x: px,
        y: py,
        z: pz,
        yawDeg: 0,
        widthM: item.defaultWidthM,
        heightM: item.defaultHeightM,
        depthM: item.defaultDepthM,
        colorHex: item.tintHex,
        isSingletonSnoopy: item.isSingletonSnoopy,
        isHeroVehicle: item.isHeroVehicle,
      };
      setSceneShotsById((prev) => ({
        ...prev,
        [activeShotId]: {
          ...activeShotRecord,
          stageProps: enforceSingletonSnoopyPropList(
            [...activeShotRecord.stageProps, newProp],
            locationSpec.maxSnoopyPlushCount ?? 1,
          ),
        },
      }));
      setSidebarTab('scene');
      setStatusMessage(`Placed ${item.label} in ${zone.zoneLabel}`);
    } else if (item.worldArchetype) {
      recordUndoSnapshot();
      setLocationSpec((prev) => ({
        ...prev,
        worldArchetype: item.worldArchetype!,
      }));
      setStatusMessage(`Switched exterior world archetype to ${item.label}`);
    }
  };

  const handleLinkTwoShotThresholdBridge = () => {
    if (!nextThresholdCandidate) return;
    const verdict = validateTwoShotNaturalTransitionBridge(nextThresholdCandidate);
    if (!verdict.valid) {
      setStatusMessage(`Bridge blocked: ${verdict.reasons.join('; ')}`);
      return;
    }
    recordUndoSnapshot();
    const updatedShot: LockedShotStageRecord = {
      ...activeShotRecord,
      flowInputMode: 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE',
      transitionBridge: nextThresholdCandidate,
      endStageRefRelPath: nextThresholdCandidate.arrivalStageRefRelPath,
    };
    const nextMap = { ...sceneShotsById, [activeShotId]: updatedShot };
    setSceneShotsById(nextMap);
    onSaveStageState({
      locationKey: locationSpec.locationKey,
      locationSpec,
      lockedShotsByShotId: nextMap,
      transitionBridgesByShotId: {
        [nextThresholdCandidate.departureShotId]: nextThresholdCandidate,
      },
    });
    setStatusMessage(
      `Linked 2-Shot Threshold Bridge: ${nextThresholdCandidate.departureShotId} -> ${nextThresholdCandidate.arrivalShotId}`,
    );
  };

  const handleCopy2dKeyframePrompt = async () => {
    const promptText = `Paint ${activeShotId} as a 16:9 1980s Studio Ghibli cel-shaded Frame-0 keyframe matching this exact ${effectiveFocalMm}mm composition: ${liveBlockingLine}`;
    try {
      await navigator.clipboard.writeText(promptText);
      setStatusMessage(`Copied 2D Keyframe Prompt for ${activeShotId}`);
    } catch {
      setStatusMessage(`Prepared 2D Keyframe Prompt for ${activeShotId}`);
    }
  };

  const triggerPngBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const handleCopyFrameForAi = async () => {
    const eng = engineRef.current;
    if (!eng || snapshotBusy) return;
    setSnapshotBusy(true);
    const filename = `${activeShotId}_StageFrame.png`;
    try {
      const blob = await captureStageShotPngBlob({
        renderer: eng.renderer,
        scene: eng.scene,
        camera: eng.controlsRig.shotCamera,
        focalMm: effectiveFocalMm,
        directorArrows: activeShotRecord.directorArrows,
        includeArrows: (activeShotRecord.directorArrows?.length ?? 0) > 0,
        targetWidth: eng.isSoftwareGl ? 1280 : 1920,
        targetHeight: eng.isSoftwareGl ? 720 : 1080,
      });
      eng.requestRender();
      const ClipboardItemCtor = (
        window as unknown as {
          ClipboardItem?: new (items: Record<string, Blob>) => ClipboardItem;
        }
      ).ClipboardItem;
      if (ClipboardItemCtor && navigator.clipboard && 'write' in navigator.clipboard) {
        try {
          await navigator.clipboard.write([new ClipboardItemCtor({ 'image/png': blob })]);
          setStatusMessage(`Copied 16:9 ${activeShotId} PNG frame to clipboard — paste into Flow`);
          return;
        } catch {
          // Restricted iframe clipboard permission -> fall back cleanly to PNG download
        }
      }
      triggerPngBlobDownload(blob, filename);
      setStatusMessage(`Saved clean 16:9 ${filename} (ready to drop into Flow)`);
    } catch {
      setStatusMessage(`Unable to snapshot ${activeShotId} frame`);
    } finally {
      setSnapshotBusy(false);
    }
  };

  const handleSaveFramePng = async () => {
    const eng = engineRef.current;
    if (!eng || snapshotBusy) return;
    setSnapshotBusy(true);
    const filename = `${activeShotId}_StageFrame.png`;
    try {
      const blob = await captureStageShotPngBlob({
        renderer: eng.renderer,
        scene: eng.scene,
        camera: eng.controlsRig.shotCamera,
        focalMm: effectiveFocalMm,
        directorArrows: activeShotRecord.directorArrows,
        includeArrows: (activeShotRecord.directorArrows?.length ?? 0) > 0,
        targetWidth: eng.isSoftwareGl ? 1280 : 1920,
        targetHeight: eng.isSoftwareGl ? 720 : 1080,
      });
      eng.requestRender();
      triggerPngBlobDownload(blob, filename);
      setStatusMessage(`Saved 16:9 ${filename} for AI staging`);
    } catch {
      setStatusMessage(`Unable to save ${filename}`);
    } finally {
      setSnapshotBusy(false);
    }
  };

  const handleApplyDirectorShotPreset = (preset: DirectorShotPresetId) => {
    const eng = engineRef.current;
    if (!eng) return;
    recordUndoSnapshot();

    const zoneObj =
      locationSpec.zones.find((z) => z.zoneKey === activeShotRecord.activeZoneKey) ??
      locationSpec.zones[0];
    const primaryActor =
      (selectedEntity?.stageKind === 'actor'
        ? activeShotRecord.actors.find((a) => a.actorId === selectedEntity.id)
        : null) ?? activeShotRecord.actors[0];
    const secondaryActor = activeShotRecord.actors.find(
      (a) => a.actorId !== primaryActor?.actorId,
    );

    const subjectPos: [number, number, number] = selectedThreeObjRef.current
      ? [
          selectedThreeObjRef.current.position.x,
          selectedThreeObjRef.current.position.y,
          selectedThreeObjRef.current.position.z,
        ]
      : primaryActor
        ? [
            markScrubT >= 0.5 ? primaryActor.markB.x : primaryActor.markA.x,
            markScrubT >= 0.5 ? primaryActor.markB.y : primaryActor.markA.y,
            markScrubT >= 0.5 ? primaryActor.markB.z : primaryActor.markA.z,
          ]
        : [zoneObj?.centerX ?? 0, 0, zoneObj?.centerZ ?? 0];

    const subjectYawDeg = selectedThreeObjRef.current
      ? Math.round((selectedThreeObjRef.current.rotation.y * 180) / Math.PI)
      : primaryActor
        ? markScrubT >= 0.5
          ? primaryActor.markB.yawDeg
          : primaryActor.markA.yawDeg
        : 0;

    const subjectHeightM = primaryActor?.heightM ?? 1.72;
    const secondaryPos: [number, number, number] | null = secondaryActor
      ? [
          markScrubT >= 0.5 ? secondaryActor.markB.x : secondaryActor.markA.x,
          markScrubT >= 0.5 ? secondaryActor.markB.y : secondaryActor.markA.y,
          markScrubT >= 0.5 ? secondaryActor.markB.z : secondaryActor.markA.z,
        ]
      : null;

    const solved = computeDirectorShotPreset({
      preset,
      subjectPos,
      subjectYawDeg,
      subjectHeightM,
      currentCamPos: [
        eng.controlsRig.shotCamera.position.x,
        eng.controlsRig.shotCamera.position.y,
        eng.controlsRig.shotCamera.position.z,
      ],
      currentTarget: [
        eng.controlsRig.shotTarget.x,
        eng.controlsRig.shotTarget.y,
        eng.controlsRig.shotTarget.z,
      ],
      currentFocalMm: effectiveFocalMm,
      secondaryPos,
      zoneBounds: zoneObj
        ? {
            centerX: zoneObj.centerX,
            centerZ: zoneObj.centerZ,
            widthM: zoneObj.widthM,
            depthM: zoneObj.depthM,
            ceilingHeightM: zoneObj.ceilingHeightM,
          }
        : undefined,
    });

    setViewCameraMode('lens');
    setSceneShotsById((prev) => {
      const cur = prev[activeShotId] ?? activeShotRecord;
      const editMarkB = markScrubT >= 0.5;
      const mark = { pos: solved.pos, target: solved.target };
      return {
        ...prev,
        [activeShotId]: {
          ...cur,
          camera: {
            ...cur.camera,
            focalMm: solved.focalMm,
            noCutInClampEnabled: true,
            cutawayEnabled: preset === 'top' ? true : cur.camera.cutawayEnabled,
            markA: editMarkB ? cur.camera.markA : mark,
            markB: editMarkB ? mark : mark,
          },
        },
      };
    });
    if (preset === 'top') {
      setCutawayEnabled(true);
    }
    const presetMeta = DIRECTOR_SHOT_PRESETS.find((p) => p.id === preset);
    setStatusMessage(`Framed ${presetMeta?.label ?? preset} on ${activeShotId}`);
  };

  const handleFaceSelectedAtCamera = () => {
    const obj = selectedThreeObjRef.current;
    const eng = engineRef.current;
    if (!obj || !eng) return;
    recordUndoSnapshot();
    const camPos = eng.controlsRig.shotCamera.position;
    const yawDeg = computeYawFacingPointDeg(
      [obj.position.x, obj.position.y, obj.position.z],
      [camPos.x, camPos.y, camPos.z],
    );
    obj.rotation.y = (yawDeg * Math.PI) / 180;
    handleActorOrPropMoved(obj);
    eng.requestRender();
    setStatusMessage(`Turned ${selectedEntity?.label.split('(')[0]?.trim() ?? 'subject'} to face lens (${yawDeg}°)`);
  };

  const handleLockActiveShot = () => {
    const eng = engineRef.current;
    if (!eng || !eng.stageGraph) return;

    const camPos: [number, number, number] = [
      Number(eng.controlsRig.shotCamera.position.x.toFixed(2)),
      Number(eng.controlsRig.shotCamera.position.y.toFixed(2)),
      Number(eng.controlsRig.shotCamera.position.z.toFixed(2)),
    ];
    const tgtPos: [number, number, number] = [
      Number(eng.controlsRig.shotTarget.x.toFixed(2)),
      Number(eng.controlsRig.shotTarget.y.toFixed(2)),
      Number(eng.controlsRig.shotTarget.z.toFixed(2)),
    ];
    const zoneObj =
      locationSpec.zones.find((z) => z.zoneKey === activeShotRecord.activeZoneKey) ??
      locationSpec.zones[0];
    const stagingLine = compileLiveScreenSpaceBlockingLine({
      camera: eng.controlsRig.shotCamera,
      focalMm: effectiveFocalMm,
      zoneLabel: zoneObj?.zoneLabel ?? locationSpec.locationName,
      actorsGroup: eng.stageGraph.actorsGroup,
      peopleVisible,
    });
    const cap = captureStageShotPngCanvases({
      renderer: eng.renderer,
      scene: eng.scene,
      camera: eng.controlsRig.shotCamera,
      focalMm: effectiveFocalMm,
      directorArrows: activeShotRecord.directorArrows,
      targetWidth: eng.isSoftwareGl ? 640 : 1280,
      targetHeight: eng.isSoftwareGl ? 360 : 720,
      skipCleanDataUrl: true,
    });

    const updatedCamera =
      markScrubT >= 0.5
        ? { ...activeShotRecord.camera, cutawayEnabled, markB: { pos: camPos, target: tgtPos } }
        : { ...activeShotRecord.camera, cutawayEnabled, markA: { pos: camPos, target: tgtPos } };

    const nextTier =
      activeShotRecord.stageFrameTier === 'approved_2d_keyframe'
        ? 'approved_2d_keyframe'
        : 'threejs_3d_blockout';

    const locked: LockedShotStageRecord = {
      ...activeShotRecord,
      stageFrameTier: nextTier,
      camera: updatedCamera,
      thumbnailDataUrl: cap.thumbnailDataUrl,
      plainStagingOverrideLine: stagingLine,
      nanoBananaKeyframePrompt: `Paint ${activeShotId} as a 16:9 1980s Studio Ghibli cel-shaded Frame-0 keyframe matching this exact ${updatedCamera.focalMm}mm 3D blockout composition: ${stagingLine}`,
      lockedAtIso: new Date().toISOString(),
    };

    const nextMap = { ...sceneShotsById, [activeShotId]: locked };
    setSceneShotsById(nextMap);

    const artCraftJson = serializeArtCraftStage3dJson({
      sceneNumber: activeSceneNumber,
      location: locationSpec,
      lockedShots: Object.values(nextMap),
    });

    onSaveStageState({
      locationKey: locationSpec.locationKey,
      locationSpec,
      lockedShotsByShotId: nextMap,
      artCraftStage3dRelPath: buildCanonicalArtCraftSceneRelPath(activeSceneNumber),
      artCraftStage3dJson: JSON.stringify(artCraftJson, null, 2),
    });
    eng.requestRender();
    setStatusMessage(`Locked ${activeShotId} (${updatedCamera.focalMm}mm -> 02_STAGE_REFS/)`);
  };

  const handleBatchLockAllCuts = () => {
    const nowIso = new Date().toISOString();
    const nextMap: Record<string, LockedShotStageRecord> = {};
    for (const [shId, rec] of Object.entries(sceneShotsById)) {
      nextMap[shId] = {
        ...rec,
        stageFrameTier:
          rec.stageFrameTier === 'approved_2d_keyframe'
            ? 'approved_2d_keyframe'
            : 'threejs_3d_blockout',
        lockedAtIso: nowIso,
      };
    }
    setSceneShotsById(nextMap);
    const artCraftJson = serializeArtCraftStage3dJson({
      sceneNumber: activeSceneNumber,
      location: locationSpec,
      lockedShots: Object.values(nextMap),
    });
    onSaveStageState({
      locationKey: locationSpec.locationKey,
      locationSpec,
      lockedShotsByShotId: nextMap,
      artCraftStage3dRelPath: buildCanonicalArtCraftSceneRelPath(activeSceneNumber),
      artCraftStage3dJson: JSON.stringify(artCraftJson, null, 2),
    });
    setStatusMessage(`Batch-locked all ${Object.keys(nextMap).length} cuts for ${scCode}`);
  };

  const buildAndSubmitBlueprintSheet = (openPreviewModal: boolean) => {
    const eng = engineRef.current;
    if (!eng || !eng.stageGraph) return;

    const blueprintCanvas = renderFiveViewLocationBlueprintCanvas({
      renderer: eng.renderer,
      scene: eng.scene,
      location: locationSpec,
      actorsGroup: eng.stageGraph.actorsGroup,
      walls: eng.stageGraph.walls,
      zoneKey: blueprintZoneTarget,
      sheetWidth: 1920,
      sheetHeight: 1080,
    });
    const dataUrl = blueprintCanvas.toDataURL('image/png');
    const subjectSlug =
      blueprintZoneTarget === 'all' ? locationSpec.locationKey : blueprintZoneTarget;
    const canonicalRelPath = buildCanonicalPlateRelPath({
      category: 'scene',
      subject: subjectSlug,
      look: '5View_Blueprint',
      clock: 'DAY',
      ext: 'png',
    });

    const targetZoneObj =
      blueprintZoneTarget !== 'all'
        ? locationSpec.zones.find((z) => z.zoneKey === blueprintZoneTarget)
        : null;
    const zoneLabel = targetZoneObj
      ? targetZoneObj.zoneLabel
      : `${locationSpec.locationName} (All Connected Zones)`;
    const tracePrompt = `Trace this exact 5-View architectural blueprint (${zoneLabel}) 1-for-1 into a hand-painted 1980s Studio Ghibli background master sheet on #FAF5E8 warm cel animation paper. Keep every doorway opening, casement window sash, oak furniture proportion, and uninhabited floorplan sightline identical. Uninhabited architectural set plate only (zero people, zero pets, zero floating labels).`;

    const updatedLoc: StageLocationLayoutSpec = {
      ...locationSpec,
      blueprintSubmittedAtIso: new Date().toISOString(),
    };
    setLocationSpec(updatedLoc);
    onSaveStageState({
      locationKey: updatedLoc.locationKey,
      locationSpec: updatedLoc,
      lockedShotsByShotId: sceneShotsById,
      blueprintPngDataUrl: dataUrl,
      blueprintCanonicalRelPath: canonicalRelPath,
    });
    eng.requestRender();
    setStatusMessage(`Submitted 5-View #FAF5E8 Blueprint -> ${canonicalRelPath}`);

    if (openPreviewModal) {
      setBlueprintPreviewModal({
        dataUrl,
        canonicalRelPath,
        tracePrompt,
        zoneLabel,
      });
    }
  };

  const handleDownloadBlueprintPng = async () => {
    if (!blueprintPreviewModal) return;
    const res = await fetch(blueprintPreviewModal.dataUrl);
    const buf = new Uint8Array(await res.arrayBuffer());
    const fileName =
      blueprintPreviewModal.canonicalRelPath.split('/').pop() ||
      `${scCode}_5View_Blueprint.png`;
    downloadBinaryBytes(buf, fileName, 'image/png');
    setStatusMessage(`Downloaded ${fileName}`);
  };

  const handleExportSceneFrameBakeZip = async () => {
    if (isExportingZip) return;
    const eng = engineRef.current;
    setIsExportingZip(true);
    setStatusMessage(`Bundling ${scCode}_FrameBake_Packet.zip...`);

    try {
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));

      const orderedShots = Object.values(sceneShotsById).sort(
        (a, b) => a.shotNumber - b.shotNumber,
      );
      const exportW = eng?.isSoftwareGl ? 640 : 1280;
      const exportH = eng?.isSoftwareGl ? 360 : 720;

      const capturedCanvases: Array<{
        shot: LockedShotStageRecord;
        cleanCanvas?: HTMLCanvasElement;
        directorArrowsCanvas?: HTMLCanvasElement;
      }> = [];

      for (const shot of orderedShots) {
        if (eng) {
          eng.controlsRig.shotCamera.position.set(
            shot.camera.markA.pos[0],
            shot.camera.markA.pos[1],
            shot.camera.markA.pos[2],
          );
          eng.controlsRig.shotTarget.set(
            shot.camera.markA.target[0],
            shot.camera.markA.target[1],
            shot.camera.markA.target[2],
          );
          eng.controlsRig.shotCamera.lookAt(eng.controlsRig.shotTarget);
          if (eng.stageGraph) {
            updateSmartWallCutaway({
              walls: eng.stageGraph.walls,
              camera: eng.controlsRig.shotCamera,
              orbitTarget: eng.controlsRig.shotTarget,
              cutawayEnabled: shot.camera.cutawayEnabled,
            });
          }
          const cap = captureStageShotPngCanvases({
            renderer: eng.renderer,
            scene: eng.scene,
            camera: eng.controlsRig.shotCamera,
            focalMm: shot.camera.focalMm,
            directorArrows: shot.directorArrows,
            targetWidth: exportW,
            targetHeight: exportH,
            skipDataUrls: true,
          });
          capturedCanvases.push({
            shot,
            cleanCanvas: cap.cleanCanvas,
            directorArrowsCanvas: cap.directorArrowsCanvas,
          });
        } else {
          capturedCanvases.push({ shot });
        }
      }

      if (eng) {
        eng.syncCanvasSize();
        eng.controlsRig.startCameraGlide(
          activeShotRecord.camera.markA.pos,
          activeShotRecord.camera.markA.target,
          effectiveFocalMm,
        );
      }

      const shotEntries = await Promise.all(
        capturedCanvases.map(async ({ shot, cleanCanvas, directorArrowsCanvas }) => {
          const [pngBytes, arrowBytes] = await Promise.all([
            cleanCanvas ? canvasToPngBytes(cleanCanvas) : Promise.resolve(undefined),
            directorArrowsCanvas
              ? canvasToPngBytes(directorArrowsCanvas)
              : Promise.resolve(undefined),
          ]);
          return {
            shotId: shot.shotId,
            sceneNumber: shot.sceneNumber,
            shotNumber: shot.shotNumber,
            stageRefPngBytes: pngBytes,
            directorArrowsPngBytes: arrowBytes,
            keyframeBakePrompt: shot.nanoBananaKeyframePrompt,
            flowInputMode: shot.flowInputMode,
            transitionBridge: shot.transitionBridge,
            referencedPlateHandles: shot.actors.map((a) => a.handle),
          };
        }),
      );

      const packet = buildSceneFrameBakeZipPacket({
        projectTitle: project.projectTitle,
        sceneNumber: activeSceneNumber,
        sceneTitle:
          activeSceneSpec?.slugline ||
          activeSceneSpec?.title ||
          `Scene ${activeSceneNumber}`,
        lineageNode,
        shots: shotEntries,
      });

      downloadBinaryBytes(packet.zipBytes, packet.zipFilename, 'application/zip');
      setStatusMessage(
        `Exported ${packet.zipFilename} (${packet.includedFiles.length} files).`,
      );
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleExportStageGlb = async () => {
    if (glbBusy) return;
    const eng = engineRef.current;
    if (!eng?.stageGraph) {
      setStatusMessage('3D stage not ready for .glb export');
      return;
    }
    setGlbBusy(true);
    const fileName = `${activeShotId}_${locationSpec.locationKey}.glb`;
    setStatusMessage(`Exporting ${fileName}...`);
    try {
      const blob = await exportStageSceneToGlbBlob(eng.stageGraph.root);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      downloadBinaryBytes(bytes, fileName, 'model/gltf-binary');
      setStatusMessage(`Exported ${fileName} (${Math.max(1, Math.round(bytes.byteLength / 1024))} KB)`);
    } catch {
      setStatusMessage(`Unable to export ${fileName}`);
    } finally {
      setGlbBusy(false);
    }
  };

  // Director Motion Arrow SVG drawing handlers (`#FF00FF`, mapped 1:1 inside the exact 16:9 Passepartout frame)
  const arrowsBrushActive = activeTool === 'annotate';

  const handleArrowPointerDown = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (!arrowsBrushActive) return;
    const svg = arrowSvgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const nx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    const startPt: [number, number] = [Number(nx.toFixed(3)), Number(ny.toFixed(3))];
    drawingStrokeRef.current = [startPt];
    setLiveArrowPoints([startPt]);
  };

  const handleArrowPointerMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (!drawingStrokeRef.current || !arrowsBrushActive) return;
    const svg = arrowSvgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const nx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    const pt: [number, number] = [Number(nx.toFixed(3)), Number(ny.toFixed(3))];
    drawingStrokeRef.current.push(pt);
    setLiveArrowPoints([...drawingStrokeRef.current]);
  };

  const handleArrowPointerUp = () => {
    const pts = drawingStrokeRef.current;
    drawingStrokeRef.current = null;
    setLiveArrowPoints(null);
    if (!pts || pts.length < 2) return;
    recordUndoSnapshot();
    const newStroke: StageDirectorArrowStroke = {
      id: `arr_${Date.now().toString(36)}`,
      pointsNdc: pts,
      colorHex: '#FF00FF',
    };
    setSceneShotsById((prev) => ({
      ...prev,
      [activeShotId]: {
        ...activeShotRecord,
        directorArrows: [...(activeShotRecord.directorArrows ?? []), newStroke],
      },
    }));
  };

  const handleClearArrows = () => {
    recordUndoSnapshot();
    setSceneShotsById((prev) => ({
      ...prev,
      [activeShotId]: {
        ...activeShotRecord,
        directorArrows: [],
      },
    }));
  };

  const activeZoneObj =
    locationSpec.zones.find((z) => z.zoneKey === activeShotRecord.activeZoneKey) ??
    locationSpec.zones[0];
  const effectiveVfovDeg = primeFocalMmToVerticalFovDeg(effectiveFocalMm).toFixed(1);
  const smpteTimecode = formatStageSmpteTimecode(selectedShotNumber - 1, markScrubT, 15, 24);

  const heroPropsList = useMemo(
    () => combinedStageProps.filter((p) => p.isSingletonSnoopy || p.isHeroVehicle || !p.isFurnitureBase),
    [combinedStageProps],
  );
  const furniturePropsList = useMemo(
    () => combinedStageProps.filter((p) => p.isFurnitureBase && !p.isSingletonSnoopy && !p.isHeroVehicle),
    [combinedStageProps],
  );

  const activeCamMark =
    markScrubT >= 0.5 ? activeShotRecord.camera.markB : activeShotRecord.camera.markA;

  const activeRoomPlate = useMemo(
    () =>
      resolveRoomLinkedSetPlate({
        sceneNumber: activeSceneNumber,
        shotId: activeShotId,
        zoneLabel: activeZoneObj?.zoneLabel ?? locationSpec.locationName,
        zoneWidthM: activeZoneObj?.widthM,
        zoneDepthM: activeZoneObj?.depthM,
        ceilingHeightM: activeZoneObj?.ceilingHeightM,
        canonicalLocationName: locationSpec.locationName,
        shotSlot1: project.shotManualSlotLinksByShotId?.[activeShotId]?.[1] ?? null,
        sceneSlot1: project.sceneManualSlotLinksByScene?.[activeSceneNumber]?.[1] ?? null,
        linkedPlates: Object.values(project.linkedPlatesById ?? {}),
      }),
    [
      activeSceneNumber,
      activeShotId,
      activeZoneObj?.ceilingHeightM,
      activeZoneObj?.depthM,
      activeZoneObj?.widthM,
      activeZoneObj?.zoneLabel,
      locationSpec.locationName,
      project.linkedPlatesById,
      project.sceneManualSlotLinksByScene,
      project.shotManualSlotLinksByShotId,
    ],
  );

  return (
    <div
      role="dialog"
      aria-label="Three.js Storyboard and Blueprint Stage"
      data-testid="threejs-storyboard-stage-modal"
      className="fixed inset-0 z-50 flex flex-col bg-[#0b0c0e] text-[#e6e8ec] select-none"
    >
      {/* Calm 38px Studio Top Bar (Solid #121417 — uncluttered, single #2d81ff CTA, secondary options in View menu) */}
      <header
        data-testid="stage-slim-topbar"
        className="h-9.5 relative z-30 flex items-center justify-between gap-2 px-2.5 bg-[#121417] border-b border-white/15 shrink-0"
      >
        {/* Left: Outliner Toggle (`N`) + Scene/Room + Undo/Redo */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="stage-toggle-shelf-btn"
            aria-pressed={shelfOpen}
            title="Toggle Outliner & Properties Sidebar (N)"
            onClick={() => setShelfOpen((prev) => !prev)}
            className={`h-6 px-2 text-[11px] font-mono rounded-[3px] border whitespace-nowrap transition-colors ${
              shelfOpen
                ? 'bg-[#1f2633] text-white border-white/30'
                : 'bg-[#171a1f] text-white/70 border-white/15 hover:text-white'
            }`}
          >
            Outliner
          </button>

          <button
            type="button"
            data-testid="stage-copy-shot-name-btn"
            onClick={() => void handleCopyActiveShotName()}
            aria-label={`Copy shot name ${activeShotId} for clip naming`}
            title={`Copy shot name "${activeShotId}" for clip file management`}
            className={`inline-flex h-6 items-center gap-1.5 rounded-[3px] border px-2 font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap transition-colors ${
              copiedShotName
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                : 'border-white/15 bg-[#171a1f] text-white hover:border-white/30 hover:bg-[#1f242c]'
            }`}
          >
            <span>{activeShotId}</span>
            {copiedShotName ? (
              <>
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                <span className="font-sans text-[10px] font-medium text-emerald-300">Copied</span>
              </>
            ) : (
              <Copy className="h-3 w-3 opacity-70" aria-hidden="true" />
            )}
          </button>

          <label htmlFor="stage-zone-select" className="sr-only">
            Active Room or Zone
          </label>
          <select
            id="stage-zone-select"
            aria-label="Active Room or Zone"
            value={activeShotRecord.activeZoneKey}
            onChange={(e) => handleSetActiveZone(e.target.value)}
            className="h-6 px-1.5 text-[11px] bg-[#171a1f] text-white border border-white/15 rounded-[3px] max-w-[152px]"
          >
            {locationSpec.zones.map((z) => (
              <option key={z.zoneKey} value={z.zoneKey}>
                {z.zoneLabel}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-0.5 pl-1 border-l border-white/10">
            <button
              type="button"
              aria-label="Undo Stage Action"
              title="Undo Stage Action (Ctrl/Cmd+Z)"
              disabled={historyCounts.undoCount === 0}
              onClick={handleStageUndo}
              className="h-6 px-1.5 text-[11px] font-mono bg-[#171a1f] hover:bg-[#1f232a] disabled:opacity-35 text-white/85 border border-white/15 rounded-[3px] whitespace-nowrap"
            >
              ↶
            </button>
            <button
              type="button"
              aria-label="Redo Stage Action"
              title="Redo Stage Action (Ctrl/Cmd+Shift+Z)"
              disabled={historyCounts.redoCount === 0}
              onClick={handleStageRedo}
              className="h-6 px-1.5 text-[11px] font-mono bg-[#171a1f] hover:bg-[#1f232a] disabled:opacity-35 text-white/85 border border-white/15 rounded-[3px] whitespace-nowrap"
            >
              ↷
            </button>
          </div>
        </div>

        {/* Center: Stage/Blueprint + Cam(0)/Free + Lens + Calm `View ▾` Options Popover */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-0.5 p-0.5 bg-[#0b0c0e] border border-white/15 rounded-[3px]">
            <button
              type="button"
              aria-label="People: ON"
              onClick={() => setPeopleVisible(true)}
              className={`h-5 px-2 text-[11px] font-medium rounded-[2px] whitespace-nowrap transition-colors ${
                peopleVisible
                  ? 'bg-[#171a1f] text-white border border-white/25'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              Stage
            </button>
            <button
              type="button"
              aria-label="People: OFF (Blueprint)"
              onClick={() => setPeopleVisible(false)}
              className={`h-5 px-2 text-[11px] font-medium rounded-[2px] whitespace-nowrap transition-colors ${
                !peopleVisible
                  ? 'bg-[#171a1f] text-amber-200 border border-amber-300/35'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              Blueprint
            </button>
          </div>

          <div
            className="flex items-center gap-0.5 p-0.5 bg-[#0b0c0e] border border-white/15 rounded-[3px]"
            role="group"
            aria-label="Camera view mode"
          >
            <button
              type="button"
              title="Through-the-Lens 16:9 Shot Camera View (0)"
              onClick={() => setViewCameraMode('lens')}
              className={`h-5 px-2 text-[11px] rounded-[2px] whitespace-nowrap transition-colors ${
                viewCameraMode === 'lens'
                  ? 'bg-[#171a1f] text-white border border-white/25'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              Cam (0)
            </button>
            <button
              type="button"
              title="Free Perspective Director View (0)"
              onClick={() => setViewCameraMode('director')}
              className={`h-5 px-2 text-[11px] rounded-[2px] whitespace-nowrap transition-colors ${
                viewCameraMode === 'director'
                  ? 'bg-[#171a1f] text-amber-200 border border-amber-300/35'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              Free
            </button>
          </div>

          {peopleVisible && (
            <select
              aria-label="Prime lens focal length"
              title="Prime lens focal length"
              value={effectiveFocalMm}
              onChange={(e) =>
                handleSetPrimeFocal(Number(e.target.value) as (typeof PRIME_FOCAL_LENGTHS)[number])
              }
              className="h-6 px-1.5 text-[11px] font-mono tabular-nums bg-[#171a1f] text-white border border-white/20 rounded-[3px]"
            >
              {PRIME_FOCAL_LENGTHS.map((mm) => (
                <option key={mm} value={mm}>
                  {mm}mm
                </option>
              ))}
            </select>
          )}

          {/* Secondary Viewport & Batch Options Popover */}
          <div ref={viewMenuRef} className="relative">
            <button
              type="button"
              data-testid="stage-view-menu-btn"
              aria-expanded={viewMenuOpen}
              aria-haspopup="menu"
              onClick={() => setViewMenuOpen((prev) => !prev)}
              className={`h-6 px-2 text-[11px] font-medium rounded-[3px] border whitespace-nowrap transition-colors ${
                viewMenuOpen
                  ? 'bg-[#1f2633] text-white border-white/35'
                  : 'bg-[#171a1f] text-white/80 border-white/15 hover:text-white'
              }`}
            >
              View ▾
            </button>

            {viewMenuOpen && (
              <div
                role="menu"
                data-testid="stage-view-menu"
                aria-label="Viewport display and batch options"
                className="absolute right-0 top-8 w-56 p-2 bg-[#121417] border border-white/20 rounded-[3px] shadow-xl space-y-2 z-40"
              >
                {peopleVisible && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono text-white/50">Actor Style</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'rig', label: 'Clay' },
                          { id: 'plate_cutout', label: 'Cutout' },
                          { id: 'both', label: 'Both' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={actorDisplayMode === mode.id}
                          onClick={() => setActorDisplayMode(mode.id)}
                          className={`h-6 text-[10.5px] rounded-[2px] border transition-colors ${
                            actorDisplayMode === mode.id
                              ? 'bg-[#1f2633] text-white border-sky-400/50 font-medium'
                              : 'bg-[#171a1f] text-white/70 border-white/10 hover:text-white'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1 pt-1 border-t border-white/10">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={cutawayEnabled}
                    onClick={handleToggleCutaway}
                    className="w-full h-6 px-2 text-[11px] rounded-[2px] bg-[#171a1f] hover:bg-[#1f232a] text-white/85 border border-white/10 flex items-center justify-between"
                  >
                    <span>Wall Cutaway (Alt+Z)</span>
                    <span className="font-mono text-[10px] text-white/60">
                      {cutawayEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  {peopleVisible && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={overlaysVisible}
                      onClick={() => {
                        setOverlaysVisible((prev) => !prev);
                        engineRef.current?.requestRender();
                      }}
                      className="w-full h-6 px-2 text-[11px] rounded-[2px] bg-[#171a1f] hover:bg-[#1f232a] text-white/85 border border-white/10 flex items-center justify-between"
                    >
                      <span>Overlays &amp; Gizmos</span>
                      <span className="font-mono text-[10px] text-white/60">
                        {overlaysVisible ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={setFurnitureLocked}
                    onClick={() => setSetFurnitureLocked((prev) => !prev)}
                    className="w-full h-6 px-2 text-[11px] rounded-[2px] bg-[#171a1f] hover:bg-[#1f232a] text-white/85 border border-white/10 flex items-center justify-between"
                  >
                    <span>Set Furniture</span>
                    <span className="font-mono text-[10px] text-amber-200/85">
                      {setFurnitureLocked ? 'Locked' : 'Unlocked'}
                    </span>
                  </button>
                  {peopleVisible && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={lockCameraToView}
                      onClick={() => setLockCameraToView((prev) => !prev)}
                      className="w-full h-6 px-2 text-[11px] rounded-[2px] bg-[#171a1f] hover:bg-[#1f232a] text-white/85 border border-white/10 flex items-center justify-between"
                    >
                      <span>Lock Camera to View</span>
                      <span className="font-mono text-[10px] text-white/60">
                        {lockCameraToView ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}
                </div>

                {peopleVisible && (
                  <div className="pt-1 border-t border-white/10">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        handleBatchLockAllCuts();
                        setViewMenuOpen(false);
                      }}
                      className="w-full h-6 px-2 text-[11px] font-medium rounded-[2px] bg-[#171a1f] hover:bg-[#1f232a] text-white/90 border border-white/15 text-left"
                    >
                      Lock All ({totalCuts} Cuts)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: 1-Click AI Frame Snapshot + Lock + Single #2d81ff Primary CTA + Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          {peopleVisible && (
            <button
              type="button"
              data-testid="stage-copy-frame-btn"
              disabled={snapshotBusy}
              title={`Copy clean 16:9 ${activeShotId} frame PNG to clipboard for AI generation`}
              onClick={() => void handleCopyFrameForAi()}
              className="h-6 px-2 text-[11px] font-medium bg-[#171a1f] hover:bg-[#1f232a] disabled:opacity-60 text-white border border-white/20 rounded-[3px] whitespace-nowrap"
            >
              {snapshotBusy ? 'Snap…' : 'Copy Frame'}
            </button>
          )}
          {peopleVisible && (
            <button
              type="button"
              data-testid="stage-save-png-btn"
              disabled={snapshotBusy}
              title={`Download clean 16:9 ${activeShotId}_StageFrame.png`}
              onClick={() => void handleSaveFramePng()}
              className="h-6 px-2 text-[11px] font-medium bg-[#171a1f] hover:bg-[#1f232a] disabled:opacity-60 text-white/90 border border-white/15 rounded-[3px] whitespace-nowrap"
            >
              Save PNG
            </button>
          )}
          {peopleVisible && (
            <button
              type="button"
              data-testid="stage-lock-shot-btn"
              title={`Lock ${activeShotId} 3D stage composition`}
              onClick={handleLockActiveShot}
              className="h-6 px-2 text-[11px] font-medium bg-[#171a1f] hover:bg-[#1f232a] text-white/90 border border-white/15 rounded-[3px] whitespace-nowrap"
            >
              Lock Shot
            </button>
          )}

          {peopleVisible ? (
            <button
              type="button"
              data-testid="stage-export-scene-zip-btn"
              disabled={isExportingZip}
              onClick={() => void handleExportSceneFrameBakeZip()}
              className="h-6 px-2.5 text-[11px] font-semibold bg-[#2d81ff] hover:bg-[#1d71ef] disabled:opacity-60 text-white rounded-[3px] whitespace-nowrap"
            >
              {isExportingZip ? 'Bundling…' : 'Export .zip'}
            </button>
          ) : (
            <button
              type="button"
              data-testid="stage-submit-blueprint-btn"
              onClick={() => buildAndSubmitBlueprintSheet(true)}
              className="h-6 px-2.5 text-[11px] font-semibold bg-[#2d81ff] hover:bg-[#1d71ef] text-white rounded-[3px] whitespace-nowrap"
            >
              Submit Blueprint
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close 3D Storyboard Stage"
            data-testid="stage-close-btn"
            className="h-6 px-2 text-[11px] font-medium bg-[#171a1f] hover:bg-[#1f232a] text-white/80 border border-white/15 rounded-[3px] whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </header>

      {/* Main Split: Collapsible 256px Blender Outliner & N-Panel Properties Drawer + Unobstructed >80% Pure 3D Viewport */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {shelfOpen && (
          <aside
            data-testid="stage-asset-shelf"
            aria-label="Blender Outliner and Properties Drawer"
            className="w-[256px] shrink-0 bg-[#121417] border-r border-white/15 flex flex-col min-h-0"
          >
            {/* 2 Mode Tabs: Scene (Outliner + N-Panel Properties) | + Add (Shift+A Asset Browser) */}
            <div className="grid grid-cols-2 gap-1 p-1.5 border-b border-white/15 bg-[#0b0c0e] shrink-0">
              <button
                type="button"
                onClick={() => setSidebarTab('scene')}
                className={`h-6 px-2 text-[11px] font-medium rounded-[3px] whitespace-nowrap transition-colors ${
                  sidebarTab === 'scene'
                    ? 'bg-[#1f2633] text-white border border-white/30'
                    : 'bg-[#171a1f] text-white/65 border border-white/10 hover:text-white'
                }`}
              >
                Scene (N)
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('add')}
                className={`h-6 px-2 text-[11px] font-medium rounded-[3px] whitespace-nowrap transition-colors ${
                  sidebarTab === 'add'
                    ? 'bg-[#1f2633] text-white border border-white/30'
                    : 'bg-[#171a1f] text-white/65 border border-white/10 hover:text-white'
                }`}
              >
                + Add (⇧A)
              </button>
            </div>

            {sidebarTab === 'scene' ? (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {/* Top Half: Blender Scene Outliner */}
                <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-2 border-b border-white/15">
                  <div className="flex items-center justify-between px-1 text-[10.5px] font-mono text-white/55">
                    <span>Outliner · {activeShotId}</span>
                    <button
                      type="button"
                      onClick={handleResetActiveShot}
                      className="text-white/65 hover:text-white underline whitespace-nowrap"
                    >
                      Reset Shot
                    </button>
                  </div>

                  {/* Shot Camera Outliner Entry */}
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={handleDeselectEntity}
                      className={`w-full px-2 py-1 text-left text-[11px] rounded-[3px] border flex items-center justify-between gap-1.5 transition-colors ${
                        !selectedEntity
                          ? 'bg-[#1f2633] text-amber-200 border-amber-300/45 font-medium'
                          : 'bg-[#171a1f] text-white/80 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <span className="truncate">Shot Camera · {effectiveFocalMm}mm</span>
                      <span className="font-mono text-[9.5px] text-white/55 shrink-0">
                        {viewCameraMode === 'lens' ? 'ACTIVE (0)' : '0'}
                      </span>
                    </button>
                  </div>

                  {/* Cast Outliner Group */}
                  {peopleVisible && (
                    <div className="space-y-1">
                      <div className="px-1 text-[10px] font-mono text-white/50 flex items-center justify-between">
                        <span>Cast ({activeShotRecord.actors.length})</span>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveBucket('characters');
                            setSidebarTab('add');
                          }}
                          className="text-white/65 hover:text-white whitespace-nowrap"
                        >
                          + Cast
                        </button>
                      </div>
                      {activeShotRecord.actors.map((actor) => {
                        const isSel =
                          selectedEntity?.stageKind === 'actor' &&
                          selectedEntity.id === actor.actorId;
                        const activePose = normalizeStagePoseId(
                          markScrubT >= 0.5 ? actor.markB.pose : actor.markA.pose,
                        );
                        return (
                          <div key={actor.actorId} className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleSelectEntityById('actor', actor.actorId)}
                              className={`flex-1 min-w-0 px-2 py-1 text-left text-[11px] rounded-[3px] border flex items-center justify-between gap-1 transition-colors ${
                                isSel
                                  ? 'bg-[#1f2633] text-white border-sky-400/55 font-medium'
                                  : 'bg-[#171a1f] text-white/85 border-white/10 hover:border-white/25'
                              }`}
                            >
                              <span className="truncate">
                                {actor.displayName.split('(')[0]?.trim()}
                              </span>
                              <span className="font-mono text-[9.5px] text-white/50 shrink-0">
                                {activePose}
                              </span>
                            </button>
                            <button
                              type="button"
                              title={`Frame ${actor.displayName} (.)`}
                              aria-label={`Frame ${actor.displayName}`}
                              onClick={() => handleSelectEntityById('actor', actor.actorId, true)}
                              className="h-6 px-1.5 text-[10px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/70 hover:text-white border border-white/10 rounded-[3px] shrink-0"
                            >
                              ◎
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Active Props & Vehicles Outliner Group */}
                  <div className="space-y-1">
                    <div className="px-1 text-[10px] font-mono text-white/50 flex items-center justify-between">
                      <span>Props ({heroPropsList.length})</span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveBucket('objects');
                          setSidebarTab('add');
                        }}
                        className="text-white/65 hover:text-white whitespace-nowrap"
                      >
                        + Prop
                      </button>
                    </div>
                    {heroPropsList.map((prop) => {
                      const isSel =
                        selectedEntity?.stageKind === 'prop' &&
                        selectedEntity.id === prop.propId;
                      return (
                        <button
                          key={prop.propId}
                          type="button"
                          onClick={() => handleSelectEntityById('prop', prop.propId)}
                          className={`w-full px-2 py-1 text-left text-[10.5px] rounded-[3px] border flex items-center justify-between gap-1 transition-colors ${
                            isSel
                              ? 'bg-[#1f2633] text-white border-sky-400/55 font-medium'
                              : 'bg-[#171a1f] text-white/80 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <span className="truncate">{prop.label}</span>
                          <span className="font-mono text-[9.5px] text-white/45 shrink-0">
                            {prop.isSingletonSnoopy ? '1/1' : 'prop'}
                          </span>
                        </button>
                      );
                    })}

                    {furniturePropsList.length > 0 && (
                      <div className="pt-0.5 space-y-1">
                        <div className="flex items-center justify-between gap-1 px-1">
                          <button
                            type="button"
                            aria-expanded={showFurnitureInOutliner}
                            onClick={() => setShowFurnitureInOutliner((prev) => !prev)}
                            className="text-left text-[10px] font-mono text-white/55 hover:text-white flex items-center gap-1"
                          >
                            <span>{showFurnitureInOutliner ? '▾' : '▸'}</span>
                            <span>Set Furniture ({furniturePropsList.length})</span>
                          </button>
                          <button
                            type="button"
                            data-testid="stage-set-lock-btn"
                            aria-pressed={setFurnitureLocked}
                            title={
                              setFurnitureLocked
                                ? 'Set furniture is locked so clicking/orbiting never moves tables, beds, or chairs'
                                : 'Set furniture unlocked — click furniture to select and move'
                            }
                            onClick={() => setSetFurnitureLocked((prev) => !prev)}
                            className={`h-5 px-1.5 text-[9.5px] font-mono rounded-[2px] border whitespace-nowrap ${
                              setFurnitureLocked
                                ? 'bg-[#171a1f] text-amber-200/90 border-amber-300/35'
                                : 'bg-[#1f2633] text-white border-white/30'
                            }`}
                          >
                            {setFurnitureLocked ? 'Locked' : 'Unlocked'}
                          </button>
                        </div>
                        {showFurnitureInOutliner && (
                          <div className="mt-1 space-y-1">
                            {furniturePropsList.map((prop) => {
                              const isSel =
                                selectedEntity?.stageKind === 'prop' &&
                                selectedEntity.id === prop.propId;
                              return (
                                <button
                                  key={prop.propId}
                                  type="button"
                                  onClick={() => handleSelectEntityById('prop', prop.propId)}
                                  className={`w-full px-2 py-1 text-left text-[10.5px] rounded-[3px] border flex items-center justify-between gap-1 transition-colors ${
                                    isSel
                                      ? 'bg-[#1f2633] text-white border-sky-400/55'
                                      : 'bg-[#171a1f] text-white/70 border-white/10 hover:border-white/25'
                                  }`}
                                >
                                  <span className="truncate">{prop.label}</span>
                                  <span className="font-mono text-[9.5px] text-white/40 shrink-0">
                                    set
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Half: Blender N-Panel Item / Camera Properties */}
                <div
                  data-testid="stage-npanel-properties"
                  className="p-2 bg-[#0f1115] overflow-y-auto max-h-[56%] space-y-2 shrink-0"
                >
                  {peopleVisible && selectedEntity ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-sky-300 truncate">
                          {selectedEntity.label.split('(')[0]?.trim()}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title="Frame Selected (.)"
                            onClick={handleFrameSelectedOrZone}
                            className="h-5 px-1.5 text-[10px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/80 border border-white/15 rounded-[2px]"
                          >
                            Frame
                          </button>
                          <button
                            type="button"
                            title="Point Shot Camera at selection"
                            onClick={handleAimCameraAtSelected}
                            className="h-5 px-1.5 text-[10px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/80 border border-white/15 rounded-[2px]"
                          >
                            Aim
                          </button>
                          {!selectedEntity.isFixedProp && (
                            <button
                              type="button"
                              title="Remove from shot (X)"
                              onClick={handleRemoveSelectedEntity}
                              className="h-5 px-1.5 text-[10px] font-mono bg-[#171a1f] hover:bg-[#2a171a] text-rose-300 border border-rose-400/25 rounded-[2px]"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Quick Director Blocking Actions: Move Gizmo (G) | Rotate (R) | Face Lens */}
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={() => setActiveTool('translate')}
                          className={`h-6 text-[10px] font-mono rounded-[3px] border transition-colors ${
                            activeTool === 'translate'
                              ? 'bg-[#1f2633] text-white border-sky-400/55 font-medium'
                              : 'bg-[#171a1f] text-white/80 border-white/15 hover:text-white'
                          }`}
                        >
                          Move (G)
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTool('rotate')}
                          className={`h-6 text-[10px] font-mono rounded-[3px] border transition-colors ${
                            activeTool === 'rotate'
                              ? 'bg-[#1f2633] text-white border-sky-400/55 font-medium'
                              : 'bg-[#171a1f] text-white/80 border-white/15 hover:text-white'
                          }`}
                        >
                          Turn (R)
                        </button>
                        <button
                          type="button"
                          title="Rotate selected subject to face active Shot Camera"
                          onClick={handleFaceSelectedAtCamera}
                          className="h-6 text-[10px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/85 border border-white/15 rounded-[3px]"
                        >
                          Face Lens
                        </button>
                      </div>

                      {/* Editable Numeric Transform X / Y / Z / Yaw° (`tabular-nums`) */}
                      <div className="grid grid-cols-2 gap-1 font-mono text-[10.5px] tabular-nums">
                        <label className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-[#0b0c0e] border border-white/15 rounded-[3px]">
                          <span className="text-rose-300/90">X</span>
                          <input
                            type="number"
                            aria-label="Location X meters"
                            step={0.1}
                            value={selectedEntity.x}
                            onChange={(e) => handleNumericTransformChange('x', e.target.value)}
                            className="w-16 text-right bg-transparent text-white focus:outline-none tabular-nums"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-[#0b0c0e] border border-white/15 rounded-[3px]">
                          <span className="text-emerald-300/90">Y</span>
                          <input
                            type="number"
                            aria-label="Elevation Y meters"
                            step={0.05}
                            value={selectedEntity.y}
                            onChange={(e) => handleNumericTransformChange('y', e.target.value)}
                            className="w-16 text-right bg-transparent text-white focus:outline-none tabular-nums"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-[#0b0c0e] border border-white/15 rounded-[3px]">
                          <span className="text-sky-300/90">Z</span>
                          <input
                            type="number"
                            aria-label="Depth Z meters"
                            step={0.1}
                            value={selectedEntity.z}
                            onChange={(e) => handleNumericTransformChange('z', e.target.value)}
                            className="w-16 text-right bg-transparent text-white focus:outline-none tabular-nums"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-[#0b0c0e] border border-white/15 rounded-[3px]">
                          <span className="text-amber-200/90">Yaw°</span>
                          <input
                            type="number"
                            aria-label="Yaw rotation degrees"
                            step={5}
                            value={selectedEntity.yawDeg}
                            onChange={(e) => handleNumericTransformChange('yawDeg', e.target.value)}
                            className="w-16 text-right bg-transparent text-white focus:outline-none tabular-nums"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        <button
                          type="button"
                          onClick={() => handleRotateSelectedEntity(-15)}
                          className="h-6 text-[10px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/85 border border-white/15 rounded-[3px]"
                        >
                          ↺ 15°
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRotateSelectedEntity(15)}
                          className="h-6 text-[10px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/85 border border-white/15 rounded-[3px]"
                        >
                          ↻ 15°
                        </button>
                        <button
                          type="button"
                          title="Reset Position to Zone Center (Alt+G)"
                          onClick={handleResetSelectedLocation}
                          className="h-6 text-[10px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/75 border border-white/15 rounded-[3px]"
                        >
                          Alt+G
                        </button>
                        <button
                          type="button"
                          title="Reset Rotation to 0° (Alt+R)"
                          onClick={handleResetSelectedRotation}
                          className="h-6 text-[10px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/75 border border-white/15 rounded-[3px]"
                        >
                          Alt+R
                        </button>
                      </div>

                      {/* Clean 2-Column 10-Pose Grid for Human Characters */}
                      {selectedEntity.isHumanActor && (
                        <div className="space-y-1 pt-1 border-t border-white/10">
                          <div className="text-[10px] font-mono text-white/55">
                            Pose ({markScrubT >= 0.5 ? 'Mark B' : 'Mark A'})
                          </div>
                          <div
                            className="grid grid-cols-2 gap-1"
                            role="group"
                            aria-label="Character cinema pose presets"
                          >
                            {STAGE_POSE_PRESETS.map((pose) => (
                              <button
                                key={pose.id}
                                type="button"
                                onClick={() => handleApplyActorPose(pose.id)}
                                className={`h-6 px-2 text-left text-[10.5px] rounded-[3px] border whitespace-nowrap truncate transition-colors ${
                                  selectedEntity.pose === pose.id
                                    ? 'bg-[#1f2633] text-white border-sky-400/55 font-medium'
                                    : 'bg-[#171a1f] text-white/70 border-white/10 hover:text-white'
                                }`}
                              >
                                {pose.shortLabel}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    /* Camera & View Properties N-Panel (default when Shot Camera / empty space is active) */
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-amber-200">
                          Shot Camera ({markScrubT >= 0.5 ? 'Mark B' : 'Mark A'})
                        </span>
                        <span className="font-mono text-[10px] tabular-nums text-white/55">
                          {effectiveFocalMm}mm · {effectiveVfovDeg}°
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-pressed={lockCameraToView}
                        onClick={() => setLockCameraToView((prev) => !prev)}
                        className={`w-full h-6 px-2 text-[10.5px] rounded-[3px] border flex items-center justify-between transition-colors ${
                          lockCameraToView
                            ? 'bg-[#1f2633] text-white border-white/30'
                            : 'bg-[#171a1f] text-white/65 border-white/15 hover:text-white'
                        }`}
                      >
                        <span>Lock Camera to View</span>
                        <span className="font-mono text-[10px]">
                          {lockCameraToView ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      {/* 1-Click Director Shot Framing (Zero Camera Wrestling) */}
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono text-white/55">
                          Director Framing
                        </div>
                        <div
                          data-testid="stage-director-framing-grid"
                          className="grid grid-cols-3 gap-1"
                        >
                          {DIRECTOR_SHOT_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              title={preset.title}
                              onClick={() => handleApplyDirectorShotPreset(preset.id)}
                              className="h-6 px-1 text-[10px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/85 border border-white/15 rounded-[3px] whitespace-nowrap"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Linked Room Set Plate Foundation (Ready for Set-Plate-Driven Room Modeling) */}
                      <div
                        data-testid="stage-room-plate-card"
                        className="p-1.5 bg-[#0b0c0e] border border-white/15 rounded-[3px] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                          <span className="text-white/75 truncate">Room Set Plate</span>
                          <span className="text-white/45 shrink-0 tabular-nums">
                            {activeRoomPlate.roomDimensionsLabel}
                          </span>
                        </div>
                        {activeRoomPlate.thumbnailDataUrl ? (
                          <div className="space-y-1">
                            <img
                              src={activeRoomPlate.thumbnailDataUrl}
                              alt={`Linked set plate ${activeRoomPlate.label}`}
                              className="w-full aspect-video object-cover rounded-[2px] border border-white/15"
                            />
                            {activeRoomPlate.filename && (
                              <div className="font-mono text-[9.5px] text-white/70 break-all leading-tight">
                                {activeRoomPlate.filename}
                              </div>
                            )}
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: 'off', label: 'No BG' },
                                  { id: '35', label: '35% BG' },
                                  { id: '65', label: '65% BG' },
                                ] as const
                              ).map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => setPlateOverlayMode(m.id)}
                                  className={`h-5 text-[9.5px] font-mono rounded-[2px] border ${
                                    plateOverlayMode === m.id
                                      ? 'bg-[#1f2633] text-white border-sky-400/50'
                                      : 'bg-[#171a1f] text-white/65 border-white/10 hover:text-white'
                                  }`}
                                >
                                  {m.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-0.5 text-[10px] font-mono text-white/55">
                            <div className="text-white/75 break-all">{activeRoomPlate.handle}</div>
                            <div className="text-[9.5px] text-white/45">
                              Link Slot 1 Location Plate to align room geometry & camera BG.
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="px-2 py-1 bg-[#0b0c0e] border border-white/10 rounded-[3px] font-mono text-[9.5px] tabular-nums text-white/55">
                        Cam ({activeCamMark.pos[0].toFixed(1)}, {activeCamMark.pos[1].toFixed(1)},{' '}
                        {activeCamMark.pos[2].toFixed(1)}) → ({activeCamMark.target[0].toFixed(1)},{' '}
                        {activeCamMark.target[1].toFixed(1)}, {activeCamMark.target[2].toFixed(1)})
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* `+ Add (Shift+A)` 3-Bucket Stage Asset Browser */
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="flex items-center justify-between gap-0.5 p-1.5 border-b border-white/10 bg-[#0b0c0e]">
                  {(
                    [
                      { id: 'characters', label: 'Characters' },
                      { id: 'objects', label: 'Objects' },
                      { id: 'environments', label: 'Landscapes' },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setActiveBucket(b.id)}
                      className={`h-6 px-2 text-[10.5px] font-medium rounded-[2px] whitespace-nowrap shrink-0 transition-colors ${
                        activeBucket === b.id
                          ? 'bg-[#171a1f] text-white border border-white/25'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>

                <div className="p-1.5 border-b border-white/10">
                  <label htmlFor="stage-shelf-search" className="sr-only">
                    Search Stage Shelf
                  </label>
                  <input
                    id="stage-shelf-search"
                    type="search"
                    value={shelfQuery}
                    onChange={(e) => setShelfQuery(e.target.value)}
                    placeholder="Search stage assets…"
                    className="w-full h-7 px-2 text-xs bg-[#0b0c0e] text-white border border-white/15 rounded-[3px] focus:outline-none focus:border-white/35"
                  />
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1">
                  {shelfResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSpawnShelfItem(item)}
                      className="w-full px-2 py-1.5 text-left text-[11px] bg-[#171a1f] hover:bg-[#1f232a] text-white/90 border border-white/10 hover:border-white/25 rounded-[3px] truncate transition-colors"
                    >
                      + {item.label}
                    </button>
                  ))}
                  {shelfResults.length === 0 && (
                    <p className="px-2 py-3 text-[11px] text-white/50 text-center">
                      No matching stage assets.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Quiet Status & Mastering Footer */}
            <div className="p-1.5 border-t border-white/15 bg-[#0b0c0e] space-y-1 shrink-0">
              <div className="font-mono text-[10px] text-white/60 truncate" title={statusMessage}>
                {statusMessage}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="stage-export-glb-btn"
                  disabled={glbBusy}
                  onClick={() => void handleExportStageGlb()}
                  title="Export 3D stage scene as binary glTF (.glb) for Blender / DCC interchange"
                  className="flex-1 h-6 px-2 text-[10.5px] font-mono text-white/75 hover:text-white bg-[#171a1f] border border-white/15 rounded-[3px] whitespace-nowrap transition-colors disabled:opacity-50"
                >
                  {glbBusy ? 'Exporting…' : 'Export .glb'}
                </button>
                {onOpenStageMasteringDrawer && (
                  <button
                    type="button"
                    onClick={onOpenStageMasteringDrawer}
                    className="flex-1 h-6 px-2 text-[10.5px] font-mono text-white/75 hover:text-white bg-[#171a1f] border border-white/15 rounded-[3px] whitespace-nowrap transition-colors"
                  >
                    Stage &amp; 4K Tools…
                  </button>
                )}
              </div>
            </div>
          </aside>
        )}

        {/* Unobstructed >80% Pure 3D Viewport + Isolated WebGL Mount */}
        <div className="relative flex-1 h-full overflow-hidden">
          <div
            ref={canvasMountRef}
            data-testid="threejs-stage-canvas-mount"
            className="absolute inset-0 w-full h-full"
          />

          {/* Authentic Blender 16:9 Camera Passepartout Matte + Exact Optical 16:9 Frame & 1:1 Motion-Arrow SVG */}
          {peopleVisible && (
            <div
              className={`absolute inset-0 overflow-hidden pointer-events-none ${
                viewCameraMode === 'lens' ? 'p-3.5 flex items-center justify-center' : ''
              }`}
            >
              <div
                data-testid="stage-passepartout-16x9-gate"
                className={`relative ${
                  viewCameraMode === 'lens'
                    ? `${
                        (passepartoutGate.viewportWidth - 28) /
                          Math.max(1, passepartoutGate.viewportHeight - 28) >
                        16 / 9
                          ? 'h-full aspect-video'
                          : 'w-full aspect-video'
                      } ${
                        overlaysVisible
                          ? `border ${
                              lockCameraToView ? 'border-amber-300/45' : 'border-white/30'
                            } shadow-[0_0_0_2400px_rgba(11,12,14,0.72)]`
                          : ''
                      }`
                    : 'w-full h-full'
                }`}
              >
                {viewCameraMode === 'lens' &&
                  plateOverlayMode !== 'off' &&
                  activeRoomPlate.thumbnailDataUrl && (
                    <img
                      src={activeRoomPlate.thumbnailDataUrl}
                      alt=""
                      aria-hidden="true"
                      className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                        plateOverlayMode === '65' ? 'opacity-65' : 'opacity-35'
                      }`}
                    />
                  )}

                {viewCameraMode === 'lens' && overlaysVisible && (
                  <>
                    <div className="absolute inset-y-0 left-1/3 w-px bg-white/[0.07]" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-white/[0.07]" />
                    <div className="absolute inset-x-0 top-1/3 h-px bg-white/[0.07]" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-white/[0.07]" />
                  </>
                )}

                <svg
                  ref={arrowSvgRef}
                  onPointerDown={handleArrowPointerDown}
                  onPointerMove={handleArrowPointerMove}
                  onPointerUp={handleArrowPointerUp}
                  viewBox="0 0 1920 1080"
                  preserveAspectRatio="none"
                  className={`absolute inset-0 w-full h-full ${
                    arrowsBrushActive
                      ? 'pointer-events-auto cursor-crosshair z-10'
                      : 'pointer-events-none'
                  }`}
                >
                  {(activeShotRecord.directorArrows ?? []).map((stroke) => {
                    const ptsAttr = stroke.pointsNdc
                      .map(
                        ([nx, ny]) =>
                          `${((nx + 1) * 0.5 * 1920).toFixed(1)},${((1 - ny) * 0.5 * 1080).toFixed(1)}`,
                      )
                      .join(' ');
                    return (
                      <polyline
                        key={stroke.id}
                        points={ptsAttr}
                        fill="none"
                        stroke="#FF00FF"
                        strokeWidth={7}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    );
                  })}
                  {liveArrowPoints && liveArrowPoints.length > 1 && (
                    <polyline
                      points={liveArrowPoints
                        .map(
                          ([nx, ny]) =>
                            `${((nx + 1) * 0.5 * 1920).toFixed(1)},${((1 - ny) * 0.5 * 1080).toFixed(1)}`,
                        )
                        .join(' ')}
                      fill="none"
                      stroke="#FF00FF"
                      strokeWidth={7}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="16 10"
                    />
                  )}
                </svg>
              </div>
            </div>
          )}

          {/* Graceful Fallback Overlay if WebGL Context Lost */}
          {webglLost && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0b0c0e] p-6 text-center">
              <div className="max-w-md p-5 bg-[#121417] border border-white/15 rounded-[3px]">
                <p className="text-sm font-semibold text-white mb-1">
                  3D Stage Preview Suspended (WebGL Unavailable)
                </p>
                <p className="text-xs text-white/70">
                  All {totalCuts} shot records, multi-room portal coordinates, and {scCode}{' '}
                  Frame-Bake .zip exports remain active in pure deterministic mode.
                </p>
              </div>
            </div>
          )}

          {/* Whisper-Quiet Dialogue Subtitle (only shown when the active shot has spoken dialogue) */}
          {overlaysVisible &&
            peopleVisible &&
            activeShotRecord.spokenDialoguePreview?.line &&
            activeShotRecord.spokenDialoguePreview.speechMode !== 'MOS' && (
              <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 pointer-events-none max-w-xl px-2.5 py-1 bg-[#121417]/95 border border-white/15 rounded-[3px]">
                <p className="text-[10.5px] font-mono text-amber-200/95 truncate">
                  {activeShotRecord.spokenDialoguePreview.speechMode} —{' '}
                  {activeShotRecord.spokenDialoguePreview.speaker}: &ldquo;
                  {activeShotRecord.spokenDialoguePreview.line}&rdquo;
                </p>
              </div>
            )}

          {/* Slim Vertical Blender `T`-Toolbar (Tucked Cleanly at Top-Left, Zero Overlapping HUD) */}
          {peopleVisible && overlaysVisible && (
            <div
              role="toolbar"
              aria-label="Viewport Transform Tools"
              data-testid="stage-viewport-t-toolbar"
              className="absolute top-2.5 left-2.5 z-10 flex flex-col gap-1 p-1 bg-[#121417] border border-white/15 rounded-[3px]"
            >
              {BLENDER_VIEWPORT_TOOLS.map((tool) => {
                const isActive = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    aria-label={tool.label}
                    aria-pressed={isActive}
                    title={`${tool.label} — ${tool.description}`}
                    onClick={() => setActiveTool(tool.id)}
                    className={`w-11 h-8 px-1 rounded-[2px] border flex flex-col items-center justify-center leading-none transition-colors ${
                      isActive
                        ? 'bg-[#1f2633] text-white border-sky-400/55 font-semibold'
                        : 'bg-[#171a1f] text-white/70 border-white/10 hover:text-white hover:border-white/25'
                    }`}
                  >
                    <span className="text-[10px] whitespace-nowrap">{tool.shortLabel}</span>
                    <span className="font-mono text-[8.5px] text-white/45 mt-0.5">
                      {tool.shortcut}
                    </span>
                  </button>
                );
              })}

              <div className="h-px bg-white/15 my-0.5" />

              <button
                type="button"
                aria-label="Toggle 0.25m and 15 degree grid snap"
                aria-pressed={snapEnabled}
                title="Snap to 0.25m Grid & 15° Angles (or hold Ctrl)"
                onClick={() => setSnapEnabled((prev) => !prev)}
                className={`w-11 h-7 px-1 rounded-[2px] border text-[10px] font-mono whitespace-nowrap transition-colors ${
                  snapEnabled
                    ? 'bg-[#1f2633] text-amber-200 border-amber-300/45 font-medium'
                    : 'bg-[#171a1f] text-white/65 border-white/10 hover:text-white'
                }`}
              >
                Snap
              </button>

              <button
                type="button"
                aria-label="Frame Selected or Active Zone"
                title="Frame Selected Entity or Active Room Zone (. or F)"
                onClick={handleFrameSelectedOrZone}
                className="w-11 h-7 px-1 rounded-[2px] border border-white/10 bg-[#171a1f] hover:bg-[#1f232a] text-white/75 hover:text-white text-[10px] font-mono whitespace-nowrap"
              >
                Frame
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Bottom Dock (`H` to toggle): Storyboard Transport + Visual Shot Strip (`People: ON`) OR 5-View Blueprint Inspector (`People: OFF`) */}
      {dockCollapsed ? (
        <footer className="h-6 bg-[#121417] border-t border-white/15 px-3 flex items-center justify-center shrink-0">
          <button
            type="button"
            onClick={() => setDockCollapsed(false)}
            className="text-[10.5px] font-mono text-white/75 hover:text-white whitespace-nowrap"
          >
            ▴ Show Stage Dock (H)
          </button>
        </footer>
      ) : peopleVisible ? (
        <footer
          data-testid="stage-bottom-shot-strip"
          className="bg-[#121417] border-t border-white/15 px-3 py-1.5 flex flex-col gap-1.5 shrink-0"
        >
          {/* Row 1: Blocking Scrubber Transport, Set Mark A/B, No-Cut-In Clamp, Clear Arrows, Link Threshold & Copy 2D Prompt */}
          <div className="flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Previous shot"
                disabled={selectedShotNumber <= 1}
                onClick={() => setSelectedShotNumber((n) => Math.max(1, n - 1))}
                className="h-6 px-2 text-[11px] font-mono bg-[#171a1f] hover:bg-[#1f232a] disabled:opacity-35 text-white border border-white/15 rounded-[3px] whitespace-nowrap"
              >
                ‹ Prev
              </button>
              <button
                type="button"
                aria-label="Next shot"
                disabled={selectedShotNumber >= totalCuts}
                onClick={() => setSelectedShotNumber((n) => Math.min(totalCuts, n + 1))}
                className="h-6 px-2 text-[11px] font-mono bg-[#171a1f] hover:bg-[#1f232a] disabled:opacity-35 text-white border border-white/15 rounded-[3px] whitespace-nowrap"
              >
                Next ›
              </button>

              <button
                type="button"
                onClick={() => latestCallbacksRef.current.togglePlay()}
                className={`h-6 px-2.5 text-[11px] font-mono rounded-[3px] border whitespace-nowrap transition-colors ${
                  isPlaying
                    ? 'bg-[#1f2633] text-amber-200 border-amber-300/40'
                    : 'bg-[#171a1f] hover:bg-[#1f232a] text-white border-white/15'
                }`}
              >
                {isPlaying ? '⏸ Pause' : '▶ Play A→B'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setMarkScrubT(0);
                }}
                className={`h-6 px-1.5 text-[10.5px] font-mono rounded-[3px] border whitespace-nowrap ${
                  markScrubT < 0.05
                    ? 'bg-[#1f2633] text-white border-white/35'
                    : 'bg-[#171a1f] text-white/65 border-white/10 hover:text-white'
                }`}
              >
                Mark A
              </button>

              <label htmlFor="stage-mark-scrubber" className="sr-only">
                Mark A to Mark B Blocking Scrubber
              </label>
              <input
                id="stage-mark-scrubber"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={markScrubT}
                onChange={(e) => {
                  setIsPlaying(false);
                  setMarkScrubT(Number(e.target.value));
                }}
                className="w-28 accent-[#2d81ff]"
              />

              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setMarkScrubT(1);
                }}
                className={`h-6 px-1.5 text-[10.5px] font-mono rounded-[3px] border whitespace-nowrap ${
                  markScrubT > 0.95
                    ? 'bg-[#1f2633] text-white border-white/35'
                    : 'bg-[#171a1f] text-white/65 border-white/10 hover:text-white'
                }`}
              >
                Mark B
              </button>

              <span className="font-mono text-[10.5px] tabular-nums text-white/75 pl-1 whitespace-nowrap">
                {smpteTimecode} ({Math.round(markScrubT * 100)}%)
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleCaptureCameraMark('A')}
                title="Save current camera framing as Mark A (I)"
                className="h-6 px-2 text-[10.5px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/80 border border-white/15 rounded-[3px] whitespace-nowrap"
              >
                Set A
              </button>
              <button
                type="button"
                onClick={() => handleCaptureCameraMark('B')}
                title="Save current camera framing as Mark B"
                className="h-6 px-2 text-[10.5px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-white/80 border border-white/15 rounded-[3px] whitespace-nowrap"
              >
                Set B
              </button>

              {activeShotRecord.camera.legacyMacroMark && (
                <button
                  type="button"
                  onClick={handleToggleNoCutInClamp}
                  title="Anti-hallucination lens clamp: keeps shot in wide/medium master rather than unanchored macro insert"
                  className={`h-6 px-2 text-[10.5px] font-mono rounded-[3px] border whitespace-nowrap ${
                    activeShotRecord.camera.noCutInClampEnabled
                      ? 'bg-[#171a1f] text-emerald-200 border-emerald-400/30'
                      : 'bg-[#171a1f] text-amber-200 border-amber-400/35'
                  }`}
                >
                  No-Cut-In Clamp: {activeShotRecord.camera.noCutInClampEnabled ? 'ON' : 'OFF'}
                </button>
              )}

              {(activeShotRecord.directorArrows?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={handleClearArrows}
                  className="h-6 px-2 text-[10.5px] bg-[#171a1f] hover:bg-[#1f232a] text-fuchsia-300 border border-fuchsia-400/30 rounded-[3px] whitespace-nowrap"
                >
                  Clear Marks ({activeShotRecord.directorArrows?.length})
                </button>
              )}

              {nextThresholdCandidate && (
                <button
                  type="button"
                  data-testid="stage-link-threshold-btn"
                  onClick={handleLinkTwoShotThresholdBridge}
                  title={`Pair ${nextThresholdCandidate.departureShotId} -> ${nextThresholdCandidate.arrivalShotId} across ${nextThresholdCandidate.naturalThresholdPortalLabel}`}
                  className="h-6 px-2 text-[10.5px] font-mono bg-[#171a1f] hover:bg-[#1f232a] text-amber-200 border border-amber-300/35 rounded-[3px] whitespace-nowrap"
                >
                  ⇄ Link Threshold
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopy2dKeyframePrompt()}
                className="h-6 px-2 text-[10.5px] bg-[#171a1f] hover:bg-[#1f232a] text-white/85 border border-white/15 rounded-[3px] whitespace-nowrap"
              >
                Copy 2D Prompt
              </button>

              <button
                type="button"
                aria-label="Hide bottom shot strip"
                title="Hide Stage Dock (H)"
                onClick={() => setDockCollapsed(true)}
                className="h-6 px-1.5 text-[11px] font-mono text-white/60 hover:text-white bg-[#171a1f] border border-white/10 rounded-[3px]"
              >
                ▾
              </button>
            </div>
          </div>

          {/* Row 2: Horizontal Visual Shot Patch Strip SH01..SH<NN> */}
          <div
            className="flex items-center gap-1 overflow-x-auto pb-0.5"
            role="tablist"
            aria-label="Scene shot strip"
          >
            {Array.from({ length: totalCuts }, (_, i) => i + 1).map((shNum) => {
              const shCode = `SH${String(shNum).padStart(2, '0')}`;
              const id = `${scCode}_${shCode}`;
              const rec = sceneShotsById[id];
              const isSelected = shNum === selectedShotNumber;
              const isBridge = rec?.flowInputMode === 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE';
              const isApproved = rec?.stageFrameTier === 'approved_2d_keyframe';
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`stage-shot-pill-${shCode}`}
                  onClick={() => setSelectedShotNumber(shNum)}
                  className={`h-8 px-2 text-[11px] font-mono tabular-nums rounded-[3px] border whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                    isSelected
                      ? 'bg-[#1f2633] text-white border-white/45 font-semibold'
                      : 'bg-[#171a1f] text-white/70 border-white/10 hover:text-white hover:border-white/25'
                  }`}
                >
                  {rec?.thumbnailDataUrl && (
                    <img
                      src={rec.thumbnailDataUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-8 h-4.5 object-cover rounded-[2px] border border-white/15 shrink-0"
                    />
                  )}
                  <span>
                    {isApproved ? '★ ' : rec?.lockedAtIso ? '✓ ' : ''}
                    {shCode}
                  </span>
                  <span className="text-[9.5px] text-white/45">{rec?.camera.focalMm ?? 35}mm</span>
                  {isBridge && <span className="text-amber-300">⇄</span>}
                </button>
              );
            })}
          </div>
        </footer>
      ) : (
        /* People: OFF — Architectural 5-View #FAF5E8 Blueprint Inspector Bar */
        <footer
          data-testid="stage-bottom-shot-strip"
          className="h-11 bg-[#121417] border-t border-white/15 px-3 flex items-center justify-between gap-3 shrink-0 overflow-x-auto"
        >
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono text-[11px] text-amber-200 whitespace-nowrap">
              5-View #FAF5E8 Blueprint
            </span>
            <label htmlFor="stage-blueprint-zone-select" className="sr-only">
              Blueprint Zone Target
            </label>
            <select
              id="stage-blueprint-zone-select"
              aria-label="Blueprint Zone Target"
              value={blueprintZoneTarget}
              onChange={(e) => setBlueprintZoneTarget(e.target.value)}
              className="h-7 px-2 text-[11px] bg-[#171a1f] text-white border border-white/15 rounded-[3px]"
            >
              <option value="all">Whole Connected Compound (All Zones)</option>
              {locationSpec.zones.map((z) => (
                <option key={z.zoneKey} value={z.zoneKey}>
                  {z.zoneLabel}
                </option>
              ))}
            </select>
          </div>

          <div
            className="flex items-center gap-1 shrink-0"
            role="group"
            aria-label="5-View architectural blueprint elevations"
          >
            {BLUEPRINT_VIEW_BUTTONS.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setActiveBlueprintAngle(btn.id)}
                className={`h-7 px-2.5 text-[11px] font-mono rounded-[3px] border whitespace-nowrap transition-colors ${
                  activeBlueprintAngle === btn.id
                    ? 'bg-[#1f2633] text-white border-white/40 font-semibold'
                    : 'bg-[#171a1f] text-white/70 border-white/15 hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => buildAndSubmitBlueprintSheet(true)}
              className="h-7 px-2.5 text-[11px] font-medium bg-[#171a1f] hover:bg-[#1f232a] text-white border border-white/20 rounded-[3px] whitespace-nowrap"
            >
              Preview 5-View Sheet…
            </button>
            <button
              type="button"
              aria-label="Hide bottom blueprint strip"
              title="Hide Stage Dock (H)"
              onClick={() => setDockCollapsed(true)}
              className="h-7 px-1.5 text-[11px] font-mono text-white/60 hover:text-white bg-[#171a1f] border border-white/10 rounded-[3px]"
            >
              ▾
            </button>
          </div>
        </footer>
      )}

      {/* In-Stage 5-View #FAF5E8 Location Blueprint Sheet Preview & Download Modal */}
      {blueprintPreviewModal && (
        <div
          role="dialog"
          aria-label="5-View Location Blueprint Sheet Preview"
          data-testid="stage-blueprint-preview-modal"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-5xl bg-[#121417] border border-white/20 rounded-[3px] flex flex-col max-h-[92vh] overflow-hidden">
            <div className="min-h-10 py-1.5 px-4 bg-[#0b0c0e] border-b border-white/15 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 min-w-0">
                <span className="text-xs font-semibold text-white whitespace-nowrap">
                  5-View #FAF5E8 Location Blueprint Sheet
                </span>
                <span className="text-white/35" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[11px] text-white/75 break-all">
                  {blueprintPreviewModal.canonicalRelPath}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(blueprintPreviewModal.tracePrompt)
                      .catch(() => {});
                    setStatusMessage('Copied 1-for-1 Ghibli Blueprint Trace Prompt');
                  }}
                  className="h-7 px-2.5 text-[11px] bg-[#171a1f] hover:bg-[#1f232a] text-white/90 border border-white/15 rounded-[3px] whitespace-nowrap"
                >
                  Copy Trace Prompt
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadBlueprintPng()}
                  className="h-7 px-3 text-[11px] font-semibold bg-[#2d81ff] hover:bg-[#1d71ef] text-white rounded-[3px] whitespace-nowrap"
                >
                  Download 5-View .png
                </button>
                <button
                  type="button"
                  onClick={() => setBlueprintPreviewModal(null)}
                  className="h-7 px-2.5 text-[11px] bg-[#171a1f] hover:bg-[#1f232a] text-white/80 border border-white/15 rounded-[3px] whitespace-nowrap"
                >
                  Done
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              <div className="border border-white/15 rounded-[3px] overflow-hidden bg-[#FAF5E8]">
                <img
                  src={blueprintPreviewModal.dataUrl}
                  alt={`5-View Architectural Blueprint for ${blueprintPreviewModal.zoneLabel}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-auto block"
                />
              </div>
              <div className="p-2.5 bg-[#0b0c0e] border border-white/15 rounded-[3px]">
                <div className="text-[10.5px] font-mono text-white/55 mb-1">
                  1-for-1 Architectural Geometry Trace Prompt (Uninhabited Set Plate · People: OFF)
                </div>
                <p className="text-xs font-mono text-white/85 leading-relaxed select-text">
                  {blueprintPreviewModal.tracePrompt}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SceneStoryboardStageWorkspace;
