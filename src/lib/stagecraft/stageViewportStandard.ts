// SPDX-License-Identifier: Apache-2.0
/**
 * Pure Deterministic Blender `SPACE_VIEW3D` Viewport Standard (`0` DOM, React, or Three.js imports).
 *
 * Standardizes 3D viewport tools, `16:9` Camera Passepartout optical FOV compensation,
 * aligned orthographic/perspective axis camera poses (`Numpad 1 / 3 / 7`), `Frame Selected` (`Numpad .`),
 * and conflict-free single-key modal shortcuts modeled after Blender 4.x (`blender/source/blender/editors/space_view3d/`).
 */

export type BlenderViewportToolId = 'tweak' | 'translate' | 'rotate' | 'annotate';

export type StageSidebarTabId = 'scene' | 'add';

export type AlignedViewportAxisId = 'front' | 'back' | 'right' | 'left' | 'top' | 'bottom';

export interface CameraPassepartoutGateSpec {
  /** Exact 16:9 active camera frame left offset in CSS pixels */
  left: number;
  /** Exact 16:9 active camera frame top offset in CSS pixels */
  top: number;
  /** Exact 16:9 active camera frame width in CSS pixels */
  width: number;
  /** Exact 16:9 active camera frame height in CSS pixels */
  height: number;
  /** Full viewport container width in CSS pixels */
  viewportWidth: number;
  /** Full viewport container height in CSS pixels */
  viewportHeight: number;
  /**
   * Compensated vertical FOV (degrees) to assign to `shotCamera.fov` when `shotCamera.aspect = viewportWidth / viewportHeight`,
   * guaranteeing that the world region inside `{ left, top, width, height }` matches a `1920x1080` (`16:9`) render 1-to-1
   * while revealing dimmed overscan stage context outside the gate (Blender Passepartout standard).
   */
  compensatedViewportVfovDeg: number;
}

export const BLENDER_VIEWPORT_TOOLS: ReadonlyArray<{
  id: BlenderViewportToolId;
  label: string;
  shortLabel: string;
  shortcut: string;
  description: string;
}> = [
  {
    id: 'tweak',
    label: 'Select Only (V)',
    shortLabel: 'Select',
    shortcut: 'V',
    description: 'Safe Blender Select: click to select cast/prop; drag anywhere to orbit without moving objects',
  },
  {
    id: 'translate',
    label: 'Move Gizmo (G)',
    shortLabel: 'Move',
    shortcut: 'G',
    description: 'Drag XYZ arrows to move selected actor or prop (hold Ctrl to snap 0.25m)',
  },
  {
    id: 'rotate',
    label: 'Rotate Yaw Gizmo (R)',
    shortLabel: 'Rotate',
    shortcut: 'R',
    description: 'Drag yaw ring to turn selected actor or prop (hold Ctrl to snap 15°)',
  },
  {
    id: 'annotate',
    label: 'Annotate Motion Arrows (M)',
    shortLabel: 'Mark',
    shortcut: 'M',
    description: 'Draw vanishing #FF00FF director motion arrows over the 16:9 frame',
  },
];

/**
 * Computes Blender's `view3d_camera_border` 16:9 Passepartout gate rectangle and exact optical vertical FOV
 * compensation so the live viewport never stretches or crops horizontal framing regardless of sidebar width.
 */
export function computeCameraPassepartoutGate(params: {
  viewportWidth: number;
  viewportHeight: number;
  trueGateVfovDeg: number;
  gateAspect?: number;
  marginPx?: number;
}): CameraPassepartoutGateSpec {
  const vw = Math.max(64, params.viewportWidth);
  const vh = Math.max(64, params.viewportHeight);
  const aspect = params.gateAspect ?? 16 / 9;
  const margin = Math.max(0, Math.min(32, params.marginPx ?? 16));

  const availW = Math.max(32, vw - margin * 2);
  const availH = Math.max(32, vh - margin * 2);

  let gateW = availW;
  let gateH = gateW / aspect;
  if (gateH > availH) {
    gateH = availH;
    gateW = gateH * aspect;
  }

  const left = Number(((vw - gateW) * 0.5).toFixed(2));
  const top = Number(((vh - gateH) * 0.5).toFixed(2));

  const trueRad = (Math.max(5, Math.min(135, params.trueGateVfovDeg)) * Math.PI) / 180;
  const scaleH = vh / Math.max(1, gateH);
  const compRad = 2 * Math.atan(Math.tan(trueRad * 0.5) * scaleH);
  const compensatedViewportVfovDeg = Number(
    Math.min(145, Math.max(5, (compRad * 180) / Math.PI)).toFixed(4),
  );

  return {
    left,
    top,
    width: Number(gateW.toFixed(2)),
    height: Number(gateH.toFixed(2)),
    viewportWidth: vw,
    viewportHeight: vh,
    compensatedViewportVfovDeg,
  };
}

