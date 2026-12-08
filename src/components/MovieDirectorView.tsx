// SPDX-License-Identifier: Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Film,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import {
  type EditorialLens,
  MASTER_LOCATION_BIBLE,
  SCREENPLAY_135_SCENES,
  type ScenePacingMode,
  type ScriptBeatSpec,
} from '../lib/movieBibleData';
import {
  COMPOSITION_LABELS,
  CompositionType,
  type CoverageReelClipSpec,
  type CoverageReelSpec,
  CutOverrideSpec,
  DIRECTING_LITERATURE_FRAMEWORK,
  EDIT_TRIGGER_LABELS,
  GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE,
  JUNO_EDITORIAL_REFERENCE,
  LEGACY_COMPILED_MOVIE_CUTS,
  LEGACY_COMPILER_AUDIT,
  type PlanMode,
  SAMPLE_FOUNTAIN_SCENE_030,
  SHOT_SCALE_LABELS,
  ShotDecisionRecord,
  buildCanonicalSceneEdl,
  buildEdlFfmpegMasteringPreview,
  buildMovieCoverageAndRuntimeReport,
  buildSceneCoverageReelsAndEdl,
  buildSceneManifestObject,
  compileLegacyTemplateSceneShotList,
  compileSceneCoveragePlan,
  formatTimecodeMMSS,
  getAll135ScenePlans,
  getCharacterSheetsForScene,
  getScenesForLocation,
  parseFountainSceneToScriptBeats,
  resolveCutReferenceFiles,
  resolveDefaultPlanMode,
} from '../lib/cinematographyCompiler';
import {
  CelCadence,
  CutAnimationSpec,
  DEFAULT_ANIMATION_RULES,
  PropTrajectoryMode,
  ShotScale,
  SpeechMode,
  auditSceneContinuity,
  validateAndCompileCutPrompt,
} from '../lib/pipelineRules';
import {
  planSequentialBatchQueue,
  type BatchQueuePlan,
} from '../lib/batchRenderOrchestrator';
import {
  buildCmx3600EdlText,
  buildPremiereMarkersCsv,
  framesToSmpte24,
  getCodecContainerExtension,
  sceneStartFrameAt24fps,
  type PremiereCodecProfile,
} from '../lib/premierePackageExporter';

interface MovieDirectorViewProps {
  onOpenCutInValidator: (cut: CutAnimationSpec) => void;
  selectedSceneNum?: number;
  onSelectSceneNum?: React.Dispatch<React.SetStateAction<number>>;
  planModeByScene?: Record<number, PlanMode>;
  onChangePlanModeByScene?: React.Dispatch<React.SetStateAction<Record<number, PlanMode>>>;
  customBeatsByScene?: Record<number, ScriptBeatSpec[]>;
  onChangeCustomBeatsByScene?: React.Dispatch<
    React.SetStateAction<Record<number, ScriptBeatSpec[]>>
  >;
  fountainNoticeByScene?: Record<number, string>;
  onChangeFountainNoticeByScene?: React.Dispatch<React.SetStateAction<Record<number, string>>>;
}

type DirectorSubTab = 'timeline' | 'audit' | 'juno' | 'runtime';

const ACT_OPTIONS = ['All', 'Act I', 'Act II-A', 'Act II-B', 'Act III'] as const;
type ActFilter = (typeof ACT_OPTIONS)[number];

