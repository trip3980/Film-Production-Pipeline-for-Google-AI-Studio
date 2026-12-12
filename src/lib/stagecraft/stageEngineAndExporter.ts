// SPDX-License-Identifier: Apache-2.0
/**
 * Lazy-Loaded Three.js Multi-Room Extruded Floorplan Stage Engine, Smart Wall Cutaway,
 * 14-Joint Articulated Matte Cel Rig + 10 Cinema Poses + `#FAF5E8` GPU Chroma-Keyed Ghibli Standees,
 * Composite 3–12 Part SC001 Set Props, Layer-1 Director Camera Frustum / Trajectory Helpers,
 * Live 2D Screen-Space Blocking Compiler, and Synchronous `People: OFF` 5-View Blueprint / `People: ON` StageRef Exporter.
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type {
  BlueprintViewAngleId,
  LockedShotStageRecord,
  StageActorDisplayMode,
  StageActorPlacement,
  StageDirectorArrowStroke,
  StageLocationLayoutSpec,
  StagePortalDoorwaySpec,
  StagePropPlacement,
  StageRoomZoneSpec,
} from './stageTypes';
import {
  STAGE_POSE_PRESETS,
  computeBlueprintViewCameraSpec,
  normalizeStagePoseId,
} from './stageCatalogAndSearch';
import { resolveStandeePlateDataUrl } from './embeddedStandeePlates';
import { primeFocalMmToVerticalFovDeg } from './stageControlsAndAtmosphere';

// Reusable module-scope math scratchpads (Zero per-frame GC allocations)
const _scratchCamPos = new THREE.Vector3();
const _scratchTargetPos = new THREE.Vector3();
const _scratchCamToTarget = new THREE.Vector3();
const _scratchCamToWall = new THREE.Vector3();
const _scratchWallNormal = new THREE.Vector3();
const _scratchProj = new THREE.Vector3();
const _scratchStandeeWorldPos = new THREE.Vector3();
const _scratchParentQuat = new THREE.Quaternion();
const _scratchTargetWorldQuat = new THREE.Quaternion();
const _scratchEuler = new THREE.Euler();

export interface CutawayWallRecord {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  worldCenter: THREE.Vector3;
  inwardNormal: THREE.Vector3;
  zoneKey: string;
}

export interface ArticulatedHumanRigJoints {
  rigRoot: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  shoulderL: THREE.Group;
  elbowL: THREE.Group;
  shoulderR: THREE.Group;
  elbowR: THREE.Group;
  hipL: THREE.Group;
  kneeL: THREE.Group;
  hipR: THREE.Group;
  kneeR: THREE.Group;
  basePelvisY: number;
  heightM: number;
}

export interface BuiltMultiRoomStageHandle {
  root: THREE.Group;
  walls: CutawayWallRecord[];
  interactables: THREE.Object3D[];
  actorsGroup: THREE.Group;
  propsGroup: THREE.Group;
  droppingTissueMesh: THREE.Mesh;
  dispose: () => void;
}

function addSubtleInkEdges(
  mesh: THREE.Mesh,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  opacity = 0.28,
): void {
  const edgeGeo = trackGeo(new THREE.EdgesGeometry(mesh.geometry, 28));
  const edgeMat = trackMat(
    new THREE.LineBasicMaterial({
      color: 0x241e1a,
      transparent: true,
      opacity,
    }),
  );
  const lines = new THREE.LineSegments(edgeGeo, edgeMat);
  // Decorative cel ink edges must never intercept 3D picking rays (Three.js Raycaster defaults Line.threshold = 1.0m)
  lines.raycast = () => {};
  mesh.add(lines);
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(15, 18, 24, 0.52)');
    g.addColorStop(0.6, 'rgba(15, 18, 24, 0.22)');
    g.addColorStop(1, 'rgba(15, 18, 24, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorboardCanvasTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(28, 18, 10, 0.22)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 244, 224, 0.06)';
    ctx.lineWidth = 1;
    for (let y = 4; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

/**
 * Generates a linear-space (`NoColorSpace`) procedural wood-grain grayscale `CanvasTexture`
 * for PBR `bumpMap` micro-relief on floors and oak furniture (zero external assets).
 */
function makeWoodGrainBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 3) {
      const shade = 114 + Math.round(Math.sin(y * 0.27) * 14 + Math.cos(y * 0.71) * 8);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 256, 2);
    }
    ctx.fillStyle = '#383838';
    for (let y = 0; y < 256; y += 32) {
      ctx.fillRect(0, y, 256, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function enableStageMeshShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData?.isContactShadow || obj.userData?.isHitProxy || obj.userData?.isBillboardStandee) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      return;
    }
    const mat = obj.material;
    const isVisibleMat = Array.isArray(mat) ? mat.some((m) => m.visible !== false) : mat.visible !== false;
    if (!isVisibleMat) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      return;
    }
    obj.castShadow = true;
    obj.receiveShadow = true;
  });
}

/**
 * Wordless charcoal study of working forearms & hands on `#FAF5E8` sketch paper (`0` text/letters).
 */
function makeCharcoalForearmSketchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FAF5E8';
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = 'rgba(42, 36, 32, 0.72)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Forearm contour study 1
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(32, 148);
    ctx.quadraticCurveTo(88, 118, 148, 86);
    ctx.quadraticCurveTo(176, 72, 198, 56);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(46, 166);
    ctx.quadraticCurveTo(104, 136, 158, 106);
    ctx.quadraticCurveTo(186, 94, 212, 78);
    ctx.stroke();

    // Knuckles & articulated finger gesture lines
    ctx.lineWidth = 2.1;
    for (let f = 0; f < 4; f += 1) {
      ctx.beginPath();
      ctx.moveTo(192 + f * 5, 58 + f * 5);
      ctx.quadraticCurveTo(216 + f * 3, 44 + f * 6, 228 - f * 2, 52 + f * 7);
      ctx.stroke();
    }

    // Charcoal cross-hatching shading along tendon belly
    ctx.strokeStyle = 'rgba(42, 36, 32, 0.28)';
    ctx.lineWidth = 1.4;
    for (let h = 0; h < 14; h += 1) {
      const x = 66 + h * 8;
      const y = 136 - h * 4;
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 10);
      ctx.lineTo(x + 8, y + 10);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function makeWovenRunnerTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 128);
    const stripes = [
      { y: 10, h: 8, color: '#FAF5E8' },
      { y: 24, h: 12, color: '#5E3A24' },
      { y: 56, h: 16, color: '#D99B4E' },
      { y: 92, h: 12, color: '#5E3A24' },
      { y: 110, h: 8, color: '#FAF5E8' },
    ];
    for (const s of stripes) {
      ctx.fillStyle = s.color;
      ctx.fillRect(0, s.y, 256, s.h);
    }
    ctx.strokeStyle = 'rgba(36, 24, 16, 0.18)';
    ctx.lineWidth = 2;
    for (let x = 8; x < 256; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 128);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function makeDefaultGhibliStandeeCanvas(displayName: string, tintHex: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Canonical #FAF5E8 cel-paper background (chroma-keyed in GPU shader)
    ctx.fillStyle = '#FAF5E8';
    ctx.fillRect(0, 0, 256, 512);

    ctx.strokeStyle = '#241E1A';
    ctx.lineWidth = 5;

    // Legs
    ctx.fillStyle = '#384659';
    ctx.fillRect(92, 310, 28, 178);
    ctx.strokeRect(92, 310, 28, 178);
    ctx.fillRect(136, 310, 28, 178);
    ctx.strokeRect(136, 310, 28, 178);

    // Torso shirt / tunic
    ctx.fillStyle = tintHex;
    ctx.beginPath();
    ctx.roundRect(74, 152, 108, 166, 18);
    ctx.fill();
    ctx.stroke();

    // Head & hair cap
    ctx.fillStyle = '#EAC5A4';
    ctx.beginPath();
    ctx.arc(128, 96, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2C221D';
    ctx.beginPath();
    ctx.arc(128, 84, 45, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(88, 196, 80, 12);
    void displayName;
  }
  return canvas;
}

/**
 * Creates a GPU YUV `#FAF5E8` cel-paper chroma-key `THREE.ShaderMaterial` so reference plates
 * on `#FAF5E8` warm animation paper stand cleanly in 3D space without rectangular paper boxes.
 */
export function createCelPaperChromaKeyStandeeMaterial(texture: THREE.Texture): THREE.ShaderMaterial {
  const linearKey = new THREE.Color('#FAF5E8');
  return new THREE.ShaderMaterial({
    uniforms: {
      uPlateTex: { value: texture },
      uKeySrgb: { value: new THREE.Vector3(250 / 255, 245 / 255, 232 / 255) },
      uKeyLinear: { value: new THREE.Vector3(linearKey.r, linearKey.g, linearKey.b) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uPlateTex;
      uniform vec3 uKeySrgb;
      uniform vec3 uKeyLinear;
      varying vec2 vUv;

      vec3 rgbToYuv(vec3 c) {
        float y = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
        float u = -0.14713 * c.r - 0.28886 * c.g + 0.436 * c.b;
        float v = 0.615 * c.r - 0.51499 * c.g - 0.10001 * c.b;
        return vec3(y, u, v);
      }

      float paperDistance(vec3 pix, vec3 key) {
        vec3 yuvPix = rgbToYuv(pix);
        vec3 yuvKey = rgbToYuv(key);
        float chromaDist = distance(yuvPix.yz, yuvKey.yz);
        float lumaDist = abs(yuvPix.x - yuvKey.x);
        return chromaDist * 2.4 + lumaDist * 0.85;
      }

      void main() {
        vec4 texel = texture2D(uPlateTex, vUv);
        float dLin = paperDistance(texel.rgb, uKeyLinear);
        float dSrgb = paperDistance(texel.rgb, uKeySrgb);
        float paperDiff = min(dLin, dSrgb);
        vec3 activeKey = dLin <= dSrgb ? uKeyLinear : uKeySrgb;
        float alpha = texel.a * smoothstep(0.11, 0.25, paperDiff);
        if (alpha < 0.28) discard;
        float spill = (1.0 - smoothstep(0.11, 0.34, paperDiff)) * 0.42;
        vec3 cleanRgb = clamp((texel.rgb - activeKey * spill) / max(0.4, 1.0 - spill), 0.0, 1.0);
        gl_FragColor = vec4(cleanRgb, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    alphaTest: 0.05,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
}

function buildStandeeTextureWithEmbeddedSupport(params: {
  explicitDataUrl?: string | null;
  handle?: string | null;
  label: string;
  catalogItemId?: string | null;
  tintHex: string;
  maxAnisotropy: number;
  trackTex: <T extends THREE.Texture>(t: T) => T;
  onAsyncTextureReady?: () => void;
}): { texture: THREE.Texture; aspectRatio: number } {
  const fallbackCanvas = makeDefaultGhibliStandeeCanvas(params.label, params.tintHex);
  const resolved = resolveStandeePlateDataUrl({
    explicitDataUrl: params.explicitDataUrl,
    handle: params.handle,
    label: params.label,
    catalogItemId: params.catalogItemId,
  });

  if (resolved.dataUrl && typeof Image !== 'undefined') {
    const tex = params.trackTex(
      new THREE.Texture<HTMLCanvasElement | HTMLImageElement>(fallbackCanvas),
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.max(1, params.maxAnisotropy);
    tex.needsUpdate = true;

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      tex.image = img;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      params.onAsyncTextureReady?.();
    };
    img.src = resolved.dataUrl;
    const aspect =
      resolved.plateKey === 'cat'
        ? 1.15
        : resolved.plateKey === 'snoopy'
          ? 0.82
          : 0.66;
    return { texture: tex, aspectRatio: aspect };
  }

  const fallbackTex = params.trackTex(new THREE.CanvasTexture(fallbackCanvas));
  fallbackTex.colorSpace = THREE.SRGBColorSpace;
  fallbackTex.anisotropy = Math.max(1, params.maxAnisotropy);
  return { texture: fallbackTex, aspectRatio: 0.54 };
}

function resolveCharacterWardrobePalette(actor: StageActorPlacement): {
  topHex: string;
  bottomHex: string;
  skinHex: string;
  hairHex: string;
  shoeHex: string;
} {
  const hay = `${actor.handle} ${actor.displayName} ${actor.catalogItemId}`.toLowerCase();
  if (/freddie|wilfredo/.test(hay)) {
    return {
      topHex: '#5B7F9E',
      bottomHex: '#354961',
      skinHex: '#DDA982',
      hairHex: '#231A16',
      shoeHex: '#3B2F28',
    };
  }
  if (/irene|mother|mama/.test(hay)) {
    return {
      topHex: '#2C4263',
      bottomHex: '#24354F',
      skinHex: '#E0B08B',
      hairHex: '#261C18',
      shoeHex: '#2A2220',
    };
  }
  if (/lorene/.test(hay)) {
    return {
      topHex: '#D97248',
      bottomHex: '#3B686B',
      skinHex: '#DFAF89',
      hairHex: '#231915',
      shoeHex: '#7A3B2E',
    };
  }
  if (/esperanza/.test(hay)) {
    return {
      topHex: '#B65449',
      bottomHex: '#34475E',
      skinHex: '#DFAF8A',
      hairHex: '#241A16',
      shoeHex: '#3A2A24',
    };
  }
  if (/lenny/.test(hay)) {
    return {
      topHex: '#6E5F8E',
      bottomHex: '#3A3E4B',
      skinHex: '#ECC8AE',
      hairHex: '#3A2A1E',
      shoeHex: '#2D3036',
    };
  }
  return {
    topHex: actor.tintHex,
    bottomHex: '#334052',
    skinHex: '#E3B896',
    hairHex: '#2A201B',
    shoeHex: '#2B2F36',
  };
}

/**
 * Applies any of the 10 canonical cinema poses (`stand`, `sit_draw`, `study_hand`, `sit_reach`,
 * `sneeze_toss`, `call_hall`, `hold_snoopy`, `fly_snoopy`, `kneel`, `walk`) to an actor's
 * 14-joint articulated cel rig AND adjusts its `#FAF5E8` standee Y-offset when seated or kneeling.
 */
export function applyPoseToActorRigGroup(actorGroup: THREE.Object3D, poseRaw?: string | null): void {
  const pose = normalizeStagePoseId(poseRaw);
  actorGroup.userData.pose = pose;

  const preset =
    STAGE_POSE_PRESETS.find((p) => p.id === pose) ?? STAGE_POSE_PRESETS[0]!;
  const h = Number(actorGroup.userData.heightM) || 1.72;

  // Adjust standee vertical grounding when seated or kneeling
  const standeeMesh = actorGroup.userData.standeeMesh as THREE.Mesh | undefined;
  if (standeeMesh) {
    const baseStandeeY = h * 0.5;
    standeeMesh.position.y = Math.max(h * 0.32, baseStandeeY + preset.seatedYOffsetFactor * h * 0.55);
  }

  const joints = actorGroup.userData.rigJoints as ArticulatedHumanRigJoints | undefined;
  if (!joints) return;

  // Reset all joint rotations to neutral standing rest pose first
  joints.pelvis.position.set(0, joints.basePelvisY, 0);
  joints.pelvis.rotation.set(0, 0, 0);
  joints.torso.rotation.set(0, 0, 0);
  joints.neck.rotation.set(0, 0, 0);
  joints.shoulderL.rotation.set(0, 0, 0.08);
  joints.elbowL.rotation.set(-0.08, 0, 0);
  joints.shoulderR.rotation.set(0, 0, -0.08);
  joints.elbowR.rotation.set(-0.08, 0, 0);
  joints.hipL.rotation.set(0, 0, 0);
  joints.kneeL.rotation.set(0, 0, 0);
  joints.hipR.rotation.set(0, 0, 0);
  joints.kneeR.rotation.set(0, 0, 0);

  switch (pose) {
    case 'sit_draw': {
      joints.pelvis.position.y = joints.basePelvisY - h * 0.21;
      joints.torso.rotation.x = 0.28;
      joints.neck.rotation.x = 0.26;
      joints.hipL.rotation.x = -1.48;
      joints.kneeL.rotation.x = 1.48;
      joints.hipR.rotation.x = -1.48;
      joints.kneeR.rotation.x = 1.48;
      // Right arm sketching forward on desktop; left hand steadying paper corner
      joints.shoulderR.rotation.set(-0.98, -0.18, -0.1);
      joints.elbowR.rotation.set(-0.62, 0, 0);
      joints.shoulderL.rotation.set(-0.78, 0.18, 0.1);
      joints.elbowL.rotation.set(-0.48, 0, 0);
      break;
    }
    case 'study_hand': {
      joints.pelvis.position.y = joints.basePelvisY - h * 0.21;
      joints.torso.rotation.x = 0.16;
      joints.neck.rotation.set(0.22, 0.24, 0);
      joints.hipL.rotation.x = -1.48;
      joints.kneeL.rotation.x = 1.48;
      joints.hipR.rotation.x = -1.48;
      joints.kneeR.rotation.x = 1.48;
      // Left forearm & hand raised into window light for anatomical study
      joints.shoulderL.rotation.set(-1.18, 0.25, 0.12);
      joints.elbowL.rotation.set(-0.88, 0.2, 0);
      joints.shoulderR.rotation.set(-0.82, -0.14, -0.08);
      joints.elbowR.rotation.set(-0.55, 0, 0);
      break;
    }
    case 'sit_reach': {
      joints.pelvis.position.y = joints.basePelvisY - h * 0.21;
      joints.torso.rotation.set(0.24, -0.18, 0);
      joints.neck.rotation.set(0.18, -0.18, 0);
      joints.hipL.rotation.x = -1.46;
      joints.kneeL.rotation.x = 1.46;
      joints.hipR.rotation.x = -1.46;
      joints.kneeR.rotation.x = 1.46;
      // Right arm reaching across desk toward tissue box / kneaded eraser
      joints.shoulderR.rotation.set(-1.26, -0.22, -0.06);
      joints.elbowR.rotation.set(-0.2, 0, 0);
      joints.shoulderL.rotation.set(-0.64, 0.15, 0.1);
      joints.elbowL.rotation.set(-0.5, 0, 0);
      break;
    }
    case 'sneeze_toss': {
      joints.pelvis.position.y = joints.basePelvisY - h * 0.21;
      joints.torso.rotation.set(0.32, -0.35, 0);
      joints.neck.rotation.set(0.28, -0.25, 0);
      joints.hipL.rotation.x = -1.46;
      joints.kneeL.rotation.x = 1.46;
      joints.hipR.rotation.x = -1.46;
      joints.kneeR.rotation.x = 1.46;
      // Left hand covering nose, right arm tossing tissue toward floor kraft sack
      joints.shoulderL.rotation.set(-1.35, 0.35, 0.15);
      joints.elbowL.rotation.set(-1.15, 0, 0);
      joints.shoulderR.rotation.set(-0.62, -0.55, -0.35);
      joints.elbowR.rotation.set(-0.22, 0, 0);
      break;
    }
    case 'call_hall': {
      joints.torso.rotation.set(0.06, 0.16, 0);
      joints.neck.rotation.set(-0.06, 0.24, 0);
      // Right hand cupped lightly near mouth / doorframe calling down hallway
      joints.shoulderR.rotation.set(-1.25, -0.28, -0.18);
      joints.elbowR.rotation.set(-1.1, 0, 0);
      joints.shoulderL.rotation.set(-0.18, 0, 0.14);
      joints.hipL.rotation.x = -0.12;
      joints.hipR.rotation.x = 0.1;
      break;
    }
    case 'hold_snoopy': {
      joints.torso.rotation.x = 0.05;
      joints.neck.rotation.x = 0.14;
      // Both forearms cradled together at chest holding plush
      joints.shoulderL.rotation.set(-0.75, 0.32, 0.12);
      joints.elbowL.rotation.set(-0.85, 0, 0);
      joints.shoulderR.rotation.set(-0.75, -0.32, -0.12);
      joints.elbowR.rotation.set(-0.85, 0, 0);
      break;
    }
    case 'fly_snoopy': {
      joints.torso.rotation.set(-0.08, 0.12, 0);
      joints.neck.rotation.set(-0.28, 0.1, 0);
      // Both arms lofted high banking Aviator Snoopy overhead
      joints.shoulderL.rotation.set(-2.15, 0.18, 0.15);
      joints.elbowL.rotation.set(-0.32, 0, 0);
      joints.shoulderR.rotation.set(-2.32, -0.18, -0.15);
      joints.elbowR.rotation.set(-0.25, 0, 0);
      joints.hipL.rotation.x = -0.25;
      joints.kneeL.rotation.x = 0.22;
      joints.hipR.rotation.x = 0.22;
      break;
    }
    case 'kneel': {
      joints.pelvis.position.y = joints.basePelvisY - h * 0.24;
      joints.torso.rotation.x = 0.22;
      joints.neck.rotation.x = 0.18;
      joints.hipL.rotation.x = -1.25;
      joints.kneeL.rotation.x = 1.95;
      joints.hipR.rotation.x = -0.35;
      joints.kneeR.rotation.x = 1.65;
      joints.shoulderL.rotation.set(-0.68, 0.14, 0.1);
      joints.elbowL.rotation.set(-0.45, 0, 0);
      joints.shoulderR.rotation.set(-0.74, -0.14, -0.1);
      joints.elbowR.rotation.set(-0.5, 0, 0);
      break;
    }
    case 'walk': {
      joints.torso.rotation.set(0.05, 0.08, 0);
      joints.hipL.rotation.x = -0.42;
      joints.kneeL.rotation.x = 0.24;
      joints.hipR.rotation.x = 0.36;
      joints.kneeR.rotation.x = 0.18;
      joints.shoulderL.rotation.set(0.32, 0, 0.1);
      joints.elbowL.rotation.set(-0.25, 0, 0);
      joints.shoulderR.rotation.set(-0.38, 0, -0.1);
      joints.elbowR.rotation.set(-0.32, 0, 0);
      break;
    }
    case 'stand':
    default:
      break;
  }
}

function buildExtrudedWallWithPortalHoles(params: {
  spanLengthM: number;
  ceilingHeightM: number;
  thicknessM: number;
  portals: ReadonlyArray<StagePortalDoorwaySpec>;
}): THREE.ExtrudeGeometry {
  const halfSpan = params.spanLengthM * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-halfSpan, 0);
  shape.lineTo(halfSpan, 0);
  shape.lineTo(halfSpan, params.ceilingHeightM);
  shape.lineTo(-halfSpan, params.ceilingHeightM);
  shape.closePath();

  for (const portal of params.portals) {
    const sill = Math.max(0.04, portal.sillHeightMeters ?? 0.04);
    const halfW = Math.min(halfSpan - 0.18, portal.widthMeters * 0.5);
    const cx = Math.max(
      -halfSpan + halfW + 0.14,
      Math.min(halfSpan - halfW - 0.14, portal.offsetMeters),
    );
    const topY = Math.min(params.ceilingHeightM - 0.14, sill + portal.heightMeters);
    if (halfW <= 0.08 || topY <= sill + 0.15) continue;

    const hole = new THREE.Path();
    hole.moveTo(cx - halfW, sill);
    hole.lineTo(cx + halfW, sill);
    hole.lineTo(cx + halfW, topY);
    hole.lineTo(cx - halfW, topY);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: params.thicknessM,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -params.thicknessM * 0.5);
  return geo;
}

/**
 * Builds a 14-joint articulated matte cel rig + real `#FAF5E8` GPU chroma-keyed Studio Ghibli standee + contact shadow disc.
 */
function buildCompositeActorRigGroup(params: {
  actor: StageActorPlacement;
  displayMode: StageActorDisplayMode;
  peopleVisible: boolean;
  contactShadowTex: THREE.Texture;
  maxAnisotropy: number;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
  onAsyncTextureReady?: () => void;
}): THREE.Group {
  const {
    actor,
    displayMode,
    peopleVisible,
    contactShadowTex,
    maxAnisotropy,
    trackGeo,
    trackMat,
    trackTex,
    onAsyncTextureReady,
  } = params;

  const h = Math.max(0.26, actor.heightM);
  const group = new THREE.Group();
  group.name = `Actor_${actor.actorId}`;
  group.visible = peopleVisible;
  group.position.set(actor.markA.x, actor.markA.y ?? 0, actor.markA.z);
  group.rotation.y = (actor.markA.yawDeg * Math.PI) / 180;
  group.userData = {
    stageKind: 'actor',
    actorKind: actor.kind,
    actorId: actor.actorId,
    displayName: actor.displayName,
    handle: actor.handle,
    pose: normalizeStagePoseId(actor.markA.pose),
    heightM: h,
  };

  // Ground contact shadow disc (`y = 0.015` above room floor)
  const shadowRadius = actor.kind === 'pet' ? 0.24 : 0.36;
  const shadowGeo = trackGeo(new THREE.CircleGeometry(shadowRadius, 20));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.015;
  shadowMesh.userData.isContactShadow = true;
  shadowMesh.raycast = () => {};
  group.add(shadowMesh);

  const showRig = displayMode === 'rig' || displayMode === 'both';
  const showCutout = displayMode === 'plate_cutout' || displayMode === 'both';

  const isGhostRig = displayMode === 'both';
  const rigOpacity = isGhostRig ? 0.34 : 1;
  const palette = resolveCharacterWardrobePalette(actor);

  // AI-Safe Neutral Artist Maquette materials: sculpted matte warm-putty clay prevents AI video models
  // from copying 3D clothes/hair instead of painting the real `@Character_Sheet` reference plate,
  // while one subtle desaturated role-ID band keeps multi-actor shots cleanly distinguishable.
  const clayBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#CFC5B5'),
      roughness: 0.78,
      metalness: 0.02,
      transparent: isGhostRig,
      opacity: rigOpacity,
    }),
  );
  const clayJointMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#A99E8E'),
      roughness: 0.74,
      metalness: 0.04,
      transparent: isGhostRig,
      opacity: rigOpacity,
    }),
  );
  const gazeBandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#524B43'),
      roughness: 0.68,
      metalness: 0.04,
      transparent: isGhostRig,
      opacity: rigOpacity,
    }),
  );
  const roleTintColor = new THREE.Color(palette.topHex).lerp(new THREE.Color('#C5BCB0'), 0.45);
  const roleBandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: roleTintColor,
      roughness: 0.78,
      metalness: 0.02,
      transparent: isGhostRig,
      opacity: rigOpacity,
    }),
  );

  if (showRig) {
    const rigRoot = new THREE.Group();
    rigRoot.name = 'AiSafeClayMannequinRig';

    if (actor.kind === 'pet') {
      // Simplified smooth matte clay feline silhouette (zero distracting markings so AI uses @Cat reference plate)
      const body = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(h * 0.24, h * 0.72, 6, 12)),
        clayBodyMat,
      );
      body.rotation.x = Math.PI * 0.5;
      body.position.set(0, h * 0.52, 0);

      const collar = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(h * 0.21, h * 0.036, 8, 16)),
        roleBandMat,
      );
      collar.position.set(0, h * 0.62, h * 0.3);
      collar.rotation.x = Math.PI * 0.38;

      const head = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(h * 0.26, 14, 12)),
        clayBodyMat,
      );
      head.position.set(0, h * 0.76, h * 0.46);

      const earGeo = trackGeo(new THREE.ConeGeometry(h * 0.09, h * 0.21, 6));
      const earL = new THREE.Mesh(earGeo, clayJointMat);
      earL.position.set(-h * 0.13, h * 0.99, h * 0.46);
      const earR = new THREE.Mesh(earGeo, clayJointMat);
      earR.position.set(h * 0.13, h * 0.99, h * 0.46);

      const legGeo = trackGeo(new THREE.CapsuleGeometry(h * 0.048, h * 0.34, 4, 8));
      for (const sx of [-1, 1] as const) {
        for (const sz of [-1, 1] as const) {
          const paw = new THREE.Mesh(legGeo, clayJointMat);
          paw.position.set(sx * h * 0.13, h * 0.22, sz * h * 0.26);
          rigRoot.add(paw);
        }
      }

      const tail = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(h * 0.042, h * 0.66, 4, 8)),
        clayJointMat,
      );
      tail.position.set(0, h * 0.74, -h * 0.5);
      tail.rotation.x = -0.45;

      rigRoot.add(body, collar, head, earL, earR, tail);
    } else {
      // Smooth 14-Joint AI-Safe Neutral Artist Maquette (clean silhouette + gaze band, zero blocky hair/face noise)
      const basePelvisY = h * 0.52;
      const pelvis = new THREE.Group();
      pelvis.name = 'Joint_Pelvis';
      pelvis.position.set(0, basePelvisY, 0);

      const pelvisMesh = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(h * 0.072, h * 0.06, 6, 12)),
        clayJointMat,
      );
      pelvisMesh.rotation.z = Math.PI * 0.5;
      pelvis.add(pelvisMesh);

      const torso = new THREE.Group();
      torso.name = 'Joint_Torso';
      torso.position.set(0, h * 0.045, 0);
      const torsoH = h * 0.27;
      const torsoMesh = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(h * 0.095, torsoH * 0.52, 8, 14)),
        clayBodyMat,
      );
      torsoMesh.scale.set(1.16, 1, 0.72);
      torsoMesh.position.set(0, torsoH * 0.52, 0);
      torso.add(torsoMesh);

      // Subtle low-saturation character ID chest/waist band cleanly outside the torso capsule (zero clipping)
      const sashMesh = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(h * 0.1005, h * 0.1005, h * 0.044, 18)),
        roleBandMat,
      );
      sashMesh.scale.set(1.16, 1, 0.72);
      sashMesh.position.set(0, torsoH * 0.56, 0);
      torso.add(sashMesh);

      const neck = new THREE.Group();
      neck.name = 'Joint_Neck';
      neck.position.set(0, torsoH + h * 0.015, 0);

      const neckPost = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(h * 0.028, h * 0.032, h * 0.055, 10)),
        clayJointMat,
      );
      neckPost.position.set(0, h * 0.022, 0);
      neck.add(neckPost);

      const headR = h * 0.072;
      const headMesh = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(headR, 16, 14)),
        clayBodyMat,
      );
      headMesh.scale.set(0.92, 1.08, 0.96);
      headMesh.position.set(0, h * 0.102, 0);
      neck.add(headMesh);

      // Minimalist eyeline visor strip + soft nose ridge (+Z forward gaze direction cue without face/hair clutter)
      const eyelineBand = new THREE.Mesh(
        trackGeo(
          new THREE.CylinderGeometry(
            headR * 0.955,
            headR * 0.955,
            headR * 0.16,
            16,
            1,
            true,
            -Math.PI * 0.34,
            Math.PI * 0.68,
          ),
        ),
        gazeBandMat,
      );
      eyelineBand.position.set(0, h * 0.106, headR * 0.03);
      neck.add(eyelineBand);

      const noseBridge = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(h * 0.0085, h * 0.02, 4, 6)),
        clayJointMat,
      );
      noseBridge.position.set(0, h * 0.094, headR * 0.95);
      neck.add(noseBridge);

      torso.add(neck);

      // Articulated Smooth Capsule Arms (Shoulder ball -> Upper Arm -> Elbow ball -> Forearm -> Tapered Hand)
      const upperArmLen = h * 0.172;
      const foreArmLen = h * 0.168;
      const jointBallGeo = trackGeo(new THREE.SphereGeometry(h * 0.029, 10, 8));
      const upperArmGeo = trackGeo(
        new THREE.CapsuleGeometry(h * 0.027, Math.max(0.02, upperArmLen - h * 0.054), 6, 10),
      );
      const foreArmGeo = trackGeo(
        new THREE.CapsuleGeometry(h * 0.023, Math.max(0.02, foreArmLen - h * 0.046), 6, 10),
      );
      const handGeo = trackGeo(new THREE.SphereGeometry(h * 0.025, 10, 8));

      const buildArm = (side: -1 | 1) => {
        const shoulder = new THREE.Group();
        shoulder.name = side < 0 ? 'Joint_ShoulderL' : 'Joint_ShoulderR';
        shoulder.position.set(side * h * 0.132, torsoH - h * 0.025, 0);

        const shoulderBall = new THREE.Mesh(jointBallGeo, clayJointMat);
        shoulder.add(shoulderBall);

        const upperMesh = new THREE.Mesh(upperArmGeo, clayBodyMat);
        upperMesh.position.set(0, -upperArmLen * 0.5, 0);
        shoulder.add(upperMesh);

        const elbow = new THREE.Group();
        elbow.name = side < 0 ? 'Joint_ElbowL' : 'Joint_ElbowR';
        elbow.position.set(0, -upperArmLen, 0);

        const elbowBall = new THREE.Mesh(jointBallGeo, clayJointMat);
        elbowBall.scale.setScalar(0.84);
        elbow.add(elbowBall);

        const foreMesh = new THREE.Mesh(foreArmGeo, clayBodyMat);
        foreMesh.position.set(0, -foreArmLen * 0.5, 0);
        elbow.add(foreMesh);

        const handMesh = new THREE.Mesh(handGeo, clayJointMat);
        handMesh.scale.set(0.75, 1.35, 0.55);
        handMesh.position.set(0, -foreArmLen - h * 0.018, h * 0.005);
        elbow.add(handMesh);

        shoulder.add(elbow);
        torso.add(shoulder);
        return { shoulder, elbow };
      };

      const armL = buildArm(-1);
      const armR = buildArm(1);

      // Articulated Smooth Capsule Legs (Hip -> Thigh -> Knee ball -> Shin -> Rounded Foot)
      const thighLen = h * 0.236;
      const shinLen = h * 0.228;
      const kneeBallGeo = trackGeo(new THREE.SphereGeometry(h * 0.034, 10, 8));
      const thighGeo = trackGeo(
        new THREE.CapsuleGeometry(h * 0.039, Math.max(0.02, thighLen - h * 0.078), 6, 10),
      );
      const shinGeo = trackGeo(
        new THREE.CapsuleGeometry(h * 0.031, Math.max(0.02, shinLen - h * 0.062), 6, 10),
      );
      const footGeo = trackGeo(new THREE.CapsuleGeometry(h * 0.024, h * 0.068, 5, 8));

      const buildLeg = (side: -1 | 1) => {
        const hip = new THREE.Group();
        hip.name = side < 0 ? 'Joint_HipL' : 'Joint_HipR';
        hip.position.set(side * h * 0.056, -h * 0.032, 0);

        const thighMesh = new THREE.Mesh(thighGeo, clayBodyMat);
        thighMesh.position.set(0, -thighLen * 0.5, 0);
        hip.add(thighMesh);

        const knee = new THREE.Group();
        knee.name = side < 0 ? 'Joint_KneeL' : 'Joint_KneeR';
        knee.position.set(0, -thighLen, 0);

        const kneeBall = new THREE.Mesh(kneeBallGeo, clayJointMat);
        knee.add(kneeBall);

        const shinMesh = new THREE.Mesh(shinGeo, clayBodyMat);
        shinMesh.position.set(0, -shinLen * 0.5, 0);
        knee.add(shinMesh);

        const footMesh = new THREE.Mesh(footGeo, clayJointMat);
        footMesh.rotation.x = Math.PI * 0.5;
        footMesh.position.set(0, -shinLen - h * 0.004, h * 0.024);
        knee.add(footMesh);

        hip.add(knee);
        pelvis.add(hip);
        return { hip, knee };
      };

      const legL = buildLeg(-1);
      const legR = buildLeg(1);

      pelvis.add(torso);
      rigRoot.add(pelvis);

      const rigJoints: ArticulatedHumanRigJoints = {
        rigRoot,
        pelvis,
        torso,
        neck,
        shoulderL: armL.shoulder,
        elbowL: armL.elbow,
        shoulderR: armR.shoulder,
        elbowR: armR.elbow,
        hipL: legL.hip,
        kneeL: legL.knee,
        hipR: legR.hip,
        kneeR: legR.knee,
        basePelvisY,
        heightM: h,
      };
      group.userData.rigJoints = rigJoints;
    }

    group.add(rigRoot);
  }

  if (showCutout) {
    const { texture: standeeTex, aspectRatio } = buildStandeeTextureWithEmbeddedSupport({
      explicitDataUrl: actor.standeePlateDataUrl,
      handle: actor.handle,
      label: actor.displayName,
      catalogItemId: actor.catalogItemId,
      tintHex: palette.topHex,
      maxAnisotropy,
      trackTex,
      onAsyncTextureReady,
    });
    const cutoutMat = trackMat(createCelPaperChromaKeyStandeeMaterial(standeeTex));
    const planeH = actor.kind === 'pet' ? Math.max(0.34, h * 1.25) : h * 1.02;
    const planeW = planeH * aspectRatio;
    const planeGeo = trackGeo(new THREE.PlaneGeometry(planeW, planeH));
    const standeeMesh = new THREE.Mesh(planeGeo, cutoutMat);
    standeeMesh.name = 'GhibliCelPaperStandee';
    standeeMesh.position.set(0, planeH * 0.5, displayMode === 'both' ? 0.14 : 0);
    standeeMesh.userData = { isBillboardStandee: true, targetRoot: group };
    group.userData.standeeMesh = standeeMesh;
    group.add(standeeMesh);
  }

  // Apply initial cinema pose (articulates all 14 joints + seated standee height)
  applyPoseToActorRigGroup(group, actor.markA.pose);

  // Invisible selection proxy only needed when clay rig meshes are hidden (plate_cutout only)
  const proxyGeo = trackGeo(
    new THREE.BoxGeometry(Math.max(0.36, h * 0.3), h, Math.max(0.32, h * 0.24)),
  );
  const proxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
  proxyMesh.position.set(0, h * 0.5, 0);
  proxyMesh.userData = { targetRoot: group, isHitProxy: true };
  if (showRig) {
    proxyMesh.raycast = () => {};
  }
  group.add(proxyMesh);

  enableStageMeshShadows(group);

  return group;
}

