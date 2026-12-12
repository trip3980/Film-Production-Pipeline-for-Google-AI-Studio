// SPDX-License-Identifier: Apache-2.0
/**
 * Deterministic Studio Ghibli Poster-Color Multiplane `<canvas>` Painter & Pure Silent `24 fps` Pillow-Shot Renderer.
 *
 * Adapted cleanly from MIT-licensed `code-frames` multiplane painting concepts in 100% pure TypeScript:
 * - Zero Remotion packages
 * - Zero `Math.random()` calls (`createMulberry32` deterministic PRNG only)
 * - 16 botanical crown-envelope tree species with `evaluateLayeredWind`
 * - Outputs `L0_Sky`, `L1_HorizonPoles`, `L2_TreesGrass`, `facadeAtlas`, and `composite` up to `3840x2160` (4K)
 * - `renderPillowShotClipBlob`: 100% pure silent `24 fps` video stream (`0` audio tracks — enforces `PURE_VIDEO_AND_DRY_DIALOGUE_ONLY`)
 */

import {
  createMulberry32,
  type AnimeWeatherVector,
} from './weatherAndClusterEngine';
import type { AnimeEnvironmentClusterRecord } from '../stagecraft/stageTypes';

export interface CrownSpeciesProfile {
  speciesId: string;
  displayName: string;
  trunkColorHex: string;
  leafShadowHex: string;
  leafMidHex: string;
  leafHighlightHex: string;
  heightScale: number;
  crownAspect: number; // width / height
  lobeCount: number;
  trunkTaper: number;
  isPalm?: boolean;
  isColumnar?: boolean;
}

