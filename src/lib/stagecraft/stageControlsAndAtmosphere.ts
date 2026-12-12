// SPDX-License-Identifier: Apache-2.0
/**
 * Standard Three.js + Blender 4.x `SPACE_VIEW3D` Cinema Viewport Controller:
 * - Official `OrbitControls` unified across both `User Persp` (`Free Orbit`) and `Camera Persp (0)` (`Lock Camera to View`),
 *   eliminating custom spherical tripod math and persisting camera moves cleanly.
 * - Official `TransformControls` (`Move G`, `Rotate R`) with Three.js Editor's `transform.axis !== null` pointer guard
 *   and `0.25m` / `15°` snapping (`Snap` toggle or `Ctrl`/`Cmd` modifier), plus `Select & Surface Tweak (V)` direct raycast dragging.
 * - Official `ViewHelper` (`three/addons/helpers/ViewHelper.js`) interactive X/Y/Z orientation gizmo in top-right of viewport.
 * - Exact `16:9` Blender Passepartout optical vFOV compensation (`syncViewportSize`) so framing never stretches when sidebars open.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { ViewHelper } from 'three/addons/helpers/ViewHelper.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import type {
  AnimeEnvironmentClusterRecord,
  StageSupportSurfaceRect,
  StageViewCameraMode,
} from './stageTypes';
import { resolveSupportSurfaceElevation } from './stageCatalogAndSearch';
import {
  computeAlignedAxisCameraPose,
  computeBoundingSphereFrameDistance,
  computeCameraPassepartoutGate,
  computeFrameSelectedCameraPose,
  computePreethamSkyParams,
  type AlignedViewportAxisId,
  type BlenderViewportToolId,
  type CameraPassepartoutGateSpec,
} from './stageViewportStandard';
import { renderEnvironmentMultiplaneLayers } from '../animeenv/proceduralGhibliPainter';

/**
 * Probes `WEBGL_debug_renderer_info` once and frees the temporary probe context immediately.
 * Detects SwiftShader / llvmpipe / software WebGL without checking `navigator.userAgent`.
 */
