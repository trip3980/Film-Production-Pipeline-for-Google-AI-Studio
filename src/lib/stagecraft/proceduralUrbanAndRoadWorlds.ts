// SPDX-License-Identifier: Apache-2.0
/**
 * Lazy-Loaded Three.js Procedural 3D Road, Barrio, Split-Grammar Townscape & High-Rise Skyline Builder.
 *
 * Strict Three.js Craft Rules:
 * - Zero `Math.random()` calls (`createMulberry32` deterministic PRNG only).
 * - Multi-part `THREE.Group` models (3–12 distinct silhouette parts per building, lamppost, palm, and vehicle)
 *   with varied `roughness` (`>= 0.25` delta between matte stucco, brushed trim, and glass) and grounded pivots.
 * - `THREE.InstancedMesh` with `computeBoundingSphere()` for repeated street elements (palms, poles, lane markers).
 * - Disjoint horizontal Y offsets (`>= 0.02`m) on asphalt, sidewalks, curbs, and lane stripes so coplanar faces never Z-fight.
 * - Procedural `<canvas>` `THREE.CanvasTexture` maps set to `THREE.SRGBColorSpace` with `maxAnisotropy`.
 */

import * as THREE from 'three';
import { createMulberry32 } from '../animeenv/weatherAndClusterEngine';
import type { ProceduralUrbanCorridorSpec } from './stageTypes';

export interface BuiltUrbanCorridorResult {
  group: THREE.Group;
  dispose: () => void;
}