/**
 * Computes aligned axis camera position (`Front 1`, `Back Ctrl+1`, `Right 3`, `Left Ctrl+3`, `Top 7`, `Bottom Ctrl+7`)
 * around a given orbit target at `distance` meters.
 */
export function computeAlignedAxisCameraPose(params: {
  target: [number, number, number];
  distance: number;
  axis: AlignedViewportAxisId;
}): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  const [tx, ty, tz] = params.target;
  const d = Math.max(1.8, Math.min(60, params.distance));

  switch (params.axis) {
    case 'front':
      return { pos: [tx, ty + 0.35, tz + d], target: [tx, ty, tz] };
    case 'back':
      return { pos: [tx, ty + 0.35, tz - d], target: [tx, ty, tz] };
    case 'right':
      return { pos: [tx + d, ty + 0.35, tz], target: [tx, ty, tz] };
    case 'left':
      return { pos: [tx - d, ty + 0.35, tz], target: [tx, ty, tz] };
    case 'top':
      // Tiny +Z offset avoids gimbal singularity with worldUp = (0, 1, 0) in OrbitControls
      return { pos: [tx, ty + d * 1.15, tz + 0.04], target: [tx, ty, tz] };
    case 'bottom':
      return { pos: [tx, Math.max(0.25, ty - d), tz + 0.04], target: [tx, ty, tz] };
  }
}

/**
 * Computes Blender `Numpad .` (`Frame Selected`) camera position and target, preserving the current
 * viewing azimuth/elevation direction while framing an entity of `entityHeightM`.
 */
export function computeFrameSelectedCameraPose(params: {
  currentCamPos: [number, number, number];
  currentTarget: [number, number, number];
  entityPos: [number, number, number];
  entityHeightM: number;
}): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  const focusY = params.entityPos[1] + Math.max(0.25, params.entityHeightM * 0.58);
  const nextTarget: [number, number, number] = [
    Number(params.entityPos[0].toFixed(3)),
    Number(focusY.toFixed(3)),
    Number(params.entityPos[2].toFixed(3)),
  ];

  let dx = params.currentCamPos[0] - params.currentTarget[0];
  let dy = params.currentCamPos[1] - params.currentTarget[1];
  let dz = params.currentCamPos[2] - params.currentTarget[2];
  let len = Math.hypot(dx, dy, dz);
  if (len < 0.001) {
    dx = 0.8;
    dy = 0.6;
    dz = 2.4;
    len = Math.hypot(dx, dy, dz);
  }

  const idealDist = Math.max(2.1, Math.min(12, params.entityHeightM * 2.15));
  const scale = idealDist / len;
  return {
    pos: [
      Number((nextTarget[0] + dx * scale).toFixed(3)),
      Number(Math.max(0.35, nextTarget[1] + dy * scale).toFixed(3)),
      Number((nextTarget[2] + dz * scale).toFixed(3)),
    ],
    target: nextTarget,
  };
}

export type BlenderViewportCommand =
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'set_tool'; tool: BlenderViewportToolId }
  | { type: 'toggle_camera_view' }
  | { type: 'align_axis'; axis: AlignedViewportAxisId }
  | { type: 'frame_selected' }
  | { type: 'frame_zone' }
  | { type: 'toggle_sidebar'; tab?: StageSidebarTabId }
  | { type: 'toggle_timeline_dock' }
  | { type: 'toggle_cutaway_xray' }
  | { type: 'toggle_overlays' }
  | { type: 'insert_keyframe_mark' }
  | { type: 'delete_selected' }
  | { type: 'reset_location' }
  | { type: 'reset_rotation' }
  | { type: 'prev_shot' }
  | { type: 'next_shot' }
  | { type: 'toggle_play' }
  | { type: 'escape' };