/**
 * Builds rich 3–12 part composite 3D `THREE.Group` models for SC001 Flores House & Carbon set props,
 * furniture, singleton Aviator Snoopy plush, and hero vintage vehicles using official Three.js `RoundedBoxGeometry`.
 */
function buildCompositePropGroup(params: {
  prop: StagePropPlacement;
  actorDisplayMode: StageActorDisplayMode;
  contactShadowTex: THREE.Texture;
  woodBumpTex: THREE.Texture;
  maxAnisotropy: number;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
  onAsyncTextureReady?: () => void;
}): THREE.Group {
  const {
    prop,
    actorDisplayMode,
    contactShadowTex,
    woodBumpTex,
    maxAnisotropy,
    trackGeo,
    trackMat,
    trackTex,
    onAsyncTextureReady,
  } = params;

  const group = new THREE.Group();
  group.name = `Prop_${prop.propId}`;
  group.position.set(prop.x, prop.y, prop.z);
  group.rotation.y = (prop.yawDeg * Math.PI) / 180;
  group.userData = {
    stageKind: 'prop',
    propId: prop.propId,
    catalogItemId: prop.catalogItemId,
    label: prop.label,
    handle: prop.handle ?? null,
    isSingletonSnoopy: Boolean(prop.isSingletonSnoopy),
    isHeroVehicle: Boolean(prop.isHeroVehicle),
    isFurnitureBase: Boolean(prop.isFurnitureBase),
    heightM: prop.heightM,
  };

  const cid = prop.catalogItemId;
  const isFlatRunner = cid === 'prop_woven_hall_runner';

  // Soft contact shadow disc when resting on floor (skip for thin rugs or wall-mounted A/C)
  if (prop.y <= 0.08 && !isFlatRunner) {
    const shadowGeo = trackGeo(
      new THREE.CircleGeometry(Math.max(0.2, Math.max(prop.widthM, prop.depthM) * 0.52), 20),
    );
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.56,
      }),
    );
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.y = 0.012;
    shadowMesh.userData.isContactShadow = true;
    shadowMesh.raycast = () => {};
    group.add(shadowMesh);
  }

  const isWoodFurniture =
    cid === 'prop_freddie_oak_desk' ||
    cid === 'prop_desk_chair' ||
    cid === 'prop_captains_chair' ||
    cid === 'prop_nightstand_sinus_meds' ||
    cid === 'prop_hall_console_boombox' ||
    /table|desk|chair|shelf|dresser/i.test(prop.label);

  const bodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(prop.colorHex),
      roughness: prop.isHeroVehicle ? 0.28 : isWoodFurniture ? 0.64 : 0.72,
      metalness: prop.isHeroVehicle ? 0.45 : 0.05,
      bumpMap: isWoodFurniture ? woodBumpTex : null,
      bumpScale: isWoodFurniture ? 0.01 : 0,
    }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x543924,
      roughness: 0.72,
      metalness: 0.05,
      bumpMap: woodBumpTex,
      bumpScale: 0.012,
    }),
  );
  const paperCreamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfaf5e8,
      roughness: 0.88,
      metalness: 0.01,
    }),
  );
  const glassChromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcad6e3,
      roughness: 0.2,
      metalness: 0.76,
    }),
  );
  const charcoalDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22252b,
      roughness: 0.82,
      metalness: 0.08,
    }),
  );

  if (prop.isHeroVehicle) {
    // 10-part composite vintage automobile (hull, cabin greenhouse, front/rear bumpers, headlights, 4 wheels)
    const hullH = prop.heightM * 0.46;
    const hull = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM, hullH, prop.depthM)),
      bodyMat,
    );
    hull.position.set(0, prop.heightM * 0.22 + hullH * 0.5, 0);
    addSubtleInkEdges(hull, trackGeo, trackMat, 0.28);

    const cabin = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM * 0.84, prop.heightM * 0.36, prop.depthM * 0.45)),
      glassChromeMat,
    );
    cabin.position.set(0, prop.heightM * 0.22 + hullH + prop.heightM * 0.16, -prop.depthM * 0.05);
    addSubtleInkEdges(cabin, trackGeo, trackMat, 0.24);

    const bumperGeo = trackGeo(new THREE.BoxGeometry(prop.widthM * 0.96, 0.13, 0.16));
    const frontBumper = new THREE.Mesh(bumperGeo, glassChromeMat);
    frontBumper.position.set(0, 0.33, prop.depthM * 0.5 + 0.05);
    const rearBumper = new THREE.Mesh(bumperGeo, glassChromeMat);
    rearBumper.position.set(0, 0.33, -prop.depthM * 0.5 - 0.05);

    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 16));
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const wheel = new THREE.Mesh(wheelGeo, charcoalDarkMat);
        wheel.position.set(sx * (prop.widthM * 0.46), 0.33, sz * (prop.depthM * 0.31));
        group.add(wheel);
      }
    }
    group.add(hull, cabin, frontBumper, rearBumper);
  } else if (prop.isSingletonSnoopy) {
    // 7-part Goggled Aviator Snoopy Plush + optional #FAF5E8 Snoopy Ghibli standee plate
    const showRig = actorDisplayMode === 'rig' || actorDisplayMode === 'both';
    const showCutout = actorDisplayMode === 'plate_cutout' || actorDisplayMode === 'both';

    if (showRig) {
      const plushRoot = new THREE.Group();
      const whitePlushMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.86, metalness: 0.02 }),
      );
      const leatherCapMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.65, metalness: 0.08 }),
      );
      const scarfRedMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xc2382e, roughness: 0.8, metalness: 0.03 }),
      );

      const torso = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(prop.widthM * 0.32, prop.heightM * 0.3, 6, 10)),
        whitePlushMat,
      );
      torso.position.set(0, prop.heightM * 0.3, 0);

      const scarf = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(prop.widthM * 0.26, 0.022, 8, 16)),
        scarfRedMat,
      );
      scarf.rotation.x = Math.PI * 0.5;
      scarf.position.set(0, prop.heightM * 0.52, 0.01);

      const head = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(prop.widthM * 0.36, 12, 10)),
        whitePlushMat,
      );
      head.position.set(0, prop.heightM * 0.72, 0.01);

      const snout = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(prop.widthM * 0.16, prop.widthM * 0.22, 6, 8)),
        whitePlushMat,
      );
      snout.rotation.x = Math.PI * 0.5;
      snout.position.set(0, prop.heightM * 0.68, prop.widthM * 0.34);

      const noseTip = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.022, 8, 8)),
        charcoalDarkMat,
      );
      noseTip.position.set(0, prop.heightM * 0.69, prop.widthM * 0.52);

      const helmet = new THREE.Mesh(
        trackGeo(
          new THREE.SphereGeometry(prop.widthM * 0.38, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        ),
        leatherCapMat,
      );
      helmet.position.set(0, prop.heightM * 0.74, 0);

      const goggles = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(prop.widthM * 0.54, 0.036, 0.04)),
        glassChromeMat,
      );
      goggles.position.set(0, prop.heightM * 0.8, prop.widthM * 0.31);

      const earGeo = trackGeo(new THREE.BoxGeometry(0.028, prop.heightM * 0.26, 0.068));
      const earL = new THREE.Mesh(earGeo, charcoalDarkMat);
      earL.position.set(-prop.widthM * 0.38, prop.heightM * 0.63, 0);
      const earR = new THREE.Mesh(earGeo, charcoalDarkMat);
      earR.position.set(prop.widthM * 0.38, prop.heightM * 0.63, 0);

      plushRoot.add(torso, scarf, head, snout, noseTip, helmet, goggles, earL, earR);
      group.add(plushRoot);
    }

    if (showCutout) {
      const { texture: snoopyTex, aspectRatio } = buildStandeeTextureWithEmbeddedSupport({
        handle: prop.handle ?? '@AviatorSnoopyPlush',
        label: prop.label,
        catalogItemId: prop.catalogItemId,
        tintHex: '#EDEAE2',
        maxAnisotropy,
        trackTex,
        onAsyncTextureReady,
      });
      const cutoutMat = trackMat(createCelPaperChromaKeyStandeeMaterial(snoopyTex));
      const pH = Math.max(0.36, prop.heightM * 1.15);
      const standee = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(pH * aspectRatio, pH)),
        cutoutMat,
      );
      standee.position.set(0, pH * 0.5, actorDisplayMode === 'both' ? 0.1 : 0);
      standee.userData = { isBillboardStandee: true, targetRoot: group };
      group.add(standee);
    }
  } else if (cid === 'prop_freddie_oak_desk') {
    // 11-part Freddie's Scarred Oak Drawing Desk (official Three.js RoundedBoxGeometry chamfered top)
    const topThickness = 0.055;
    const top = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(prop.widthM, topThickness, prop.depthM, 2, 0.014)),
      bodyMat,
    );
    top.position.set(0, prop.heightM - topThickness * 0.5, 0);
    group.add(top);

    const apron = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM - 0.12, 0.1, prop.depthM - 0.12)),
      darkWoodMat,
    );
    apron.position.set(0, prop.heightM - topThickness - 0.05, 0);
    group.add(apron);

    const legH = prop.heightM - topThickness;
    const legGeo = trackGeo(new THREE.BoxGeometry(0.058, legH, 0.058));
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(
          sx * (prop.widthM * 0.5 - 0.065),
          legH * 0.5,
          sz * (prop.depthM * 0.5 - 0.065),
        );
        group.add(leg);
      }
    }

    // Wordless charcoal working-forearms sketch sheet on desktop
    const sketchTex = trackTex(makeCharcoalForearmSketchTexture(maxAnisotropy));
    const sketchMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: sketchTex,
        roughness: 0.9,
        metalness: 0.01,
      }),
    );
    const sketchSheet = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.44, 0.006, 0.32)),
      sketchMat,
    );
    sketchSheet.position.set(-0.06, prop.heightM + 0.004, 0.06);
    sketchSheet.rotation.y = 0.06;
    group.add(sketchSheet);

    // Open wooden pencil box + 3 vine charcoal sticks + yellow pencil + kneaded eraser
    const pencilBox = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.22, 0.036, 0.09)),
      darkWoodMat,
    );
    pencilBox.position.set(0.34, prop.heightM + 0.018, -0.14);
    pencilBox.rotation.y = -0.18;
    group.add(pencilBox);

    const stickGeo = trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 6));
    stickGeo.rotateZ(Math.PI * 0.5);
    for (let i = 0; i < 3; i += 1) {
      const stick = new THREE.Mesh(stickGeo, charcoalDarkMat);
      stick.position.set(0.24, prop.heightM + 0.006, 0.02 + i * 0.028);
      stick.rotation.y = 0.12 * (i - 1);
      group.add(stick);
    }

    const yellowPencilMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe3b43c, roughness: 0.55, metalness: 0.08 }),
    );
    const yellowPencil = new THREE.Mesh(stickGeo, yellowPencilMat);
    yellowPencil.position.set(-0.34, prop.heightM + 0.006, 0.08);
    yellowPencil.rotation.y = -0.32;
    group.add(yellowPencil);

    const eraserMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8b9098, roughness: 0.92, metalness: 0.01 }),
    );
    const kneadedEraser = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.024, 8, 6)),
      eraserMat,
    );
    kneadedEraser.scale.set(1.2, 0.55, 0.95);
    kneadedEraser.position.set(-0.32, prop.heightM + 0.012, -0.05);
    group.add(kneadedEraser);

    // Light-blue tissue box + white tissue plume on top-left corner of desk
    const tissueBoxMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x79a9d1, roughness: 0.68, metalness: 0.04 }),
    );
    const tissueBox = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(0.23, 0.09, 0.12, 2, 0.01)),
      tissueBoxMat,
    );
    tissueBox.position.set(-0.44, prop.heightM + 0.045, -0.18);
    group.add(tissueBox);

    const plume = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.042, 0.075, 5)),
      paperCreamMat,
    );
    plume.position.set(-0.44, prop.heightM + 0.115, -0.18);
    plume.rotation.z = 0.18;
    group.add(plume);
  } else if (cid === 'prop_desk_chair' || cid === 'prop_captains_chair') {
    // 7–9 part Wooden Desk Chair / Jose's Armed Oak Captain's Chair (chamfered RoundedBoxGeometry seat & crest)
    const seatY = 0.45;
    const seat = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(prop.widthM, 0.045, prop.depthM, 2, 0.012)),
      bodyMat,
    );
    seat.position.set(0, seatY, 0);
    group.add(seat);

    const legGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.019, seatY, 8));
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(
          sx * (prop.widthM * 0.42),
          seatY * 0.5,
          sz * (prop.depthM * 0.42),
        );
        group.add(leg);
      }
    }

    const backH = Math.max(0.36, prop.heightM - seatY);
    const postGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, backH, 8));
    for (const sx of [-1, 1] as const) {
      const post = new THREE.Mesh(postGeo, darkWoodMat);
      post.position.set(sx * (prop.widthM * 0.4), seatY + backH * 0.5, -prop.depthM * 0.42);
      group.add(post);
    }

    const crest = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(prop.widthM * 0.92, 0.11, 0.036, 2, 0.01)),
      bodyMat,
    );
    crest.position.set(0, prop.heightM - 0.06, -prop.depthM * 0.42);
    group.add(crest);

    if (cid === 'prop_captains_chair') {
      const armGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.035, prop.depthM * 0.78));
      for (const sx of [-1, 1] as const) {
        const arm = new THREE.Mesh(armGeo, bodyMat);
        arm.position.set(sx * (prop.widthM * 0.46), seatY + 0.2, -0.02);
        group.add(arm);
      }
    }
  } else if (cid === 'prop_kraft_grocery_sack') {
    // 5-part hollow open-top brown kraft paper grocery sack
    const wallT = 0.014;
    const base = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM, wallT, prop.depthM)),
      bodyMat,
    );
    base.position.set(0, wallT * 0.5, 0);

    const fbGeo = trackGeo(new THREE.BoxGeometry(prop.widthM, prop.heightM, wallT));
    const frontW = new THREE.Mesh(fbGeo, bodyMat);
    frontW.position.set(0, prop.heightM * 0.5, prop.depthM * 0.5 - wallT * 0.5);
    const backW = new THREE.Mesh(fbGeo, bodyMat);
    backW.position.set(0, prop.heightM * 0.5, -prop.depthM * 0.5 + wallT * 0.5);

    const lrGeo = trackGeo(new THREE.BoxGeometry(wallT, prop.heightM, prop.depthM - wallT * 2));
    const leftW = new THREE.Mesh(lrGeo, bodyMat);
    leftW.position.set(-prop.widthM * 0.5 + wallT * 0.5, prop.heightM * 0.5, 0);
    const rightW = new THREE.Mesh(lrGeo, bodyMat);
    rightW.position.set(prop.widthM * 0.5 - wallT * 0.5, prop.heightM * 0.5, 0);

    addSubtleInkEdges(frontW, trackGeo, trackMat, 0.28);
    addSubtleInkEdges(backW, trackGeo, trackMat, 0.28);
    group.add(base, frontW, backW, leftW, rightW);
  } else if (cid === 'prop_unplugged_wall_ac') {
    // 7-part Unplugged Beige Wall Air Conditioner (official RoundedBoxGeometry chassis + louvered grille + cord)
    const chassis = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(prop.widthM, prop.heightM, prop.depthM, 2, 0.018)),
      bodyMat,
    );
    chassis.position.set(0, prop.heightM * 0.5, 0);

    const grilleMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x9b907d, roughness: 0.72, metalness: 0.12 }),
    );
    const grille = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM * 0.68, prop.heightM * 0.72, 0.025)),
      grilleMat,
    );
    grille.position.set(-prop.widthM * 0.1, prop.heightM * 0.5, prop.depthM * 0.5 + 0.01);

    const dial = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.025, 12)),
      charcoalDarkMat,
    );
    dial.rotation.x = Math.PI * 0.5;
    dial.position.set(prop.widthM * 0.34, prop.heightM * 0.56, prop.depthM * 0.5 + 0.015);

    // Coiled cord + dangling unplugged 2-prong plug + empty ivory wall outlet below
    const cordMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5d6168, roughness: 0.6, metalness: 0.1 }),
    );
    const coiledCord = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.085, 0.011, 8, 20)),
      cordMat,
    );
    coiledCord.position.set(prop.widthM * 0.3, -0.14, 0.02);

    const plugHead = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.034, 0.048, 0.024)),
      charcoalDarkMat,
    );
    plugHead.position.set(prop.widthM * 0.38, -0.25, 0.04);

    const outletPlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 0.12, 0.016)),
      paperCreamMat,
    );
    outletPlate.position.set(prop.widthM * 0.12, -0.34, -prop.depthM * 0.42);
    addSubtleInkEdges(outletPlate, trackGeo, trackMat, 0.24);

    group.add(chassis, grille, dial, coiledCord, plugHead, outletPlate);
  } else if (cid === 'prop_freddie_bed' || cid === 'prop_mama_packing_bed') {
    // 6–10 part Bed (chamfered wood frame, plush RoundedBoxGeometry mattress & pillow, headboard)
    const frameH = 0.24;
    const frame = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(prop.widthM, frameH, prop.depthM, 2, 0.016)),
      darkWoodMat,
    );
    frame.position.set(0, frameH * 0.5 + 0.06, 0);

    const mattressH = 0.22;
    const mattress = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(prop.widthM * 0.96, mattressH, prop.depthM * 0.95, 2, 0.048)),
      bodyMat,
    );
    mattress.position.set(0, 0.06 + frameH + mattressH * 0.5, 0);

    const headboard = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(prop.widthM, 0.86, 0.07, 2, 0.016)),
      darkWoodMat,
    );
    headboard.position.set(0, 0.45, -prop.depthM * 0.5 + 0.035);

    const pillow = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(prop.widthM * 0.72, 0.11, 0.35, 3, 0.045)),
      paperCreamMat,
    );
    pillow.position.set(0, 0.06 + frameH + mattressH + 0.045, -prop.depthM * 0.33);

    group.add(frame, mattress, headboard, pillow);

    if (cid === 'prop_mama_packing_bed') {
      const leatherMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x6e4226, roughness: 0.58, metalness: 0.12 }),
      );
      const topBedY = 0.06 + frameH + mattressH;
      const caseBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.62, 0.11, 0.44)),
        leatherMat,
      );
      caseBase.position.set(0.12, topBedY + 0.055, 0.22);
      addSubtleInkEdges(caseBase, trackGeo, trackMat, 0.3);

      const caseLid = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.62, 0.04, 0.44)),
        leatherMat,
      );
      caseLid.position.set(0.12, topBedY + 0.25, -0.04);
      caseLid.rotation.x = -1.05;
      addSubtleInkEdges(caseLid, trackGeo, trackMat, 0.3);

      const blouseColors = [0xe8c5c8, 0xd8e2dc, 0xf2dca6];
      blouseColors.forEach((hex, idx) => {
        const garmentMat = trackMat(
          new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85, metalness: 0.01 }),
        );
        const garment = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.17, 0.05, 0.32)),
          garmentMat,
        );
        garment.position.set(-0.06 + idx * 0.18, topBedY + 0.12, 0.22);
        group.add(garment);
      });

      group.add(caseBase, caseLid);
    }
  } else if (cid === 'prop_nightstand_sinus_meds') {
    // 9-part Nightstand + 3 Amber Medicine Bottles + 2 Nasal Sprays + Framed Family Photo
    const cab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM, prop.heightM, prop.depthM)),
      bodyMat,
    );
    cab.position.set(0, prop.heightM * 0.5, 0);
    addSubtleInkEdges(cab, trackGeo, trackMat, 0.28);
    group.add(cab);

    const amberMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc96f1e,
        roughness: 0.22,
        metalness: 0.08,
        transparent: true,
        opacity: 0.88,
      }),
    );
    const bottleGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.082, 10));
    const capGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 10));
    for (let i = 0; i < 3; i += 1) {
      const bx = -0.14 + i * 0.075;
      const bz = 0.08 + (i % 2) * 0.045;
      const bottle = new THREE.Mesh(bottleGeo, amberMat);
      bottle.position.set(bx, prop.heightM + 0.041, bz);
      const cap = new THREE.Mesh(capGeo, paperCreamMat);
      cap.position.set(bx, prop.heightM + 0.09, bz);
      group.add(bottle, cap);
    }

    // 2 upright nasal spray bottles
    const sprayGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.02, 0.095, 10));
    for (let s = 0; s < 2; s += 1) {
      const spray = new THREE.Mesh(sprayGeo, paperCreamMat);
      spray.position.set(0.11 + s * 0.055, prop.heightM + 0.047, 0.07);
      group.add(spray);
    }

    // Framed family photo
    const photoFrame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.16, 0.2, 0.02)),
      darkWoodMat,
    );
    photoFrame.position.set(0.04, prop.heightM + 0.095, -0.09);
    photoFrame.rotation.set(-0.22, -0.18, 0);
    const photoInsert = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.125, 0.165, 0.022)),
      paperCreamMat,
    );
    photoInsert.position.copy(photoFrame.position);
    photoInsert.rotation.copy(photoFrame.rotation);
    group.add(photoFrame, photoInsert);
  } else if (cid === 'prop_hall_console_boombox' || cid === 'prop_silver_boombox') {
    const isFullConsole = cid === 'prop_hall_console_boombox';
    let surfaceY = 0;

    if (isFullConsole) {
      surfaceY = prop.heightM;
      const top = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(prop.widthM, 0.045, prop.depthM)),
        bodyMat,
      );
      top.position.set(0, surfaceY - 0.022, 0);
      addSubtleInkEdges(top, trackGeo, trackMat, 0.28);
      group.add(top);

      const legGeo = trackGeo(new THREE.BoxGeometry(0.045, surfaceY - 0.045, 0.045));
      for (const sx of [-1, 1] as const) {
        for (const sz of [-1, 1] as const) {
          const leg = new THREE.Mesh(legGeo, darkWoodMat);
          leg.position.set(
            sx * (prop.widthM * 0.5 - 0.05),
            (surfaceY - 0.045) * 0.5,
            sz * (prop.depthM * 0.5 - 0.05),
          );
          group.add(leg);
        }
      }

      // Classic black rotary telephone beside boombox
      const phoneBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.16, 0.09, 0.14)),
        charcoalDarkMat,
      );
      phoneBase.position.set(0.32, surfaceY + 0.045, 0);
      const handset = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.2, 0.035, 0.05)),
        charcoalDarkMat,
      );
      handset.position.set(0.32, surfaceY + 0.1, 0);
      group.add(phoneBase, handset);
    }

    // 1981 Silver Stereo Boombox (brushed silver chassis, dual dark speaker woofers, cassette deck, handle)
    const bw = isFullConsole ? 0.44 : prop.widthM;
    const bh = isFullConsole ? 0.21 : prop.heightM;
    const bd = isFullConsole ? 0.13 : prop.depthM;
    const bx = isFullConsole ? -0.16 : 0;

    const silverMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc2c8d1, roughness: 0.34, metalness: 0.62 }),
    );
    const boomChassis = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bw, bh, bd)),
      silverMat,
    );
    boomChassis.position.set(bx, surfaceY + bh * 0.5, 0);
    addSubtleInkEdges(boomChassis, trackGeo, trackMat, 0.3);

    const wooferGeo = trackGeo(new THREE.CylinderGeometry(bh * 0.34, bh * 0.34, 0.02, 14));
    wooferGeo.rotateX(Math.PI * 0.5);
    for (const side of [-1, 1] as const) {
      const woofer = new THREE.Mesh(wooferGeo, charcoalDarkMat);
      woofer.position.set(bx + side * bw * 0.3, surfaceY + bh * 0.46, bd * 0.5 + 0.005);
      group.add(woofer);
    }

    const deck = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bw * 0.22, bh * 0.36, 0.02)),
      charcoalDarkMat,
    );
    deck.position.set(bx, surfaceY + bh * 0.44, bd * 0.5 + 0.006);

    const handleBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bw * 0.74, 0.024, 0.026)),
      glassChromeMat,
    );
    handleBar.position.set(bx, surfaceY + bh + 0.04, 0);
    group.add(boomChassis, deck, handleBar);
  } else if (cid === 'prop_red_suitcase') {
    // 6-part Esperanza's Open Red Vinyl Suitcase with folded clothes
    const base = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM, prop.heightM * 0.52, prop.depthM)),
      bodyMat,
    );
    base.position.set(0, prop.heightM * 0.26, 0);
    addSubtleInkEdges(base, trackGeo, trackMat, 0.3);

    const lid = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM, prop.heightM * 0.22, prop.depthM)),
      bodyMat,
    );
    lid.position.set(0, prop.heightM * 0.95, -prop.depthM * 0.52);
    lid.rotation.x = -1.12;
    addSubtleInkEdges(lid, trackGeo, trackMat, 0.3);

    const clothesMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6c875, roughness: 0.85, metalness: 0.02 }),
    );
    const clothesA = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM * 0.42, prop.heightM * 0.28, prop.depthM * 0.78)),
      clothesMat,
    );
    clothesA.position.set(-prop.widthM * 0.22, prop.heightM * 0.56, 0);

    const clothesB = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM * 0.42, prop.heightM * 0.26, prop.depthM * 0.78)),
      paperCreamMat,
    );
    clothesB.position.set(prop.widthM * 0.22, prop.heightM * 0.55, 0);

    group.add(base, lid, clothesA, clothesB);
  } else if (isFlatRunner) {
    // Woven Santa Amelia Hallway Runner (`y = 0.016m` + polygonOffset so zero Z-fighting)
    const runnerTex = trackTex(makeWovenRunnerTexture(prop.colorHex, maxAnisotropy));
    const runnerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: runnerTex,
        roughness: 0.9,
        metalness: 0.01,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const runnerMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM, 0.014, prop.depthM)),
      runnerMat,
    );
    runnerMesh.position.set(0, 0.015, 0);
    group.add(runnerMesh);
  } else if (cid === 'prop_wooden_easel') {
    // 5-part Studio Wooden Drawing Easel + #FAF5E8 Canvas Board
    const mastGeo = trackGeo(new THREE.BoxGeometry(0.045, prop.heightM, 0.045));
    const mastL = new THREE.Mesh(mastGeo, bodyMat);
    mastL.position.set(-prop.widthM * 0.35, prop.heightM * 0.5, 0);
    mastL.rotation.z = -0.08;
    const mastR = new THREE.Mesh(mastGeo, bodyMat);
    mastR.position.set(prop.widthM * 0.35, prop.heightM * 0.5, 0);
    mastR.rotation.z = 0.08;
    const rearLeg = new THREE.Mesh(mastGeo, darkWoodMat);
    rearLeg.position.set(0, prop.heightM * 0.48, -prop.depthM * 0.36);
    rearLeg.rotation.x = 0.28;
    const ledge = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM * 0.96, 0.045, 0.09)),
      darkWoodMat,
    );
    ledge.position.set(0, prop.heightM * 0.44, 0.05);
    const board = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM * 0.88, prop.heightM * 0.46, 0.025)),
      paperCreamMat,
    );
    board.position.set(0, prop.heightM * 0.68, 0.04);
    board.rotation.x = -0.08;
    addSubtleInkEdges(board, trackGeo, trackMat, 0.3);
    group.add(mastL, mastR, rearLeg, ledge, board);
  } else if (cid === 'prop_table_lamp') {
    const base = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.08, 0.1, prop.heightM * 0.48, 12)),
      bodyMat,
    );
    base.position.set(0, prop.heightM * 0.24, 0);
    const shade = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.09, 0.15, prop.heightM * 0.44, 14)),
      paperCreamMat,
    );
    shade.position.set(0, prop.heightM * 0.74, 0);
    addSubtleInkEdges(shade, trackGeo, trackMat, 0.24);
    group.add(base, shade);
  } else if (/table/i.test(prop.label)) {
    // 5-part scarred oak table (top slab + 4 corner legs)
    const top = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM, 0.068, prop.depthM)),
      bodyMat,
    );
    top.position.set(0, prop.heightM - 0.034, 0);
    addSubtleInkEdges(top, trackGeo, trackMat, 0.3);
    const legGeo = trackGeo(new THREE.BoxGeometry(0.068, prop.heightM - 0.068, 0.068));
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(
          sx * (prop.widthM * 0.5 - 0.08),
          (prop.heightM - 0.068) * 0.5,
          sz * (prop.depthM * 0.5 - 0.08),
        );
        group.add(leg);
      }
    }
    group.add(top);
  } else {
    // 3-part composite prop (base plinth + main body + top hardware trim/latch)
    const base = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM * 0.96, prop.heightM * 0.14, prop.depthM * 0.96)),
      darkWoodMat,
    );
    base.position.set(0, prop.heightM * 0.07, 0);
    const main = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM, prop.heightM * 0.76, prop.depthM)),
      bodyMat,
    );
    main.position.set(0, prop.heightM * 0.52, 0);
    addSubtleInkEdges(main, trackGeo, trackMat, 0.26);
    const hardware = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(prop.widthM * 0.42, prop.heightM * 0.1, prop.depthM * 0.3)),
      glassChromeMat,
    );
    hardware.position.set(0, prop.heightM * 0.95, 0);
    group.add(base, main, hardware);
  }

  const maxPropDim = Math.max(prop.widthM, prop.heightM, prop.depthM);
  const proxy = new THREE.Mesh(
    trackGeo(
      new THREE.BoxGeometry(
        Math.max(0.22, prop.widthM),
        Math.max(0.16, prop.heightM),
        Math.max(0.22, prop.depthM),
      ),
    ),
    trackMat(new THREE.MeshBasicMaterial({ visible: false })),
  );
  proxy.position.set(0, Math.max(0.08, prop.heightM * 0.5), 0);
  proxy.userData = { targetRoot: group, isHitProxy: true };
  // Use exact solid mesh geometry for normal/large props; keep proxy active only for tiny handheld props
  if (maxPropDim >= 0.24) {
    proxy.raycast = () => {};
  }
  group.add(proxy);

  enableStageMeshShadows(group);

  return group;
}