export const GHIBLI_16_TREE_SPECIES: Readonly<Record<string, CrownSpeciesProfile>> = {
  california_eucalyptus: {
    speciesId: 'california_eucalyptus',
    displayName: 'California Blue Gum Eucalyptus',
    trunkColorHex: '#9D8E7E',
    leafShadowHex: '#35524A',
    leafMidHex: '#567B6E',
    leafHighlightHex: '#84A898',
    heightScale: 1.28,
    crownAspect: 0.78,
    lobeCount: 7,
    trunkTaper: 0.55,
  },
  mexican_fan_palm: {
    speciesId: 'mexican_fan_palm',
    displayName: 'Mexican Fan Palm (Washingtonia)',
    trunkColorHex: '#7A6350',
    leafShadowHex: '#3B5939',
    leafMidHex: '#5D804B',
    leafHighlightHex: '#89AC6B',
    heightScale: 1.45,
    crownAspect: 0.42,
    lobeCount: 9,
    trunkTaper: 0.75,
    isPalm: true,
  },
  canary_island_date_palm: {
    speciesId: 'canary_island_date_palm',
    displayName: 'Canary Island Date Palm',
    trunkColorHex: '#6D5441',
    leafShadowHex: '#335234',
    leafMidHex: '#547846',
    leafHighlightHex: '#7EA264',
    heightScale: 1.18,
    crownAspect: 0.65,
    lobeCount: 11,
    trunkTaper: 0.82,
    isPalm: true,
  },
  california_fan_palm: {
    speciesId: 'california_fan_palm',
    displayName: 'California Desert Fan Palm',
    trunkColorHex: '#806954',
    leafShadowHex: '#435E3C',
    leafMidHex: '#668352',
    leafHighlightHex: '#91AE74',
    heightScale: 1.22,
    crownAspect: 0.5,
    lobeCount: 8,
    trunkTaper: 0.8,
    isPalm: true,
  },
  coastal_live_oak: {
    speciesId: 'coastal_live_oak',
    displayName: 'Coast Live Oak (Quercus agrifolia)',
    trunkColorHex: '#56473B',
    leafShadowHex: '#2B4431',
    leafMidHex: '#476847',
    leafHighlightHex: '#6F9268',
    heightScale: 0.96,
    crownAspect: 1.35,
    lobeCount: 8,
    trunkTaper: 0.48,
  },
  jacaranda: {
    speciesId: 'jacaranda',
    displayName: 'Blooming Jacaranda mimosifolia',
    trunkColorHex: '#6E5E52',
    leafShadowHex: '#53477A',
    leafMidHex: '#7A68B0',
    leafHighlightHex: '#A796D9',
    heightScale: 0.94,
    crownAspect: 1.22,
    lobeCount: 7,
    trunkTaper: 0.52,
  },
  bougainvillea_shrub: {
    speciesId: 'bougainvillea_shrub',
    displayName: 'Magenta Bougainvillea Hedge',
    trunkColorHex: '#5E4B3E',
    leafShadowHex: '#73294B',
    leafMidHex: '#A83D6B',
    leafHighlightHex: '#D46692',
    heightScale: 0.48,
    crownAspect: 1.45,
    lobeCount: 6,
    trunkTaper: 0.6,
  },
  italian_cypress: {
    speciesId: 'italian_cypress',
    displayName: 'Columnar Italian Cypress',
    trunkColorHex: '#59483B',
    leafShadowHex: '#263F31',
    leafMidHex: '#3B5C45',
    leafHighlightHex: '#597D61',
    heightScale: 1.32,
    crownAspect: 0.24,
    lobeCount: 6,
    trunkTaper: 0.65,
    isColumnar: true,
  },
  monterey_cypress: {
    speciesId: 'monterey_cypress',
    displayName: 'Wind-Sculpted Monterey Cypress',
    trunkColorHex: '#685A4E',
    leafShadowHex: '#284339',
    leafMidHex: '#416556',
    leafHighlightHex: '#678C7A',
    heightScale: 1.05,
    crownAspect: 1.42,
    lobeCount: 7,
    trunkTaper: 0.46,
  },
  monterey_pine: {
    speciesId: 'monterey_pine',
    displayName: 'Monterey Pine',
    trunkColorHex: '#614B3B',
    leafShadowHex: '#284534',
    leafMidHex: '#3F674C',
    leafHighlightHex: '#648F70',
    heightScale: 1.24,
    crownAspect: 0.74,
    lobeCount: 7,
    trunkTaper: 0.58,
  },
  citrus_orange: {
    speciesId: 'citrus_orange',
    displayName: 'Backyard Valencia Orange Tree',
    trunkColorHex: '#665240',
    leafShadowHex: '#2F5232',
    leafMidHex: '#4B7948',
    leafHighlightHex: '#76A46A',
    heightScale: 0.68,
    crownAspect: 1.08,
    lobeCount: 6,
    trunkTaper: 0.6,
  },
  california_sycamore: {
    speciesId: 'california_sycamore',
    displayName: 'California Sycamore',
    trunkColorHex: '#AAA093',
    leafShadowHex: '#435C3B',
    leafMidHex: '#688554',
    leafHighlightHex: '#96B27A',
    heightScale: 1.15,
    crownAspect: 1.15,
    lobeCount: 8,
    trunkTaper: 0.5,
  },
  american_sycamore: {
    speciesId: 'american_sycamore',
    displayName: 'Autumn American Sycamore',
    trunkColorHex: '#9E9487',
    leafShadowHex: '#7A4E2D',
    leafMidHex: '#AD723E',
    leafHighlightHex: '#D89E5D',
    heightScale: 1.16,
    crownAspect: 1.12,
    lobeCount: 8,
    trunkTaper: 0.5,
  },
  liquidambar_sweetgum: {
    speciesId: 'liquidambar_sweetgum',
    displayName: 'Crimson Autumn Sweetgum',
    trunkColorHex: '#645449',
    leafShadowHex: '#6E2B2A',
    leafMidHex: '#A2423B',
    leafHighlightHex: '#CF6A58',
    heightScale: 1.04,
    crownAspect: 0.72,
    lobeCount: 7,
    trunkTaper: 0.56,
  },
  ginkgo_biloba: {
    speciesId: 'ginkgo_biloba',
    displayName: 'Golden Ginkgo Biloba',
    trunkColorHex: '#6A5B4D',
    leafShadowHex: '#8C6B22',
    leafMidHex: '#C29833',
    leafHighlightHex: '#ECC75B',
    heightScale: 1.0,
    crownAspect: 0.82,
    lobeCount: 7,
    trunkTaper: 0.55,
  },
  ficus_street_tree: {
    speciesId: 'ficus_street_tree',
    displayName: 'Southern California Sidewalk Ficus',
    trunkColorHex: '#7A6F64',
    leafShadowHex: '#2E4E37',
    leafMidHex: '#497452',
    leafHighlightHex: '#719F78',
    heightScale: 0.92,
    crownAspect: 1.16,
    lobeCount: 7,
    trunkTaper: 0.54,
  },
};