const PACING_MODE_BADGES: Record<ScenePacingMode, { label: string; className: string }> = {
  STANDARD_DIALOGUE: {
    label: 'STANDARD_DIALOGUE · 2.5s–6.5s cuts',
    className: 'bg-slate-100 text-slate-800 border-slate-200',
  },
  CRISIS_MONTAGE: {
    label: 'CRISIS_MONTAGE · 1.5s–3.5s rapid fragments',
    className: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  CONTEMPLATIVE_HOLD: {
    label: 'CONTEMPLATIVE_HOLD · 8.0s–14.5s Ma holds',
    className: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  SPREE_MONTAGE: {
    label: 'SPREE_MONTAGE · 1.5s–3.5s rapid Juno beats',
    className: 'bg-sky-50 text-sky-900 border-sky-200',
  },
};

const EDITORIAL_LENS_BADGES: Record<EditorialLens, { label: string; className: string }> = {
  JUNO: {
    label: 'Lens: Juno (Dialogue & Reaction)',
    className: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  GRAVE_OF_THE_FIREFLIES: {
    label: 'Lens: Grave of the Fireflies (Memory Object / Crisis / Ma)',
    className: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  },
};

const MILESTONE_SCENES: { sceneNumber: number; label: string }[] = [
  { sceneNumber: 1, label: 'Scene 001 Pilot (17 Cuts)' },
  { sceneNumber: 3, label: 'Scene 003 Active Autopilot (Reuses S001)' },
  { sceneNumber: 14, label: 'Scene 014 Flight 245 Crisis' },
  { sceneNumber: 15, label: 'Scene 015 Distant Flame' },
  { sceneNumber: 18, label: 'Scene 018 Untouched Milk' },
  { sceneNumber: 30, label: 'Scene 030 Callen Office' },
  { sceneNumber: 38, label: 'Scene 038 Showroom "Mr. Flores"' },
  { sceneNumber: 60, label: 'Scene 060 Life Studio' },
  { sceneNumber: 120, label: "Scene 120 Captain's Chair" },
  { sceneNumber: 135, label: 'Scene 135 NYC Finale' },
];

const TRAJECTORY_LABELS: Record<PropTrajectoryMode, string> = {
  [PropTrajectoryMode.STATIC_IN_PLACE]: 'Static / Anchored',
  [PropTrajectoryMode.RETAINED_IN_HAND]: 'Retained in Hand (Anti-Snap-Back)',
  [PropTrajectoryMode.EXIT_FRAME_CLEAN]: 'Clean Frame Exit (100% Off-Screen)',
  [PropTrajectoryMode.ENTER_FROM_OFFSCREEN]: 'Ballistic Off-Screen Entry (9.8 m/s²)',
  [PropTrajectoryMode.HAND_PUPPETED_ARC]: 'Hand-Puppeted Arc + Doorway Exit',
};

function formatSceneTimestamp(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = (sec - mins * 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

export function MovieDirectorView({
  onOpenCutInValidator,
  selectedSceneNum: controlledSceneNum,
  onSelectSceneNum,
  planModeByScene: controlledPlanModeByScene,
  onChangePlanModeByScene,
  customBeatsByScene: controlledCustomBeatsByScene,
  onChangeCustomBeatsByScene,
  fountainNoticeByScene: controlledFountainNoticeByScene,
  onChangeFountainNoticeByScene,
}: MovieDirectorViewProps) {
  const [subTab, setSubTab] = useState<DirectorSubTab>('timeline');
  const [localSelectedSceneNum, setLocalSelectedSceneNum] = useState<number>(30);
  const selectedSceneNum = controlledSceneNum ?? localSelectedSceneNum;
  const setSelectedSceneNum = onSelectSceneNum ?? setLocalSelectedSceneNum;
  const [actFilter, setActFilter] = useState<ActFilter>('All');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [overridesByScene, setOverridesByScene] = useState<
    Record<number, Record<string, CutOverrideSpec>>
  >({});
  const [expandedPromptCutIds, setExpandedPromptCutIds] = useState<Record<string, boolean>>({});
  const [focusedCutId, setFocusedCutId] = useState<string | null>(null);
  const [copiedCli, setCopiedCli] = useState<boolean>(false);
  const copyCliTimerRef = useRef<number | null>(null);
  const [copiedEdlCli, setCopiedEdlCli] = useState<boolean>(false);
  const copyEdlCliTimerRef = useRef<number | null>(null);
  const [localPlanModeByScene, setLocalPlanModeByScene] = useState<Record<number, PlanMode>>({});
  const planModeByScene = controlledPlanModeByScene ?? localPlanModeByScene;
  const setPlanModeByScene = onChangePlanModeByScene ?? setLocalPlanModeByScene;
  const [localCustomBeatsByScene, setLocalCustomBeatsByScene] = useState<
    Record<number, ScriptBeatSpec[]>
  >({});
  const customBeatsByScene = controlledCustomBeatsByScene ?? localCustomBeatsByScene;
  const setCustomBeatsByScene = onChangeCustomBeatsByScene ?? setLocalCustomBeatsByScene;
  const [localFountainNoticeByScene, setLocalFountainNoticeByScene] = useState<
    Record<number, string>
  >({});
  const fountainNoticeByScene =
    controlledFountainNoticeByScene ?? localFountainNoticeByScene;
  const setFountainNoticeByScene =
    onChangeFountainNoticeByScene ?? setLocalFountainNoticeByScene;
  const [fountainOpen, setFountainOpen] = useState<boolean>(false);
  const [fountainDraft, setFountainDraft] = useState<string>(SAMPLE_FOUNTAIN_SCENE_030);
  const [fountainStatus, setFountainStatus] = useState<string | null>(null);
  const [fountainError, setFountainError] = useState<string | null>(null);
  const [showEdlFiltergraph, setShowEdlFiltergraph] = useState<boolean>(false);
  const [apiKeyConfigured, setApiKeyConfigured] = useState<boolean | null>(null);
  const [autopilotCodec, setAutopilotCodec] = useState<PremiereCodecProfile>('prores_lt');
  const [onlyRollFilter, setOnlyRollFilter] = useState<string>('');
  const [copiedAutopilotCmd, setCopiedAutopilotCmd] = useState<boolean>(false);
  const copyAutopilotCliTimerRef = useRef<number | null>(null);
  const [autopilotServerState, setAutopilotServerState] = useState<{
    verifiedClipIds: string[];
    missingOrInvalidClipIds: string[];
    premiereReady: boolean;
  } | null>(null);
  const [premiereExportStatus, setPremiereExportStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [renderBusyByCut, setRenderBusyByCut] = useState<Record<string, 'keyframe' | 'video' | null>>({});
  const [renderStateByCut, setRenderStateByCut] = useState<
    Record<
      string,
      {
        keyframeMediaUrl?: string | null;
        keyframeNote?: string | null;
        clipMediaUrl?: string | null;
        clipDownloadUrl?: string | null;
        clipNote?: string | null;
        error?: string | null;
      }
    >
  >({});

  useEffect(() => {
    let cancelled = false;
    fetch('/api/render/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.apiKeyConfigured === 'boolean') {
          setApiKeyConfigured(data.apiKeyConfigured);
        }
      })
      .catch(() => {
        if (!cancelled) setApiKeyConfigured(false);
      });
    return () => {
      cancelled = true;
      if (copyCliTimerRef.current !== null) {
        window.clearTimeout(copyCliTimerRef.current);
      }
      if (copyEdlCliTimerRef.current !== null) {
        window.clearTimeout(copyEdlCliTimerRef.current);
      }
      if (copyAutopilotCliTimerRef.current !== null) {
        window.clearTimeout(copyAutopilotCliTimerRef.current);
      }
    };
  }, []);

  const allScenePlans = useMemo(
    () => getAll135ScenePlans(overridesByScene),
    [overridesByScene],
  );

  const planBySceneNum = useMemo(() => {
    const map = new Map<number, (typeof allScenePlans)[number]>();
    for (const p of allScenePlans) {
      map.set(p.sceneNumber, p);
    }
    return map;
  }, [allScenePlans]);

  const movieReport = useMemo(
    () => buildMovieCoverageAndRuntimeReport(overridesByScene),
    [overridesByScene],
  );

  const locationOptions = useMemo(
    () => Object.values(MASTER_LOCATION_BIBLE).sort((a, b) => a.name.localeCompare(b.name)),
    [],
  );

  const filteredScenes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SCREENPLAY_135_SCENES.filter((scene) => {
      if (actFilter !== 'All' && scene.act !== actFilter) return false;
      if (locationFilter !== 'all' && scene.locationKey !== locationFilter) return false;
      if (!q) return true;
      const locName = MASTER_LOCATION_BIBLE[scene.locationKey]?.name.toLowerCase() ?? '';
      return (
        String(scene.sceneNumber) === q ||
        `s${String(scene.sceneNumber).padStart(3, '0')}`.includes(q) ||
        scene.title.toLowerCase().includes(q) ||
        scene.slugline.toLowerCase().includes(q) ||
        locName.includes(q) ||
        (scene.dialogueLine?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [actFilter, locationFilter, searchQuery]);

  const activeScene = useMemo(
    () =>
      SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === selectedSceneNum) ??
      SCREENPLAY_135_SCENES[0],
    [selectedSceneNum],
  );

  const activeSceneOverrides = overridesByScene[activeScene.sceneNumber] ?? {};
  const activeCustomBeats = customBeatsByScene[activeScene.sceneNumber];
  const defaultScenePlanMode = useMemo(
    () => resolveDefaultPlanMode(activeScene, activeCustomBeats),
    [activeScene, activeCustomBeats],
  );
  const effectivePlanMode: PlanMode =
    planModeByScene[activeScene.sceneNumber] ?? defaultScenePlanMode;

  const activePlan = useMemo(
    () =>
      compileSceneCoveragePlan(
        activeScene.sceneNumber,
        activeSceneOverrides,
        DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
        {
          planMode: effectivePlanMode,
          customScriptBeats: activeCustomBeats,
        },
      ),
    [activeScene.sceneNumber, activeSceneOverrides, effectivePlanMode, activeCustomBeats],
  );

  const activeCoverageReels = useMemo(
    () =>
      activePlan.coverageReelsPlan ??
      buildSceneCoverageReelsAndEdl(activeScene, { customScriptBeats: activeCustomBeats }),
    [activePlan.coverageReelsPlan, activeScene, activeCustomBeats],
  );

  const activeSceneEdl = useMemo(
    () =>
      buildCanonicalSceneEdl(activeScene.sceneNumber, {
        planMode: effectivePlanMode,
        allowCutIns: DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
        customScriptBeats: activeCustomBeats,
      }),
    [activeScene.sceneNumber, effectivePlanMode, activeCustomBeats],
  );

  const edlMasteringPreview = useMemo(() => {
    const pad3 = String(activeScene.sceneNumber).padStart(3, '0');
    const voTracksBySpeaker: Record<string, string> = {};
    for (const ev of activeSceneEdl.events) {
      if (ev.speechMode === SpeechMode.OFFSCREEN_VOICEOVER && ev.speakerId) {
        voTracksBySpeaker[ev.speakerId] = `production_drive/SC_${pad3}/05_AUDIO_STEMS/SC${pad3}_${ev.speakerId}_VO.wav`;
      }
    }
    return buildEdlFfmpegMasteringPreview({
      edl: activeSceneEdl,
      outputPath: `SC${pad3}_edl_master_4k24.mp4`,
      preset: 'veryfast',
      crf: 18,
      celCadence: CelCadence.TWOS_12IN24,
      motionTightenFactor: 1.08,
      voTracksBySpeaker,
    });
  }, [activeSceneEdl, activeScene.sceneNumber]);

  const activeCuts = useMemo(
    () =>
      effectivePlanMode === 'COVERAGE_REELS'
        ? activeCoverageReels.allReelClips.map((c) => c.cutSpec)
        : activePlan.shots.map((s) => s.cutSpec),
    [effectivePlanMode, activeCoverageReels, activePlan],
  );

  const activeLocation = MASTER_LOCATION_BIBLE[activeScene.locationKey];
  const sharedLocationScenes = useMemo(
    () => getScenesForLocation(activeScene.locationKey),
    [activeScene.locationKey],
  );
  const characterSheets = useMemo(
    () => getCharacterSheetsForScene(activeScene),
    [activeScene],
  );
  const continuityAudit = useMemo(
    () => auditSceneContinuity(activePlan.shots.map((s) => s.cutSpec)),
    [activePlan.shots],
  );

  const activeAutopilotPlan: BatchQueuePlan = useMemo(
    () =>
      planSequentialBatchQueue({
        sceneNumber: activeScene.sceneNumber,
        maxVideoConcurrency: 1,
        onlyRolls: onlyRollFilter ? [onlyRollFilter] : undefined,
        allowCutIns: DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
        planMode: effectivePlanMode,
      }),
    [activeScene.sceneNumber, onlyRollFilter, effectivePlanMode],
  );

  const refreshAutopilotServerState = async (sceneNum: number, mode: PlanMode) => {
    try {
      const resp = await fetch(`/api/autopilot/state?scene=${sceneNum}&planMode=${mode}`);
      const data = resp.ok ? await resp.json() : null;
      if (data?.ok) {
        setAutopilotServerState({
          verifiedClipIds: Array.isArray(data.verifiedClipIds) ? data.verifiedClipIds : [],
          missingOrInvalidClipIds: Array.isArray(data.missingOrInvalidClipIds)
            ? data.missingOrInvalidClipIds
            : [],
          premiereReady: Boolean(data.premiereReady),
        });
      }
    } catch {
      setAutopilotServerState(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setOnlyRollFilter('');
    setPremiereExportStatus(null);
    fetch(`/api/autopilot/state?scene=${activeScene.sceneNumber}&planMode=${effectivePlanMode}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok) {
          setAutopilotServerState({
            verifiedClipIds: Array.isArray(data.verifiedClipIds) ? data.verifiedClipIds : [],
            missingOrInvalidClipIds: Array.isArray(data.missingOrInvalidClipIds)
              ? data.missingOrInvalidClipIds
              : [],
            premiereReady: Boolean(data.premiereReady),
          });
        }
      })
      .catch(() => {
        if (!cancelled) setAutopilotServerState(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeScene.sceneNumber, effectivePlanMode]);

  const validationsByCutId = useMemo(() => {
    const map: Record<string, ReturnType<typeof validateAndCompileCutPrompt>> = {};
    for (const shot of activePlan.shots) {
      const cut = shot.cutSpec;
      map[cut.cutId] = validateAndCompileCutPrompt({
        cutId: cut.cutId,
        actionPrompt: cut.actionPrompt,
        spokenLine: cut.spokenLine,
        speechMode: cut.speechMode,
        imageRefs: [cut.singleKeyframeRef],
        voiceProfileId: cut.voiceProfileId,
        framingLens: cut.framingLens,
        shotScale: cut.shotScale,
        composition: shot.composition,
        characterLookRefs: cut.characterLookRefs,
        isInterior: cut.isInterior,
        propTrajectory: cut.propTrajectory,
        frame0PlateRule: cut.frame0PlateRule,
        depthStaging: cut.depthStaging,
        timedBeats: cut.timedBeats,
        microActingNote: cut.microActingNote,
        recommendedCelCadence: cut.recommendedCelCadence,
        cutawayTier: cut.cutawayTier,
        saySeeTrigger: cut.saySeeTrigger,
        bridgePurpose: cut.bridgePurpose,
        referenceHighlightRef: cut.referenceHighlightRef,
        rules: DEFAULT_ANIMATION_RULES,
      });
    }
    for (const clip of activeCoverageReels.allReelClips) {
      const cut = clip.cutSpec;
      map[cut.cutId] = validateAndCompileCutPrompt({
        cutId: cut.cutId,
        actionPrompt: cut.actionPrompt,
        spokenLine: cut.spokenLine,
        speechMode: cut.speechMode,
        imageRefs: clip.imageReferences,
        voiceProfileId: cut.voiceProfileId,
        framingLens: cut.framingLens,
        shotScale: cut.shotScale,
        characterLookRefs: cut.characterLookRefs,
        isInterior: cut.isInterior,
        propTrajectory: cut.propTrajectory,
        frame0PlateRule: cut.frame0PlateRule,
        depthStaging: cut.depthStaging,
        timedBeats: cut.timedBeats,
        microActingNote: cut.microActingNote,
        recommendedCelCadence: cut.recommendedCelCadence,
        cutawayTier: cut.cutawayTier,
        saySeeTrigger: cut.saySeeTrigger,
        bridgePurpose: cut.bridgePurpose,
        referenceHighlightRef: cut.referenceHighlightRef,
        rules: DEFAULT_ANIMATION_RULES,
      });
    }
    return map;
  }, [activePlan, activeCoverageReels]);

  const edlClipUsageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ev of activeCoverageReels.edl.events) {
      counts[ev.clipId] = (counts[ev.clipId] ?? 0) + 1;
    }
    return counts;
  }, [activeCoverageReels.edl.events]);

  async function handleGenerateStage1Keyframe(cut: CutAnimationSpec, compiledPrompt: string) {
    const cutKey = `${activeScene.sceneNumber}:${cut.cutId}`;
    const scFolder = `SC_${String(activeScene.sceneNumber).padStart(3, '0')}`;
    const refs = resolveCutReferenceFiles(cut, activeScene.sceneNumber, { codec: autopilotCodec });
    const referenceFilePaths = [
      refs.roomFilePath,
      ...refs.characterFilePaths,
      ...refs.propFilePaths,
    ];
    setRenderBusyByCut((prev) => ({ ...prev, [cutKey]: 'keyframe' }));
    setRenderStateByCut((prev) => ({
      ...prev,
      [cutKey]: { ...prev[cutKey], error: null },
    }));
    try {
      const resp = await fetch('/api/render/keyframe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneNumber: activeScene.sceneNumber,
          sceneDir: scFolder,
          cutId: cut.cutId,
          prompt: `${cut.frame0PlateRule} ${compiledPrompt}`,
          referenceFilePaths,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        throw new Error(data?.error || `Stage 1 keyframe HTTP ${resp.status}`);
      }
      const cropNote = data.cropStats?.cropped
        ? `Auto-cropped <28-luma bars (${data.cropStats.topRowsRemoved}px top / ${data.cropStats.bottomRowsRemoved}px bottom -> ${data.cropStats.croppedWidth}x${data.cropStats.croppedHeight})`
        : `Full-bleed 16:9 verified (${data.cropStats?.croppedWidth ?? 0}x${data.cropStats?.croppedHeight ?? 0}, 0 letterbox bars)`;
      setRenderStateByCut((prev) => ({
        ...prev,
        [cutKey]: {
          ...prev[cutKey],
          keyframeMediaUrl: data.mediaUrl,
          keyframeNote: `${data.keyframePath} · ${cropNote}`,
          error: null,
        },
      }));
    } catch (err) {
      setRenderStateByCut((prev) => ({
        ...prev,
        [cutKey]: {
          ...prev[cutKey],
          error: err instanceof Error ? err.message : 'Stage 1 keyframe generation failed.',
        },
      }));
    } finally {
      setRenderBusyByCut((prev) => ({ ...prev, [cutKey]: null }));
    }
  }

  async function handleGenerateStage2Video(cut: CutAnimationSpec, compiledPrompt: string) {
    const cutKey = `${activeScene.sceneNumber}:${cut.cutId}`;
    const scFolder = `SC_${String(activeScene.sceneNumber).padStart(3, '0')}`;
    const refs = resolveCutReferenceFiles(cut, activeScene.sceneNumber, { codec: autopilotCodec });
    setRenderBusyByCut((prev) => ({ ...prev, [cutKey]: 'video' }));
    setRenderStateByCut((prev) => ({
      ...prev,
      [cutKey]: { ...prev[cutKey], error: null },
    }));
    try {
      const resp = await fetch('/api/render/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneNumber: activeScene.sceneNumber,
          sceneDir: scFolder,
          cutId: cut.cutId,
          compiledPrompt,
          imageReferences: [refs.keyframeFilePath],
          codec: autopilotCodec,
          planMode: effectivePlanMode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        throw new Error(data?.error || `Stage 2 Veo HTTP ${resp.status}`);
      }
      setRenderStateByCut((prev) => ({
        ...prev,
        [cutKey]: {
          ...prev[cutKey],
          clipMediaUrl: data.mediaUrl,
          clipDownloadUrl: data.downloadUrl,
          clipNote: `${data.clipPath} · 1 image_reference enforced (${Math.round((data.byteLength ?? 0) / 1024)} KB · temp purged)`,
          error: null,
        },
      }));
      await refreshAutopilotServerState(activeScene.sceneNumber, effectivePlanMode);
    } catch (err) {
      setRenderStateByCut((prev) => ({
        ...prev,
        [cutKey]: {
          ...prev[cutKey],
          error: err instanceof Error ? err.message : 'Stage 2 Veo clip generation failed.',
        },
      }));
    } finally {
      setRenderBusyByCut((prev) => ({ ...prev, [cutKey]: null }));
    }
  }

  const scene30LegacyCuts = useMemo(() => compileLegacyTemplateSceneShotList(30), []);
  const scene30RevisedPlan = useMemo(
    () => planBySceneNum.get(30) ?? compileSceneCoveragePlan(30),
    [planBySceneNum],
  );

  const activeOverrideCount = Object.keys(activeSceneOverrides).length;
  const allValidCount = activeCuts.filter((c) => validationsByCutId[c.cutId]?.valid).length;
  const scenePad3 = String(activeScene.sceneNumber).padStart(3, '0');
  const pythonCliCommand =
    effectivePlanMode === 'COVERAGE_REELS'
      ? `python3 -B public/flores_animation_pipeline.py --scene ${activeScene.sceneNumber} --plan-mode COVERAGE_REELS --export-edl SC${scenePad3}_edl.json`
      : `python3 -B public/flores_animation_pipeline.py --scene ${activeScene.sceneNumber} --plan-mode INTERCUT_TIMELINE --export-manifest SC${scenePad3}_manifest.json`;
  const pythonEdlMasterCliCommand = `python3 -B public/flores_animation_pipeline.py --edl SC${scenePad3}_edl.json --output SC${scenePad3}_master_4k24.mp4`;

  const jumpToScene = (sceneNumber: number) => {
    setSelectedSceneNum(sceneNumber);
    setFocusedCutId(null);
    setSubTab('timeline');
  };

  const setActiveScenePlanMode = (mode: PlanMode) => {
    setPlanModeByScene((prev) => ({ ...prev, [activeScene.sceneNumber]: mode }));
  };

  const handleImportFountain = () => {
    setFountainError(null);
    setFountainStatus(null);
    const trimmed = fountainDraft.trim();
    if (!trimmed) {
      setFountainError('Paste or upload non-empty .fountain screenplay scene text before importing.');
      return;
    }
    const parsed = parseFountainSceneToScriptBeats(trimmed, {
      sceneNumber: activeScene.sceneNumber,
      preferredCharacterKeys: activeScene.characterKeys,
    });
    if (parsed.scriptBeats.length === 0) {
      setFountainError('No dialogue or action beats could be parsed from the .fountain input.');
      return;
    }
    setCustomBeatsByScene((prev) => ({
      ...prev,
      [activeScene.sceneNumber]: parsed.scriptBeats,
    }));
    const nextMode: PlanMode =
      parsed.distinctSpeakerIds.length >= 2 ? 'COVERAGE_REELS' : 'INTERCUT_TIMELINE';
    setPlanModeByScene((prev) => ({
      ...prev,
      [activeScene.sceneNumber]: nextMode,
    }));
    const summaryMsg = `Fountain Imported for Scene ${scenePad3}: ${parsed.scriptBeats.length} scriptBeats (${parsed.distinctSpeakerIds.length} speaker(s): ${
      parsed.distinctSpeakerIds.join(', ') || 'silent action'
    }) · Active Plan Mode: ${nextMode}.`;
    setFountainStatus(summaryMsg);
    setFountainNoticeByScene((prev) => ({
      ...prev,
      [activeScene.sceneNumber]: summaryMsg,
    }));
  };

  const handleFountainFileUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const content = await file.text();
      setFountainDraft(content);
      setFountainError(null);
      setFountainStatus(`Loaded "${file.name}" (${content.length.toLocaleString()} chars). Click "Import .fountain Beats" to apply.`);
    } catch {
      setFountainError(`Could not read "${file.name}".`);
    }
  };

  const handleResetCustomBeats = () => {
    setCustomBeatsByScene((prev) => {
      const next = { ...prev };
      delete next[activeScene.sceneNumber];
      return next;
    });
    setPlanModeByScene((prev) => {
      const next = { ...prev };
      delete next[activeScene.sceneNumber];
      return next;
    });
    setFountainNoticeByScene((prev) => {
      const next = { ...prev };
      delete next[activeScene.sceneNumber];
      return next;
    });
    setFountainStatus('Reverted to canonical movie_bible_135.json scriptBeats.');
    setFountainError(null);
  };

  const handleDownloadEdlJson = () => {
    const blob = new Blob([JSON.stringify(activeSceneEdl, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `SC${scenePad3}_edl.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyEdlMasterCli = async () => {
    try {
      await navigator.clipboard.writeText(pythonEdlMasterCliCommand);
      setCopiedEdlCli(true);
      if (copyEdlCliTimerRef.current !== null) {
        window.clearTimeout(copyEdlCliTimerRef.current);
      }
      copyEdlCliTimerRef.current = window.setTimeout(() => {
        setCopiedEdlCli(false);
        copyEdlCliTimerRef.current = null;
      }, 1800);
    } catch {
      setCopiedEdlCli(false);
    }
  };

  const updateShotOverride = (cutId: string, patch: Partial<CutOverrideSpec>) => {
    setOverridesByScene((prev) => {
      const sceneMap = { ...(prev[activeScene.sceneNumber] ?? {}) };
      const existing = sceneMap[cutId] ?? {};
      sceneMap[cutId] = { ...existing, ...patch };
      return { ...prev, [activeScene.sceneNumber]: sceneMap };
    });
  };

  const resetActiveSceneOverrides = () => {
    setOverridesByScene((prev) => {
      const copy = { ...prev };
      delete copy[activeScene.sceneNumber];
      return copy;
    });
  };

  const togglePromptExpand = (cutId: string) => {
    setExpandedPromptCutIds((prev) => ({ ...prev, [cutId]: !prev[cutId] }));
  };

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(pythonCliCommand);
      setCopiedCli(true);
      if (copyCliTimerRef.current !== null) {
        window.clearTimeout(copyCliTimerRef.current);
      }
      copyCliTimerRef.current = window.setTimeout(() => {
        setCopiedCli(false);
        copyCliTimerRef.current = null;
      }, 1800);
    } catch {
      setCopiedCli(false);
    }
  };

  const handleDownloadManifest = () => {
    const manifest = buildSceneManifestObject(
      activeScene.sceneNumber,
      activeCuts,
      DEFAULT_ANIMATION_RULES,
      activePlan,
    );
    const blob = new Blob([JSON.stringify(manifest, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `SC${scenePad3}_shot_decisions.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const autopilotCliCommand = onlyRollFilter
    ? `python3 -B public/flores_animation_pipeline.py --render-scene ${activeScene.sceneNumber} --plan-mode ${effectivePlanMode} --codec ${autopilotCodec} --only-roll ${onlyRollFilter} --resume`
    : `npm run scene:prep -- --scene ${activeScene.sceneNumber} --plan-mode ${effectivePlanMode} && npm run scene:render -- ${activeScene.sceneNumber} --plan-mode ${effectivePlanMode} --codec ${autopilotCodec}`;

  const handleCopyAutopilotCli = async () => {
    try {
      await navigator.clipboard.writeText(autopilotCliCommand);
      setCopiedAutopilotCmd(true);
      if (copyAutopilotCliTimerRef.current !== null) {
        window.clearTimeout(copyAutopilotCliTimerRef.current);
      }
      copyAutopilotCliTimerRef.current = window.setTimeout(() => {
        setCopiedAutopilotCmd(false);
        copyAutopilotCliTimerRef.current = null;
      }, 1800);
    } catch {
      setCopiedAutopilotCmd(false);
    }
  };

  const triggerTextDownload = (filename: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadCmxEdl = () => {
    triggerTextDownload(
      `SC${scenePad3}_CMX3600.edl`,
      buildCmx3600EdlText(activeSceneEdl, autopilotCodec),
      'text/plain',
    );
  };

  const handleDownloadMarkersCsv = () => {
    triggerTextDownload(
      `SC${scenePad3}_Premiere_Markers.csv`,
      buildPremiereMarkersCsv(activeSceneEdl),
      'text/csv',
    );
  };

  const handlePrepAutopilotScene = async () => {
    setPremiereExportStatus(null);
    try {
      const resp = await fetch('/api/autopilot/prep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneNumber: activeScene.sceneNumber,
          planMode: effectivePlanMode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        setPremiereExportStatus({
          ok: false,
          message: data?.error ?? 'Scene preflight ledger initialization failed.',
        });
        return;
      }
      await refreshAutopilotServerState(activeScene.sceneNumber, effectivePlanMode);
      setPremiereExportStatus({
        ok: true,
        message: `Initialized ${data.routes?.sceneCheckpointFile} & 00_PROJECT_STATE ledgers for Scene ${scenePad3} (${data.planMode}).`,
      });
    } catch {
      setPremiereExportStatus({
        ok: false,
        message: 'Could not reach local Autopilot prep endpoint.',
      });
    }
  };

  const handleAdvanceNextScene = async () => {
    setPremiereExportStatus(null);
    try {
      const resp = await fetch('/api/autopilot/next-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneNumber: activeScene.sceneNumber,
          planMode: effectivePlanMode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        setPremiereExportStatus({
          ok: false,
          message: data?.error ?? 'Failed to advance active scene pointer.',
        });
        return;
      }
      setSelectedSceneNum(data.nextSceneNumber);
      setFocusedCutId(null);
      setPremiereExportStatus({
        ok: true,
        message: `Advanced 00_PROJECT_STATE currentSceneNumber -> Scene ${String(data.nextSceneNumber).padStart(3, '0')}.`,
      });
    } catch {
      setPremiereExportStatus({
        ok: false,
        message: 'Could not reach local Autopilot next-scene endpoint.',
      });
    }
  };

  const handleExportPremiereServerPackage = async () => {
    setPremiereExportStatus(null);
    try {
      const resp = await fetch('/api/autopilot/premiere-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneNumber: activeScene.sceneNumber,
          codec: autopilotCodec,
          planMode: effectivePlanMode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        setPremiereExportStatus({
          ok: false,
          message:
            data?.error ??
            'Premiere XMEML export requires every EDL clip to pass the 4K/15s/24fps ffprobe gate first.',
        });
        return;
      }
      if (typeof data.xmlContent === 'string' && typeof data.xmlFilename === 'string') {
        triggerTextDownload(data.xmlFilename, data.xmlContent, 'application/xml');
      }
      await refreshAutopilotServerState(activeScene.sceneNumber, effectivePlanMode);
      setPremiereExportStatus({
        ok: true,
        message: `Exported ${data.xmlFilename} (Start TC ${data.sceneStartTimecode}) + CMX3600 + OTIO + Markers to ${data.premiereDir} (${data.verifiedClipCount} verified 4K/15s/24fps clips).`,
      });
    } catch {
      setPremiereExportStatus({
        ok: false,
        message: 'Could not reach local Premiere export server endpoint.',
      });
    }
  };

  const handleExportFeatureAssemblyServerPackage = async () => {
    setPremiereExportStatus(null);
    try {
      const resp = await fetch('/api/autopilot/feature-assembly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneNumbers: [activeScene.sceneNumber],
          codec: autopilotCodec,
          planMode: effectivePlanMode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        setPremiereExportStatus({
          ok: false,
          message:
            data?.error ??
            'Feature assembly XML export requires verified 4K/15s/24fps ffprobe clips.',
        });
        return;
      }
      if (typeof data.xmlContent === 'string' && typeof data.xmlFilename === 'string') {
        triggerTextDownload(data.xmlFilename, data.xmlContent, 'application/xml');
      }
      setPremiereExportStatus({
        ok: true,
        message: `Exported ${data.xmlFilename} (${data.includedSceneNumbers?.length ?? 1} scene(s) starting at ${data.startTimecode}) to ${data.featureAssemblyDir}.`,
      });
    } catch {
      setPremiereExportStatus({
        ok: false,
        message: 'Could not reach local Feature Assembly export endpoint.',
      });
    }
  };

  const varianceMinutes = Number((movieReport.varianceFromTargetSec / 60).toFixed(1));
  const varianceSign = varianceMinutes > 0 ? '+' : '';

  return (
    <div className="space-y-6">
      {/* Top Summary Header & Milestone Quick-Jump */}
      <section className="border border-slate-200 bg-white p-6 rounded-xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <p className="text-xs font-medium text-slate-500">
              December 4, 2026 Screenplay · Robert M Sawin III · 135 Scenes (pp. 1–150) · 150 WPM (0.4s/word) Timing
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Full-Movie Shot Decision & Editorial Coverage Workbench
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every shot across all 135 scenes documents what the audience needs to see, separates{' '}
              <strong className="font-semibold text-slate-800">Shot Size</strong> from{' '}
              <strong className="font-semibold text-slate-800">Composition</strong>, names the exact screenplay cue, and pairs{' '}
              <em className="italic">Juno</em> dialogue/reaction cutting with{' '}
              <em className="italic">Grave of the Fireflies</em> memory-object bridges, crisis fragmentation, and contemplative <em className="italic">Ma</em> holds.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-0 sm:divide-x sm:divide-slate-200 pt-2 lg:pt-0 shrink-0">
            <div className="sm:pr-5">
              <div className="text-xs text-slate-500">Legacy Template</div>
              <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums">
                {LEGACY_COMPILED_MOVIE_CUTS} cuts
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">17 + 120×4 + 14×5</div>
            </div>
            <div className="sm:px-5">
              <div className="text-xs text-slate-500">Revised Coverage</div>
              <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums">
                {movieReport.revisedFinishedShots} shots
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                {movieReport.revisedCameraSetups} setups · {movieReport.revisedGeneratedClips} clips
              </div>
            </div>
            <div className="sm:px-5">
              <div className="text-xs text-slate-500">Projected Runtime</div>
              <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums">
                {movieReport.projectedRuntimeFormatted}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                Target 2:30:00 ({varianceSign}
                {varianceMinutes}m)
              </div>
            </div>
            <div className="sm:pl-5">
              <div className="text-xs text-slate-500">Uncertain Scenes</div>
              <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums">
                {movieReport.uncertainDurationScenes.length} scenes
              </div>
              <div className="text-[11px] text-slate-500">Action / montage holds</div>
            </div>
          </div>
        </div>

        {/* Sub-tab navigation + Milestone Scene Quick-Jumps */}
        <div className="flex flex-col items-start gap-3 pt-4 border-t border-slate-200">
          <div
            role="tablist"
            aria-label="Director workbench views"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'timeline'}
              onClick={() => setSubTab('timeline')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'timeline'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Shot Decisions & Timeline
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'audit'}
              onClick={() => setSubTab('audit')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'audit'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Compiler Audit (S001 & S030)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'juno'}
              onClick={() => setSubTab('juno')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'juno'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Juno &amp; Fireflies Editorial Lenses
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'runtime'}
              onClick={() => setSubTab('runtime')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'runtime'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              150-Min Runtime & Coverage Ledger
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-medium text-slate-500 mr-1 whitespace-nowrap shrink-0">
              Benchmark Milestones:
            </span>
            {MILESTONE_SCENES.map((m) => {
              const isCurrent = subTab === 'timeline' && activeScene.sceneNumber === m.sceneNumber;
              return (
                <button
                  key={m.sceneNumber}
                  type="button"
                  onClick={() => jumpToScene(m.sceneNumber)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    isCurrent
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* TAB 1: SHOT DECISIONS & TIMELINE */}
      {subTab === 'timeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 4-Col 135-Scene Navigator */}
          <aside className="lg:col-span-4 border border-slate-200 bg-white rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3 bg-slate-50/60">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Screenplay Scenes (001–135)
                </h3>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  Showing {filteredScenes.length} of 135
                </span>
              </div>

              <div>
                <label htmlFor="director-scene-search" className="sr-only">
                  Search scenes by number, character, location, or dialogue
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="director-scene-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search scene #, title, slugline, dialogue..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
                {ACT_OPTIONS.map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setActFilter(act)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      actFilter === act
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {act}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="director-location-filter" className="sr-only">
                  Filter by Master Location
                </label>
                <select
                  id="director-location-filter"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                >
                  <option value="all">All Master Locations ({locationOptions.length} sets)</option>
                  {locationOptions.map((loc) => (
                    <option key={loc.key} value={loc.key}>
                      {loc.name} ({loc.region})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="max-h-[780px] overflow-y-auto divide-y divide-slate-100">
              {filteredScenes.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-700">
                    No scenes match the current filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActFilter('All');
                      setLocationFilter('all');
                      setSearchQuery('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Reset Scene Filters
                  </button>
                </div>
              ) : (
                filteredScenes.map((scene) => {
                  const p = planBySceneNum.get(scene.sceneNumber);
                  const isSelected = scene.sceneNumber === activeScene.sceneNumber;
                  return (
                    <button
                      key={scene.sceneNumber}
                      type="button"
                      onClick={() => {
                        setSelectedSceneNum(scene.sceneNumber);
                        setFocusedCutId(null);
                      }}
                      className={`w-full text-left px-4 py-3 transition-colors ${
                        isSelected
                          ? 'bg-slate-900 text-white'
                          : 'bg-white text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                        <span className={isSelected ? 'text-slate-300' : 'text-slate-500'}>
                          S{String(scene.sceneNumber).padStart(3, '0')} · {scene.act} · {scene.pages}
                        </span>
                        <span className={isSelected ? 'text-amber-300' : 'text-slate-600'}>
                          {p ? `${p.finishedShotsCount} shots · ${formatTimecodeMMSS(p.sceneDurationSec)}` : ''}
                        </span>
                      </div>
                      <div className="text-xs font-semibold mt-0.5 truncate">{scene.title}</div>
                      <div
                        className={`text-[11px] truncate mt-0.5 ${
                          isSelected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {scene.slugline}
                      </div>
                      {p && (
                        <div
                          className={`text-[11px] mt-1 font-mono tabular-nums ${
                            isSelected ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {p.cameraSetupsCount} setups · Legacy: {p.legacyCutCount} cuts · Movie{' '}
                          {formatTimecodeMMSS(p.movieStartSec)}
                          {p.durationUncertain ? ' · Uncertain hold' : ''}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right 8-Col Active Scene Shot Decision Inspector */}
          <div className="lg:col-span-8 space-y-5">
            {/* Four-Book Directing Literature Basis */}
            <section
              aria-label="Four-Decision Directing Literature Basis"
              className="border border-slate-200 bg-white rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  Four-Decision Shot Model · Directing &amp; Storyboarding Literature Basis
                </h3>
                <span className="text-xs text-slate-500">
                  Evaluates dramatic beat, silent reactor vs. speaker, frame sufficiency, and editorial cut/hold
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 pt-3 border-t border-slate-100">
                {DIRECTING_LITERATURE_FRAMEWORK.map((ref) => (
                  <div key={ref.id} className="space-y-1 text-xs">
                    <div className="font-semibold text-slate-900">{ref.decisionStage}</div>
                    <div className="text-slate-600">
                      {ref.author} · <em className="italic">{ref.bookTitle}</em>
                    </div>
                    <p className="text-slate-500 leading-relaxed">{ref.plannerRule}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Active Scene Header & Coverage Accounting */}
            <section className="border border-slate-200 bg-white rounded-xl p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    Scene {String(activeScene.sceneNumber).padStart(3, '0')} · {activeScene.act} ·
                    PDF {activeScene.pages} · {activeScene.era} · Movie Window{' '}
                    {formatTimecodeMMSS(activePlan.movieStartSec)}–
                    {formatTimecodeMMSS(activePlan.movieEndSec)}
                  </div>
                  <h3 className="text-xl font-semibold text-slate-900">
                    {activeScene.title}
                  </h3>
                  <p className="text-xs font-mono text-slate-600">{activeScene.slugline}</p>
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded border text-[11px] font-mono font-medium ${
                        PACING_MODE_BADGES[activePlan.scenePacingMode].className
                      }`}
                    >
                      Pacing: {PACING_MODE_BADGES[activePlan.scenePacingMode].label}
                    </span>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded border text-[11px] font-medium ${
                        EDITORIAL_LENS_BADGES[activePlan.editorialLens].className
                      }`}
                    >
                      {EDITORIAL_LENS_BADGES[activePlan.editorialLens].label}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {activeOverrideCount > 0 && (
                    <button
                      type="button"
                      onClick={resetActiveSceneOverrides}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Overrides ({activeOverrideCount})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyCli}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {copiedCli ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedCli ? 'Copied Python CLI' : 'Copy Python CLI'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadManifest}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Scene Decisions JSON
                  </button>
                </div>
              </div>

              {/* v1.4.0 Plan Mode Switcher, Persistent .fountain Banner & .fountain Screenplay Scene Importer */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-slate-900">
                        Plan Mode:
                      </span>
                      <div
                        role="group"
                        aria-label="Scene coverage plan mode"
                        className="inline-flex flex-wrap items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 max-w-full"
                      >
                        <button
                          type="button"
                          aria-pressed={effectivePlanMode === 'COVERAGE_REELS'}
                          onClick={() => setActiveScenePlanMode('COVERAGE_REELS')}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            effectivePlanMode === 'COVERAGE_REELS'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          COVERAGE_REELS (Character Reels + EDL)
                        </button>
                        <button
                          type="button"
                          aria-pressed={effectivePlanMode === 'INTERCUT_TIMELINE'}
                          onClick={() => setActiveScenePlanMode('INTERCUT_TIMELINE')}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            effectivePlanMode === 'INTERCUT_TIMELINE'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          INTERCUT_TIMELINE (Shot-by-Shot)
                        </button>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">
                        Default: {defaultScenePlanMode} ·{' '}
                        {activeCoverageReels.scriptBeatsUsed.length} scriptBeats (
                        {activeCoverageReels.distinctSpeakerIds.length} speaker(s))
                        {activeCustomBeats ? ' · Custom .fountain active' : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {activeCustomBeats && (
                      <button
                        type="button"
                        onClick={handleResetCustomBeats}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset Imported Beats
                      </button>
                    )}
                    <button
                      type="button"
                      aria-expanded={fountainOpen}
                      onClick={() => setFountainOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {fountainOpen ? 'Hide .fountain Scene Importer' : 'Import .fountain Scene Beats'}
                    </button>
                  </div>
                </div>

                {(fountainNoticeByScene[activeScene.sceneNumber] || activeCustomBeats) && (
                  <div
                    role="status"
                    data-testid="fountain-imported-banner"
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900"
                  >
                    <div className="flex items-center gap-2 font-medium">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        {fountainNoticeByScene[activeScene.sceneNumber] ??
                          `Fountain Imported for Scene ${scenePad3}: ${activeCustomBeats?.length ?? 0} custom scriptBeats active.`}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-800">
                      {activeCoverageReels.edl.events.length} EDL slices compiled
                    </span>
                  </div>
                )}

                {fountainOpen && (
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900">
                          .fountain Screenplay Scene Importer (Scene {scenePad3})
                        </div>
                        <p className="text-slate-600">
                          Preserves every multi-speaker spoken exchange, parenthetical, and V.O./O.S. cue into{' '}
                          <code className="font-mono">scriptBeats</code> and compiles locked Character Coverage Reels + 1/24s{' '}
                          <code className="font-mono">edl.json</code>.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setFountainDraft(SAMPLE_FOUNTAIN_SCENE_030);
                            setFountainError(null);
                            setFountainStatus('Loaded sample Scene 030 .fountain excerpt.');
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          Load Sample Scene 030 .fountain
                        </button>
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload .fountain</span>
                          <input
                            type="file"
                            accept=".fountain,.txt,.spmd"
                            aria-label="Upload Fountain screenplay file"
                            onChange={(e) => handleFountainFileUpload(e.target.files?.[0])}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="fountain-scene-textarea" className="block font-medium text-slate-700 mb-1">
                        Fountain Scene Script Text
                      </label>
                      <textarea
                        id="fountain-scene-textarea"
                        rows={7}
                        value={fountainDraft}
                        onChange={(e) => setFountainDraft(e.target.value)}
                        placeholder="INT. CALLEN'S LAW OFFICE - DAY&#10;&#10;CALLEN&#10;Your father carried a double indemnity rider..."
                        className="w-full p-2.5 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleImportFountain}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                      >
                        Import .fountain Beats into Scene {scenePad3}
                      </button>
                      {fountainError && (
                        <span role="alert" className="text-rose-700 font-medium">
                          {fountainError}
                        </span>
                      )}
                      {fountainStatus && !fountainError && (
                        <span className="text-emerald-700 font-medium">{fountainStatus}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 4-Part Distinction: Camera Setups vs Generated Clips vs Finished Shots vs Edit Points */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-0 sm:divide-x sm:divide-slate-200 pt-4 border-t border-slate-100">
                <div className="sm:pr-5">
                  <div className="text-xs text-slate-500">1. Camera Setups</div>
                  <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                    {activePlan.cameraSetupsCount}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Distinct locked tripod angles
                  </div>
                </div>
                <div className="sm:px-5">
                  <div className="text-xs text-slate-500">2. Generated Clips</div>
                  <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                    {activePlan.generatedClipsCount}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    15.0s raw AI plates required
                  </div>
                </div>
                <div className="sm:px-5">
                  <div className="text-xs text-slate-500">3. Finished Shots</div>
                  <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                    {activePlan.finishedShotsCount}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    Was {activePlan.legacyCutCount} in legacy template
                  </div>
                </div>
                <div className="sm:pl-5">
                  <div className="text-xs text-slate-500">4. Edit Points & Timing</div>
                  <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                    {activePlan.editPointsCount} cuts · {formatTimecodeMMSS(activePlan.sceneDurationSec)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {activePlan.spokenWordsTotal}w ({activePlan.speechTimeSec}s) +{' '}
                    {activePlan.pauseAndActionTimeSec}s hold
                  </div>
                </div>
              </div>

              {activePlan.durationUncertain && activePlan.uncertaintyNote && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-semibold">Uncertain Duration Flag:</strong>{' '}
                    {activePlan.uncertaintyNote}
                  </div>
                </div>
              )}

              {/* Chronological Framing Sequence Timeline (Spots Repeated Patterns & Setup Reuses) */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-900">
                    Chronological Framing Sequence (Timeline Order — Click Any Shot to Focus)
                  </h4>
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {allValidCount}/{activeCuts.length} locked-2D prompts valid ·{' '}
                    {continuityAudit.scaleStepWarnings.length === 0
                      ? '0 same-room scale warnings'
                      : `${continuityAudit.scaleStepWarnings.length} scale warning(s)`}
                  </span>
                </div>

                <div className="flex items-stretch gap-2 overflow-x-auto pb-1.5">
                  {activePlan.shots.map((shot) => {
                    const isFocused = focusedCutId === shot.cutId;
                    return (
                      <button
                        key={shot.cutId}
                        type="button"
                        onClick={() => {
                          setFocusedCutId(shot.cutId);
                          const el = document.getElementById(`shot-card-${shot.cutId}`);
                          el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }}
                        className={`text-left px-3 py-2 rounded-lg border transition-colors shrink-0 min-w-[168px] ${
                          isFocused
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                          <span className="font-semibold">
                            #{String(shot.shotIndex).padStart(2, '0')} · {shot.cutId}
                          </span>
                          <span className={isFocused ? 'text-amber-300' : 'text-slate-500'}>
                            {formatSceneTimestamp(shot.sceneStartSec)} ({shot.durationSec}s)
                          </span>
                        </div>
                        <div className="text-xs font-medium mt-1 truncate">
                          {SHOT_SCALE_LABELS[shot.shotSize]}
                        </div>
                        <div
                          className={`text-[11px] truncate ${
                            isFocused ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          {COMPOSITION_LABELS[shot.composition]}
                        </div>
                        <div
                          className={`text-[10px] font-mono mt-1 truncate ${
                            isFocused ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {shot.cameraSetupId}
                          {shot.voContinuityGroup ? ' · Continuous VO' : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Master Location & Character Reference Anchors */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-slate-900">
                    Master Set: {activeLocation?.name ?? activeScene.locationKey}
                  </div>
                  <div className="text-slate-600">
                    Canonical Ref:{' '}
                    <span className="font-mono text-slate-800">
                      {activeLocation?.canonicalRoomRef}
                    </span>{' '}
                    · Reused across {sharedLocationScenes.length} scene(s):{' '}
                    <span className="font-mono tabular-nums">
                      {sharedLocationScenes.map((s) => `S${String(s.sceneNumber).padStart(3, '0')}`).join(', ')}
                    </span>
                  </div>
                  <div className="text-slate-500">{activeScene.scriptHazardNote}</div>
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-slate-900">
                    Locked Character & Voice Turnarounds ({characterSheets.length})
                  </div>
                  {characterSheets.length === 0 ? (
                    <div className="text-slate-500">
                      Environmental / architectural plate (zero human figures in frame).
                    </div>
                  ) : (
                    <div className="space-y-1 text-slate-600">
                      {characterSheets.map((ch) => (
                        <div key={ch.key}>
                          <span className="font-medium text-slate-800">{ch.characterName}</span> ·{' '}
                          <span className="font-mono text-[11px]">{ch.lookRefId}</span> · Voice:{' '}
                          <span className="font-mono text-[11px]">{ch.voiceProfileId}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {continuityAudit.scaleStepWarnings.length > 0 && (
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-1">
                  <div className="font-semibold">Same-Room Continuity Scale Notice:</div>
                  {continuityAudit.scaleStepWarnings.map((w) => (
                    <div key={w} className="font-mono text-[11px]">
                      {w}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Antigravity + Cloud/Drive + Adobe Premiere Pro Autopilot */}
            <section
              data-testid="antigravity-autopilot-panel"
              aria-label="Antigravity and Premiere Autopilot"
              className="border border-slate-200 bg-white rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-mono text-slate-600 font-semibold">
                    Antigravity &amp; Premiere Autopilot · Strict 4K 3840×2160 · 15.0s (360f) · 24fps CFR · 48kHz · Max Concurrency 1
                  </div>
                  <h4 className="text-base font-semibold text-slate-900">
                    Scene {scenePad3} Sequential Batch &amp; Asset Reuse Delta
                  </h4>
                  <p className="text-xs text-slate-600">
                    Room &amp; character look sheets resolve against approved prior scenes ({activeAutopilotPlan.assetResolution.reusedLockedCount} reused locked ·{' '}
                    {activeAutopilotPlan.assetResolution.deltaToGenerateCount} delta to generate) before queueing 5-step atomic Veo passes.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                    <span className="font-medium">Roll Filter:</span>
                    <select
                      aria-label="Selective only-roll re-roll filter"
                      value={onlyRollFilter}
                      onChange={(e) => setOnlyRollFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                    >
                      <option value="">Full Linear Queue ({activeAutopilotPlan.assetResolution.linearQueueCutIds.length})</option>
                      {activeAutopilotPlan.assetResolution.linearQueueCutIds.map((cid) => (
                        <option key={cid} value={cid}>
                          --only-roll {cid}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyAutopilotCli}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    {copiedAutopilotCmd ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedAutopilotCmd ? 'Copied Autopilot CLI' : 'Copy Autopilot CLI'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100 text-xs">
                <div className="space-y-1 min-w-0">
                  <div className="font-semibold text-slate-900">Zero-Local-Bloat Drive Stream</div>
                  <div className="text-slate-600 font-mono text-[11px] break-all">
                    Policy: Render -&gt; ffprobe + SHA-256 -&gt; Upload -&gt; Purge Temp (Stream files, never Mirror)
                  </div>
                  <div className="text-slate-600 font-mono text-[11px] break-all">
                    Rolls: {activeAutopilotPlan.routes.rawRollsDir} · Pin: {activeAutopilotPlan.routes.scFolder} -&gt; Available offline
                  </div>
                  <div className="text-slate-500 font-mono text-[11px] truncate">
                    Assets: {activeAutopilotPlan.assetResolution.room.refId} ({activeAutopilotPlan.assetResolution.room.status}) · Cast {activeAutopilotPlan.assetResolution.characters.length}
                  </div>
                </div>

                <div className="space-y-1 min-w-0">
                  <div className="font-semibold text-slate-900">Premiere Pro Productions &amp; Paths</div>
                  <div className="text-slate-600 font-mono text-[11px] break-all">
                    Production: {activeAutopilotPlan.routes.premiereProductionName} ({activeAutopilotPlan.routes.sceneProjectName} -&gt; {activeAutopilotPlan.routes.featureProjectName})
                  </div>
                  <div className="text-slate-600 font-mono text-[11px] break-all">
                    XML: {activeAutopilotPlan.routes.scPremiereDir}/SC{scenePad3}_Premiere_Timeline_24fps.xml
                  </div>
                  <div className="text-slate-500 font-mono text-[11px] break-all">
                    Links: ../03_RAW_15S_4K_ROLLS/ · ../05_AUDIO_STEMS/ · Start TC {framesToSmpte24(sceneStartFrameAt24fps(activeScene.sceneNumber))}
                  </div>
                </div>

                <div className="space-y-1 min-w-0">
                  <div className="font-semibold text-slate-900">Locked 6-Track Map &amp; Gate</div>
                  <div className="text-slate-600 font-mono text-[11px]">
                    {autopilotServerState
                      ? `${autopilotServerState.verifiedClipIds.length}/${autopilotServerState.verifiedClipIds.length + autopilotServerState.missingOrInvalidClipIds.length} EDL clips COMPLETED_LOCKED`
                      : 'Inspection pending (local Node server required)'}
                  </div>
                  <div className="text-slate-600 font-mono text-[11px]">
                    Tracks: V1 Primary · V2 Cutaways · A1 Dialogue · A2 VO · A3 Room/Foley · A4 Music
                  </div>
                  <div className="text-slate-500 font-mono text-[11px] break-words">
                    Queue ({activeAutopilotPlan.queuedRolls.length}): {activeAutopilotPlan.queuedRolls.map((r) => r.rollId).join(' -> ')}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-1.5 text-slate-700">
                    <span className="font-medium">Premiere Codec:</span>
                    <select
                      aria-label="Premiere target codec"
                      value={autopilotCodec}
                      onChange={(e) => setAutopilotCodec(e.target.value as PremiereCodecProfile)}
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                    >
                      <option value="prores_lt">Apple ProRes 422 LT (4K 24fps .mov)</option>
                      <option value="prores">Apple ProRes 422 HQ (4K 24fps .mov)</option>
                      <option value="h264">H.264 4K (3840×2160 24fps .mp4)</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={handlePrepAutopilotScene}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                  >
                    Prep SC{scenePad3} Ledgers
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPremiereServerPackage}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export SC{scenePad3} Premiere XML
                  </button>
                  <button
                    type="button"
                    onClick={handleExportFeatureAssemblyServerPackage}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 whitespace-nowrap"
                  >
                    <Film className="w-3.5 h-3.5" />
                    Export Feature Assembly XML
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCmxEdl}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    Download CMX3600 .edl
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadMarkersCsv}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    Download Markers .csv
                  </button>
                  <button
                    type="button"
                    onClick={handleAdvanceNextScene}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    Advance Next Scene
                  </button>
                </div>

                {premiereExportStatus && (
                  <div
                    role="status"
                    className={`w-full px-3 py-2 rounded-lg border text-xs font-medium ${
                      premiereExportStatus.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    {premiereExportStatus.message}
                  </div>
                )}
              </div>
            </section>

            {/* COVERAGE_REELS MODE: Wide Master + Character Coverage Reels + 1/24s Straight-Cut EDL */}
            {effectivePlanMode === 'COVERAGE_REELS' ? (
              <section className="space-y-5" aria-label="Coverage by Character Reels and Straight-Cut EDL">
                {/* Coverage Reels Overview & EDL Export Actions */}
                <div className="border border-slate-200 bg-white rounded-xl p-5 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-xs font-mono text-indigo-700 font-semibold">
                        <Film className="w-3.5 h-3.5" />
                        COVERAGE_REELS · Locked Per-Speaker 15.0s Plates + 1/24s Straight-Cut EDL
                      </div>
                      <h4 className="text-base font-semibold text-slate-900">
                        1 Wide Master Reel + {activeCoverageReels.characterReels.length} Character Coverage Reel(s) ({activeCoverageReels.allReelClips.length} × 15.0s Veo Plates · 1 Keyframe Ref Each)
                      </h4>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Eliminates per-line camera &amp; wardrobe drift by generating one locked-camera 15s-chunked coverage reel per speaking character (plus silent 15s listening/reaction plates) and slicing exact <code className="font-mono">1/24s</code> segments back into screenplay order via <code className="font-mono">edl.json</code>.
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <button
                        type="button"
                        onClick={handleCopyEdlMasterCli}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                      >
                        {copiedEdlCli ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedEdlCli ? 'Copied --edl CLI' : 'Copy --edl Master CLI'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadEdlJson}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export SC{scenePad3}_edl.json
                      </button>
                    </div>
                  </div>

                  {/* Render Wide Master + Character Coverage Reels */}
                  <div className="space-y-4 pt-2 border-t border-slate-100">
                    {[activeCoverageReels.wideMasterReel, ...activeCoverageReels.characterReels].map(
                      (reel: CoverageReelSpec) => (
                        <div
                          key={reel.reelId}
                          className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div>
                              <div className="text-xs font-mono font-semibold text-slate-900">
                                {reel.reelId} · {reel.displayLabel}
                              </div>
                              <div className="text-[11px] font-mono text-slate-600">
                                Setup {reel.cameraSetupId} · {SHOT_SCALE_LABELS[reel.shotScale]} ({reel.framingLens}) · Composition: {reel.composition} ·{' '}
                                {reel.reelType === 'WIDE_MASTER'
                                  ? '1 × 15.0s Room Anchor Plate'
                                  : `${reel.speakingClipCount} Dialogue Plate(s) + ${reel.reactionClipCount} Silent Reaction Plate(s)`}
                              </div>
                            </div>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-center">
                              len(image_references) == 1
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            {reel.clips.map((clip: CoverageReelClipSpec) => {
                              const val = validationsByCutId[clip.cutSpec.cutId];
                              const isExp = Boolean(expandedPromptCutIds[clip.cutSpec.cutId]);
                              const resolvedClipRefs = resolveCutReferenceFiles(
                                clip.cutSpec,
                                activeScene.sceneNumber,
                                { codec: autopilotCodec },
                              );
                              const codecExt = getCodecContainerExtension(autopilotCodec);
                              const cutKey = `${activeScene.sceneNumber}:${clip.cutSpec.cutId}`;
                              const busyStage = renderBusyByCut[cutKey] ?? null;
                              const renderInfo = renderStateByCut[cutKey];
                              const compiledPromptText =
                                val?.compiledPrompt ?? clip.cutSpec.actionPrompt;
                              return (
                                <div
                                  key={clip.clipId}
                                  className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2 text-xs"
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                    <div className="font-mono text-slate-800">
                                      <span className="font-semibold text-slate-900">
                                        Clip #{clip.clipIndex} ({clip.clipId})
                                      </span>{' '}
                                      · {clip.durationSec.toFixed(1)}s · Role:{' '}
                                      <span className="font-semibold">{clip.clipRole}</span> · Speech:{' '}
                                      <span className="font-semibold">{clip.speechMode}</span>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        {val?.valid ? 'Prompt Valid' : 'Check Rules'}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => onOpenCutInValidator(clip.cutSpec)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap"
                                      >
                                        Open in Validator
                                        <ArrowUpRight className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>

                                  <div className="text-[11px] font-mono text-slate-500">
                                    Target 4K Roll ({autopilotCodec}): {resolvedClipRefs.renderedClipFilePath} · Frame-0 Ref: {resolvedClipRefs.keyframeFilePath}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={busyStage !== null}
                                      onClick={() =>
                                        handleGenerateStage1Keyframe(clip.cutSpec, compiledPromptText)
                                      }
                                      className="px-2.5 py-1 rounded bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 font-medium text-[11px]"
                                    >
                                      {busyStage === 'keyframe'
                                        ? 'Generating Frame-0...'
                                        : `Stage 1: Frame-0 (${clip.clipId}.png)`}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyStage !== null}
                                      onClick={() =>
                                        handleGenerateStage2Video(clip.cutSpec, compiledPromptText)
                                      }
                                      className="px-2.5 py-1 rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 font-medium text-[11px]"
                                    >
                                      {busyStage === 'video'
                                        ? 'Rendering 4K Roll...'
                                        : `Stage 2: Render 4K/15s (${codecExt})`}
                                    </button>
                                    {renderInfo?.clipDownloadUrl && (
                                      <a
                                        href={renderInfo.clipDownloadUrl}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 font-medium text-[11px]"
                                      >
                                        <Download className="w-3 h-3" />
                                        Download {clip.clipId}{codecExt}
                                      </a>
                                    )}
                                  </div>

                                  {renderInfo?.error && (
                                    <p className="text-xs text-rose-700 font-medium" role="alert">
                                      {renderInfo.error}
                                    </p>
                                  )}
                                  {renderInfo?.keyframeNote && (
                                    <p className="text-[11px] font-mono text-emerald-700">
                                      {renderInfo.keyframeNote}
                                    </p>
                                  )}
                                  {renderInfo?.keyframeMediaUrl && (
                                    <img
                                      src={renderInfo.keyframeMediaUrl}
                                      alt={`Stage 1 Frame-0 keyframe for clip ${clip.clipId}`}
                                      className="w-full max-w-md rounded border border-slate-200 aspect-video object-cover"
                                    />
                                  )}
                                  {renderInfo?.clipNote && (
                                    <p className="text-[11px] font-mono text-indigo-700">
                                      {renderInfo.clipNote}
                                    </p>
                                  )}
                                  {renderInfo?.clipMediaUrl && (
                                    <video
                                      src={renderInfo.clipMediaUrl}
                                      controls
                                      className="w-full max-w-md rounded border border-slate-200 aspect-video bg-black"
                                    />
                                  )}

                                  {clip.threeStageArc && (
                                    <div className="text-[11px] text-indigo-900 bg-indigo-50/70 border border-indigo-100 rounded px-2.5 py-1.5">
                                      <span className="font-semibold">15s 3-Stage Roll Arc:</span>{' '}
                                      {clip.threeStageArc}
                                    </div>
                                  )}

                                  {clip.packedBeats.length > 0 && (
                                    <div className="space-y-1 pt-1">
                                      {clip.packedBeats.map((pb) => (
                                        <div
                                          key={`${pb.beatId}-${pb.inSec}`}
                                          className="text-xs text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100"
                                        >
                                          <span className="font-mono text-[11px] font-semibold text-slate-900">
                                            [{pb.inSec.toFixed(3)}s → {pb.outSec.toFixed(3)}s] ({pb.beatId}):
                                          </span>{' '}
                                          <em className="italic">&ldquo;{pb.spokenLine}&rdquo;</em>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  <div className="pt-1">
                                    <button
                                      type="button"
                                      aria-expanded={isExp}
                                      onClick={() => togglePromptExpand(clip.cutSpec.cutId)}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                                    >
                                      {isExp ? (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      )}
                                      {isExp
                                        ? `Hide Compiled 15s Prompt (${clip.clipId})`
                                        : `Inspect Compiled 15s Prompt (${clip.clipId})`}
                                    </button>
                                    {isExp && (
                                      <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] text-slate-700 leading-relaxed">
                                        {compiledPromptText}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                </div>

                {/* Straight-Cut Intercut EDL (edl.json) Table & --edl 4K 24fps FFmpeg Filtergraph */}
                <div className="border border-slate-200 bg-white rounded-xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h4 className="text-base font-semibold text-slate-900">
                        Straight-Cut Intercut EDL (<code className="font-mono text-sm">SC{scenePad3}_edl.json</code>) · {activeCoverageReels.edl.events.length} Frame-Exact 1/24s Slices
                      </h4>
                      <p className="text-xs text-slate-600">
                        Assembled Duration: <span className="font-mono font-semibold">{activeCoverageReels.edl.totalDurationSec.toFixed(3)}s</span> at <span className="font-mono">3840x2160 @ 24fps</span> · Pacing: <span className="font-mono font-semibold">{activeCoverageReels.edl.scenePacingMode}</span> ({activeCoverageReels.edl.targetSliceDurationRangeSec[0].toFixed(1)}s–{activeCoverageReels.edl.targetSliceDurationRangeSec[1].toFixed(1)}s target slices · 6–12f handles).
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-expanded={showEdlFiltergraph}
                      onClick={() => setShowEdlFiltergraph((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                    >
                      {showEdlFiltergraph ? 'Hide --edl FFmpeg Command' : 'Inspect --edl 4K 24fps FFmpeg Command'}
                    </button>
                  </div>

                  {showEdlFiltergraph && (
                    <div className="p-3.5 bg-slate-900 text-slate-100 rounded-lg space-y-2 text-[11px] font-mono overflow-x-auto">
                      <div className="text-amber-300">
                        # CLI: {pythonEdlMasterCliCommand} ({edlMasteringPreview.uniqueClipInputsCount} unique 15s input clips → {edlMasteringPreview.eventCount} straight-cut slices)
                      </div>
                      <pre className="whitespace-pre-wrap leading-relaxed">{edlMasteringPreview.command}</pre>
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-3 font-medium">#</th>
                          <th className="py-2 pr-3 font-medium">Beat / Role / Tier</th>
                          <th className="py-2 pr-3 font-medium">Reel &amp; Multi-Slice Roll</th>
                          <th className="py-2 pr-3 font-medium text-right">1/24s Trim &amp; Handles</th>
                          <th className="py-2 pr-3 font-medium">Speech &amp; Cadence Lock</th>
                          <th className="py-2 font-medium">Dialogue / Say-See Bridge</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {activeCoverageReels.edl.events.map((ev) => {
                          const reuseCount = edlClipUsageCounts[ev.clipId] ?? 1;
                          return (
                            <tr key={`${ev.editIndex}-${ev.beatId}`} className="hover:bg-slate-50/80 align-top">
                              <td className="py-2 pr-3 font-mono font-semibold text-slate-900 tabular-nums">
                                {String(ev.editIndex + 1).padStart(2, '0')}
                              </td>
                              <td className="py-2 pr-3 font-mono text-[11px] space-y-0.5">
                                <div className="font-semibold text-slate-900">{ev.beatId}</div>
                                <div className="text-slate-500">{ev.sliceRole}</div>
                                <span
                                  className={`inline-block px-1.5 py-0.2 rounded text-[10px] ${
                                    ev.cutawayTier === 'OPTIONAL_MOTIF'
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {ev.cutawayTier}
                                </span>
                              </td>
                              <td className="py-2 pr-3 font-mono text-[11px] space-y-0.5">
                                <div className="text-slate-900">{ev.reelId}</div>
                                <div className="text-slate-500">
                                  clip[{ev.clipIndex}] · {ev.clipId}
                                </div>
                                {reuseCount > 1 && (
                                  <span className="inline-block px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px]">
                                    Scrubbed {reuseCount}× (non-overlapping)
                                  </span>
                                )}
                              </td>
                              <td className="py-2 pr-3 font-mono text-[11px] text-right tabular-nums whitespace-nowrap">
                                <div>
                                  {ev.inSec.toFixed(4)}s → {ev.outSec.toFixed(4)}s
                                </div>
                                <div className="text-slate-500">
                                  ({Math.round(ev.durationSec * 24)}f · {ev.durationSec.toFixed(3)}s)
                                </div>
                                <div className="text-[10px] text-emerald-700">
                                  +{ev.handleHeadFrames}f head / +{ev.handleTailFrames}f tail
                                </div>
                              </td>
                              <td className="py-2 pr-3 font-mono text-[11px] whitespace-nowrap">
                                <div>{ev.speechMode}</div>
                                <div
                                  className={
                                    ev.speechMode === SpeechMode.ONSCREEN_LIP_SYNC
                                      ? 'text-indigo-700 font-semibold'
                                      : 'text-slate-500'
                                  }
                                >
                                  {ev.motionTighten.toFixed(2)}x · {ev.celCadence}
                                </div>
                              </td>
                              <td className="py-2 text-slate-700 space-y-1">
                                {ev.spokenLine ? (
                                  <div className="italic">&ldquo;{ev.spokenLine}&rdquo;</div>
                                ) : ev.sliceRole === 'listener_reaction' ? (
                                  <div className="text-slate-500">
                                    Silent listener reaction cutaway ({ev.speakerId})
                                  </div>
                                ) : ev.sliceRole === 'crisis_fragment' ? (
                                  <div className="text-rose-800 font-medium">
                                    Crisis montage fragment (stepped non-cut-in roll)
                                  </div>
                                ) : ev.sliceRole === 'contemplative_hold' ? (
                                  <div className="text-amber-900 font-medium">
                                    Contemplative Ma aftermath hold
                                  </div>
                                ) : (
                                  <div className="text-slate-500">Wide Master room geography slice</div>
                                )}
                                {(ev.saySeeTrigger || ev.bridgePurpose) && (
                                  <div className="text-[11px] text-amber-900 bg-amber-50/70 border border-amber-100 rounded px-2 py-1">
                                    {ev.saySeeTrigger && (
                                      <div>
                                        <span className="font-semibold">Say-See Trigger:</span>{' '}
                                        {ev.saySeeTrigger}
                                      </div>
                                    )}
                                    {ev.bridgePurpose && (
                                      <div>
                                        <span className="font-semibold">Bridge Purpose:</span>{' '}
                                        {ev.bridgePurpose}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            ) : (
            /* INTERCUT_TIMELINE MODE: Per-Shot Decision Cards */
            <section className="space-y-4" aria-label="Scene shot decisions">
              {activePlan.shots.map((shot: ShotDecisionRecord) => {
                const validation = validationsByCutId[shot.cutId];
                const isExpanded = Boolean(expandedPromptCutIds[shot.cutId]);
                const isFocused = focusedCutId === shot.cutId;

                return (
                  <article
                    key={shot.cutId}
                    id={`shot-card-${shot.cutId}`}
                    className={`border rounded-xl bg-white p-5 space-y-4 transition-colors ${
                      isFocused ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'
                    }`}
                  >
                    {/* Top Row: Start Time, Duration, Setup, Clips & Validator Button */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
                      <div className="space-y-0.5">
                        <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-slate-600">
                          <span className="font-semibold text-slate-900">
                            Shot #{String(shot.shotIndex).padStart(2, '0')} ({shot.cutId})
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Start {formatSceneTimestamp(shot.sceneStartSec)}</span>
                          <span aria-hidden="true">·</span>
                          <span>Movie {formatTimecodeMMSS(shot.movieStartSec)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-900">
                            Duration {shot.durationSec.toFixed(1)}s
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Setup {shot.cameraSetupId}</span>
                          <span aria-hidden="true">·</span>
                          <span>Clips: {shot.generatedClipIds.join(', ')}</span>
                        </div>
                        <h4 className="text-base font-semibold text-slate-900">
                          {shot.cutSpec.title}
                        </h4>
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                              shot.cutawayTier === 'OPTIONAL_MOTIF'
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {shot.cutawayTier === 'OPTIONAL_MOTIF'
                              ? 'OPTIONAL_MOTIF Bridge'
                              : 'CORE Narrative Spine'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-medium ${
                              EDITORIAL_LENS_BADGES[shot.editorialLens ?? 'JUNO'].className
                            }`}
                          >
                            {shot.editorialLens === 'GRAVE_OF_THE_FIREFLIES'
                              ? 'Grave of the Fireflies Lens'
                              : 'Juno Lens'}
                          </span>
                        </div>
                        {(shot.saySeeTrigger || shot.bridgePurpose) && (
                          <div className="text-xs text-amber-900 bg-amber-50/70 border border-amber-100 rounded px-2.5 py-1.5 mt-1">
                            {shot.saySeeTrigger && (
                              <div>
                                <span className="font-semibold">Say-See Trigger:</span>{' '}
                                {shot.saySeeTrigger}
                              </div>
                            )}
                            {shot.bridgePurpose && (
                              <div>
                                <span className="font-semibold">Bridge Purpose:</span>{' '}
                                {shot.bridgePurpose}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium whitespace-nowrap shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {validation?.valid ? 'Guardrails Passed' : 'Check Guardrails'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenCutInValidator(shot.cutSpec)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                        >
                          Open in Validator
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Separate Shot Size, Composition & Prop Trajectory Controls */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label
                          htmlFor={`size-${shot.cutId}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Shot Size (Magnification / Lens)
                        </label>
                        <select
                          id={`size-${shot.cutId}`}
                          value={shot.shotSize}
                          onChange={(e) =>
                            updateShotOverride(shot.cutId, {
                              shotScale: e.target.value as ShotScale,
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                        >
                          {Object.values(ShotScale).map((sc) => (
                            <option key={sc} value={sc}>
                              {SHOT_SCALE_LABELS[sc]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`comp-${shot.cutId}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Composition (Spatial Grouping)
                        </label>
                        <select
                          id={`comp-${shot.cutId}`}
                          value={shot.composition}
                          onChange={(e) =>
                            updateShotOverride(shot.cutId, {
                              composition: e.target.value as CompositionType,
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                        >
                          {Object.values(CompositionType).map((comp) => (
                            <option key={comp} value={comp}>
                              {COMPOSITION_LABELS[comp]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`traj-${shot.cutId}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Prop / Exit Trajectory Physics
                        </label>
                        <select
                          id={`traj-${shot.cutId}`}
                          value={shot.cutSpec.propTrajectory}
                          onChange={(e) =>
                            updateShotOverride(shot.cutId, {
                              propTrajectory: e.target.value as PropTrajectoryMode,
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                        >
                          {Object.values(PropTrajectoryMode).map((tr) => (
                            <option key={tr} value={tr}>
                              {TRAJECTORY_LABELS[tr]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Screenplay-Motivated Decision Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed pt-1">
                      <div className="space-y-2.5">
                        <div>
                          <div className="font-semibold text-slate-900">Subject in Frame</div>
                          <p className="text-slate-700">{shot.subjectInFrame}</p>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">Screenplay Cue</div>
                          <p className="text-slate-700">{shot.screenplayCue}</p>
                        </div>
                        {shot.cutSpec.spokenLine && (
                          <div>
                            <div className="font-semibold text-slate-900 font-mono tabular-nums">
                              Timed Speech ({shot.spokenWordCount} words × 0.4s ={' '}
                              {shot.speechDurationSec.toFixed(1)}s +{' '}
                              {shot.pauseAndActionSec.toFixed(1)}s pause/action ·{' '}
                              {shot.cutSpec.speechMode === SpeechMode.OFFSCREEN_VOICEOVER
                                ? 'Continuous V.O. Stem'
                                : 'On-Screen Lip-Sync'}
                              {shot.voContinuityGroup ? ` · ${shot.voContinuityGroup}` : ''})
                            </div>
                            <p className="text-slate-800 italic mt-0.5">
                              &ldquo;{shot.cutSpec.spokenLine}&rdquo;
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        <div>
                          <div className="font-semibold text-slate-900">
                            What the Audience Needs to See
                          </div>
                          <p className="text-slate-700">{shot.whatAudienceNeedsToSee}</p>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">
                            Why This Shot Size &amp; Composition
                          </div>
                          <p className="text-slate-700">{shot.whySizeAndComposition}</p>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">
                            Reason to Cut or Hold ({EDIT_TRIGGER_LABELS[shot.editTrigger]})
                          </div>
                          <p className="text-slate-700">{shot.reasonToCutOrHold}</p>
                        </div>
                      </div>
                    </div>

                    {/* Four-Decision Shot-Planning Breakdown (Proferes / Katz / Murch / Glebas) */}
                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 text-xs">
                        <span className="font-semibold text-slate-900">
                          Four-Decision Shot Evaluation
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          Editorial Action: {shot.fourDecisions.decision4EditorialAction} ·{' '}
                          {SHOT_SCALE_LABELS[shot.shotSize]} · {COMPOSITION_LABELS[shot.composition]}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5 text-xs leading-relaxed">
                        <div>
                          <div className="font-semibold text-slate-800">
                            01. Dramatic Turning Point (Proferes)
                          </div>
                          <p className="text-slate-600">{shot.fourDecisions.decision1TurningPoint}</p>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-800">
                            02. Visual Behavior Carrier (Proferes · Glebas)
                          </div>
                          <p className="text-slate-600">{shot.fourDecisions.decision2BehaviorCarrier}</p>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-800">
                            03. Active Frame Sufficiency (Katz · Glebas)
                          </div>
                          <p className="text-slate-600">
                            {shot.fourDecisions.decision3CurrentFrameSufficiency}
                          </p>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-800">
                            04. Editorial Action &amp; Timing — {shot.fourDecisions.decision4EditorialAction}{' '}
                            (Katz · Murch)
                          </div>
                          <p className="text-slate-600">
                            {shot.fourDecisions.decision4FramingAndTiming}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Collapsible Compiled 15s Locked-2D Prompt */}
                    <div className="pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => togglePromptExpand(shot.cutId)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        {isExpanded
                          ? 'Hide Compiled 15s Locked-2D Prompt & Frame-0 Rule'
                          : 'Inspect Compiled 15s Locked-2D Prompt & Frame-0 Rule'}
                      </button>

                      {isExpanded && (() => {
                        const resolvedRefs = resolveCutReferenceFiles(
                          shot.cutSpec,
                          activeScene.sceneNumber,
                          { codec: autopilotCodec },
                        );
                        const codecExt = getCodecContainerExtension(autopilotCodec);
                        const cutKey = `${activeScene.sceneNumber}:${shot.cutId}`;
                        const busyStage = renderBusyByCut[cutKey] ?? null;
                        const renderInfo = renderStateByCut[cutKey];
                        const compiledPromptText =
                          validation?.compiledPrompt ?? shot.cutSpec.actionPrompt;
                        return (
                          <div className="mt-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3 text-xs">
                            <div>
                              <span className="font-semibold text-slate-800">Frame-0 Keyframe Rule:</span>{' '}
                              <span className="text-slate-600">{shot.cutSpec.frame0PlateRule}</span>
                            </div>
                            {shot.cutSpec.exitOrEntryVector && (
                              <div>
                                <span className="font-semibold text-slate-800">Exit / Entry Vector:</span>{' '}
                                <span className="font-mono text-slate-600">
                                  {shot.cutSpec.exitOrEntryVector}
                                </span>
                              </div>
                            )}
                            <div className="font-mono text-[11px] text-slate-700 leading-relaxed bg-white p-3 rounded border border-slate-200">
                              {compiledPromptText}
                            </div>

                            <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800">
                                  Reference Manifest Bindings &amp; Two-Stage @google/genai Runner
                                </span>
                                <span className="text-[11px] font-mono text-slate-500">
                                  {apiKeyConfigured
                                    ? 'Server GEMINI_API_KEY ready'
                                    : 'Configure GEMINI_API_KEY in Settings > Secrets for live renders'}
                                </span>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11px] font-mono text-slate-600">
                                <div>
                                  <span className="text-slate-800 font-semibold">Room Plate:</span>{' '}
                                  {resolvedRefs.roomFilePath}
                                </div>
                                <div>
                                  <span className="text-slate-800 font-semibold">Frame-0 PNG:</span>{' '}
                                  {resolvedRefs.keyframeFilePath}
                                </div>
                                <div>
                                  <span className="text-slate-800 font-semibold">Character Sheets:</span>{' '}
                                  {resolvedRefs.characterFilePaths.join(', ') || 'None'}
                                </div>
                                <div>
                                  <span className="text-slate-800 font-semibold">
                                    Target 4K Roll ({autopilotCodec}):
                                  </span>{' '}
                                  {resolvedRefs.renderedClipFilePath}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={busyStage !== null}
                                  onClick={() =>
                                    handleGenerateStage1Keyframe(shot.cutSpec, compiledPromptText)
                                  }
                                  className="px-2.5 py-1.5 rounded bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 font-medium text-xs"
                                >
                                  {busyStage === 'keyframe'
                                    ? 'Generating Stage 1 Frame-0...'
                                    : 'Stage 1: Generate 16:9 Frame-0 Keyframe (<28-Luma Auto-Crop)'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyStage !== null}
                                  onClick={() =>
                                    handleGenerateStage2Video(shot.cutSpec, compiledPromptText)
                                  }
                                  className="px-2.5 py-1.5 rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 font-medium text-xs"
                                >
                                  {busyStage === 'video'
                                    ? 'Rendering Stage 2 Veo Clip...'
                                    : `Stage 2: Render 15s Veo Clip (1 Keyframe Ref -> ${codecExt})`}
                                </button>
                                {renderInfo?.clipDownloadUrl && (
                                  <a
                                    href={renderInfo.clipDownloadUrl}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 font-medium text-xs"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    Download {shot.cutId}{codecExt}
                                  </a>
                                )}
                              </div>

                              {renderInfo?.error && (
                                <p className="text-xs text-rose-700 font-medium" role="alert">
                                  {renderInfo.error}
                                </p>
                              )}
                              {renderInfo?.keyframeNote && (
                                <p className="text-[11px] font-mono text-emerald-700">
                                  {renderInfo.keyframeNote}
                                </p>
                              )}
                              {renderInfo?.keyframeMediaUrl && (
                                <img
                                  src={renderInfo.keyframeMediaUrl}
                                  alt={`Stage 1 Frame-0 keyframe for cut ${shot.cutId}`}
                                  className="w-full max-w-md rounded border border-slate-200 aspect-video object-cover"
                                />
                              )}
                              {renderInfo?.clipNote && (
                                <p className="text-[11px] font-mono text-indigo-700">
                                  {renderInfo.clipNote}
                                </p>
                              )}
                              {renderInfo?.clipMediaUrl && (
                                <video
                                  src={renderInfo.clipMediaUrl}
                                  controls
                                  className="w-full max-w-md rounded border border-slate-200 aspect-video bg-black"
                                />
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </article>
                );
              })}
            </section>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COMPILER AUDIT (SCENE 001 & SCENE 030) */}
      {subTab === 'audit' && (
        <div className="space-y-6">
          <section className="border border-slate-200 bg-white rounded-xl p-6 space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                Deliverable 1 · Codebase Trace of Legacy Compiler vs. Revised Shot Decision Engine
              </p>
              <h3 className="text-xl font-semibold text-slate-900">
                How the Legacy Compiler Produced 567 Cuts — and Why Scene 001 Got 17 While Scene 030 Got 4
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {LEGACY_COMPILER_AUDIT.formulaBreakdown}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {LEGACY_COMPILER_AUDIT.auditAnswers.map((ans) => (
                <div key={ans.question} className="border border-slate-200 rounded-lg p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900">
                    {ans.question}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {ans.finding}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 pt-1">
                    {ans.codeEvidence}
                  </p>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
              <h4 className="font-semibold text-slate-900">
                Screenplay Fields Read by Legacy Compiler &amp; Structural Limitations
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {LEGACY_COMPILER_AUDIT.screenplayFieldsReadByLegacy.map((item) => (
                  <div key={item.field} className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1">
                    <div className="font-mono font-semibold text-slate-900">{item.field}</div>
                    <div className="text-slate-700">{item.legacyUsage}</div>
                    <div className="text-slate-500">{item.limitation}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Decision Provenance Matrix */}
          <section className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Decision Provenance: Hand-Authored Shot Sheets vs. Code Rules vs. Previously Undocumented Heuristics
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Provenance Category</th>
                    <th className="py-2.5 font-medium">Documented Code &amp; Editorial Basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {LEGACY_COMPILER_AUDIT.decisionProvenance.map((row) => (
                    <tr key={row.sourceCategory} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">
                        {row.sourceCategory}
                      </td>
                      <td className="py-3">
                        <ul className="list-disc pl-4 space-y-1">
                          {row.items.map((entry) => (
                            <li key={entry}>{entry}</li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Scene 030 Side-by-Side Trace */}
          <section className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Scene 030 Trace (INT. JOHN J. CALLEN&apos;S LAW OFFICE — PDF pp. 27–35, 9 Pages)
                </h3>
                <p className="text-xs text-slate-600">
                  Legacy compiler flattened 9 pages of shifting legal power into {scene30LegacyCuts.length} generic slots; the revised engine derives {scene30RevisedPlan.finishedShotsCount} screenplay-motivated shots across {scene30RevisedPlan.cameraSetupsCount} reusable setups.
                </p>
              </div>
              <button
                type="button"
                onClick={() => jumpToScene(30)}
                className="px-3.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Inspect Scene 030 in Timeline
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="border border-slate-200 rounded-lg p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                  Before: Legacy 4-Cut Fixed Template (60s flat raw duration)
                </div>
                <div className="space-y-2 text-xs text-slate-600">
                  {scene30LegacyCuts.map((c) => (
                    <div key={c.cutId} className="p-2.5 bg-slate-50 rounded border border-slate-200">
                      <div className="font-mono font-semibold text-slate-800">
                        {c.cutId} · {SHOT_SCALE_LABELS[c.shotScale]}
                      </div>
                      <div className="mt-0.5">{c.title}</div>
                      {c.spokenLine && (
                        <div className="mt-1 italic text-slate-500 truncate">
                          Only 1 line read: &ldquo;{c.spokenLine}&rdquo;
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                  After: Revised {scene30RevisedPlan.finishedShotsCount}-Shot Screenplay Plan (
                  {scene30RevisedPlan.cameraSetupsCount} Setups ·{' '}
                  {formatTimecodeMMSS(scene30RevisedPlan.sceneDurationSec)})
                </div>
                <div className="space-y-2 text-xs text-slate-700 max-h-[360px] overflow-y-auto pr-1">
                  {scene30RevisedPlan.shots.map((s) => (
                    <div key={s.cutId} className="p-2.5 bg-slate-50 rounded border border-slate-200">
                      <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {s.cutId} · {SHOT_SCALE_LABELS[s.shotSize]} ·{' '}
                          {COMPOSITION_LABELS[s.composition]}
                        </span>
                        <span className="text-slate-500">
                          {formatSceneTimestamp(s.sceneStartSec)} · {s.durationSec}s · {s.cameraSetupId}
                        </span>
                      </div>
                      <div className="mt-1 text-slate-800 font-medium">{s.screenplayCue}</div>
                      <div className="mt-0.5 text-slate-600">{s.reasonToCutOrHold}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: JUNO & GRAVE OF THE FIREFLIES DUAL EDITORIAL LENSES */}
      {subTab === 'juno' && (
        <div className="space-y-6">
          {/* Lens 1: Juno */}
          <section className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-indigo-700">
                Editorial Lens 1 · Character-Driven Dialogue, Deadpan Teen Reactions &amp; Rhetorical Turns
              </p>
              <h3 className="text-xl font-semibold text-slate-900">
                Juno (2007) Reference Methodology &amp; Non-Fabrication Boundary
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="font-semibold text-slate-900">
                  Workspace Media Coverage Status (Juno)
                </div>
                <p className="text-slate-700">
                  {JUNO_EDITORIAL_REFERENCE.coverageAvailabilityStatement}
                </p>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="font-semibold text-slate-900">
                  Audio &amp; Narration Timing Source (150 WPM = 0.4s/word)
                </div>
                <p className="text-slate-700">{JUNO_EDITORIAL_REFERENCE.audioAvailabilityStatement}</p>
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 text-xs text-slate-700 leading-relaxed">
              <strong className="font-semibold text-slate-900">
                Orthogonal Framing Axes (Shot Size vs. Composition):
              </strong>{' '}
              {JUNO_EDITORIAL_REFERENCE.shotSizeVsCompositionRule}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {JUNO_EDITORIAL_REFERENCE.editorialPatterns.map((pat) => (
                <article
                  key={pat.patternId}
                  className="border border-slate-200 bg-slate-50/50 rounded-xl p-5 space-y-2.5 text-xs leading-relaxed"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">{pat.title}</h4>
                    <span className="font-mono text-[11px] text-indigo-700">{pat.patternId}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">When Used: </span>
                    <span className="text-slate-700">{pat.whenUsed}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">What Framing Lets Audience See: </span>
                    <span className="text-slate-700">{pat.whatAudienceSees}</span>
                  </div>
                  <div>
                    <span className="text-slate-700">{pat.editorialInterpretation}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 text-slate-600">
                    <span className="font-semibold text-slate-800">
                      Application in The Me Inside of Me:{' '}
                    </span>
                    {pat.appliedScenesInMovie}
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* Lens 2: Grave of the Fireflies */}
          <section className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-emerald-700">
                Editorial Lens 2 · Grief, Memory-Carrying Objects, Restrained Crisis Framing &amp; Contemplative Ma Holds
              </p>
              <h3 className="text-xl font-semibold text-slate-900">
                Grave of the Fireflies (1988) Reference Methodology &amp; Non-Fabrication Boundary
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="font-semibold text-slate-900">
                  Workspace Media Coverage Status (Grave of the Fireflies)
                </div>
                <p className="text-slate-700">
                  {GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE.coverageAvailabilityStatement}
                </p>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="font-semibold text-slate-900">
                  Silence, Ambient Room Tone &amp; Pacing Rhythm
                </div>
                <p className="text-slate-700">
                  {GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE.audioAvailabilityStatement}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 text-xs text-slate-700 leading-relaxed">
              <strong className="font-semibold text-slate-900">
                Non-Cut-In Restraint &amp; Spatial Dignity:
              </strong>{' '}
              {GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE.shotSizeVsCompositionRule}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE.editorialPatterns.map((pat) => (
                <article
                  key={pat.patternId}
                  className="border border-slate-200 bg-emerald-50/30 rounded-xl p-5 space-y-2.5 text-xs leading-relaxed"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">{pat.title}</h4>
                    <span className="font-mono text-[11px] text-emerald-800">{pat.patternId}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">When Used: </span>
                    <span className="text-slate-700">{pat.whenUsed}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">What Framing Lets Audience See: </span>
                    <span className="text-slate-700">{pat.whatAudienceSees}</span>
                  </div>
                  <div>
                    <span className="text-slate-700">{pat.editorialInterpretation}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 text-slate-600">
                    <span className="font-semibold text-slate-800">
                      Application in The Me Inside of Me:{' '}
                    </span>
                    {pat.appliedScenesInMovie}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: 150-MINUTE RUNTIME & COVERAGE LEDGER */}
      {subTab === 'runtime' && (
        <div className="space-y-6">
          <section className="border border-slate-200 bg-white rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500">
                Deliverables 4 &amp; 5 · Act-by-Act Coverage Accounting &amp; 150-Minute Target Reconciliation
              </p>
              <h3 className="text-xl font-semibold text-slate-900">
                Full-Movie Runtime &amp; Coverage Ledger (135 Scenes)
              </h3>
              <p className="text-xs text-slate-600">
                Spoken dialogue and voiceover timed at{' '}
                <span className="font-mono tabular-nums">
                  {movieReport.totalSpokenWords.toLocaleString()} words × 0.4s/word ={' '}
                  {formatTimecodeMMSS(movieReport.totalSpeechSec)}
                </span>{' '}
                plus{' '}
                <span className="font-mono tabular-nums">
                  {formatTimecodeMMSS(movieReport.totalPauseAndActionSec)}
                </span>{' '}
                of non-overlapping physical action, reaction pauses, and Ma holds ={' '}
                <strong className="font-semibold text-slate-900 font-mono tabular-nums">
                  {movieReport.projectedRuntimeFormatted}
                </strong>{' '}
                against the{' '}
                <span className="font-mono tabular-nums">
                  {movieReport.targetRuntimeFormatted} (150m)
                </span>{' '}
                feature target.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Act</th>
                    <th className="py-2.5 pr-4 font-medium">Scene Span</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Scenes</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Legacy Cuts</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Camera Setups</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Finished Shots</th>
                    <th className="py-2.5 font-medium text-right">Projected Runtime</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 font-mono tabular-nums">
                  {movieReport.actSummaries.map((row) => (
                    <tr key={row.act} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4 font-sans font-medium text-slate-900">
                        {row.act}
                      </td>
                      <td className="py-2.5 pr-4">{row.sceneRange}</td>
                      <td className="py-2.5 pr-4 text-right">{row.sceneCount}</td>
                      <td className="py-2.5 pr-4 text-right">{row.legacyCuts}</td>
                      <td className="py-2.5 pr-4 text-right">{row.cameraSetups}</td>
                      <td className="py-2.5 pr-4 text-right font-semibold text-slate-900">
                        {row.finishedShots}
                      </td>
                      <td className="py-2.5 text-right">{formatTimecodeMMSS(row.runtimeSec)}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-slate-200 font-semibold text-slate-900 bg-slate-50">
                    <td className="py-2.5 pr-4 font-sans">Full Feature Total</td>
                    <td className="py-2.5 pr-4">Scenes 001–135</td>
                    <td className="py-2.5 pr-4 text-right">135</td>
                    <td className="py-2.5 pr-4 text-right">{movieReport.legacyCompiledCuts}</td>
                    <td className="py-2.5 pr-4 text-right">{movieReport.revisedCameraSetups}</td>
                    <td className="py-2.5 pr-4 text-right">{movieReport.revisedFinishedShots}</td>
                    <td className="py-2.5 text-right">{movieReport.projectedRuntimeFormatted}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Uncertain Duration Scenes Table */}
          <section className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Scenes With Uncertain Runtime ({movieReport.uncertainDurationScenes.length} Scenes)
              </h3>
              <p className="text-xs text-slate-600">
                Silent montages, music/synthesizer performances, physical dance/driving sequences, and shock holds whose final length depends on recorded music tempo and editorial hold tolerances rather than dialogue word count.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-3 font-medium">Scene</th>
                    <th className="py-2.5 pr-3 font-medium">Slugline</th>
                    <th className="py-2.5 pr-3 font-medium text-right">Pages</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Est. Duration</th>
                    <th className="py-2.5 pr-4 font-medium">Reason Duration Remains Uncertain</th>
                    <th className="py-2.5 font-medium text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {movieReport.uncertainDurationScenes.map((u) => (
                    <tr key={u.sceneNumber} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        S{String(u.sceneNumber).padStart(3, '0')}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">{u.slugline}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {u.pages}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatTimecodeMMSS(u.estimatedDurationSec)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">{u.reason}</td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => jumpToScene(u.sceneNumber)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0"
                        >
                          Open S{String(u.sceneNumber).padStart(3, '0')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
