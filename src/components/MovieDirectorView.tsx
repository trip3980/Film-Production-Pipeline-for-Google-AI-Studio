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
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  MASTER_LOCATION_BIBLE,
  SCREENPLAY_135_SCENES,
} from '../lib/movieBibleData';
import {
  COMPOSITION_LABELS,
  CompositionType,
  CutOverrideSpec,
  DIRECTING_LITERATURE_FRAMEWORK,
  EDIT_TRIGGER_LABELS,
  JUNO_EDITORIAL_REFERENCE,
  LEGACY_COMPILED_MOVIE_CUTS,
  LEGACY_COMPILER_AUDIT,
  SHOT_SCALE_LABELS,
  ShotDecisionRecord,
  buildMovieCoverageAndRuntimeReport,
  buildSceneManifestObject,
  compileLegacyTemplateSceneShotList,
  compileSceneCoveragePlan,
  formatTimecodeMMSS,
  getAll135ScenePlans,
  getCharacterSheetsForScene,
  getScenesForLocation,
} from '../lib/cinematographyCompiler';
import {
  CutAnimationSpec,
  DEFAULT_ANIMATION_RULES,
  PropTrajectoryMode,
  ShotScale,
  SpeechMode,
  auditSceneContinuity,
  validateAndCompileCutPrompt,
} from '../lib/pipelineRules';

interface MovieDirectorViewProps {
  onOpenCutInValidator: (cut: CutAnimationSpec) => void;
}

type DirectorSubTab = 'timeline' | 'audit' | 'juno' | 'runtime';

const ACT_OPTIONS = ['All', 'Act I', 'Act II-A', 'Act II-B', 'Act III'] as const;
type ActFilter = (typeof ACT_OPTIONS)[number];

const MILESTONE_SCENES: { sceneNumber: number; label: string }[] = [
  { sceneNumber: 1, label: 'Scene 001 Pilot (17 Cuts)' },
  { sceneNumber: 15, label: 'Scene 015 Distant Flame' },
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

export function MovieDirectorView({ onOpenCutInValidator }: MovieDirectorViewProps) {
  const [subTab, setSubTab] = useState<DirectorSubTab>('timeline');
  const [selectedSceneNum, setSelectedSceneNum] = useState<number>(30);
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

  useEffect(() => {
    return () => {
      if (copyCliTimerRef.current !== null) {
        window.clearTimeout(copyCliTimerRef.current);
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

  const activePlan = useMemo(
    () =>
      planBySceneNum.get(activeScene.sceneNumber) ??
      compileSceneCoveragePlan(activeScene.sceneNumber, activeSceneOverrides),
    [activeScene.sceneNumber, activeSceneOverrides, planBySceneNum],
  );

  const activeCuts = useMemo(
    () => activePlan.shots.map((s) => s.cutSpec),
    [activePlan],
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
  const continuityAudit = useMemo(() => auditSceneContinuity(activeCuts), [activeCuts]);

  const validationsByCutId = useMemo(() => {
    const map: Record<string, ReturnType<typeof validateAndCompileCutPrompt>> = {};
    for (const cut of activeCuts) {
      map[cut.cutId] = validateAndCompileCutPrompt({
        cutId: cut.cutId,
        actionPrompt: cut.actionPrompt,
        spokenLine: cut.spokenLine,
        speechMode: cut.speechMode,
        imageRefs: [cut.singleKeyframeRef],
        voiceProfileId: cut.voiceProfileId,
        framingLens: cut.framingLens,
        shotScale: cut.shotScale,
        isInterior: cut.isInterior,
        propTrajectory: cut.propTrajectory,
        frame0PlateRule: cut.frame0PlateRule,
        depthStaging: cut.depthStaging,
        timedBeats: cut.timedBeats,
        microActingNote: cut.microActingNote,
        recommendedCelCadence: cut.recommendedCelCadence,
        rules: DEFAULT_ANIMATION_RULES,
      });
    }
    return map;
  }, [activeCuts]);

  const scene30LegacyCuts = useMemo(() => compileLegacyTemplateSceneShotList(30), []);
  const scene30RevisedPlan = useMemo(
    () => planBySceneNum.get(30) ?? compileSceneCoveragePlan(30),
    [planBySceneNum],
  );

  const activeOverrideCount = Object.keys(activeSceneOverrides).length;
  const allValidCount = activeCuts.filter((c) => validationsByCutId[c.cutId]?.valid).length;
  const pythonCliCommand = `python3 public/flores_animation_pipeline.py --scene ${activeScene.sceneNumber} --export-manifest scene_${String(activeScene.sceneNumber).padStart(3, '0')}_manifest.json`;

  const jumpToScene = (sceneNumber: number) => {
    setSelectedSceneNum(sceneNumber);
    setFocusedCutId(null);
    setSubTab('timeline');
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
    link.download = `scene_${String(activeScene.sceneNumber).padStart(3, '0')}_shot_decisions.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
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
              <strong className="font-semibold text-slate-800">Composition</strong>, names the exact screenplay cue, and states why the edit cuts or holds—using character-driven dialogue and reaction principles informed by{' '}
              <em className="italic">Juno</em>.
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
              Juno Editorial Reference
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
                <div className="space-y-1">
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

            {/* Per-Shot Decision Cards */}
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

                      {isExpanded && (
                        <div className="mt-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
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
                            {validation?.compiledPrompt ?? shot.cutSpec.actionPrompt}
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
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

      {/* TAB 3: JUNO EDITORIAL REFERENCE */}
      {subTab === 'juno' && (
        <div className="space-y-6">
          <section className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                Deliverable 2 · Honest Media &amp; Audio Availability Disclosure + Character-Driven Editorial Grammar
              </p>
              <h3 className="text-xl font-semibold text-slate-900">
                Juno Reference Methodology &amp; Non-Fabrication Boundary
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
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {JUNO_EDITORIAL_REFERENCE.editorialPatterns.map((pat) => (
              <article
                key={pat.patternId}
                className="border border-slate-200 bg-white rounded-xl p-5 space-y-2.5 text-xs leading-relaxed"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900">{pat.title}</h4>
                  <span className="font-mono text-[11px] text-slate-500">{pat.patternId}</span>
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
                <div className="pt-2 border-t border-slate-100 text-slate-600">
                  <span className="font-semibold text-slate-800">
                    Application in The Me Inside of Me:{' '}
                  </span>
                  {pat.appliedScenesInMovie}
                </div>
              </article>
            ))}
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