export function detectSoftwareWebGl(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Converts a 35mm full-frame prime lens focal length (`24mm..85mm`, `20.25mm` vertical gate height on `16:9` `36x20.25mm`)
 * into a vertical Three.js `PerspectiveCamera` FOV in degrees.
 */
export function primeFocalMmToVerticalFovDeg(focalMm: number): number {
  const sensorHeightMm = 20.25; // 36mm * (9 / 16)
  const rad = 2 * Math.atan(sensorHeightMm / (2 * Math.max(12, focalMm)));
  return (rad * 180) / Math.PI;
}

export interface SmoothCameraGlideTarget {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fovDeg: number;
  active: boolean;
}

export interface StageCinemaControlsRig {
  shotCamera: THREE.PerspectiveCamera;
  shotTarget: THREE.Vector3;
  directorCamera: THREE.PerspectiveCamera;
  directorTarget: THREE.Vector3;
  orbit: OrbitControls;
  transform: TransformControls;
  transformHelperObject: THREE.Object3D;
  viewHelper: ViewHelper;
  glide: SmoothCameraGlideTarget;
  getViewMode: () => StageViewCameraMode;
  setViewMode: (mode: StageViewCameraMode) => void;
  getLockCameraToView: () => boolean;
  setLockCameraToView: (locked: boolean) => void;
  getActiveTool: () => BlenderViewportToolId;
  setActiveTool: (tool: BlenderViewportToolId) => void;
  getSnapEnabled: () => boolean;
  setSnapEnabled: (enabled: boolean) => void;
  getSetLocked: () => boolean;
  setSetLocked: (locked: boolean) => void;
  getActiveCamera: () => THREE.PerspectiveCamera;
  getActiveTarget: () => THREE.Vector3;
  getTrueShotVfovDeg: () => number;
  setGizmosVisible: (visible: boolean) => void;
  syncViewportSize: (
    viewportWidth: number,
    viewportHeight: number,
    trueFocalMm: number,
  ) => CameraPassepartoutGateSpec;
  startCameraGlide: (
    pos: [number, number, number],
    target: [number, number, number],
    focalMm: number,
  ) => void;
  aimShotCameraAt: (worldPos: THREE.Vector3) => void;
  alignToAxis: (axis: AlignedViewportAxisId) => void;
  frameObject: (obj: THREE.Object3D) => void;
  frameZonePoint: (center: [number, number, number], distanceM?: number) => void;
  renderViewHelper: (renderer: THREE.WebGLRenderer) => void;
  stepNavigation: (dtSec: number) => boolean;
  dispose: () => void;
}

export function createStageCinemaControlsRig(params: {
  camera: THREE.PerspectiveCamera;
  domElement: HTMLElement;
  isSoftwareGl: boolean;
  getInteractables: () => ReadonlyArray<THREE.Object3D>;
  getSupportSurfaces: () => ReadonlyArray<StageSupportSurfaceRect>;
  onRequestRender: () => void;
  onSelectObject?: (obj: THREE.Object3D | null) => void;
  onBeforeDragStart?: (obj: THREE.Object3D) => void;
  onObjectLiveDrag?: (obj: THREE.Object3D) => void;
  onTransformCommit?: (obj: THREE.Object3D) => void;
  onBeforeCameraEdit?: () => void;
  onShotCameraCommitted?: (
    pos: [number, number, number],
    target: [number, number, number],
  ) => void;
  onViewModeAutoChanged?: (mode: StageViewCameraMode) => void;
  onLockedObjectClicked?: (label: string) => void;
}): StageCinemaControlsRig {
  const { camera: shotCamera, domElement, isSoftwareGl, onRequestRender } = params;

  const shotTarget = new THREE.Vector3(0, 1.1, -2.5);
  shotCamera.filmGauge = 36;
  shotCamera.filmOffset = 0;
  shotCamera.layers.enable(0);
  shotCamera.layers.enable(1);

  const directorCamera = new THREE.PerspectiveCamera(45, shotCamera.aspect || 16 / 9, 0.15, 280);
  directorCamera.position.set(-0.6, 8.6, 6.4);
  directorCamera.layers.enable(0);
  directorCamera.layers.enable(1);
  const directorTarget = new THREE.Vector3(-1.2, 0.9, -2.2);

  let viewMode: StageViewCameraMode = 'lens';
  let lockCameraToView = true;
  let gizmosVisible = true;
  let activeTool: BlenderViewportToolId = 'translate';
  let snapEnabled = false;
  let setLocked = true;
  let ctrlKeyHeld = false;

  let viewportW = Math.max(320, domElement.clientWidth || 1280);
  let viewportH = Math.max(240, domElement.clientHeight || 720);
  let currentTrueFocalMm = 35;
  let currentTrueShotVfovDeg = primeFocalMmToVerticalFovDeg(currentTrueFocalMm);

  const computeCompensatedVfov = (focalMm: number): CameraPassepartoutGateSpec => {
    currentTrueFocalMm = focalMm;
    currentTrueShotVfovDeg = primeFocalMmToVerticalFovDeg(focalMm);
    return computeCameraPassepartoutGate({
      viewportWidth: viewportW,
      viewportHeight: viewportH,
      trueGateVfovDeg: currentTrueShotVfovDeg,
      marginPx: 14,
    });
  };

  // Official Three.js `OrbitControls` drives whichever camera is currently active & unlocked
  const orbit = new OrbitControls(shotCamera, domElement);
  orbit.enableDamping = !isSoftwareGl;
  orbit.dampingFactor = 0.08;
  orbit.screenSpacePanning = true;
  orbit.maxPolarAngle = Math.PI * 0.495;
  orbit.minDistance = 0.65;
  orbit.maxDistance = 80;
  orbit.target.copy(shotTarget);

  // Official Three.js `ViewHelper` (Blender-standard clickable X/Y/Z axis gizmo in top-right)
  const viewHelper = new ViewHelper(shotCamera, domElement);
  viewHelper.setLabels('X', 'Y', 'Z');
  viewHelper.setLabelStyle('bold 22px monospace', '#0b0c0e', 15);
  viewHelper.location = {
    top: 8,
    right: 8,
    bottom: 0,
    left: null,
  };

  const glide: SmoothCameraGlideTarget = {
    pos: shotCamera.position.clone(),
    target: shotTarget.clone(),
    fovDeg: shotCamera.fov,
    active: false,
  };

  // Official Three.js `TransformControls`
  const transform = new TransformControls(shotCamera, domElement);
  transform.setSize(0.86);

  const maybeWithHelper = transform as unknown as {
    getHelper?: () => THREE.Object3D;
  };
  const transformHelperObject =
    typeof maybeWithHelper.getHelper === 'function'
      ? maybeWithHelper.getHelper()
      : (transform as unknown as THREE.Object3D);

  const assignGizmoLayer1 = (rootObj: THREE.Object3D) => {
    rootObj.layers.set(1);
    rootObj.traverse((child) => {
      child.layers.set(1);
    });
  };
  assignGizmoLayer1(transformHelperObject);
  transformHelperObject.visible = false;

  transform.addEventListener('objectChange', () => {
    assignGizmoLayer1(transformHelperObject);
  });

  const applyEffectiveTransformSnap = () => {
    const shouldSnap = snapEnabled || ctrlKeyHeld;
    transform.setTranslationSnap(shouldSnap ? 0.25 : null);
    transform.setRotationSnap(shouldSnap ? THREE.MathUtils.degToRad(15) : null);
  };

  const getActiveCamera = (): THREE.PerspectiveCamera =>
    viewMode === 'director' ? directorCamera : shotCamera;

  const getActiveTarget = (): THREE.Vector3 =>
    viewMode === 'director' ? directorTarget : shotTarget;

  let transformDragging = false;
  let orbitGestureActive = false;
  let shotCamDirtyDuringGesture = false;
  let wheelCommitTimer = 0;

  const setViewHelperCamera = (cam: THREE.Camera) => {
    (viewHelper as ViewHelper & { camera: THREE.Camera }).camera = cam;
  };

  const syncOrbitBinding = () => {
    const activeCam = getActiveCamera();
    (transform as unknown as { camera: THREE.Camera }).camera = activeCam;
    setViewHelperCamera(activeCam);

    if (viewMode === 'director') {
      orbit.object = directorCamera;
      orbit.target.copy(directorTarget);
    } else if (lockCameraToView) {
      orbit.object = shotCamera;
      orbit.target.copy(shotTarget);
    } else {
      // Blender unlocked Camera View: sync directorCamera behind the scenes so orbiting auto-exits Camera View cleanly
      directorCamera.position.copy(shotCamera.position);
      directorTarget.copy(shotTarget);
      directorCamera.lookAt(directorTarget);
      orbit.object = directorCamera;
      orbit.target.copy(directorTarget);
    }

    orbit.enabled =
      activeTool !== 'annotate' &&
      !transformDragging &&
      !viewHelper.animating;
  };

  const emitShotCameraCommitted = () => {
    params.onShotCameraCommitted?.(
      [
        Number(shotCamera.position.x.toFixed(3)),
        Number(shotCamera.position.y.toFixed(3)),
        Number(shotCamera.position.z.toFixed(3)),
      ],
      [
        Number(shotTarget.x.toFixed(3)),
        Number(shotTarget.y.toFixed(3)),
        Number(shotTarget.z.toFixed(3)),
      ],
    );
  };

  orbit.addEventListener('start', () => {
    glide.active = false;
    orbitGestureActive = true;
    shotCamDirtyDuringGesture = false;

    if (viewMode === 'lens' && lockCameraToView) {
      params.onBeforeCameraEdit?.();
    }
  });

  orbit.addEventListener('change', () => {
    if (viewMode === 'lens' && !lockCameraToView && orbitGestureActive) {
      // Authentic Blender Numpad 0 unlocked behavior: dragging/orbiting exits Camera View into User Perspective, while plain clicks stay in Cam (0)
      viewMode = 'director';
      (transform as unknown as { camera: THREE.Camera }).camera = directorCamera;
      setViewHelperCamera(directorCamera);
      directorTarget.copy(orbit.target);
      params.onViewModeAutoChanged?.('director');
      onRequestRender();
      return;
    }
    if (viewMode === 'director') {
      directorTarget.copy(orbit.target);
    } else if (lockCameraToView) {
      if (shotCamera.position.y < 0.2) {
        shotCamera.position.y = 0.2;
      }
      shotTarget.copy(orbit.target);
      if (orbitGestureActive) {
        shotCamDirtyDuringGesture = true;
      } else {
        // Mouse wheel dolly (fires `change` without `start`/`end` in some OrbitControls paths)
        if (wheelCommitTimer) window.clearTimeout(wheelCommitTimer);
        wheelCommitTimer = window.setTimeout(() => {
          wheelCommitTimer = 0;
          emitShotCameraCommitted();
        }, 180);
      }
    }
    onRequestRender();
  });

  orbit.addEventListener('end', () => {
    const wasDirty = shotCamDirtyDuringGesture;
    orbitGestureActive = false;
    shotCamDirtyDuringGesture = false;
    if (viewMode === 'lens' && lockCameraToView && wasDirty) {
      emitShotCameraCommitted();
    }
    onRequestRender();
  });

  const inferEntitySnapKind = (
    rootObj: THREE.Object3D,
  ): 'actor_human' | 'actor_pet' | 'prop_furniture' | 'prop_small' | 'vehicle' => {
    const ud = rootObj.userData ?? {};
    if (ud.stageKind === 'actor') {
      return ud.actorKind === 'pet' ? 'actor_pet' : 'actor_human';
    }
    if (ud.isHeroVehicle) return 'vehicle';
    if (ud.isFurnitureBase) return 'prop_furniture';
    return 'prop_small';
  };

  transform.addEventListener('change', () => {
    if (transform.object) {
      const axis = (transform as unknown as { axis?: string | null }).axis ?? '';
      if (transform.object.position.y < 0) {
        transform.object.position.y = 0;
      }
      // When dragging horizontal axes/planes (X, Z, XZ) in Move mode, snap cleanly onto floor/furniture surfaces
      if (
        transformDragging &&
        activeTool === 'translate' &&
        axis &&
        !axis.includes('Y')
      ) {
        transform.object.position.y = resolveSupportSurfaceElevation({
          x: transform.object.position.x,
          z: transform.object.position.z,
          surfaces: params.getSupportSurfaces(),
          entityKind: inferEntitySnapKind(transform.object),
        });
      }
      params.onObjectLiveDrag?.(transform.object);
    }
    onRequestRender();
  });

  transform.addEventListener('dragging-changed', (event) => {
    const dragging = Boolean((event as unknown as { value?: boolean }).value);
    transformDragging = dragging;
    domElement.style.cursor = dragging ? 'grabbing' : '';
    syncOrbitBinding();
    if (dragging && transform.object) {
      params.onBeforeDragStart?.(transform.object);
    }
    if (!dragging && transform.object) {
      params.onTransformCommit?.(transform.object);
    }
    onRequestRender();
  });

  const syncTransformVisibility = () => {
    const isGizmoTool = activeTool === 'translate' || activeTool === 'rotate';
    const shouldShow = gizmosVisible && isGizmoTool && Boolean(transform.object);
    transformHelperObject.visible = shouldShow;
    transform.enabled = shouldShow;
    assignGizmoLayer1(transformHelperObject);
  };

  const setActiveTool = (tool: BlenderViewportToolId) => {
    activeTool = tool;
    if (tool === 'translate') {
      transform.setMode('translate');
      transform.showX = true;
      transform.showY = true;
      transform.showZ = true;
    } else if (tool === 'rotate') {
      transform.setMode('rotate');
      transform.showX = false;
      transform.showY = true;
      transform.showZ = false;
    }
    applyEffectiveTransformSnap();
    syncTransformVisibility();
    syncOrbitBinding();
    onRequestRender();
  };

  const setSnapEnabled = (enabled: boolean) => {
    snapEnabled = enabled;
    applyEffectiveTransformSnap();
    onRequestRender();
  };

  const setViewMode = (mode: StageViewCameraMode) => {
    if (viewMode === mode) return;
    viewMode = mode;
    if (mode === 'director') {
      directorTarget.set(shotTarget.x, Math.max(0.6, shotTarget.y * 0.85), shotTarget.z);
      if (directorCamera.position.distanceTo(directorTarget) < 2.6) {
        directorCamera.position.set(shotTarget.x + 3.2, 8.4, shotTarget.z + 6.8);
      }
      directorCamera.aspect = shotCamera.aspect;
      directorCamera.updateProjectionMatrix();
    } else {
      shotCamera.lookAt(shotTarget);
    }
    syncOrbitBinding();
    orbit.update();
    onRequestRender();
  };

  const setLockCameraToView = (locked: boolean) => {
    lockCameraToView = locked;
    syncOrbitBinding();
    orbit.update();
    onRequestRender();
  };

  const setGizmosVisible = (visible: boolean) => {
    gizmosVisible = visible;
    syncTransformVisibility();
    onRequestRender();
  };

  const syncViewportSize = (
    width: number,
    height: number,
    trueFocalMm: number,
  ): CameraPassepartoutGateSpec => {
    viewportW = Math.max(64, width);
    viewportH = Math.max(64, height);
    const gate = computeCompensatedVfov(trueFocalMm);

    shotCamera.aspect = viewportW / viewportH;
    shotCamera.fov = gate.compensatedViewportVfovDeg;
    shotCamera.updateProjectionMatrix();
    if (glide.active) {
      glide.fovDeg = gate.compensatedViewportVfovDeg;
    }

    directorCamera.aspect = viewportW / viewportH;
    directorCamera.updateProjectionMatrix();
    return gate;
  };

  // Blender-Disciplined Safe Selection Raycasting (Click selects only; drag orbits; Set Furniture locked by default)
  const raycaster = new THREE.Raycaster();
  raycaster.params.Line.threshold = 0.02;
  const pointerNdc = new THREE.Vector2();

  const pickStageHits = (objects: ReadonlyArray<THREE.Object3D>) =>
    raycaster
      .intersectObjects(objects as THREE.Object3D[], true)
      .filter((hit) => {
        const o = hit.object;
        if (o instanceof THREE.Line || o instanceof THREE.LineSegments || o instanceof THREE.Points) {
          return false;
        }
        if (o.userData?.isContactShadow) return false;
        return true;
      });
  const scratchFwd = new THREE.Vector3();
  const scratchRight = new THREE.Vector3();
  const scratchMove = new THREE.Vector3();
  const scratchFrameBox = new THREE.Box3();
  const scratchFrameSphere = new THREE.Sphere();
  const scratchFrameDir = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);

  let downX = 0;
  let downY = 0;

  const isLockedSetFurniture = (obj: THREE.Object3D): boolean => {
    const ud = obj.userData ?? {};
    return Boolean(ud.isFurnitureBase && !ud.isSingletonSnoopy && !ud.isHeroVehicle);
  };

  const setSetLocked = (locked: boolean) => {
    setLocked = locked;
    if (locked && transform.object && isLockedSetFurniture(transform.object)) {
      transform.detach();
      syncTransformVisibility();
      params.onSelectObject?.(null);
      onRequestRender();
    }
  };

  const getSelectableInteractables = (): THREE.Object3D[] =>
    params.getInteractables().filter((o) => {
      if (!o.visible) return false;
      if (setLocked && isLockedSetFurniture(o)) return false;
      return true;
    });

  const updatePointerNdc = (ev: PointerEvent) => {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    return true;
  };

  const isInsideViewHelperCorner = (ev: PointerEvent): boolean => {
    const rect = domElement.getBoundingClientRect();
    const localX = ev.clientX - rect.left;
    const localY = ev.clientY - rect.top;
    return localX >= rect.width - 136 && localY <= 136;
  };

  const resolveHitStageRoot = (hitObjRaw: THREE.Object3D | null): THREE.Object3D | null => {
    let cur: THREE.Object3D | null = hitObjRaw;
    if (cur?.userData?.targetRoot) {
      return cur.userData.targetRoot as THREE.Object3D;
    }
    while (cur && !cur.userData?.stageKind && cur.parent) {
      if (cur.userData?.targetRoot) {
        return cur.userData.targetRoot as THREE.Object3D;
      }
      cur = cur.parent;
    }
    return cur?.userData?.stageKind ? cur : null;
  };

  const onContextMenu = (ev: MouseEvent) => {
    ev.preventDefault();
  };

  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    downX = ev.clientX;
    downY = ev.clientY;
  };

  let lastHoverCheckMs = 0;

  const onPointerMove = (ev: PointerEvent) => {
    if (transformDragging) {
      domElement.style.cursor = 'grabbing';
      return;
    }
    if (orbitGestureActive || activeTool === 'annotate') {
      return;
    }
    const hoveredGizmoAxis = (transform as unknown as { axis?: string | null }).axis ?? null;
    if (transformHelperObject.visible && hoveredGizmoAxis !== null) {
      domElement.style.cursor = 'grab';
      return;
    }
    const now = performance.now();
    if (now - lastHoverCheckMs < 65) return;
    lastHoverCheckMs = now;

    if (!updatePointerNdc(ev)) return;
    if (isInsideViewHelperCorner(ev)) {
      domElement.style.cursor = 'pointer';
      return;
    }
    const selectables = getSelectableInteractables();
    if (selectables.length === 0) {
      domElement.style.cursor = '';
      return;
    }
    raycaster.setFromCamera(pointerNdc, getActiveCamera());
    const hits = pickStageHits(selectables);
    domElement.style.cursor = hits.length > 0 ? 'pointer' : '';
  };

  const endPointer = (ev: PointerEvent) => {
    if (ev.button !== 0 || transformDragging || activeTool === 'annotate') return;
    const movedDist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
    if (movedDist > 7) return;

    // 1. Check clickable ViewHelper X/Y/Z axis gizmo first
    if (isInsideViewHelperCorner(ev)) {
      if (viewMode === 'lens' && !lockCameraToView) {
        directorCamera.position.copy(shotCamera.position);
        directorTarget.copy(shotTarget);
        directorCamera.lookAt(directorTarget);
        viewMode = 'director';
        syncOrbitBinding();
        params.onViewModeAutoChanged?.('director');
      }
      setViewHelperCamera(getActiveCamera());
      viewHelper.center.copy(getActiveTarget());
      if (viewHelper.handleClick(ev)) {
        if (viewMode === 'lens' && lockCameraToView) {
          params.onBeforeCameraEdit?.();
          shotCamDirtyDuringGesture = true;
        }
        orbit.enabled = false;
        onRequestRender();
        return;
      }
    }

    // 2. Yield if pointer clicked an active TransformControls handle
    const hoveredGizmoAxis = (transform as unknown as { axis?: string | null }).axis ?? null;
    if (transformHelperObject.visible && hoveredGizmoAxis !== null) {
      return;
    }

    // 3. Safe Blender Click-to-Select (never moves objects on click; respects Set Furniture Lock)
    if (!updatePointerNdc(ev)) return;
    const selectables = getSelectableInteractables();
    raycaster.setFromCamera(pointerNdc, getActiveCamera());
    const hits = pickStageHits(selectables);
    const hitRoot = hits.length > 0 ? resolveHitStageRoot(hits[0]!.object) : null;

    if (hitRoot && hitRoot.visible && (!setLocked || !isLockedSetFurniture(hitRoot))) {
      transform.attach(hitRoot);
      syncTransformVisibility();
      params.onSelectObject?.(hitRoot);
      onRequestRender();
      return;
    }

    // 3b. If user clicked a locked Set Furniture item, explain cleanly instead of failing silently
    if (setLocked) {
      const lockedFurniture = params
        .getInteractables()
        .filter((o) => o.visible && isLockedSetFurniture(o));
      if (lockedFurniture.length > 0) {
        const lockedHits = pickStageHits(lockedFurniture);
        const lockedRoot =
          lockedHits.length > 0 ? resolveHitStageRoot(lockedHits[0]!.object) : null;
        if (lockedRoot) {
          const lbl =
            String(lockedRoot.userData?.label || lockedRoot.name || 'Set Furniture')
              .split('(')[0]
              ?.trim() || 'Set Furniture';
          params.onLockedObjectClicked?.(lbl);
          return;
        }
      }
    }

    // 4. Crisp click on empty space or room walls deselects cleanly
    if (transform.object) {
      transform.detach();
      syncTransformVisibility();
      params.onSelectObject?.(null);
      onRequestRender();
    }
  };

  // Smooth WASD / QE fly navigation + dynamic Ctrl snap modifier
  const keysDown: Record<string, boolean> = {};
  const isFormElement = (t: EventTarget | null) =>
    t instanceof HTMLInputElement ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLSelectElement;

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Control' || ev.key === 'Meta') {
      ctrlKeyHeld = true;
      applyEffectiveTransformSnap();
    }
    if (isFormElement(ev.target) || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
    const k = ev.key.toLowerCase();
    if (k === 'w' || k === 'a' || k === 's' || k === 'd' || k === 'q' || k === 'e') {
      keysDown[k] = true;
      onRequestRender();
    }
  };

  const onKeyUp = (ev: KeyboardEvent) => {
    if (ev.key === 'Control' || ev.key === 'Meta') {
      ctrlKeyHeld = false;
      applyEffectiveTransformSnap();
    }
    const k = ev.key.toLowerCase();
    if (keysDown[k]) {
      keysDown[k] = false;
      if (viewMode === 'lens' && lockCameraToView) {
        emitShotCameraCommitted();
      }
    }
  };

  domElement.addEventListener('contextmenu', onContextMenu);
  domElement.addEventListener('pointerdown', onPointerDown, true);
  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerup', endPointer);
  domElement.addEventListener('pointercancel', endPointer);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const startCameraGlide = (
    pos: [number, number, number],
    target: [number, number, number],
    focalMm: number,
  ) => {
    const gate = computeCompensatedVfov(focalMm);
    glide.pos.set(pos[0], pos[1], pos[2]);
    glide.target.set(target[0], target[1], target[2]);
    glide.fovDeg = gate.compensatedViewportVfovDeg;

    // Skip redundant glide if shotCamera is already at the exact mark & FOV
    if (
      shotCamera.position.distanceTo(glide.pos) < 0.008 &&
      shotTarget.distanceTo(glide.target) < 0.008 &&
      Math.abs(shotCamera.fov - glide.fovDeg) < 0.05
    ) {
      shotCamera.position.copy(glide.pos);
      shotTarget.copy(glide.target);
      shotCamera.fov = glide.fovDeg;
      shotCamera.updateProjectionMatrix();
      shotCamera.lookAt(shotTarget);
      if (viewMode === 'lens' && lockCameraToView) {
        orbit.target.copy(shotTarget);
      }
      glide.active = false;
      onRequestRender();
      return;
    }

    if (isSoftwareGl) {
      shotCamera.position.copy(glide.pos);
      shotTarget.copy(glide.target);
      shotCamera.fov = glide.fovDeg;
      shotCamera.updateProjectionMatrix();
      shotCamera.lookAt(shotTarget);
      syncOrbitBinding();
      orbit.update();
      glide.active = false;
      onRequestRender();
      return;
    }
    glide.active = true;
    onRequestRender();
  };

  const aimShotCameraAt = (worldPos: THREE.Vector3) => {
    glide.active = false;
    shotTarget.copy(worldPos);
    shotCamera.lookAt(shotTarget);
    if (viewMode === 'director') {
      directorTarget.copy(worldPos);
    }
    syncOrbitBinding();
    orbit.update();
    emitShotCameraCommitted();
    onRequestRender();
  };

  const alignToAxis = (axis: AlignedViewportAxisId) => {
    glide.active = false;
    if (viewMode === 'lens' && !lockCameraToView) {
      viewMode = 'director';
      params.onViewModeAutoChanged?.('director');
    }
    const cam = getActiveCamera();
    const tgt = getActiveTarget();
    const dist = Math.max(3.2, cam.position.distanceTo(tgt));
    const aligned = computeAlignedAxisCameraPose({
      target: [tgt.x, tgt.y, tgt.z],
      distance: dist,
      axis,
    });
    if (viewMode === 'lens' && lockCameraToView) {
      params.onBeforeCameraEdit?.();
    }
    cam.position.set(aligned.pos[0], aligned.pos[1], aligned.pos[2]);
    tgt.set(aligned.target[0], aligned.target[1], aligned.target[2]);
    cam.lookAt(tgt);
    syncOrbitBinding();
    orbit.update();
    if (viewMode === 'lens' && lockCameraToView) {
      emitShotCameraCommitted();
    }
    onRequestRender();
  };

  const frameObject = (obj: THREE.Object3D) => {
    glide.active = false;
    const cam = getActiveCamera();
    const tgt = getActiveTarget();

    // Official Three.js Editor `Box3 -> Sphere` framing (zero hardcoded height guesses)
    obj.updateMatrixWorld(true);
    scratchFrameBox.setFromObject(obj);

    if (viewMode === 'lens' && lockCameraToView) {
      params.onBeforeCameraEdit?.();
    }

    if (!scratchFrameBox.isEmpty()) {
      scratchFrameBox.getBoundingSphere(scratchFrameSphere);
      const vFov = viewMode === 'lens' ? currentTrueShotVfovDeg : cam.fov;
      const idealDist = computeBoundingSphereFrameDistance({
        radiusM: scratchFrameSphere.radius,
        verticalFovDeg: vFov,
        fillRatio: 1.48,
      });
      scratchFrameDir.subVectors(cam.position, tgt);
      if (scratchFrameDir.lengthSq() < 0.0001) {
        scratchFrameDir.set(0.8, 0.55, 2.2);
      }
      scratchFrameDir.normalize();
      tgt.copy(scratchFrameSphere.center);
      cam.position.copy(tgt).addScaledVector(scratchFrameDir, idealDist);
      cam.position.y = Math.max(0.35, cam.position.y);
    } else {
      const entityH =
        Number(obj.userData?.heightM) ||
        (obj.userData?.stageKind === 'actor' ? 1.7 : 0.9);
      const framed = computeFrameSelectedCameraPose({
        currentCamPos: [cam.position.x, cam.position.y, cam.position.z],
        currentTarget: [tgt.x, tgt.y, tgt.z],
        entityPos: [obj.position.x, obj.position.y, obj.position.z],
        entityHeightM: entityH,
      });
      cam.position.set(framed.pos[0], framed.pos[1], framed.pos[2]);
      tgt.set(framed.target[0], framed.target[1], framed.target[2]);
    }

    cam.lookAt(tgt);
    syncOrbitBinding();
    orbit.update();
    if (viewMode === 'lens' && lockCameraToView) {
      emitShotCameraCommitted();
    }
    onRequestRender();
  };

  const frameZonePoint = (center: [number, number, number], distanceM = 6.2) => {
    glide.active = false;
    const cam = getActiveCamera();
    const tgt = getActiveTarget();
    if (viewMode === 'lens' && lockCameraToView) {
      params.onBeforeCameraEdit?.();
    }
    tgt.set(center[0], center[1], center[2]);
    cam.position.set(center[0] - 1.4, center[1] + distanceM * 0.42, center[2] + distanceM * 0.85);
    cam.lookAt(tgt);
    syncOrbitBinding();
    orbit.update();
    if (viewMode === 'lens' && lockCameraToView) {
      emitShotCameraCommitted();
    }
    onRequestRender();
  };

  const renderViewHelper = (renderer: THREE.WebGLRenderer) => {
    setViewHelperCamera(getActiveCamera());
    viewHelper.center.copy(getActiveTarget());
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      viewHelper.render(renderer);
    } finally {
      renderer.autoClear = prevAutoClear;
    }
  };

  const stepNavigation = (dtSec: number): boolean => {
    let keepAnimating = false;

    if (viewHelper.animating) {
      viewHelper.update(isSoftwareGl ? Math.max(dtSec, 0.25) : dtSec);
      const activeTarget = getActiveTarget();
      orbit.target.copy(activeTarget);
      if (!viewHelper.animating) {
        syncOrbitBinding();
        orbit.update();
        if (viewMode === 'lens' && lockCameraToView && shotCamDirtyDuringGesture) {
          shotCamDirtyDuringGesture = false;
          emitShotCameraCommitted();
        }
      } else {
        keepAnimating = true;
      }
    }

    if (glide.active) {
      const lambda = 12;
      shotCamera.position.x = THREE.MathUtils.damp(shotCamera.position.x, glide.pos.x, lambda, dtSec);
      shotCamera.position.y = THREE.MathUtils.damp(shotCamera.position.y, glide.pos.y, lambda, dtSec);
      shotCamera.position.z = THREE.MathUtils.damp(shotCamera.position.z, glide.pos.z, lambda, dtSec);
      shotTarget.x = THREE.MathUtils.damp(shotTarget.x, glide.target.x, lambda, dtSec);
      shotTarget.y = THREE.MathUtils.damp(shotTarget.y, glide.target.y, lambda, dtSec);
      shotTarget.z = THREE.MathUtils.damp(shotTarget.z, glide.target.z, lambda, dtSec);
      shotCamera.fov = THREE.MathUtils.damp(shotCamera.fov, glide.fovDeg, lambda, dtSec);
      shotCamera.updateProjectionMatrix();
      shotCamera.lookAt(shotTarget);
      if (viewMode === 'lens') {
        syncOrbitBinding();
      }

      const posDist = shotCamera.position.distanceTo(glide.pos);
      const tgtDist = shotTarget.distanceTo(glide.target);
      const fovDiff = Math.abs(shotCamera.fov - glide.fovDeg);
      if (posDist < 0.006 && tgtDist < 0.006 && fovDiff < 0.05) {
        shotCamera.position.copy(glide.pos);
        shotTarget.copy(glide.target);
        shotCamera.fov = glide.fovDeg;
        shotCamera.updateProjectionMatrix();
        shotCamera.lookAt(shotTarget);
        syncOrbitBinding();
        glide.active = false;
      } else {
        keepAnimating = true;
      }
    }

    // WASD / QE smooth camera fly navigation
    const anyWasd =
      keysDown.w || keysDown.a || keysDown.s || keysDown.d || keysDown.q || keysDown.e;
    if (anyWasd) {
      glide.active = false;
      if (viewMode === 'lens' && !lockCameraToView) {
        viewMode = 'director';
        syncOrbitBinding();
        params.onViewModeAutoChanged?.('director');
      }
      const cam = getActiveCamera();
      const tgt = getActiveTarget();
      cam.getWorldDirection(scratchFwd);
      scratchFwd.y = 0;
      if (scratchFwd.lengthSq() > 0.0001) scratchFwd.normalize();
      scratchRight.crossVectors(scratchFwd, worldUp).normalize();

      const speed = (viewMode === 'director' ? 4.8 : 2.6) * dtSec;
      scratchMove.set(0, 0, 0);
      if (keysDown.w) scratchMove.addScaledVector(scratchFwd, speed);
      if (keysDown.s) scratchMove.addScaledVector(scratchFwd, -speed);
      if (keysDown.d) scratchMove.addScaledVector(scratchRight, speed);
      if (keysDown.a) scratchMove.addScaledVector(scratchRight, -speed);
      if (keysDown.e) scratchMove.y += speed * 0.72;
      if (keysDown.q) scratchMove.y -= speed * 0.72;

      cam.position.add(scratchMove);
      cam.position.y = Math.max(0.22, cam.position.y);
      tgt.add(scratchMove);
      orbit.target.copy(tgt);
      orbit.update();
      keepAnimating = true;
    } else if (orbit.enabled && orbit.enableDamping) {
      orbit.update();
    }

    return keepAnimating;
  };

  syncOrbitBinding();

  return {
    shotCamera,
    shotTarget,
    directorCamera,
    directorTarget,
    orbit,
    transform,
    transformHelperObject,
    viewHelper,
    glide,
    getViewMode: () => viewMode,
    setViewMode,
    getLockCameraToView: () => lockCameraToView,
    setLockCameraToView,
    getActiveTool: () => activeTool,
    setActiveTool,
    getSnapEnabled: () => snapEnabled,
    setSnapEnabled,
    getSetLocked: () => setLocked,
    setSetLocked,
    getActiveCamera,
    getActiveTarget,
    getTrueShotVfovDeg: () => currentTrueShotVfovDeg,
    setGizmosVisible,
    syncViewportSize,
    startCameraGlide,
    aimShotCameraAt,
    alignToAxis,
    frameObject,
    frameZonePoint,
    renderViewHelper,
    stepNavigation,
    dispose: () => {
      if (wheelCommitTimer) window.clearTimeout(wheelCommitTimer);
      domElement.style.cursor = '';
      domElement.removeEventListener('contextmenu', onContextMenu);
      domElement.removeEventListener('pointerdown', onPointerDown, true);
      domElement.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('pointerup', endPointer);
      domElement.removeEventListener('pointercancel', endPointer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      transform.detach();
      transform.dispose();
      viewHelper.dispose();
      orbit.dispose();
    },
  };
}