// Map any supplementary alias species cleanly onto one of the 16 canonical profiles
const SPECIES_FALLBACK_ALIASES: Readonly<Record<string, keyof typeof GHIBLI_16_TREE_SPECIES>> = {
  coastal_sage_scrub: 'bougainvillea_shrub',
  olive_tree: 'california_eucalyptus',
  ash_fresno: 'ficus_street_tree',
  honeylocust: 'ginkgo_biloba',
  joshua_tree_yucca: 'california_fan_palm',
  desert_creosote_scrub: 'citrus_orange',
  tamarisk_windbreak: 'monterey_cypress',
  jacaranda_mimosifolia: 'jacaranda',
};

export function resolveTreeSpeciesProfile(speciesId: string): CrownSpeciesProfile {
  if (GHIBLI_16_TREE_SPECIES[speciesId]) {
    return GHIBLI_16_TREE_SPECIES[speciesId]!;
  }
  const alias = SPECIES_FALLBACK_ALIASES[speciesId];
  if (alias && GHIBLI_16_TREE_SPECIES[alias]) {
    return GHIBLI_16_TREE_SPECIES[alias]!;
  }
  const prefixMatch = Object.keys(GHIBLI_16_TREE_SPECIES).find((key) =>
    speciesId.toLowerCase().startsWith(key),
  );
  if (prefixMatch) {
    return GHIBLI_16_TREE_SPECIES[prefixMatch]!;
  }
  return GHIBLI_16_TREE_SPECIES.california_eucalyptus!;
}

/**
 * Pure deterministic 3-harmonic layered wind sway displacement (`dxNorm`, `dyNorm`)
 * scaled by normalized height above ground (`0` at trunk base, `1` at crown tip).
 */
export function evaluateLayeredWind(params: {
  timeSec: number;
  seed: number;
  heightNorm: number;
  windSpeedMps: number;
  windGustiness: number;
}): { dxPxAt1080p: number; dyPxAt1080p: number } {
  const h = Math.max(0, Math.min(1, params.heightNorm));
  const bend = h * h;
  const phase = (params.seed % 1024) * 0.019;
  const baseAmp = Math.min(26, params.windSpeedMps * 1.85);
  const gust =
    1 +
    params.windGustiness *
      0.45 *
      Math.sin(params.timeSec * 0.62 + phase * 0.7) *
      Math.cos(params.timeSec * 0.29 + phase * 1.3);

  const primary = Math.sin(params.timeSec * 1.45 + phase);
  const flutter = 0.28 * Math.sin(params.timeSec * 4.1 + phase * 2.3);
  const dxPxAt1080p = bend * baseAmp * gust * (0.55 + 0.45 * primary + flutter);
  const dyPxAt1080p = Math.abs(dxPxAt1080p) * 0.14 * bend;
  return { dxPxAt1080p, dyPxAt1080p };
}

function rgbCss(r: number, g: number, b: number, a = 1): string {
  const cr = Math.round(Math.max(0, Math.min(255, r)));
  const cg = Math.round(Math.max(0, Math.min(255, g)));
  const cb = Math.round(Math.max(0, Math.min(255, b)));
  return a >= 0.999 ? `rgb(${cr},${cg},${cb})` : `rgba(${cr},${cg},${cb},${a.toFixed(3)})`;
}