/**
 * Builds the connected multi-room 3D floorplan (`THREE.ExtrudeGeometry` hollow doorway/window portals
 * with chamfered oak jambs + outward-swung casement window sashes), composite 3–12 part props/vehicles,
 * 14-joint cel/cutout actors, and the `SC001_SH07` gravity tissue-drop mesh.
 */
export function buildMultiRoomStageSceneGraph(params: {
  location: StageLocationLayoutSpec;
  actors: ReadonlyArray<StageActorPlacement>;
  props: ReadonlyArray<StagePropPlacement>;
  actorDisplayMode: StageActorDisplayMode;
  peopleVisible: boolean;
  maxAnisotropy: number;
  onAsyncTextureReady?: () => void;
}): BuiltMultiRoomStageHandle {
  const root = new THREE.Group();
  root.name = `StageLocation_${params.location.locationKey}`;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const contactShadowTex = trackTex(makeContactShadowTexture());
  const woodBumpTex = trackTex(makeWoodGrainBumpTexture(params.maxAnisotropy));
  const walls: CutawayWallRecord[] = [];
  const interactables: THREE.Object3D[] = [];

  const glassSashMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9edf7,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    }),
  );

  // 1. Multi-Room Hollow Extruded Floorplan Zones
  params.location.zones.forEach((zone: StageRoomZoneSpec, zIdx: number) => {
    const zoneGroup = new THREE.Group();
    zoneGroup.name = `Zone_${zone.zoneKey}`;

    const floorTex = trackTex(
      makeFloorboardCanvasTexture(zone.floorColorHex, params.maxAnisotropy),
    );
    const floorGeo = trackGeo(new THREE.PlaneGeometry(zone.widthM, zone.depthM));
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: floorTex,
        bumpMap: woodBumpTex,
        bumpScale: 0.014,
        roughness: 0.74,
        metalness: 0.04,
      }),
    );
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(zone.centerX, zIdx * 0.002, zone.centerZ);
    floorMesh.receiveShadow = true;
    zoneGroup.add(floorMesh);

    const trimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(zone.trimColorHex),
        roughness: 0.56,
        metalness: 0.08,
      }),
    );

    const wallDefs: Array<{
      side: 'north' | 'south' | 'east' | 'west';
      span: number;
      pos: [number, number, number];
      rotY: number;
      inwardNormal: [number, number, number];
    }> = [
      {
        side: 'north',
        span: zone.widthM,
        pos: [zone.centerX, 0, zone.centerZ - zone.depthM * 0.5],
        rotY: 0,
        inwardNormal: [0, 0, 1],
      },
      {
        side: 'south',
        span: zone.widthM,
        pos: [zone.centerX, 0, zone.centerZ + zone.depthM * 0.5],
        rotY: 0,
        inwardNormal: [0, 0, -1],
      },
      {
        side: 'west',
        span: zone.depthM,
        pos: [zone.centerX - zone.widthM * 0.5, 0, zone.centerZ],
        rotY: Math.PI * 0.5,
        inwardNormal: [1, 0, 0],
      },
      {
        side: 'east',
        span: zone.depthM,
        pos: [zone.centerX + zone.widthM * 0.5, 0, zone.centerZ],
        rotY: Math.PI * 0.5,
        inwardNormal: [-1, 0, 0],
      },
    ];

    for (const wd of wallDefs) {
      if (zone.isExterior && wd.side !== 'north') {
        continue;
      }
      const sidePortals = zone.portals.filter((p) => p.wall === wd.side);
      const wallGeo = trackGeo(
        buildExtrudedWallWithPortalHoles({
          spanLengthM: wd.span,
          ceilingHeightM: zone.ceilingHeightM,
          thicknessM: zone.wallThicknessM,
          portals: sidePortals,
        }),
      );
      const wallMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(zone.wallColorHex),
          roughness: 0.86,
          metalness: 0.02,
          transparent: true,
          opacity: 1,
        }),
      );
      const wallMesh = new THREE.Mesh(wallGeo, wallMat);
      wallMesh.position.set(wd.pos[0], wd.pos[1], wd.pos[2]);
      wallMesh.rotation.y = wd.rotY;
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;

      // Architectural portal trim (parented to wallMesh so cutaway & local coordinates align!)
      for (const portal of sidePortals) {
        const sill = portal.sillHeightMeters ?? 0;
        const pW = portal.widthMeters;
        const pH = portal.heightMeters;
        const tDepth = zone.wallThicknessM + 0.05;

        const lintel = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(pW + 0.14, 0.085, tDepth)),
          trimMat,
        );
        lintel.position.set(portal.offsetMeters, sill + pH + 0.04, 0);
        wallMesh.add(lintel);

        // Left & right oak jamb posts
        const jambGeo = trackGeo(new THREE.BoxGeometry(0.065, pH, tDepth));
        const jambL = new THREE.Mesh(jambGeo, trimMat);
        jambL.position.set(portal.offsetMeters - pW * 0.5 - 0.03, sill + pH * 0.5, 0);
        const jambR = new THREE.Mesh(jambGeo, trimMat);
        jambR.position.set(portal.offsetMeters + pW * 0.5 + 0.03, sill + pH * 0.5, 0);
        wallMesh.add(jambL, jambR);

        if (portal.kind === 'window') {
          const sillLedge = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(pW + 0.18, 0.06, tDepth + 0.06)),
            trimMat,
          );
          sillLedge.position.set(portal.offsetMeters, sill - 0.02, 0);
          wallMesh.add(sillLedge);

          // Outward-swung wooden casement window sashes (catching morning breeze & sunlight)
          const sashW = pW * 0.48;
          const outDir = wd.side === 'west' || wd.side === 'north' ? -1 : 1;
          for (const side of [-1, 1] as const) {
            const sashPivot = new THREE.Group();
            sashPivot.position.set(
              portal.offsetMeters + side * (pW * 0.5 - 0.02),
              sill + pH * 0.5,
              outDir * (zone.wallThicknessM * 0.5),
            );
            sashPivot.rotation.y = side * outDir * 0.52;

            const frameBar = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(sashW, pH * 0.94, 0.035)),
              trimMat,
            );
            frameBar.position.set(-side * sashW * 0.5, 0, 0);
            addSubtleInkEdges(frameBar, trackGeo, trackMat, 0.3);

            const glassPane = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(sashW * 0.86, pH * 0.84, 0.04)),
              glassSashMat,
            );
            glassPane.position.set(-side * sashW * 0.5, 0, 0);
            glassPane.renderOrder = 2;

            sashPivot.add(frameBar, glassPane);
            wallMesh.add(sashPivot);
          }
        }
      }

      zoneGroup.add(wallMesh);

      walls.push({
        mesh: wallMesh,
        material: wallMat,
        worldCenter: new THREE.Vector3(wd.pos[0], zone.ceilingHeightM * 0.5, wd.pos[2]),
        inwardNormal: new THREE.Vector3(
          wd.inwardNormal[0],
          wd.inwardNormal[1],
          wd.inwardNormal[2],
        ),
        zoneKey: zone.zoneKey,
      });
    }

    root.add(zoneGroup);
  });

  // 2. Props & Hero Vehicles
  const propsGroup = new THREE.Group();
  propsGroup.name = 'StagePropsGroup';
  for (const prop of params.props) {
    const pGroup = buildCompositePropGroup({
      prop,
      actorDisplayMode: params.actorDisplayMode,
      contactShadowTex,
      woodBumpTex,
      maxAnisotropy: params.maxAnisotropy,
      trackGeo,
      trackMat,
      trackTex,
      onAsyncTextureReady: params.onAsyncTextureReady,
    });
    propsGroup.add(pGroup);
    if (!prop.isFurnitureBase || prop.catalogItemId !== 'prop_woven_hall_runner') {
      interactables.push(pGroup);
    }
  }
  root.add(propsGroup);

  // 3. Actors (14-Joint Articulated Cel Rig / #FAF5E8 Cutout / Both)
  const actorsGroup = new THREE.Group();
  actorsGroup.name = 'StageActorsGroup';
  for (const actor of params.actors) {
    const aGroup = buildCompositeActorRigGroup({
      actor,
      displayMode: params.actorDisplayMode,
      peopleVisible: params.peopleVisible,
      contactShadowTex,
      maxAnisotropy: params.maxAnisotropy,
      trackGeo,
      trackMat,
      trackTex,
      onAsyncTextureReady: params.onAsyncTextureReady,
    });
    actorsGroup.add(aGroup);
    if (params.peopleVisible) {
      interactables.push(aGroup);
    }
  }
  root.add(actorsGroup);

  // 4. SC001_SH07 Frame-0 Anti-Hover 9.8 m/s² Tissue Gravity Drop Mesh (strictly hidden at Frame 0!)
  const tissueGeo = trackGeo(new THREE.DodecahedronGeometry(0.042, 0));
  const tissueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfaf5e8,
      roughness: 0.9,
      metalness: 0.01,
    }),
  );
  const droppingTissueMesh = new THREE.Mesh(tissueGeo, tissueMat);
  droppingTissueMesh.name = 'GravityDroppingTissue_SH07';
  droppingTissueMesh.visible = false;
  addSubtleInkEdges(droppingTissueMesh, trackGeo, trackMat, 0.25);
  root.add(droppingTissueMesh);

  return {
    root,
    walls,
    interactables,
    actorsGroup,
    propsGroup,
    droppingTissueMesh,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

/**
 * Animates the `SC001_SH07` crumpled tissue drop along a `9.8 m/s²` parabolic trajectory into
 * Freddie's open brown kraft grocery sack (`(-4.65, 0.16, -2.05)`) while keeping Frame 0 (`scrubT <= 0.06`)
 * 100% free of floating mid-air objects.
 */
export function updateGravityTissueDropMesh(
  stageHandle: BuiltMultiRoomStageHandle | null,
  enabled: boolean,
  scrubT: number,
): void {
  if (!stageHandle) return;
  const mesh = stageHandle.droppingTissueMesh;
  if (!enabled || scrubT <= 0.06) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  const norm = Math.min(1, (scrubT - 0.06) / 0.72);
  const startX = -4.92;
  const startY = 0.98;
  const startZ = -2.42;
  const endX = -4.65;
  const endY = 0.16;
  const endZ = -2.05;

  const x = startX + (endX - startX) * norm;
  const z = startZ + (endZ - startZ) * norm;
  // Parabolic 9.8 m/s² gravity curve settling inside the kraft sack
  const y = startY + (endY - startY) * (norm * norm);
  mesh.position.set(x, y, z);
  mesh.rotation.set(norm * 3.2, norm * 2.1, norm * 1.7);
}

/**
 * Y-axis cylindrical billboarding so `#FAF5E8` Ghibli cutout standee plates always face the active camera
 * cleanly without tilting backward when viewed from bird's-eye `Free Orbit`.
 */
export function billboardStageStandeesToCamera(
  root: THREE.Object3D,
  camera: THREE.Camera,
): void {
  camera.getWorldPosition(_scratchCamPos);
  root.traverse((obj) => {
    if (!obj.userData?.isBillboardStandee || !obj.visible || !obj.parent) return;
    obj.getWorldPosition(_scratchStandeeWorldPos);
    const dx = _scratchCamPos.x - _scratchStandeeWorldPos.x;
    const dz = _scratchCamPos.z - _scratchStandeeWorldPos.z;
    if (dx * dx + dz * dz < 0.0001) return;
    const worldYaw = Math.atan2(dx, dz);
    _scratchEuler.set(0, worldYaw, 0);
    _scratchTargetWorldQuat.setFromEuler(_scratchEuler);
    obj.parent.getWorldQuaternion(_scratchParentQuat);
    obj.quaternion.copy(_scratchParentQuat.invert()).multiply(_scratchTargetWorldQuat);
  });
}

export interface Layer1DirectorStageHelpers {
  group: THREE.Group;
  syncHelpers: (params: {
    visible: boolean;
    overlaysVisible?: boolean;
    isDirectorView: boolean;
    shotCamera: THREE.PerspectiveCamera;
    shotTarget: THREE.Vector3;
    trueShotVfovDeg?: number;
    selectedObject: THREE.Object3D | null;
    activeShot: LockedShotStageRecord;
  }) => void;
  dispose: () => void;
}

/**
 * Creates Layer-1 non-printing director viewport guides (invisible on Layer-0 `StageRef.png` & Blueprint exports):
 * - Subtle studio floor grid (shown in `Free Orbit` mode)
 * - Shot Camera Frustum Pyramid Cone + Lens Axis Line (shown in `Free Orbit` mode so the director sees exact 16:9 shot framing)
 * - Cyan Selection Ground Ring around the selected actor or prop
 * - Mark A -> Mark B Floor Trajectory Line showing actor movement across the cut
 */
export function createLayer1DirectorStageHelpers(scene: THREE.Scene): Layer1DirectorStageHelpers {
  const group = new THREE.Group();
  group.name = 'Layer1DirectorStageHelpers';

  const setAllLayer1 = (obj: THREE.Object3D) => {
    obj.layers.set(1);
    obj.traverse((c) => c.layers.set(1));
  };

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Subtle Floor Grid (shown in Free Orbit director view)
  const grid = new THREE.GridHelper(24, 24, 0x3b495e, 0x222831);
  grid.position.set(-0.5, 0.003, -0.5);
  const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
  for (const gm of gridMats) {
    gm.transparent = true;
    gm.opacity = 0.42;
    gm.depthWrite = false;
  }
  group.add(grid);

  // 2. Cyan Selection Ring on Floor / Support Surface
  const ringGeo = new THREE.RingGeometry(0.32, 0.39, 32);
  ringGeo.rotateX(-Math.PI * 0.5);
  geometries.push(ringGeo);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  materials.push(ringMat);
  const selectionRing = new THREE.Mesh(ringGeo, ringMat);
  selectionRing.visible = false;
  group.add(selectionRing);

  // 3. Official Three.js `CameraHelper` tracking a compact 16:9 Shot Camera Frustum Proxy (zero manual frustum buffer math)
  const frustumProxyCam = new THREE.PerspectiveCamera(45.7, 16 / 9, 0.18, 2.1);
  frustumProxyCam.layers.set(1);
  const cameraHelper = new THREE.CameraHelper(frustumProxyCam);
  cameraHelper.visible = false;
  group.add(frustumProxyCam);
  group.add(cameraHelper);

  // 4. Standard Three.js `Box3Helper` Selection Bounding Box (shown in Free Perspective view)
  const selectionBox = new THREE.Box3();
  const selectionBoxHelper = new THREE.Box3Helper(selectionBox, new THREE.Color(0x38bdf8));
  selectionBoxHelper.visible = false;
  group.add(selectionBoxHelper);

  // 5. Mark A -> Mark B Floor Trajectory Line
  const maxTrajSegments = 8;
  const trajPositions = new Float32Array(maxTrajSegments * 2 * 3);
  const trajGeo = new THREE.BufferGeometry();
  trajGeo.setAttribute('position', new THREE.BufferAttribute(trajPositions, 3));
  trajGeo.setDrawRange(0, 0);
  geometries.push(trajGeo);
  const trajMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.78,
  });
  materials.push(trajMat);
  const trajectoryLines = new THREE.LineSegments(trajGeo, trajMat);
  group.add(trajectoryLines);

  setAllLayer1(group);
  scene.add(group);

  const syncHelpers: Layer1DirectorStageHelpers['syncHelpers'] = ({
    visible,
    overlaysVisible = true,
    isDirectorView,
    shotCamera,
    trueShotVfovDeg,
    selectedObject,
    activeShot,
  }) => {
    const showGroup = visible && overlaysVisible;
    group.visible = showGroup;
    if (!showGroup) return;

    grid.visible = isDirectorView;
    cameraHelper.visible = isDirectorView;

    if (isDirectorView) {
      frustumProxyCam.position.copy(shotCamera.position);
      frustumProxyCam.quaternion.copy(shotCamera.quaternion);
      frustumProxyCam.aspect = 16 / 9;
      frustumProxyCam.fov = trueShotVfovDeg ?? shotCamera.fov;
      frustumProxyCam.updateProjectionMatrix();
      frustumProxyCam.updateMatrixWorld(true);
      cameraHelper.update();
    }

    if (selectedObject && selectedObject.visible) {
      selectedObject.updateWorldMatrix(true, true);
      selectionRing.visible = true;
      selectionRing.position.set(
        selectedObject.position.x,
        Math.max(0.02, selectedObject.position.y + 0.02),
        selectedObject.position.z,
      );
      selectionBox.setFromObject(selectedObject);
      selectionBoxHelper.visible = !selectionBox.isEmpty();
    } else {
      selectionRing.visible = false;
      selectionBoxHelper.visible = false;
    }

    // Populate Mark A -> Mark B trajectory lines for actors / moving props
    let segCount = 0;
    for (const actor of activeShot.actors) {
      if (segCount >= maxTrajSegments) break;
      const dx = actor.markB.x - actor.markA.x;
      const dz = actor.markB.z - actor.markA.z;
      if (dx * dx + dz * dz < 0.0025) continue;
      const base = segCount * 6;
      trajPositions[base] = actor.markA.x;
      trajPositions[base + 1] = (actor.markA.y ?? 0) + 0.03;
      trajPositions[base + 2] = actor.markA.z;
      trajPositions[base + 3] = actor.markB.x;
      trajPositions[base + 4] = (actor.markB.y ?? 0) + 0.03;
      trajPositions[base + 5] = actor.markB.z;
      segCount += 1;
    }
    for (const prop of activeShot.stageProps) {
      if (segCount >= maxTrajSegments) break;
      if (prop.endX === undefined || prop.endZ === undefined) continue;
      const dx = prop.endX - prop.x;
      const dz = prop.endZ - prop.z;
      if (dx * dx + dz * dz < 0.0025) continue;
      const base = segCount * 6;
      trajPositions[base] = prop.x;
      trajPositions[base + 1] = prop.y + 0.03;
      trajPositions[base + 2] = prop.z;
      trajPositions[base + 3] = prop.endX;
      trajPositions[base + 4] = (prop.endY ?? prop.y) + 0.03;
      trajPositions[base + 5] = prop.endZ;
      segCount += 1;
    }
    trajGeo.setDrawRange(0, segCount * 2);
    trajGeo.attributes.position!.needsUpdate = true;
    trajectoryLines.visible = isDirectorView || Boolean(selectedObject);
  };

  return {
    group,
    syncHelpers,
    dispose: () => {
      scene.remove(group);
      cameraHelper.dispose();
      selectionBoxHelper.dispose();
      grid.geometry.dispose();
      const gmList = Array.isArray(grid.material) ? grid.material : [grid.material];
      for (const gm of gmList) gm.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

/**
 * Smart Camera-Facing Wall Auto-Cutaway: fades foreground walls lying between the camera and orbit target
 * (`opacity = 0.14`, `depthWrite = false`) while keeping background walls 100% solid (`opacity = 1.0`).
 */
export function updateSmartWallCutaway(params: {
  walls: ReadonlyArray<CutawayWallRecord>;
  camera: THREE.PerspectiveCamera;
  orbitTarget: THREE.Vector3;
  cutawayEnabled: boolean;
}): void {
  _scratchCamPos.copy(params.camera.position);
  _scratchTargetPos.copy(params.orbitTarget);
  _scratchCamToTarget.subVectors(_scratchTargetPos, _scratchCamPos);
  const camToTargetDist = Math.max(0.01, _scratchCamToTarget.length());
  _scratchCamToTarget.normalize();

  for (const w of params.walls) {
    if (!params.cutawayEnabled) {
      w.material.opacity = 1;
      w.material.depthWrite = true;
      w.mesh.renderOrder = 0;
      continue;
    }

    _scratchCamToWall.subVectors(w.worldCenter, _scratchCamPos);
    const wallDistAlongView = _scratchCamToWall.dot(_scratchCamToTarget);
    _scratchWallNormal.copy(w.inwardNormal);
    const cameraOutsideWall = _scratchWallNormal.dot(_scratchCamToTarget) > 0.22;
    const sitsBetweenCamAndTarget =
      wallDistAlongView > 0.15 && wallDistAlongView < camToTargetDist + 0.35;

    if (cameraOutsideWall && sitsBetweenCamAndTarget) {
      w.material.opacity = 0.14;
      w.material.depthWrite = false;
      w.mesh.renderOrder = 4;
    } else {
      w.material.opacity = 1;
      w.material.depthWrite = true;
      w.mesh.renderOrder = 0;
    }
  }
}

/**
 * Projects 3D actors into 2D camera NDC screen space (`[-1..1]`) to compile an exact human-readable
 * rule-of-thirds / depth-plane staging description (`0` 3D Blender jargon words so `renderSafetyAuditor` stays 8/8 green).
 */
export function compileLiveScreenSpaceBlockingLine(params: {
  camera: THREE.PerspectiveCamera;
  focalMm: number;
  zoneLabel: string;
  actorsGroup: THREE.Group;
  peopleVisible: boolean;
}): string {
  if (!params.peopleVisible || params.actorsGroup.children.length === 0) {
    return `Uninhabited ${params.focalMm}mm architectural frame across ${params.zoneLabel}, clean sightlines and empty floormarks.`;
  }

  params.camera.updateMatrixWorld();
  const clauses: string[] = [];

  for (const child of params.actorsGroup.children) {
    const name =
      String(child.userData?.displayName || child.name)
        .split('(')[0]
        ?.trim() || 'Actor';
    _scratchProj.copy(child.position);
    _scratchProj.y += 1.0;
    const distM = params.camera.position.distanceTo(_scratchProj);
    _scratchProj.project(params.camera);

    const third =
      _scratchProj.x < -0.28
        ? 'screen-left third'
        : _scratchProj.x > 0.28
          ? 'screen-right third'
          : 'center frame';
    const depth =
      distM < 2.3 ? 'close foreground' : distM < 4.8 ? 'midground' : 'deep background';
    clauses.push(`${name} positioned in ${depth} (${third})`);
  }

  return `${params.focalMm}mm cinema prime in ${params.zoneLabel}: ${clauses.join('; ')}.`;
}

/**
 * Synchronously renders and captures a `People: ON` `16:9` `StageRef.png` (plus optional `#FF00FF` director
 * motion-arrow guide PNG) right after `renderer.render(scene, camera)` with Layer-1 gizmos disabled.
 */
export function captureStageShotPngCanvases(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  focalMm?: number;
  directorArrows?: ReadonlyArray<StageDirectorArrowStroke>;
  targetWidth?: number;
  targetHeight?: number;
  skipDataUrls?: boolean;
  skipCleanDataUrl?: boolean;
}): {
  cleanCanvas: HTMLCanvasElement;
  cleanDataUrl: string;
  thumbnailDataUrl: string;
  directorArrowsCanvas?: HTMLCanvasElement;
  directorArrowsDataUrl?: string;
} {
  const { renderer, scene, camera } = params;
  const outW = params.targetWidth ?? 1920;
  const outH = params.targetHeight ?? 1080;

  billboardStageStandeesToCamera(scene, camera);

  // Three.js Snapshot Best Practice: temporarily resize the WebGL drawing buffer (`updateStyle = false`,
  // zero DOM layout flicker) to exact `16:9` pixel dimensions (`outW × outH`) at `pixelRatio = 1` with
  // uncompensated prime vFOV and Layer-1 gizmos disabled so the exported PNG is pixel-exact and unstretched.
  const prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  const prevPixelRatio = renderer.getPixelRatio();
  const prevAspect = camera.aspect;
  const prevFov = camera.fov;

  const cleanCanvas = document.createElement('canvas');
  cleanCanvas.width = outW;
  cleanCanvas.height = outH;
  const ctx = cleanCanvas.getContext('2d');

  // Disable Layer 1 so TransformControls, floor grids, and frustum cones NEVER print into StageRef.png
  const hadLayer1 = (camera.layers.mask & (1 << 1)) !== 0;
  if (hadLayer1) {
    camera.layers.disable(1);
  }
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(outW, outH, false);
    camera.aspect = outW / Math.max(1, outH);
    if (params.focalMm) {
      camera.fov = primeFocalMmToVerticalFovDeg(params.focalMm);
    }
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    if (ctx) {
      ctx.drawImage(renderer.domElement, 0, 0, outW, outH);
    }
  } finally {
    if (hadLayer1) {
      camera.layers.enable(1);
    }
    camera.aspect = prevAspect;
    camera.fov = prevFov;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(prevPixelRatio);
    renderer.setSize(Math.max(1, prevSize.x), Math.max(1, prevSize.y), false);
  }

  let thumbnailDataUrl = '';
  if (!params.skipDataUrls) {
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 320;
    thumbCanvas.height = 180;
    const tCtx = thumbCanvas.getContext('2d');
    if (tCtx) {
      tCtx.drawImage(cleanCanvas, 0, 0, outW, outH, 0, 0, 320, 180);
    }
    thumbnailDataUrl = thumbCanvas.toDataURL('image/webp', 0.82);
  }

  let directorArrowsCanvas: HTMLCanvasElement | undefined;
  let directorArrowsDataUrl: string | undefined;

  if (params.directorArrows && params.directorArrows.length > 0) {
    directorArrowsCanvas = document.createElement('canvas');
    directorArrowsCanvas.width = outW;
    directorArrowsCanvas.height = outH;
    const aCtx = directorArrowsCanvas.getContext('2d');
    if (aCtx) {
      aCtx.drawImage(cleanCanvas, 0, 0);
      aCtx.strokeStyle = '#FF00FF';
      aCtx.fillStyle = '#FF00FF';
      aCtx.lineWidth = Math.max(4, Math.round(outW * 0.004));
      aCtx.lineCap = 'round';
      aCtx.lineJoin = 'round';

      for (const stroke of params.directorArrows) {
        if (stroke.pointsNdc.length < 2) continue;
        aCtx.beginPath();
        stroke.pointsNdc.forEach(([nx, ny], idx) => {
          const px = (nx + 1) * 0.5 * outW;
          const py = (1 - ny) * 0.5 * outH;
          if (idx === 0) aCtx.moveTo(px, py);
          else aCtx.lineTo(px, py);
        });
        aCtx.stroke();

        const pPrev = stroke.pointsNdc[stroke.pointsNdc.length - 2]!;
        const pEnd = stroke.pointsNdc[stroke.pointsNdc.length - 1]!;
        const x1 = (pPrev[0] + 1) * 0.5 * outW;
        const y1 = (1 - pPrev[1]) * 0.5 * outH;
        const x2 = (pEnd[0] + 1) * 0.5 * outW;
        const y2 = (1 - pEnd[1]) * 0.5 * outH;
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const headLen = Math.max(16, Math.round(outW * 0.014));
        aCtx.beginPath();
        aCtx.moveTo(x2, y2);
        aCtx.lineTo(
          x2 - headLen * Math.cos(ang - Math.PI / 6),
          y2 - headLen * Math.sin(ang - Math.PI / 6),
        );
        aCtx.lineTo(
          x2 - headLen * Math.cos(ang + Math.PI / 6),
          y2 - headLen * Math.sin(ang + Math.PI / 6),
        );
        aCtx.closePath();
        aCtx.fill();
      }
    }
    if (!params.skipDataUrls) {
      directorArrowsDataUrl = directorArrowsCanvas.toDataURL('image/png');
    }
  }

  return {
    cleanCanvas,
    cleanDataUrl:
      params.skipDataUrls || params.skipCleanDataUrl ? '' : cleanCanvas.toDataURL('image/png'),
    thumbnailDataUrl,
    directorArrowsCanvas,
    directorArrowsDataUrl,
  };
}