/**
 * Pure Blender `SPACE_VIEW3D` shortcut resolver (`0` DOM coupling).
 * Ignores keystrokes inside form controls, and ensures `WASD`/`QE` camera fly keys never collide
 * (`W` selects Tweak tool only on clean single press when not holding movement modifiers, while
 * `G` = Move, `R` = Rotate, `0` = Camera View, `.` / `F` = Frame Selected, `N` / `T` = Sidebar, `Shift+A` = Add Asset).
 */
export function resolveBlenderViewportShortcut(params: {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  inFormElement?: boolean;
  hasSelection?: boolean;
}): BlenderViewportCommand | null {
  if (params.inFormElement) return null;

  const mod = Boolean(params.ctrlKey || params.metaKey);
  const shift = Boolean(params.shiftKey);
  const alt = Boolean(params.altKey);
  const k = params.key;
  const lower = k.toLowerCase();

  // Undo / Redo
  if (mod && !alt && lower === 'z') {
    return shift ? { type: 'redo' } : { type: 'undo' };
  }
  if (mod && !alt && lower === 'y') {
    return { type: 'redo' };
  }
  if (mod) return null;

  // Alt+G / Alt+R (Blender Clear Location / Clear Rotation) & Alt+Z (Blender Toggle X-Ray / Wall Cutaway)
  if (alt && !shift) {
    if (lower === 'g') return { type: 'reset_location' };
    if (lower === 'r') return { type: 'reset_rotation' };
    if (lower === 'z') return { type: 'toggle_cutaway_xray' };
    return null;
  }
  if (alt && shift && lower === 'z') {
    return { type: 'toggle_overlays' };
  }

  // Shift+A -> Open `+ Add` Asset Browser (Blender Add Menu standard)
  if (shift && !alt && lower === 'a') {
    return { type: 'toggle_sidebar', tab: 'add' };
  }

  if (k === 'Escape') return { type: 'escape' };
  if (k === ' ') return { type: 'toggle_play' };
  if (k === '[') return { type: 'prev_shot' };
  if (k === ']') return { type: 'next_shot' };
  if (k === 'Home') return { type: 'frame_zone' };

  // Blender Numpad / Top-Row View Navigation (`0`, `1`, `3`, `7`, `.`)
  if (k === '0' || params.code === 'Numpad0') {
    return { type: 'toggle_camera_view' };
  }
  if (k === '1' || params.code === 'Numpad1') {
    return { type: 'align_axis', axis: shift ? 'back' : 'front' };
  }
  if (k === '3' || params.code === 'Numpad3') {
    return { type: 'align_axis', axis: shift ? 'left' : 'right' };
  }
  if (k === '7' || params.code === 'Numpad7') {
    return { type: 'align_axis', axis: shift ? 'bottom' : 'top' };
  }
  if (k === '.' || params.code === 'NumpadDecimal' || lower === 'f') {
    return { type: 'frame_selected' };
  }

  if (shift) return null;

  // Blender Transform & Viewport Tools (`V` Select/Tweak, `G` Move, `R` Rotate, `M` Annotate Mark)
  // Note: `W/A/S/D` remain smooth fly keys when held; `V`, `G`, `R`, `M` never collide with fly keys.
  if (lower === 'g') return { type: 'set_tool', tool: 'translate' };
  if (lower === 'r') return { type: 'set_tool', tool: 'rotate' };
  if (lower === 'v') return { type: 'set_tool', tool: 'tweak' };
  if (lower === 'm') return { type: 'set_tool', tool: 'annotate' };

  // Blender Panel & Timeline Toggles (`N` = Outliner/Item Sidebar, `T` = Sidebar, `H` = Timeline Dock)
  if (lower === 'n') return { type: 'toggle_sidebar', tab: 'scene' };
  if (lower === 't') return { type: 'toggle_sidebar' };
  if (lower === 'h') return { type: 'toggle_timeline_dock' };

  // Blender `I` = Insert / Capture Keyframe Mark; `X` / `Delete` / `Backspace` = Delete Selected
  if (lower === 'i') return { type: 'insert_keyframe_mark' };
  if (
    params.hasSelection &&
    (lower === 'x' || k === 'Delete' || k === 'Backspace')
  ) {
    return { type: 'delete_selected' };
  }

  return null;
}