/**
 * Generates a zero-dependency procedural `RoomEnvironment` PMREM studio reflection map on every device.
 */
export function applyStudioRoomEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  return envTex;
}

export interface MountedAtmosphereHandle {
  group: THREE.Group;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  dispose: () => void;
}

/**
 * Mounts calibrated 3-point warm/cool studio lighting + horizon-matched `THREE.FogExp2` +
 * `-45m / -24m` painted Ghibli multiplane backdrop planes (`L0_Sky`, `L1_HorizonPoles`, `L2_TreesGrass`)
 * from any `AnimeEnvironmentClusterRecord` (or default Santa Amelia morning palette).
 */
export function mountApprovedEnvironmentLayers(params: {
  scene: THREE.Scene;
  cluster?: AnimeEnvironmentClusterRecord | null;
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  blueprintPaperMode?: boolean;
}): MountedAtmosphereHandle {
  const { scene, cluster, isSoftwareGl, maxAnisotropy, blueprintPaperMode } = params;
  const group = new THREE.Group();
  group.name = 'CarbonMultiplaneAtmosphere';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const sunRgb = cluster?.sunRgb ?? [255, 243, 214];
  const shadowRgb = cluster?.shadowRgb ?? [102, 120, 148];
  const vec = cluster?.weatherVector;
  const horizonRgb: [number, number, number] = vec
    ? [vec[3] ?? 204, vec[4] ?? 224, vec[5] ?? 240]
    : [204, 224, 240];

  if (blueprintPaperMode) {
    const paperColor = new THREE.Color(0xfaf5e8);
    scene.background = paperColor;
    scene.fog = null;
  } else {
    const bgColor = new THREE.Color(
      horizonRgb[0] / 255,
      horizonRgb[1] / 255,
      horizonRgb[2] / 255,
    );
    scene.background = bgColor;
    scene.fog = new THREE.FogExp2(bgColor.getHex(), 0.0068);

    // Official Three.js Preetham atmospheric Sky dome (`three/addons/objects/Sky.js`)
    // so windows & exterior vistas open onto physical sky luminance instead of a flat void.
    const skyParams = computePreethamSkyParams({
      sunRgb: [sunRgb[0] ?? 255, sunRgb[1] ?? 243, sunRgb[2] ?? 214],
      horizonRgb,
    });
    const sky = new Sky();
    sky.name = 'ThreeOfficialPreethamSky';
    sky.scale.setScalar(220);
    const skyUniforms = sky.material.uniforms as Record<string, { value: unknown }>;
    if (skyUniforms.turbidity) skyUniforms.turbidity.value = skyParams.turbidity;
    if (skyUniforms.rayleigh) skyUniforms.rayleigh.value = skyParams.rayleigh;
    if (skyUniforms.mieCoefficient) skyUniforms.mieCoefficient.value = skyParams.mieCoefficient;
    if (skyUniforms.mieDirectionalG) skyUniforms.mieDirectionalG.value = skyParams.mieDirectionalG;
    if (skyUniforms.sunPosition && skyUniforms.sunPosition.value instanceof THREE.Vector3) {
      const phi = THREE.MathUtils.degToRad(90 - skyParams.elevationDeg);
      const theta = THREE.MathUtils.degToRad(skyParams.azimuthDeg);
      skyUniforms.sunPosition.value.setFromSphericalCoords(1, phi, theta);
    }
    geometries.push(sky.geometry);
    materials.push(sky.material);
    group.add(sky);
  }

  // 1. Calibrated Warm Directional Key Sun Light (single shadow caster on GPU; skipped shadows on software WebGL)
  const keyColor = new THREE.Color(sunRgb[0] / 255, sunRgb[1] / 255, sunRgb[2] / 255);
  const keyLight = new THREE.DirectionalLight(keyColor, blueprintPaperMode ? 1.65 : 1.75);
  keyLight.position.set(12, 19, 10);
  keyLight.castShadow = !isSoftwareGl && !blueprintPaperMode;
  if (keyLight.castShadow) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 55;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -16;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
  }
  group.add(keyLight);

  // 2. Cool Sky / Warm Ground Hemisphere Fill (sculpted form contrast for matte clay mannequins)
  const skyColor = new THREE.Color(
    Math.min(1, shadowRgb[0] / 255 + 0.28),
    Math.min(1, shadowRgb[1] / 255 + 0.3),
    Math.min(1, shadowRgb[2] / 255 + 0.35),
  );
  const groundColor = new THREE.Color(0x6b5642);
  const hemiLight = new THREE.HemisphereLight(
    skyColor,
    groundColor,
    blueprintPaperMode ? 0.9 : 0.72,
  );
  hemiLight.position.set(0, 14, 0);
  group.add(hemiLight);

  // 3. Subtle Rim Backlight for Figure-Ground Separation
  const rimLight = new THREE.DirectionalLight(0xdcebff, 0.42);
  rimLight.position.set(-12, 9, -15);
  group.add(rimLight);

  // 4. Multiplane Ghibli Cyclorama Planes (`-45m` Sky/Horizon + `-24m` Midground Trees) when not in #FAF5E8 blueprint mode
  if (!blueprintPaperMode && cluster && typeof document !== 'undefined') {
    const painted = renderEnvironmentMultiplaneLayers(cluster, {
      width: isSoftwareGl ? 960 : 1920,
      height: isSoftwareGl ? 540 : 1080,
    });

    const skyCompCanvas = document.createElement('canvas');
    skyCompCanvas.width = painted.L0_Sky.width;
    skyCompCanvas.height = painted.L0_Sky.height;
    const sCtx = skyCompCanvas.getContext('2d');
    if (sCtx) {
      sCtx.drawImage(painted.L0_Sky, 0, 0);
      sCtx.drawImage(painted.L1_HorizonPoles, 0, 0);
    }

    const skyTex = new THREE.CanvasTexture(skyCompCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    skyTex.anisotropy = Math.max(1, maxAnisotropy);
    textures.push(skyTex);

    const skyGeo = new THREE.PlaneGeometry(116, 48);
    geometries.push(skyGeo);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      fog: false,
      depthWrite: false,
    });
    materials.push(skyMat);

    const northCyclorama = new THREE.Mesh(skyGeo, skyMat);
    northCyclorama.position.set(0, 14, -45);
    northCyclorama.renderOrder = -10;
    group.add(northCyclorama);

    const treeTex = new THREE.CanvasTexture(painted.L2_TreesGrass);
    treeTex.colorSpace = THREE.SRGBColorSpace;
    treeTex.anisotropy = Math.max(1, maxAnisotropy);
    textures.push(treeTex);

    const treeGeo = new THREE.PlaneGeometry(78, 28);
    geometries.push(treeGeo);
    const treeMat = new THREE.MeshBasicMaterial({
      map: treeTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    materials.push(treeMat);

    const treePlane = new THREE.Mesh(treeGeo, treeMat);
    treePlane.position.set(0, 8.5, -24);
    treePlane.renderOrder = -5;
    group.add(treePlane);
  }

  scene.add(group);

  return {
    group,
    keyLight,
    hemiLight,
    rimLight,
    dispose: () => {
      scene.remove(group);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