/**
 * Captures a pixel-exact `16:9` PNG `Blob` directly from the Three.js `shotCamera` (zero Layer-1 gizmos,
 * zero aspect stretch) for 1-click AI Clipboard sharing (`ClipboardItem`) or `.png` download.
 */
export async function captureStageShotPngBlob(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  focalMm?: number;
  directorArrows?: ReadonlyArray<StageDirectorArrowStroke>;
  includeArrows?: boolean;
  targetWidth?: number;
  targetHeight?: number;
}): Promise<Blob> {
  const captured = captureStageShotPngCanvases({
    renderer: params.renderer,
    scene: params.scene,
    camera: params.camera,
    focalMm: params.focalMm,
    directorArrows: params.includeArrows ? params.directorArrows : undefined,
    targetWidth: params.targetWidth ?? 1280,
    targetHeight: params.targetHeight ?? 720,
    skipDataUrls: true,
  });
  const sourceCanvas =
    params.includeArrows && captured.directorArrowsCanvas
      ? captured.directorArrowsCanvas
      : captured.cleanCanvas;

  return new Promise<Blob>((resolve, reject) => {
    sourceCanvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode 16:9 PNG snapshot from WebGL stage'));
    }, 'image/png');
  });
}

/**
 * Renders the uninhabited `People: OFF` 5-View `#FAF5E8` Location Blueprint Sheet
 * (`1. TOP-DOWN PLAN` + `2. NORTH 0°` + `3. EAST 90°` + `4. SOUTH 180°` + `5. WEST 270°`)
 * for either the full connected compound (`zoneKey = 'all'`) or a single room zone.
 */