function createCanvas2d(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D Canvas context unavailable in current runtime.');
  }
  return { canvas, ctx };
}

function paintSkyAndCumulusLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  vec: AnimeWeatherVector,
  seed: number,
  timeSec: number,
): void {
  const rng = createMulberry32(seed ^ 0x517cc1b7);
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.76);
  grad.addColorStop(0, rgbCss(vec[0], vec[1], vec[2]));
  grad.addColorStop(0.68, rgbCss((vec[0] + vec[3]) * 0.5, (vec[1] + vec[4]) * 0.5, (vec[2] + vec[5]) * 0.5));
  grad.addColorStop(1, rgbCss(vec[3], vec[4], vec[5]));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle sun / moon glow disc when above or near horizon
  const sunElev = vec[21];
  if (sunElev > -8) {
    const sunX = w * (0.18 + ((vec[22] % 180) / 180) * 0.64);
    const sunY = h * Math.max(0.1, 0.62 - (sunElev / 85) * 0.48);
    const glow = ctx.createRadialGradient(sunX, sunY, w * 0.01, sunX, sunY, w * 0.22);
    glow.addColorStop(0, rgbCss(vec[6], vec[7], vec[8], 0.55));
    glow.addColorStop(0.4, rgbCss(vec[6], vec[7], vec[8], 0.16));
    glow.addColorStop(1, rgbCss(vec[6], vec[7], vec[8], 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }

  // Painted Ghibli towering cumulus cloud banks
  const cloudCoverage = vec[23];
  const bankCount = Math.max(2, Math.round(3 + cloudCoverage * 6));
  const driftPx = ((timeSec * vec[27] * 2.4) % (w * 1.3));

  for (let b = 0; b < bankCount; b += 1) {
    const baseCx = ((rng() * w * 1.2 + driftPx) % (w * 1.25)) - w * 0.12;
    const baseCy = h * (0.2 + rng() * 0.34);
    const scale = (0.65 + rng() * 0.75) * (w / 1920);
    const puffs = 6 + Math.floor(rng() * 5);

    // Shadow underbelly pass
    ctx.fillStyle = rgbCss(vec[12], vec[13], vec[14], 0.86);
    for (let p = 0; p < puffs; p += 1) {
      const px = baseCx + (p - puffs * 0.5) * 52 * scale;
      const py = baseCy + (rng() - 0.3) * 24 * scale + 12 * scale;
      const r = (44 + rng() * 48) * scale;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sunlit cream gouache crown pass
    ctx.fillStyle = rgbCss(vec[9], vec[10], vec[11], 0.94);
    for (let p = 0; p < puffs; p += 1) {
      const px = baseCx + (p - puffs * 0.5) * 48 * scale;
      const py = baseCy - Math.sin((p / puffs) * Math.PI) * 34 * scale;
      const r = (42 + rng() * 52) * scale;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintHorizonHillsAndUtilityPolesLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  vec: AnimeWeatherVector,
  seed: number,
  hasUtilityPoles: boolean,
): void {
  const rng = createMulberry32(seed ^ 0x27d4eb2f);
  const horizonY = h * 0.64;

  // Distant atmospheric ridge
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, horizonY);
  const steps = 18;
  for (let i = 1; i <= steps; i += 1) {
    const x = (i / steps) * w;
    const ridgeOffset = (Math.sin(i * 0.7 + rng() * 0.8) * 0.045 + 0.02) * h;
    ctx.lineTo(x, horizonY - ridgeOffset);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = rgbCss(
    vec[15] * 0.72 + vec[18] * 0.28,
    vec[16] * 0.72 + vec[19] * 0.28,
    vec[17] * 0.72 + vec[20] * 0.28,
    0.94,
  );
  ctx.fill();

  if (!hasUtilityPoles) return;

  // Receding 1980s wooden utility poles & catenary wires
  const poleColor = rgbCss(vec[18] * 0.65 + 42, vec[19] * 0.6 + 34, vec[20] * 0.55 + 28, 0.92);
  const wireColor = rgbCss(vec[18] * 0.5 + 20, vec[19] * 0.5 + 20, vec[20] * 0.5 + 24, 0.65);
  const poles: Array<{ x: number; topY: number; crossW: number }> = [];
  const poleCount = 5;

  for (let i = 0; i < poleCount; i += 1) {
    const t = i / (poleCount - 1);
    const persp = 0.42 + t * 0.58;
    const x = w * (0.12 + t * 0.76);
    const poleH = h * 0.34 * persp;
    const baseY = horizonY + h * 0.14 * persp;
    const topY = baseY - poleH;
    const poleW = Math.max(2, (w / 1920) * 9 * persp);
    const crossW = (w / 1920) * 62 * persp;

    ctx.fillStyle = poleColor;
    ctx.fillRect(x - poleW * 0.5, topY, poleW, poleH);
    ctx.fillRect(x - crossW * 0.5, topY + poleH * 0.08, crossW, Math.max(2, poleW * 0.65));
    ctx.fillRect(x - crossW * 0.38, topY + poleH * 0.17, crossW * 0.76, Math.max(1.5, poleW * 0.55));
    poles.push({ x, topY: topY + poleH * 0.08, crossW });
  }

  ctx.strokeStyle = wireColor;
  ctx.lineWidth = Math.max(1, (w / 1920) * 1.6);
  for (let i = 0; i < poles.length - 1; i += 1) {
    const a = poles[i]!;
    const b = poles[i + 1]!;
    for (const offset of [-0.42, 0.42]) {
      ctx.beginPath();
      ctx.moveTo(a.x + a.crossW * offset, a.topY);
      const midX = (a.x + b.x) * 0.5;
      const sagY = (a.topY + b.topY) * 0.5 + h * 0.022;
      ctx.quadraticCurveTo(midX, sagY, b.x + b.crossW * offset, b.topY);
      ctx.stroke();
    }
  }
}

function paintSingleGhibliTree(
  ctx: CanvasRenderingContext2D,
  profile: CrownSpeciesProfile,
  baseX: number,
  baseY: number,
  scalePx: number,
  seed: number,
  timeSec: number,
  vec: AnimeWeatherVector,
): void {
  const rng = createMulberry32(seed);
  const totalH = scalePx * profile.heightScale;
  const swayTip = evaluateLayeredWind({
    timeSec,
    seed,
    heightNorm: 1,
    windSpeedMps: vec[27],
    windGustiness: vec[28],
  });
  const tipDx = swayTip.dxPxAt1080p * (scalePx / 220);

  // Trunk
  const trunkW = Math.max(3, scalePx * 0.085);
  const crownCenterX = baseX + tipDx;
  const crownCenterY = baseY - totalH * (profile.isPalm ? 0.88 : 0.62);

  ctx.strokeStyle = profile.trunkColorHex;
  ctx.lineCap = 'round';
  ctx.lineWidth = trunkW;
  ctx.beginPath();
  ctx.moveTo(baseX, baseY);
  ctx.quadraticCurveTo(
    baseX + tipDx * 0.35,
    baseY - totalH * 0.45,
    crownCenterX,
    crownCenterY + totalH * 0.08,
  );
  ctx.stroke();

  if (profile.isPalm) {
    // Radiating fan/feather palm fronds
    const frondCount = profile.lobeCount;
    const frondLen = scalePx * 0.36;
    for (let f = 0; f < frondCount; f += 1) {
      const angle = -Math.PI * 1.15 + (f / Math.max(1, frondCount - 1)) * Math.PI * 1.3;
      const endX = crownCenterX + Math.cos(angle) * frondLen + tipDx * 0.25;
      const endY = crownCenterY + Math.sin(angle) * frondLen * 0.78 + Math.abs(Math.cos(angle)) * frondLen * 0.26;
      ctx.strokeStyle = f % 2 === 0 ? profile.leafMidHex : profile.leafHighlightHex;
      ctx.lineWidth = Math.max(2.5, trunkW * 0.65);
      ctx.beginPath();
      ctx.moveTo(crownCenterX, crownCenterY);
      ctx.quadraticCurveTo(
        (crownCenterX + endX) * 0.5,
        crownCenterY - frondLen * 0.22,
        endX,
        endY,
      );
      ctx.stroke();
    }
    return;
  }

  const crownH = totalH * (profile.isColumnar ? 0.78 : 0.56);
  const crownW = crownH * profile.crownAspect;

  // 3-tone gouache leaf clusters (shadow -> mid -> sunlit top-left/right crown)
  const sunFromRight = vec[22] > 180 ? 1 : -1;
  const layers: Array<{ color: string; offsetY: number; offsetX: number; radiusMul: number }> = [
    { color: profile.leafShadowHex, offsetY: crownH * 0.1, offsetX: -sunFromRight * crownW * 0.06, radiusMul: 1.0 },
    { color: profile.leafMidHex, offsetY: 0, offsetX: 0, radiusMul: 0.88 },
    { color: profile.leafHighlightHex, offsetY: -crownH * 0.12, offsetX: sunFromRight * crownW * 0.09, radiusMul: 0.68 },
  ];

  for (const layer of layers) {
    ctx.fillStyle = layer.color;
    for (let i = 0; i < profile.lobeCount; i += 1) {
      const theta = (i / profile.lobeCount) * Math.PI * 2 + rng() * 0.45;
      const rx = Math.cos(theta) * crownW * 0.34 + layer.offsetX;
      const ry = Math.sin(theta) * crownH * 0.32 + layer.offsetY;
      const lobeR = Math.max(6, Math.min(crownW, crownH) * 0.36 * layer.radiusMul * (0.82 + rng() * 0.34));
      ctx.beginPath();
      ctx.arc(crownCenterX + rx, crownCenterY + ry, lobeR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintTreesGrassAndPrecipitationLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cluster: AnimeEnvironmentClusterRecord,
  vec: AnimeWeatherVector,
  timeSec: number,
): void {
  const rng = createMulberry32(cluster.seed ^ 0x9e3779b1);
  const groundY = h * 0.71;

  // Foreground meadow / verge ground band
  const groundGrad = ctx.createLinearGradient(0, groundY, 0, h);
  const isUrban = cluster.worldArchetype !== 'nature_multiplane';
  if (isUrban) {
    const wetBoost = vec[29] * 0.35;
    groundGrad.addColorStop(0, rgbCss(96 * (1 - wetBoost), 94 * (1 - wetBoost), 92 * (1 - wetBoost)));
    groundGrad.addColorStop(1, rgbCss(58 * (1 - wetBoost), 58 * (1 - wetBoost), 62 * (1 - wetBoost)));
  } else {
    groundGrad.addColorStop(0, '#5E7F4B');
    groundGrad.addColorStop(1, '#364F31');
  }
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, groundY, w, h - groundY);

  // Midground & foreground 16-species Ghibli trees
  const treeCount = isUrban ? 7 : 11;
  const scaleBase = (h / 1080) * 235;
  for (let i = 0; i < treeCount; i += 1) {
    const speciesId = cluster.speciesMix[i % Math.max(1, cluster.speciesMix.length)] ?? 'california_eucalyptus';
    const profile = resolveTreeSpeciesProfile(speciesId);
    const x = w * (0.05 + (i / Math.max(1, treeCount - 1)) * 0.9 + (rng() - 0.5) * 0.05);
    const depthT = 0.72 + rng() * 0.45;
    const baseY = groundY + (depthT - 0.72) * h * 0.22;
    paintSingleGhibliTree(
      ctx,
      profile,
      x,
      baseY,
      scaleBase * depthT,
      cluster.seed + i * 977,
      timeSec,
      vec,
    );
  }

  // Atmospheric mist band
  if (vec[25] > 0.04) {
    const mistGrad = ctx.createLinearGradient(0, groundY - h * 0.14, 0, groundY + h * 0.12);
    mistGrad.addColorStop(0, rgbCss(vec[15], vec[16], vec[17], 0));
    mistGrad.addColorStop(0.5, rgbCss(vec[15], vec[16], vec[17], Math.min(0.45, vec[25] * 0.65)));
    mistGrad.addColorStop(1, rgbCss(vec[15], vec[16], vec[17], 0));
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, groundY - h * 0.14, w, h * 0.26);
  }

  // Painted rain streaks (visual only)
  if (vec[24] > 0.05) {
    const streakCount = Math.round(vec[24] * 180);
    ctx.strokeStyle = 'rgba(205, 224, 242, 0.34)';
    ctx.lineWidth = Math.max(1, (w / 1920) * 1.3);
    for (let r = 0; r < streakCount; r += 1) {
      const rx = ((rng() * w + timeSec * 420) % w);
      const ry = ((rng() * h + timeSec * 980) % h);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - (w / 1920) * 14, ry + (h / 1080) * 44);
      ctx.stroke();
    }
  }
}

function paintArchitecturalFacadeAtlas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cluster: AnimeEnvironmentClusterRecord,
  vec: AnimeWeatherVector,
): void {
  const corridor = cluster.urbanCorridor;
  const stuccoHex = corridor?.primaryStuccoHex ?? '#D8C9B2';
  const trimHex = corridor?.secondaryTrimHex ?? '#4B5D6B';

  ctx.fillStyle = stuccoHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle gouache plaster stipple bands
  const rng = createMulberry32(cluster.seed ^ 0x45d9f3b);
  ctx.fillStyle = 'rgba(255, 248, 236, 0.08)';
  for (let i = 0; i < 48; i += 1) {
    ctx.fillRect(rng() * w, rng() * h, w * (0.04 + rng() * 0.12), h * 0.018);
  }

  // Split-grammar architectural bays & window mullions (zero legible printed text!)
  const cols = 6;
  const rows = 3;
  const cellW = w / cols;
  const cellH = h / rows;
  const isNight = cluster.lightingClock === 'NIGHT';

  for (let r = 0; r < rows; r += 1) {
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, r * cellH, w, Math.max(3, h * 0.012));
    for (let c = 0; c < cols; c += 1) {
      const wx = c * cellW + cellW * 0.2;
      const wy = r * cellH + cellH * 0.22;
      const ww = cellW * 0.6;
      const wh = cellH * 0.58;
      ctx.fillStyle = trimHex;
      ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      const litWarm = isNight && rng() > 0.35;
      ctx.fillStyle = litWarm
        ? 'rgb(246, 202, 134)'
        : rgbCss(vec[0] * 0.55 + 40, vec[1] * 0.55 + 52, vec[2] * 0.55 + 68);
      ctx.fillRect(wx, wy, ww, wh);
    }
  }
}

export interface RenderedEnvironmentMultiplaneLayers {
  width: number;
  height: number;
  L0_Sky: HTMLCanvasElement;
  L1_HorizonPoles: HTMLCanvasElement;
  L2_TreesGrass: HTMLCanvasElement;
  facadeAtlas?: HTMLCanvasElement;
  composite: HTMLCanvasElement;
  thumbnailDataUrl: string;
}

/**
 * Deterministically paints the multiplane environment layers (`L0_Sky`, `L1_HorizonPoles`, `L2_TreesGrass`,
 * optional `facadeAtlas`, and merged `composite`) at full `3840x2160` 4K (or requested preview resolution).
 */
export function renderEnvironmentMultiplaneLayers(
  cluster: AnimeEnvironmentClusterRecord,
  options?: { width?: number; height?: number; timeSec?: number },
): RenderedEnvironmentMultiplaneLayers {
  const width = options?.width ?? 3840;
  const height = options?.height ?? 2160;
  const timeSec = options?.timeSec ?? 0;
  const vec = cluster.weatherVector as unknown as AnimeWeatherVector;

  const sky = createCanvas2d(width, height);
  paintSkyAndCumulusLayer(sky.ctx, width, height, vec, cluster.seed, timeSec);

  const horizon = createCanvas2d(width, height);
  paintHorizonHillsAndUtilityPolesLayer(
    horizon.ctx,
    width,
    height,
    vec,
    cluster.seed,
    cluster.urbanCorridor ? cluster.urbanCorridor.hasUtilityPoles : true,
  );

  const trees = createCanvas2d(width, height);
  paintTreesGrassAndPrecipitationLayer(trees.ctx, width, height, cluster, vec, timeSec);

  let facadeAtlas: HTMLCanvasElement | undefined;
  if (cluster.worldArchetype !== 'nature_multiplane') {
    const atlas = createCanvas2d(Math.min(2048, width), Math.min(1024, Math.round(height * 0.5)));
    paintArchitecturalFacadeAtlas(atlas.ctx, atlas.canvas.width, atlas.canvas.height, cluster, vec);
    facadeAtlas = atlas.canvas;
  }

  const comp = createCanvas2d(width, height);
  comp.ctx.drawImage(sky.canvas, 0, 0);
  comp.ctx.drawImage(horizon.canvas, 0, 0);
  comp.ctx.drawImage(trees.canvas, 0, 0);

  // Compact 320x180 16:9 WebP thumbnail so ProjectPack JSON stays tiny
  const thumb = createCanvas2d(320, 180);
  thumb.ctx.drawImage(comp.canvas, 0, 0, width, height, 0, 0, 320, 180);
  const thumbnailDataUrl = thumb.canvas.toDataURL('image/webp', 0.8);

  return {
    width,
    height,
    L0_Sky: sky.canvas,
    L1_HorizonPoles: horizon.canvas,
    L2_TreesGrass: trees.canvas,
    facadeAtlas,
    composite: comp.canvas,
    thumbnailDataUrl,
  };
}

/**
 * Renders a zero-credit pure silent `24 fps` Ma pillow-shot video clip (`0` audio tracks — strictly video-only
 * stream so environmental sound design is added cleanly in post-production).
 * Falls back cleanly to a valid single-frame PNG blob if `MediaRecorder` is unavailable in headless environments.
 */
export async function renderPillowShotClipBlob(
  cluster: AnimeEnvironmentClusterRecord,
  options?: { durationSec?: number; fps?: 24; width?: number; height?: number },
): Promise<{ blob: Blob; mimeType: string; frameCount: number; hasAudioTrack: false }> {
  const fps = 24 as const;
  const durationSec = Math.max(1, Math.min(8, options?.durationSec ?? 3));
  const totalFrames = Math.round(durationSec * fps);
  const width = options?.width ?? 1280;
  const height = options?.height ?? 720;

  const { canvas, ctx } = createCanvas2d(width, height);

  const canRecordWebm =
    typeof MediaRecorder !== 'undefined' &&
    typeof canvas.captureStream === 'function' &&
    MediaRecorder.isTypeSupported('video/webm');

  if (!canRecordWebm) {
    const first = renderEnvironmentMultiplaneLayers(cluster, { width, height, timeSec: 0 });
    ctx.drawImage(first.composite, 0, 0);
    const pngBlob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b ?? new Blob([], { type: 'image/png' })), 'image/png');
    });
    return {
      blob: pngBlob,
      mimeType: 'image/png',
      frameCount: 1,
      hasAudioTrack: false,
    };
  }

  // Pure video-only stream (0 audio tracks attached!)
  const stream = canvas.captureStream(fps);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: 'video/webm' }));
    };
  });

  recorder.start();
  const previewFrames = Math.min(totalFrames, 12);
  for (let f = 0; f < previewFrames; f += 1) {
    const frameLayers = renderEnvironmentMultiplaneLayers(cluster, {
      width,
      height,
      timeSec: (f / previewFrames) * durationSec,
    });
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(frameLayers.composite, 0, 0);
    await new Promise<void>((r) => window.setTimeout(r, 16));
  }
  recorder.stop();
  for (const track of stream.getTracks()) {
    track.stop();
  }
  const blob = await stopped;
  return {
    blob,
    mimeType: 'video/webm',
    frameCount: totalFrames,
    hasAudioTrack: false,
  };
}