export type DirectorShotPresetId = 'wide' | 'medium' | 'close_up' | 'ots' | 'reverse' | 'top';

export const DIRECTOR_SHOT_PRESETS: ReadonlyArray<{
  id: DirectorShotPresetId;
  label: string;
  title: string;
}> = [
  { id: 'wide', label: 'Wide 24', title: 'Wide 24mm room establishing master' },
  { id: 'medium', label: 'Med 35', title: 'Medium 35mm waist-up staging on subject' },
  { id: 'close_up', label: 'CU 50', title: 'Close-Up 50mm head-and-shoulders on subject eyeline' },
  { id: 'ots', label: 'OTS 50', title: 'Over-the-Shoulder 50mm framing toward subject' },
  { id: 'reverse', label: 'Reverse', title: 'Reverse 180° counter-angle preserving lens height' },
  { id: 'top', label: 'Top Plan', title: 'High overhead blocking plan view' },
];

export interface StageZoneRoomBounds {
  centerX: number;
  centerZ: number;
  widthM: number;
  depthM: number;
  ceilingHeightM?: number;
}

function clampToRoomInterior(
  x: number,
  z: number,
  bounds?: StageZoneRoomBounds,
  wallMarginM = 0.48,
): [number, number] {
  if (!bounds) return [x, z];
  const halfW = Math.max(0.8, bounds.widthM * 0.5 - wallMarginM);
  const halfD = Math.max(0.8, bounds.depthM * 0.5 - wallMarginM);
  return [
    Math.max(bounds.centerX - halfW, Math.min(bounds.centerX + halfW, x)),
    Math.max(bounds.centerZ - halfD, Math.min(bounds.centerZ + halfD, z)),
  ];
}

/**
 * Computes the yaw angle (degrees, where 0° faces +Z) so an actor at `actorPos` faces `lookAtPos`.
 */
export function computeYawFacingPointDeg(
  actorPos: [number, number, number],
  lookAtPos: [number, number, number],
): number {
  const dx = lookAtPos[0] - actorPos[0];
  const dz = lookAtPos[2] - actorPos[2];
  if (Math.hypot(dx, dz) < 0.001) return 0;
  return Math.round((Math.atan2(dx, dz) * 180) / Math.PI);
}

/**
 * Computes effortless 1-click film-director camera blocking poses (`Wide`, `Medium`, `Close-Up`, `OTS`,
 * `Reverse`, `Top Plan`) anchored to the active subject/room and clamped safely inside interior walls.
 */