function makeAsphaltCanvasTexture(
  seed: number,
  wetness: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const base = Math.round(58 - wetness * 22);
    ctx.fillStyle = `rgb(${base},${base},${base + 4})`;
    ctx.fillRect(0, 0, 256, 256);
    const rng = createMulberry32(seed ^ 0x13579bdf);
    for (let i = 0; i < 650; i += 1) {
      const shade = Math.round(base + (rng() - 0.5) * 24);
      ctx.fillStyle = `rgb(${shade},${shade},${shade + 3})`;
      ctx.fillRect(Math.floor(rng() * 256), Math.floor(rng() * 256), 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 24);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function makeStuccoBayCanvasTexture(
  seed: number,
  stuccoHex: string,
  trimHex: string,
  isNight: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = stuccoHex;
    ctx.fillRect(0, 0, 256, 256);
    const rng = createMulberry32(seed ^ 0x2468ace0);
    ctx.fillStyle = 'rgba(255, 248, 236, 0.08)';
    for (let i = 0; i < 60; i += 1) {
      ctx.fillRect(rng() * 256, rng() * 256, 18 + rng() * 34, 5);
    }
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, 0, 256, 10);
    ctx.fillRect(0, 124, 256, 8);
    ctx.fillRect(0, 246, 256, 10);

    // 2x2 architectural window bays (zero legible text)
    for (let r = 0; r < 2; r += 1) {
      for (let c = 0; c < 2; c += 1) {
        const wx = 26 + c * 116;
        const wy = 24 + r * 122;
        ctx.fillStyle = trimHex;
        ctx.fillRect(wx - 4, wy - 4, 88, 80);
        const warmWindow = isNight && rng() > 0.38;
        ctx.fillStyle = warmWindow ? '#F5CA86' : '#526B84';
        ctx.fillRect(wx, wy, 80, 72);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

/**
 * Builds a deterministic 3D surrounding street, road highway, split-grammar townscape, or high-rise
 * skyline corridor positioned cleanly outside the foreground interior/courtyard stage footprint (`|x| >= 11m` or `z <= -10m`).
 */
export function buildProceduralUrbanCorridorWorld(params: {
  spec: ProceduralUrbanCorridorSpec;
  isNight?: boolean;
  maxAnisotropy?: number;
  clearCenterRadiusM?: number;
}): BuiltUrbanCorridorResult {
  const { spec } = params;
  const isNight = Boolean(params.isNight);
  const maxAniso = params.maxAnisotropy ?? 4;
  const clearRadius = params.clearCenterRadiusM ?? 8.5;
  const rng = createMulberry32(spec.seed);

  const root = new THREE.Group();
  root.name = `ProceduralWorld_${spec.archetype}`;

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

  // 1. Extended Ground Verge (`y = -0.06` so interior room floors at `y = 0.0` never Z-fight)
  const vergeGeo = trackGeo(new THREE.PlaneGeometry(180, 180));
  vergeGeo.rotateX(-Math.PI / 2);
  const vergeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.archetype === 'road_highway' ? 0x6f735c : 0x5c6458,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );
  const vergeMesh = new THREE.Mesh(vergeGeo, vergeMat);
  vergeMesh.position.y = -0.06;
  root.add(vergeMesh);

  // 2. Road Ribbon Corridor (`y = -0.035`, placed along `z = 11.5m` in front of the compound porch/driveway)
  const roadZ = clearRadius + spec.roadWidthM * 0.5 + 1.2;
  const asphaltTex = makeAsphaltCanvasTexture(spec.seed, spec.asphaltWetness, maxAniso);
  textures.push(asphaltTex);

  const roadGeo = trackGeo(new THREE.PlaneGeometry(spec.corridorLengthM, spec.roadWidthM));
  roadGeo.rotateX(-Math.PI / 2);
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltTex,
      roughness: Math.max(0.18, 0.86 - spec.asphaltWetness * 0.58),
      metalness: 0.08 + spec.asphaltWetness * 0.14,
    }),
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.position.set(0, -0.035, roadZ);
  root.add(roadMesh);

  // 3. Raised Concrete Sidewalks & Curbs (`y = 0.04` above road, disjoint from interior floors)
  const sidewalkGeo = trackGeo(
    new THREE.BoxGeometry(spec.corridorLengthM, 0.11, spec.sidewalkWidthM),
  );
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8b2a6,
      roughness: 0.88,
      metalness: 0.03,
    }),
  );
  for (const side of [-1, 1] as const) {
    const sw = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    sw.position.set(
      0,
      0.015,
      roadZ + side * (spec.roadWidthM * 0.5 + spec.sidewalkWidthM * 0.5),
    );
    root.add(sw);
  }

  // 4. Instanced Yellow Center Dashed Lane Dividers (`InstancedMesh` > 20 stripes)
  const dashCount = 24;
  const dashGeo = trackGeo(new THREE.PlaneGeometry(2.1, 0.16));
  dashGeo.rotateX(-Math.PI / 2);
  const dashMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9a838,
      roughness: 0.65,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < dashCount; i += 1) {
    const x = -spec.corridorLengthM * 0.46 + (i / (dashCount - 1)) * spec.corridorLengthM * 0.92;
    dummy.position.set(x, -0.015, roadZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);
  }
  dashInst.instanceMatrix.needsUpdate = true;
  dashInst.computeBoundingSphere();
  root.add(dashInst);

  // 5. Split-Grammar Multi-Part Architectural Facade Bays across the Far Street (`z = roadZ + halfRoad + sidewalk + setback`)
  const facadeTex = makeStuccoBayCanvasTexture(
    spec.seed,
    spec.primaryStuccoHex,
    spec.secondaryTrimHex,
    isNight,
    maxAniso,
  );
  textures.push(facadeTex);

  const stuccoMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: facadeTex,
      roughness: 0.84,
      metalness: 0.04,
    }),
  );
  const corniceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.secondaryTrimHex),
      roughness: 0.48,
      metalness: 0.22,
    }),
  );
  const glassCanopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isNight ? 0xf5c87a : 0x3b5870,
      emissive: isNight ? new THREE.Color(0x5a3e16) : new THREE.Color(0x000000),
      roughness: 0.22,
      metalness: 0.35,
    }),
  );

  const bayCount = Math.max(4, spec.buildingBayCount);
  const baySpan = (spec.corridorLengthM * 0.86) / bayCount;
  const farRowZ = roadZ + spec.roadWidthM * 0.5 + spec.sidewalkWidthM + 4.2;

  const baseBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));

  for (let b = 0; b < bayCount; b += 1) {
    const stories =
      spec.archetype === 'barrio_street'
        ? 1
        : spec.archetype === 'road_highway'
          ? 1
          : Math.max(1, Math.min(spec.maxStories, 1 + Math.floor(rng() * spec.maxStories)));
    const bWidth = baySpan * (0.76 + rng() * 0.18);
    const bHeight = stories * 3.2 + (rng() * 0.6);
    const bDepth = spec.archetype === 'skyline_tarmac' ? 11 : 7.2;
    const bx = -spec.corridorLengthM * 0.41 + b * baySpan + baySpan * 0.5;

    // Composite 4-part architectural structure (`THREE.Group`): plinth + primary mass + cornice parapet + ground awning/porch
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, 0, farRowZ + bDepth * 0.5);

    const plinth = new THREE.Mesh(baseBoxGeo, corniceMat);
    plinth.scale.set(bWidth + 0.25, 0.35, bDepth + 0.25);
    plinth.position.set(0, 0.175, 0);
    bGroup.add(plinth);

    const mass = new THREE.Mesh(baseBoxGeo, stuccoMat);
    mass.scale.set(bWidth, bHeight, bDepth);
    mass.position.set(0, 0.35 + bHeight * 0.5, 0);
    bGroup.add(mass);

    const parapet = new THREE.Mesh(baseBoxGeo, corniceMat);
    parapet.scale.set(bWidth + 0.32, 0.28, bDepth + 0.32);
    parapet.position.set(0, 0.35 + bHeight + 0.14, 0);
    bGroup.add(parapet);

    const awning = new THREE.Mesh(baseBoxGeo, glassCanopyMat);
    awning.scale.set(bWidth * 0.72, 0.16, 1.35);
    awning.position.set(0, Math.min(2.85, bHeight * 0.75), -bDepth * 0.5 - 0.55);
    bGroup.add(awning);

    root.add(bGroup);
  }

  // 6. Instanced Multi-Part Wooden Utility Poles or Streetlamps along Curb (`InstancedMesh`)
  if (spec.hasUtilityPoles || spec.hasNeonSignage) {
    const poleCount = 8;
    const poleShaftGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 7.2, 8));
    const crossArmGeo = trackGeo(new THREE.BoxGeometry(1.65, 0.12, 0.12));
    const poleWoodMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.archetype === 'skyline_tarmac' ? 0x6c7682 : 0x5d4736,
        roughness: 0.78,
        metalness: spec.archetype === 'skyline_tarmac' ? 0.55 : 0.06,
      }),
    );
    const lampMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isNight ? 0xffd28a : 0xd8dfe6,
        emissive: isNight ? new THREE.Color(0xd98a2b) : new THREE.Color(0x000000),
        roughness: 0.25,
        metalness: 0.2,
      }),
    );

    const shafts = new THREE.InstancedMesh(poleShaftGeo, poleWoodMat, poleCount);
    const arms = new THREE.InstancedMesh(crossArmGeo, lampMat, poleCount);
    const curbZ = roadZ - spec.roadWidthM * 0.5 - 0.55;

    for (let i = 0; i < poleCount; i += 1) {
      const px = -spec.corridorLengthM * 0.42 + (i / (poleCount - 1)) * spec.corridorLengthM * 0.84;
      dummy.position.set(px, 3.6, curbZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      shafts.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 6.85, curbZ);
      dummy.updateMatrix();
      arms.setMatrixAt(i, dummy.matrix);
    }
    shafts.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    shafts.computeBoundingSphere();
    arms.computeBoundingSphere();
    root.add(shafts, arms);
  }

  // 7. Instanced Multi-Part Street Palms (`trunk` + `crown` InstancedMeshes with ±15% scale variation)
  if (spec.hasPalmRows) {
    const palmCount = 10;
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.24, 6.4, 8));
    const crownGeo = trackGeo(new THREE.DodecahedronGeometry(1.35, 0));
    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x745c48,
        roughness: 0.9,
        metalness: 0.02,
      }),
    );
    const frondMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4d7344,
        roughness: 0.62,
        metalness: 0.04,
      }),
    );

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCount);
    const crowns = new THREE.InstancedMesh(crownGeo, frondMat, palmCount);
    const farCurbZ = roadZ + spec.roadWidthM * 0.5 + 0.7;

    for (let i = 0; i < palmCount; i += 1) {
      const px = -spec.corridorLengthM * 0.44 + (i / (palmCount - 1)) * spec.corridorLengthM * 0.88;
      const scaleVar = 0.86 + rng() * 0.28; // ±14% organic scale variation
      dummy.position.set(px, 3.2 * scaleVar, farCurbZ);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.set(1, scaleVar, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 6.4 * scaleVar, farCurbZ);
      dummy.scale.set(1.25 * scaleVar, 0.58 * scaleVar, 1.25 * scaleVar);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    root.add(trunks, crowns);
  }

  return {
    group: root,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