export function renderFiveViewLocationBlueprintCanvas(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  location: StageLocationLayoutSpec;
  actorsGroup: THREE.Group;
  walls: ReadonlyArray<CutawayWallRecord>;
  zoneKey?: string | 'all';
  sheetWidth?: number;
  sheetHeight?: number;
}): HTMLCanvasElement {
  const sheetW = params.sheetWidth ?? 1920;
  const sheetH = params.sheetHeight ?? 1080;

  const prevBg = params.scene.background;
  const prevFog = params.scene.fog;
  const prevActorsVis = params.actorsGroup.visible;

  params.scene.background = new THREE.Color(0xfaf5e8);
  params.scene.fog = null;
  params.actorsGroup.visible = false;

  const out = document.createElement('canvas');
  out.width = sheetW;
  out.height = sheetH;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  ctx.fillStyle = '#FAF5E8';
  ctx.fillRect(0, 0, sheetW, sheetH);

  const selectedZone =
    params.zoneKey && params.zoneKey !== 'all'
      ? params.location.zones.find((z) => z.zoneKey === params.zoneKey)
      : null;
  const headerTitle = selectedZone
    ? `${params.location.locationName} — ${selectedZone.zoneLabel} (5-View Architectural Blueprint · People: OFF)`
    : `${params.location.locationName} (5-View Connected Compound Blueprint · People: OFF)`;

  ctx.fillStyle = '#241E1A';
  ctx.font = '600 20px "Archivo", "Inter", system-ui, sans-serif';
  ctx.fillText(headerTitle, 24, 34);

  const topPad = 50;
  const leftHeroW = Math.floor(sheetW * 0.48) - 28;
  const cellW = Math.floor(sheetW * 0.26) - 20;
  const cellH = Math.floor((sheetH - topPad - 28) * 0.5);

  const cellSpecs: Array<{
    angle: BlueprintViewAngleId;
    title: string;
    dst: [number, number, number, number];
  }> = [
    {
      angle: 'top',
      title: '1. TOP-DOWN PLAN (CUTAWAY)',
      dst: [20, topPad, leftHeroW, sheetH - topPad - 20],
    },
    {
      angle: 'north',
      title: '2. NORTH 0° ELEVATION',
      dst: [Math.floor(sheetW * 0.48) + 4, topPad, cellW, cellH],
    },
    {
      angle: 'east',
      title: '3. EAST 90° ELEVATION',
      dst: [Math.floor(sheetW * 0.74) + 4, topPad, cellW, cellH],
    },
    {
      angle: 'south',
      title: '4. SOUTH 180° ELEVATION',
      dst: [Math.floor(sheetW * 0.48) + 4, topPad + cellH + 8, cellW, cellH],
    },
    {
      angle: 'west',
      title: '5. WEST 270° ELEVATION',
      dst: [Math.floor(sheetW * 0.74) + 4, topPad + cellH + 8, cellW, cellH],
    },
  ];

  // Layer-0 only camera + pixel-exact per-cell WebGL buffer sizing (`updateStyle = false`, restored in `finally`)
  const tempCam = new THREE.PerspectiveCamera(primeFocalMmToVerticalFovDeg(35), 16 / 9, 0.2, 220);
  tempCam.layers.set(0);

  const prevSize = new THREE.Vector2();
  params.renderer.getSize(prevSize);
  const prevPixelRatio = params.renderer.getPixelRatio();

  const lookTarget = new THREE.Vector3();
  try {
    params.renderer.setPixelRatio(1);
    for (const cell of cellSpecs) {
      const solved = computeBlueprintViewCameraSpec({
        location: params.location,
        zoneKey: params.zoneKey ?? 'all',
        angle: cell.angle,
      });
      const cellRenderW = Math.max(64, Math.round(cell.dst[2]));
      const cellRenderH = Math.max(64, Math.round(cell.dst[3]));
      params.renderer.setSize(cellRenderW, cellRenderH, false);

      tempCam.fov = primeFocalMmToVerticalFovDeg(solved.focalMm);
      tempCam.aspect = cellRenderW / cellRenderH;
      tempCam.position.set(solved.pos[0], solved.pos[1], solved.pos[2]);
      lookTarget.set(solved.target[0], solved.target[1], solved.target[2]);
      tempCam.lookAt(lookTarget);
      tempCam.updateProjectionMatrix();

      updateSmartWallCutaway({
        walls: params.walls,
        camera: tempCam,
        orbitTarget: lookTarget,
        cutawayEnabled: true,
      });

      params.renderer.render(params.scene, tempCam);
      ctx.drawImage(
        params.renderer.domElement,
        0,
        0,
        cellRenderW,
        cellRenderH,
        cell.dst[0],
        cell.dst[1],
        cell.dst[2],
        cell.dst[3],
      );

      ctx.strokeStyle = 'rgba(36, 30, 26, 0.26)';
      ctx.lineWidth = 2;
      ctx.strokeRect(cell.dst[0], cell.dst[1], cell.dst[2], cell.dst[3]);

      // Clean architectural label plate in top-left corner of each cell
      ctx.fillStyle = 'rgba(250, 245, 232, 0.92)';
      ctx.fillRect(cell.dst[0] + 8, cell.dst[1] + 8, Math.min(250, cell.dst[2] - 16), 24);
      ctx.fillStyle = '#241E1A';
      ctx.font = '600 12px "Geist Mono", ui-monospace, monospace';
      ctx.fillText(cell.title, cell.dst[0] + 14, cell.dst[1] + 24);
    }
  } finally {
    params.renderer.setPixelRatio(prevPixelRatio);
    params.renderer.setSize(Math.max(1, prevSize.x), Math.max(1, prevSize.y), false);
    params.scene.background = prevBg;
    params.scene.fog = prevFog;
    params.actorsGroup.visible = prevActorsVis;
  }

  return out;
}