export function computeDirectorShotPreset(params: {
  preset: DirectorShotPresetId;
  subjectPos: [number, number, number];
  subjectYawDeg: number;
  subjectHeightM: number;
  currentCamPos: [number, number, number];
  currentTarget: [number, number, number];
  currentFocalMm: number;
  secondaryPos?: [number, number, number] | null;
  zoneBounds?: StageZoneRoomBounds;
}): {
  pos: [number, number, number];
  target: [number, number, number];
  focalMm: 24 | 28 | 35 | 50 | 65 | 85;
} {
  const [sx, sy, sz] = params.subjectPos;
  const h = Math.max(0.4, params.subjectHeightM);
  const bounds = params.zoneBounds;
  const yawRad = (params.subjectYawDeg * Math.PI) / 180;

  // Pick the clearest 3/4 front side of the subject inside the room
  const pickClearFrontCandidate = (dist: number, offsetRad: number): [number, number] => {
    const angles = [yawRad + offsetRad, yawRad - offsetRad, yawRad + Math.PI - offsetRad];
    let best: [number, number] = [sx + Math.sin(angles[0]!) * dist, sz + Math.cos(angles[0]!) * dist];
    let bestClearance = -Infinity;
    for (const a of angles) {
      const rawX = sx + Math.sin(a) * dist;
      const rawZ = sz + Math.cos(a) * dist;
      const [cx, cz] = clampToRoomInterior(rawX, rawZ, bounds);
      const achievedDist = Math.hypot(cx - sx, cz - sz);
      if (achievedDist > bestClearance) {
        bestClearance = achievedDist;
        best = [cx, cz];
      }
    }
    return best;
  };

  if (params.preset === 'wide') {
    const tgt: [number, number, number] = [
      Number((bounds ? (bounds.centerX * 0.55 + sx * 0.45) : sx).toFixed(2)),
      Number((sy + h * 0.55).toFixed(2)),
      Number((bounds ? (bounds.centerZ * 0.55 + sz * 0.45) : sz).toFixed(2)),
    ];
    const wideDist = bounds ? Math.max(3.0, Math.min(5.2, Math.max(bounds.widthM, bounds.depthM) * 0.65)) : 4.2;
    const [cx, cz] = pickClearFrontCandidate(wideDist, 0.55);
    return {
      pos: [Number(cx.toFixed(2)), Number(Math.max(1.35, sy + 1.52).toFixed(2)), Number(cz.toFixed(2))],
      target: tgt,
      focalMm: 24,
    };
  }

  if (params.preset === 'medium') {
    const eyeY = sy + h * 0.72;
    const [cx, cz] = pickClearFrontCandidate(2.35, 0.38);
    return {
      pos: [Number(cx.toFixed(2)), Number(Math.max(1.15, eyeY + 0.08).toFixed(2)), Number(cz.toFixed(2))],
      target: [Number(sx.toFixed(2)), Number(eyeY.toFixed(2)), Number(sz.toFixed(2))],
      focalMm: 35,
    };
  }

  if (params.preset === 'close_up') {
    const headY = sy + h * 0.84;
    const [cx, cz] = pickClearFrontCandidate(1.45, 0.28);
    return {
      pos: [Number(cx.toFixed(2)), Number(Math.max(1.12, headY + 0.03).toFixed(2)), Number(cz.toFixed(2))],
      target: [Number(sx.toFixed(2)), Number(headY.toFixed(2)), Number(sz.toFixed(2))],
      focalMm: 50,
    };
  }

  if (params.preset === 'ots') {
    const headY = sy + h * 0.8;
    if (params.secondaryPos) {
      const [ox, oy, oz] = params.secondaryPos;
      const dx = ox - sx;
      const dz = oz - sz;
      const len = Math.max(0.4, Math.hypot(dx, dz));
      const ux = dx / len;
      const uz = dz / len;
      // Place camera slightly behind & to the right of secondary actor's shoulder looking back at subject
      const rawX = ox + ux * 0.85 - uz * 0.45;
      const rawZ = oz + uz * 0.85 + ux * 0.45;
      const [cx, cz] = clampToRoomInterior(rawX, rawZ, bounds);
      return {
        pos: [Number(cx.toFixed(2)), Number(Math.max(1.2, oy + 1.42).toFixed(2)), Number(cz.toFixed(2))],
        target: [Number(sx.toFixed(2)), Number(headY.toFixed(2)), Number(sz.toFixed(2))],
        focalMm: 50,
      };
    }
    // Single-actor OTS: look past the subject's rear-right shoulder toward what they face
    const rawX = sx - Math.sin(yawRad) * 1.35 + Math.cos(yawRad) * 0.55;
    const rawZ = sz - Math.cos(yawRad) * 1.35 - Math.sin(yawRad) * 0.55;
    const [cx, cz] = clampToRoomInterior(rawX, rawZ, bounds);
    const aimX = sx + Math.sin(yawRad) * 1.1;
    const aimZ = sz + Math.cos(yawRad) * 1.1;
    return {
      pos: [Number(cx.toFixed(2)), Number(Math.max(1.22, sy + h * 0.86).toFixed(2)), Number(cz.toFixed(2))],
      target: [Number(aimX.toFixed(2)), Number((sy + h * 0.72).toFixed(2)), Number(aimZ.toFixed(2))],
      focalMm: 50,
    };
  }

  if (params.preset === 'reverse') {
    const [tx, ty, tz] = params.currentTarget;
    const dx = params.currentCamPos[0] - tx;
    const dz = params.currentCamPos[2] - tz;
    const dist = Math.max(1.5, Math.min(4.8, Math.hypot(dx, dz)));
    const len = Math.max(0.001, Math.hypot(dx, dz));
    const rawX = tx - (dx / len) * dist;
    const rawZ = tz - (dz / len) * dist;
    const [cx, cz] = clampToRoomInterior(rawX, rawZ, bounds);
    const validFocals = [24, 28, 35, 50, 65, 85] as const;
    const snappedFocal =
      validFocals.find((f) => f === params.currentFocalMm) ?? 35;
    return {
      pos: [Number(cx.toFixed(2)), Number(Math.max(1.15, params.currentCamPos[1]).toFixed(2)), Number(cz.toFixed(2))],
      target: [Number(tx.toFixed(2)), Number(ty.toFixed(2)), Number(tz.toFixed(2))],
      focalMm: snappedFocal,
    };
  }

  // `top` — High overhead blocking plan
  const cx = bounds ? bounds.centerX : sx;
  const cz = bounds ? bounds.centerZ : sz;
  const span = bounds ? Math.max(bounds.widthM, bounds.depthM) : 4.5;
  return {
    pos: [Number(cx.toFixed(2)), Number(Math.max(4.6, span * 1.25).toFixed(2)), Number((cz + 0.35).toFixed(2))],
    target: [Number(cx.toFixed(2)), 0.75, Number(cz.toFixed(2))],
    focalMm: 28,
  };
}

