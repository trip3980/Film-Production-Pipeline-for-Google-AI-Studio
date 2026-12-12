// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  ANIME_WEATHER_PRESETS,
  ANIME_WEATHER_VECTOR_LENGTH,
  classifyShotEnvironmentRole,
  createMulberry32,
  createSplitmix32,
  mixAnimeWeather,
  planProjectEnvironmentClusters,
} from './weatherAndClusterEngine';
import {
  GHIBLI_16_TREE_SPECIES,
  evaluateLayeredWind,
  resolveTreeSpeciesProfile,
} from './proceduralGhibliPainter';
import {
  buildDefaultGoldStandardProjectPack,
  buildProjectPackFromScreenplayAndPdfs,
} from '../projectOnboarder';

describe('Studio Ghibli Multiplane Weather Vector, ~30 Location-Clock Clustering & 16 Botanical Species', () => {
  it('defines exact 31-number weather vectors across all 10 presets and blends azimuth angles along the shortest circular arc', () => {
    expect(ANIME_WEATHER_VECTOR_LENGTH).toBe(31);
    const presetIds = Object.keys(ANIME_WEATHER_PRESETS);
    expect(presetIds).toHaveLength(10);

    for (const spec of Object.values(ANIME_WEATHER_PRESETS)) {
      expect(spec.vector).toHaveLength(31);
      expect(spec.vector.every((n) => Number.isFinite(n))).toBe(true);
    }

    // Shortest-arc circular interpolation across 350° -> 10° midpoint must land near 0°/360° (never 180°!)
    const baseVec = [...ANIME_WEATHER_PRESETS.july_santa_amelia_morning.vector];
    const vecA = [
      ...baseVec,
    ] as unknown as typeof ANIME_WEATHER_PRESETS.july_santa_amelia_morning.vector;
    const vecB = [
      ...baseVec,
    ] as unknown as typeof ANIME_WEATHER_PRESETS.july_santa_amelia_morning.vector;
    (vecA as unknown as number[])[22] = 350;
    (vecB as unknown as number[])[22] = 10;

    const mixed = mixAnimeWeather(vecA, vecB, 0.5);
    expect(mixed).toHaveLength(31);
    const midAz = ((mixed[22] % 360) + 360) % 360;
    expect(midAz < 5 || midAz > 355).toBe(true);
  });

  it('generates identical deterministic sequences from SplitMix32 and Mulberry32 PRNGs (zero Math.random)', () => {
    const smA = createSplitmix32(19810704);
    const smB = createSplitmix32(19810704);
    const mbA = createMulberry32(19810704);
    const mbB = createMulberry32(19810704);

    for (let i = 0; i < 25; i += 1) {
      const valSm = smA();
      expect(valSm).toBe(smB());
      expect(valSm).toBeGreaterThanOrEqual(0);
      expect(valSm).toBeLessThan(1);

      const valMb = mbA();
      expect(valMb).toBe(mbB());
      expect(valMb).toBeGreaterThanOrEqual(0);
      expect(valMb).toBeLessThan(1);
    }
  });

  it('deduplicates the 135-scene Gold-Standard Bible into compact Location-Clock clusters and works on arbitrary custom .fountain projects with zero audio/music/SFX words', () => {
    const goldPack = buildDefaultGoldStandardProjectPack();
    const clusters = planProjectEnvironmentClusters(goldPack);

    expect(clusters.length).toBeGreaterThanOrEqual(15);
    expect(clusters.length).toBeLessThanOrEqual(65);

    const coveredScenes = new Set<number>();
    for (const cl of clusters) {
      for (const sc of cl.sceneNumbers) {
        coveredScenes.add(sc);
      }
      expect(cl.compositeRelPath.startsWith('01_PLATES/')).toBe(true);
      expect(cl.worldContinuityPromptBlock).not.toMatch(
        /\b(?:music|score|soundtrack|sfx|sound effects|foley|room tone|ambient audio)\b/i,
      );
    }
    expect(coveredScenes.size).toBe(135);

    // Custom screenplay project
    const customPack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Harbor Sketches',
      screenplayText: `INT. LIGHTHOUSE KEEPER ROOM - NIGHT\n\nANNA looks out the rain-streaked glass.\n\nEXT. COASTAL CLIFF PATH - DAWN\n\nANNA walks past wind-bent cypress trees.\n`,
    });
    const customClusters = planProjectEnvironmentClusters(customPack);
    expect(customClusters.length).toBe(2);
  });

  it('classifies shot environment roles accurately and exposes 16 Ghibli tree species + zero-base-displacement layered wind', () => {
    expect(Object.keys(GHIBLI_16_TREE_SPECIES)).toHaveLength(16);
    expect(resolveTreeSpeciesProfile('jacaranda_mimosifolia').speciesId).toBe(
      'jacaranda',
    );
    expect(resolveTreeSpeciesProfile('unknown_custom_tree').speciesId).toBe(
      'california_eucalyptus',
    );

    const trunkBase = evaluateLayeredWind({
      timeSec: 1.5,
      seed: 42,
      heightNorm: 0,
      windSpeedMps: 6,
      windGustiness: 0.5,
    });
    expect(trunkBase.dxPxAt1080p).toBe(0);
    expect(trunkBase.dyPxAt1080p).toBe(0);

    const crownTip = evaluateLayeredWind({
      timeSec: 1.5,
      seed: 42,
      heightNorm: 1,
      windSpeedMps: 6,
      windGustiness: 0.5,
    });
    expect(Math.abs(crownTip.dxPxAt1080p)).toBeGreaterThan(0);

    const pillowRole = classifyShotEnvironmentRole({
      slugline: 'EXT. SANTA AMELIA MAPLE STREET - MORNING',
      actionDescription: 'Quiet empty street hold on utility wires and palm fronds in morning light.',
      characterCount: 0,
      hasSpokenDialogue: false,
    });
    expect(pillowRole).toBe('BUCKET_1_MA_PILLOW');
  });
});