/**
 * Exports the active 3D stage room, clay actors, and composite props as an industry-standard
 * binary glTF 2.0 (`.glb`) file using official Three.js `GLTFExporter` for direct import into Blender / Unreal.
 * Builds a clean, JSON-safe export hierarchy so circular runtime refs (`rigJoints`, `standeeMesh`) never break glTF extras.
 */
export async function exportStageSceneToGlbBlob(stageRoot: THREE.Object3D): Promise<Blob> {
  const exporter = new GLTFExporter();

  const pickSafeExtras = (srcData: Record<string, unknown> | undefined): Record<string, string | number | boolean> => {
    const out: Record<string, string | number | boolean> = {};
    if (!srcData) return out;
    for (const key of ['stageKind', 'actorId', 'propId', 'label', 'pose', 'zoneKey']) {
      const val = srcData[key];
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        out[key] = val;
      }
    }
    return out;
  };

  const buildCleanNode = (src: THREE.Object3D): THREE.Object3D | null => {
    if (!src.visible) return null;
    if (
      src.userData?.isHitProxy ||
      src.userData?.isContactShadow ||
      src.userData?.isBillboardStandee ||
      src instanceof THREE.LineSegments ||
      src instanceof THREE.Line ||
      src instanceof THREE.Points
    ) {
      return null;
    }

    let node: THREE.Object3D;
    if (src instanceof THREE.Mesh) {
      node = new THREE.Mesh(src.geometry, src.material);
    } else {
      node = new THREE.Group();
    }
    node.name = src.name;
    node.position.copy(src.position);
    node.quaternion.copy(src.quaternion);
    node.scale.copy(src.scale);
    node.userData = pickSafeExtras(src.userData);

    for (const child of src.children) {
      const builtChild = buildCleanNode(child);
      if (builtChild) {
        node.add(builtChild);
      }
    }
    return node;
  };

  stageRoot.updateMatrixWorld(true);
  const exportRoot = buildCleanNode(stageRoot) ?? new THREE.Group();

  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      exportRoot,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          const encoded = new TextEncoder().encode(JSON.stringify(result));
          resolve(encoded.buffer);
        }
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      { binary: true, onlyVisible: true },
    );
  });

  return new Blob([buffer], { type: 'model/gltf-binary' });
}

export async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });
  if (!blob) return new Uint8Array(0);
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}