export interface RoomLinkedSetPlateSummary {
  isLinked: boolean;
  handle: string;
  label: string;
  filename: string | null;
  thumbnailDataUrl: string | null;
  plateWidth: number | null;
  plateHeight: number | null;
  source: 'shot_slot1' | 'scene_slot1' | 'linked_plate_pool' | 'manifest_unlinked';
  roomDimensionsLabel: string;
}

/**
 * Pure resolver linking the active 3D Stage room/zone to its linked Location Master Plate in `ProjectPack`
 * so the 3D workstation is modeled directly around the user's linked set plates without copying raw PNG blobs.
 */
export function resolveRoomLinkedSetPlate(params: {
  sceneNumber: number;
  shotId: string;
  zoneLabel: string;
  zoneWidthM?: number;
  zoneDepthM?: number;
  ceilingHeightM?: number;
  canonicalLocationName: string;
  shotSlot1?: {
    handle?: string;
    label?: string;
    fullFileName?: string;
    masterFilename?: string;
    thumbnailDataUrl?: string;
  } | null;
  sceneSlot1?: {
    handle?: string;
    label?: string;
    fullFileName?: string;
    masterFilename?: string;
    thumbnailDataUrl?: string;
  } | null;
  linkedPlates?: ReadonlyArray<{
    assetType: string;
    filename: string;
    subjectName: string;
    matchedHandle?: string;
    sceneNumbers: number[];
    thumbnailDataUrl?: string;
    width?: number;
    height?: number;
  }>;
}): RoomLinkedSetPlateSummary {
  const dims =
    params.zoneWidthM && params.zoneDepthM
      ? `${params.zoneWidthM.toFixed(1)}m × ${params.zoneDepthM.toFixed(1)}m × ${(params.ceilingHeightM ?? 2.8).toFixed(1)}m`
      : 'Room blueprint active';

  const fallbackHandle =
    params.shotSlot1?.handle ||
    params.sceneSlot1?.handle ||
    `@${params.canonicalLocationName.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Set_Plate'}_01`;

  if (params.shotSlot1 && (params.shotSlot1.thumbnailDataUrl || params.shotSlot1.fullFileName)) {
    return {
      isLinked: true,
      handle: params.shotSlot1.handle || fallbackHandle,
      label: params.shotSlot1.label || params.zoneLabel,
      filename: params.shotSlot1.fullFileName || params.shotSlot1.masterFilename || null,
      thumbnailDataUrl: params.shotSlot1.thumbnailDataUrl || null,
      plateWidth: null,
      plateHeight: null,
      source: 'shot_slot1',
      roomDimensionsLabel: dims,
    };
  }

  if (params.sceneSlot1 && (params.sceneSlot1.thumbnailDataUrl || params.sceneSlot1.fullFileName)) {
    return {
      isLinked: true,
      handle: params.sceneSlot1.handle || fallbackHandle,
      label: params.sceneSlot1.label || params.zoneLabel,
      filename: params.sceneSlot1.fullFileName || params.sceneSlot1.masterFilename || null,
      thumbnailDataUrl: params.sceneSlot1.thumbnailDataUrl || null,
      plateWidth: null,
      plateHeight: null,
      source: 'scene_slot1',
      roomDimensionsLabel: dims,
    };
  }

  const locationPlates = (params.linkedPlates ?? []).filter((p) => p.assetType === 'location');
  const normZone = params.zoneLabel.toLowerCase();
  const normLoc = params.canonicalLocationName.toLowerCase();
  const poolMatch =
    locationPlates.find(
      (p) =>
        p.sceneNumbers.includes(params.sceneNumber) &&
        (p.subjectName.toLowerCase().includes(normZone.split('(')[0]!.trim()) ||
          p.filename.toLowerCase().includes(normZone.split(' ')[0]!.trim())),
    ) ??
    locationPlates.find((p) => p.sceneNumbers.includes(params.sceneNumber)) ??
    locationPlates.find((p) => p.subjectName.toLowerCase().includes(normLoc.split(' ')[0]!.trim()));

  if (poolMatch) {
    return {
      isLinked: true,
      handle: poolMatch.matchedHandle || fallbackHandle,
      label: poolMatch.subjectName || params.zoneLabel,
      filename: poolMatch.filename,
      thumbnailDataUrl: poolMatch.thumbnailDataUrl || null,
      plateWidth: poolMatch.width ?? null,
      plateHeight: poolMatch.height ?? null,
      source: 'linked_plate_pool',
      roomDimensionsLabel: dims,
    };
  }

  return {
    isLinked: false,
    handle: fallbackHandle,
    label: params.zoneLabel || params.canonicalLocationName,
    filename: null,
    thumbnailDataUrl: null,
    plateWidth: null,
    plateHeight: null,
    source: 'manifest_unlinked',
    roomDimensionsLabel: dims,
  };
}

/**
 * Official Three.js Editor spherical auto-framing distance (`Box3.getBoundingSphere`):
 * guarantees an object of radius `radiusM` fits cleanly inside the camera's vertical FOV.
 */
export function computeBoundingSphereFrameDistance(params: {
  radiusM: number;
  verticalFovDeg: number;
  fillRatio?: number;
  minDistanceM?: number;
  maxDistanceM?: number;
}): number {
  const r = Math.max(0.22, params.radiusM);
  const halfFovRad = (Math.max(12, Math.min(120, params.verticalFovDeg)) * Math.PI) / 360;
  const fill = Math.max(1.05, Math.min(2.6, params.fillRatio ?? 1.45));
  const raw = (r / Math.sin(halfFovRad)) * fill;
  const minD = params.minDistanceM ?? 1.45;
  const maxD = params.maxDistanceM ?? 16;
  return Number(Math.max(minD, Math.min(maxD, raw)).toFixed(3));
}

export interface ThreePreethamSkyParams {
  elevationDeg: number;
  azimuthDeg: number;
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
}

/**
 * Maps a scene's sun & horizon RGB palette into calibrated `three/addons/objects/Sky.js`
 * Preetham atmospheric scattering shader uniforms (Day, Golden Hour/Dusk, Night).
 */
export function computePreethamSkyParams(params: {
  sunRgb: [number, number, number];
  horizonRgb: [number, number, number];
}): ThreePreethamSkyParams {
  const horizonLuma =
    (0.299 * params.horizonRgb[0] +
      0.587 * params.horizonRgb[1] +
      0.114 * params.horizonRgb[2]) /
    255;
  const warmth = (params.sunRgb[0] - params.sunRgb[2]) / 255;

  if (horizonLuma < 0.24) {
    // Cool twilight / night exterior sky
    return {
      elevationDeg: -4,
      azimuthDeg: 145,
      turbidity: 2.2,
      rayleigh: 0.45,
      mieCoefficient: 0.002,
      mieDirectionalG: 0.72,
    };
  }
  if (warmth > 0.28 || horizonLuma < 0.56) {
    // Golden hour / warm dusk Santa Amelia sky
    return {
      elevationDeg: 7.5,
      azimuthDeg: 158,
      turbidity: 8.5,
      rayleigh: 2.8,
      mieCoefficient: 0.006,
      mieDirectionalG: 0.84,
    };
  }
  // Crisp sunlit California summer day
  return {
    elevationDeg: 28,
    azimuthDeg: 142,
    turbidity: 4.2,
    rayleigh: 1.35,
    mieCoefficient: 0.004,
    mieDirectionalG: 0.78,
  };
}

