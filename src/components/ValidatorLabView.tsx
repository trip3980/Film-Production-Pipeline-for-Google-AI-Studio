// SPDX-License-Identifier: Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Plus, Trash2 } from 'lucide-react';
import {
  AnimationRulesConfig,
  CelCadence,
  ClipInputSimulation,
  CutAnimationSpec,
  DEFAULT_ANIMATION_RULES,
  PromptProfile,
  SCENE_01_17_CUTS,
  SpeechMode,
  VoiceContinuityStrategy,
  buildFfmpegMasteringPreview,
  exportVoiceoverCueSheet,
  snapToFrame24,
  validateAndCompileCutPrompt,
} from '../lib/pipelineRules';

interface ValidatorLabViewProps {
  initialCut: CutAnimationSpec;
}

const INITIAL_CLIPS: ClipInputSimulation[] = [
  {
    id: 'clip-00',
    filename: 'cut_00_bedroom_master.mp4',
    width: 1920,
    height: 1080,
    durationSec: 15,
    hasAudio: false,
    voStemFilename: null,
    speechMode: SpeechMode.NONE,
    trimStartSec: 0,
    trimEndSec: 12.5,
  },
  {
    id: 'clip-09',
    filename: 'cut_09_nightstand_meds_roomtone.mp4',
    width: 1920,
    height: 1080,
    durationSec: 15,
    hasAudio: true,
    voStemFilename: 'freddie_unified_vo_09.wav',
    speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
    trimStartSec: null,
    trimEndSec: null,
  },
  {
    id: 'clip-11a',
    filename: 'cut_11a_sisters_room_sync.mp4',
    width: 1920,
    height: 1080,
    durationSec: 15,
    hasAudio: true,
    voStemFilename: null,
    speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
    trimStartSec: 0.5,
    trimEndSec: 14.0,
  },
];

export function ValidatorLabView({ initialCut }: ValidatorLabViewProps) {
  const [cutId, setCutId] = useState<string>(initialCut.cutId);
  const [actionPrompt, setActionPrompt] = useState<string>(initialCut.actionPrompt);
  const [spokenLine, setSpokenLine] = useState<string>(initialCut.spokenLine ?? '');
  const [speechMode, setSpeechMode] = useState<SpeechMode>(initialCut.speechMode);
  const [refsInput, setRefsInput] = useState<string>(initialCut.singleKeyframeRef);
  const [rules, setRules] = useState<AnimationRulesConfig>(DEFAULT_ANIMATION_RULES);

  const [clips, setClips] = useState<ClipInputSimulation[]>(INITIAL_CLIPS);
  const [outputPath, setOutputPath] = useState<string>('scene_01_flores_house_4k24_master.mp4');
  const [celCadence, setCelCadence] = useState<CelCadence>(CelCadence.TWOS_12IN24);
  const [motionTighten, setMotionTighten] = useState<number>(1.08);
  const [copiedCmd, setCopiedCmd] = useState<boolean>(false);
  const [copiedVoScript, setCopiedVoScript] = useState<boolean>(false);
  const copyCmdTimerRef = useRef<number | null>(null);
  const copyVoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setCutId(initialCut.cutId);
    setActionPrompt(initialCut.actionPrompt);
    setSpokenLine(initialCut.spokenLine ?? '');
    setSpeechMode(initialCut.speechMode);
    setRefsInput(initialCut.singleKeyframeRef);
  }, [initialCut]);

  useEffect(() => {
    return () => {
      if (copyCmdTimerRef.current !== null) {
        window.clearTimeout(copyCmdTimerRef.current);
      }
      if (copyVoTimerRef.current !== null) {
        window.clearTimeout(copyVoTimerRef.current);
      }
    };
  }, []);

  const availableCuts = useMemo(
    () =>
      SCENE_01_17_CUTS.some((c) => c.cutId === initialCut.cutId)
        ? SCENE_01_17_CUTS
        : [initialCut, ...SCENE_01_17_CUTS],
    [initialCut],
  );

  const activeSceneCut = useMemo(
    () => availableCuts.find((c) => c.cutId === cutId) ?? initialCut,
    [availableCuts, cutId, initialCut],
  );

  const voCueSheet = useMemo(() => exportVoiceoverCueSheet(), []);

  function loadSceneCut(targetCutId: string) {
    const found = availableCuts.find((c) => c.cutId === targetCutId);
    if (!found) return;
    setCutId(found.cutId);
    setActionPrompt(found.actionPrompt);
    setSpokenLine(found.spokenLine ?? '');
    setSpeechMode(found.speechMode);
    setRefsInput(found.singleKeyframeRef);
    setCelCadence(found.recommendedCelCadence);
    setRules(DEFAULT_ANIMATION_RULES);
  }

  const parsedRefs = useMemo(
    () =>
      refsInput
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    [refsInput],
  );

  const validation = useMemo(
    () =>
      validateAndCompileCutPrompt({
        cutId: cutId || 'CUSTOM',
        actionPrompt,
        spokenLine: spokenLine.trim() ? spokenLine : null,
        speechMode,
        voiceProfileId: activeSceneCut.voiceProfileId,
        imageRefs: parsedRefs,
        framingLens: activeSceneCut.framingLens,
        shotScale: activeSceneCut.shotScale,
        characterLookRefs: activeSceneCut.characterLookRefs,
        isInterior: activeSceneCut.isInterior,
        propTrajectory: activeSceneCut.propTrajectory,
        frame0PlateRule: activeSceneCut.frame0PlateRule,
        depthStaging: activeSceneCut.depthStaging,
        timedBeats: activeSceneCut.timedBeats,
        microActingNote: activeSceneCut.microActingNote,
        recommendedCelCadence: activeSceneCut.recommendedCelCadence,
        rules,
      }),
    [cutId, actionPrompt, spokenLine, speechMode, parsedRefs, activeSceneCut, rules],
  );

  const ffmpegResult = useMemo(() => {
    try {
      const preview = buildFfmpegMasteringPreview({
        clips,
        outputPath: outputPath.trim() || 'scene_01_master.mp4',
        celCadence,
        motionTightenFactor: motionTighten,
      });
      return { preview, error: null as string | null };
    } catch (err) {
      return {
        preview: null,
        error: err instanceof Error ? err.message : 'Invalid FFmpeg mastering parameter.',
      };
    }
  }, [clips, outputPath, celCadence, motionTighten]);

  function toggleClipAudio(id: string) {
    setClips((prev) =>
      prev.map((c) => (c.id === id ? { ...c, hasAudio: !c.hasAudio } : c)),
    );
  }

  function toggleClipVoStem(id: string, index: number) {
    setClips((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              voStemFilename: c.voStemFilename
                ? null
                : `freddie_unified_vo_clip${String(index).padStart(2, '0')}.wav`,
            }
          : c,
      ),
    );
  }

  function addSampleSilentClip() {
    const nextIdx = clips.length + 1;
    setClips((prev) => [
      ...prev,
      {
        id: `clip-extra-${Date.now()}`,
        filename: `cut_extra_${String(nextIdx).padStart(2, '0')}_silent.mp4`,
        width: 1920,
        height: 1080,
        durationSec: 15,
        hasAudio: false,
        voStemFilename: null,
      },
    ]);
  }

  function removeClip(id: string) {
    if (clips.length <= 1) return;
    setClips((prev) => prev.filter((c) => c.id !== id));
  }

  function updateClipSpeechMode(id: string, nextMode: SpeechMode) {
    setClips((prev) =>
      prev.map((c) => (c.id === id ? { ...c, speechMode: nextMode } : c)),
    );
  }

  function updateClipTrim(id: string, field: 'trimStartSec' | 'trimEndSec', rawValue: string) {
    const trimmed = rawValue.trim();
    const parsed = trimmed === '' ? null : Number(trimmed);
    const snapped =
      parsed === null || !Number.isFinite(parsed) ? null : snapToFrame24(Math.max(0, parsed));
    setClips((prev) =>
      prev.map((c) => (c.id === id ? { ...c, [field]: snapped } : c)),
    );
  }

  async function copyFfmpegCommand() {
    if (!ffmpegResult.preview) return;
    try {
      await navigator.clipboard.writeText(ffmpegResult.preview.command);
      setCopiedCmd(true);
      if (copyCmdTimerRef.current !== null) {
        window.clearTimeout(copyCmdTimerRef.current);
      }
      copyCmdTimerRef.current = window.setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      setCopiedCmd(false);
    }
  }

  async function copyUnifiedVoScript() {
    try {
      await navigator.clipboard.writeText(voCueSheet.combinedFreddieNarration);
      setCopiedVoScript(true);
      if (copyVoTimerRef.current !== null) {
        window.clearTimeout(copyVoTimerRef.current);
      }
      copyVoTimerRef.current = window.setTimeout(() => setCopiedVoScript(false), 2000);
    } catch {
      setCopiedVoScript(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Prompt, VO Continuity & Motion Linter */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                15-Second Continuity, Prop Exit &amp; Indoor Containment Validator
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Mirrors <code className="text-slate-800">compile_15s_cut_prompt()</code>,{' '}
                <code className="text-slate-800">PropTrajectoryMode</code>, and{' '}
                <code className="text-slate-800">VoiceContinuityStrategy</code>.
              </p>
            </div>

            <div className="flex items-center gap-2 min-w-0 shrink-0">
              <label
                htmlFor="preset-cut-select"
                className="text-xs font-medium text-slate-600 whitespace-nowrap shrink-0"
              >
                Load cut:
              </label>
              <select
                id="preset-cut-select"
                value={cutId}
                onChange={(e) => loadSceneCut(e.target.value)}
                className="w-full sm:w-56 max-w-full truncate px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {availableCuts.map((c) => (
                  <option key={c.cutId} value={c.cutId}>
                    Cut {c.cutId} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 mr-1">Simulate defect:</span>
            <button
              type="button"
              onClick={() =>
                setRefsInput('fh-cut11a-sisters-room, fh-cut11b-pilot-snoopy')
              }
              className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-xs text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Inject 2nd Keyframe
            </button>
            <button
              type="button"
              onClick={() =>
                setActionPrompt(
                  'Locked hallway shot with autumn leaves blowing down the empty corridor.',
                )
              }
              className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-xs text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Inject Indoor Leaves
            </button>
            <button
              type="button"
              onClick={() =>
                setActionPrompt(
                  'Locked wide shot then camera pans right across sunlit oak desk to doorway.',
                )
              }
              className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-xs text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Inject Camera Pan
            </button>
            <button
              type="button"
              onClick={() =>
                setActionPrompt(
                  'Locked shot; tissue paper hovering slowly in mid-air above brown grocery sack.',
                )
              }
              className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-xs text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Inject Slow Hover
            </button>
            <button
              type="button"
              onClick={() => loadSceneCut(cutId)}
              className="px-2.5 py-1 rounded border border-indigo-200 bg-indigo-50 text-xs font-medium text-indigo-800 hover:bg-indigo-100 whitespace-nowrap shrink-0"
            >
              Reset Cut {cutId}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="keyframe-refs-input"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Keyframe References
              </label>
              <input
                id="keyframe-refs-input"
                type="text"
                value={refsInput}
                onChange={(e) => setRefsInput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor="validator-speech-mode"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Speech Mode
              </label>
              <select
                id="validator-speech-mode"
                value={speechMode}
                onChange={(e) => setSpeechMode(e.target.value as SpeechMode)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value={SpeechMode.NONE}>none (silent cut)</option>
                <option value={SpeechMode.ONSCREEN_LIP_SYNC}>onscreen_lip_sync</option>
                <option value={SpeechMode.OFFSCREEN_VOICEOVER}>offscreen_voiceover</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="validator-vo-strategy"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                VO Continuity Strategy (<code className="text-xs">--vo-strategy</code>)
              </label>
              <select
                id="validator-vo-strategy"
                value={rules.voiceContinuityStrategy}
                onChange={(e) =>
                  setRules({
                    ...rules,
                    voiceContinuityStrategy: e.target.value as VoiceContinuityStrategy,
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value={VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM}>
                  external_unified_stem (1 master VO in FFmpeg)
                </option>
                <option value={VoiceContinuityStrategy.INLINE_LOCKED_TIMBRE}>
                  inline_locked_timbre (VoiceProfileSpec in prompt)
                </option>
              </select>
            </div>

            <div>
              <label
                htmlFor="validator-prompt-profile"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Prompt Profile
              </label>
              <select
                id="validator-prompt-profile"
                value={rules.promptProfile}
                onChange={(e) =>
                  setRules({ ...rules, promptProfile: e.target.value as PromptProfile })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value={PromptProfile.ENRICHED_GHIBLI}>
                  enriched_ghibli (3-plane + trajectory + beats)
                </option>
                <option value={PromptProfile.BASELINE}>baseline (single-line)</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="validator-action-prompt"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Action Prompt (<code className="text-xs">action_prompt</code>)
            </label>
            <textarea
              id="validator-action-prompt"
              rows={3}
              value={actionPrompt}
              onChange={(e) => setActionPrompt(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label
              htmlFor="validator-spoken-line"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Spoken Line / Voice-Over (<code className="text-xs">spoken_line</code>)
            </label>
            <input
              id="validator-spoken-line"
              type="text"
              value={spokenLine}
              onChange={(e) => setSpokenLine(e.target.value)}
              placeholder="Leave blank when speech_mode is 'none'"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <fieldset className="pt-2 border-t border-slate-200">
            <legend className="text-xs font-semibold text-slate-700 mb-2">
              Active <code className="font-mono">AnimationRulesConfig</code> Guardrail Overrides
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rules.allowPan}
                  onChange={(e) => setRules({ ...rules, allowPan: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>allow_pan</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rules.allowTilt}
                  onChange={(e) => setRules({ ...rules, allowTilt: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>allow_tilt</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rules.allowZoom}
                  onChange={(e) => setRules({ ...rules, allowZoom: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>allow_zoom</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rules.allowTextWritingOnPaper}
                  onChange={(e) =>
                    setRules({ ...rules, allowTextWritingOnPaper: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>allow_text_writing_on_paper</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rules.allowTransitionsOrDissolves}
                  onChange={(e) =>
                    setRules({ ...rules, allowTransitionsOrDissolves: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>allow_transitions_or_dissolves</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rules.forbidIndoorWeatherDebris}
                  onChange={(e) =>
                    setRules({ ...rules, forbidIndoorWeatherDebris: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>forbid_indoor_debris</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(rules.allowCutIns)}
                  onChange={(e) =>
                    setRules({ ...rules, allowCutIns: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>allow_cut_ins</span>
              </label>
            </div>
          </fieldset>
        </section>

        {/* Right: Guardrail & Motion Quality Verdict */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4">
            {validation.valid ? (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    All Production &amp; Continuity Guardrails Passed
                  </h3>
                  <p className="text-xs text-slate-600">
                    Ready for 15-second locked-camera generation.
                  </p>
                </div>
              </>
            ) : (
              <>
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-rose-900">
                    PipelineValidationError Raised ({validation.errors.length})
                  </h3>
                  <p className="text-xs text-rose-700">
                    Generation blocked before API submission.
                  </p>
                </div>
              </>
            )}
          </div>

          {validation.errors.length > 0 && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 space-y-1.5">
              {validation.errors.map((err, i) => (
                <p key={i} className="text-xs font-mono text-rose-900 leading-relaxed">
                  {err}
                </p>
              ))}
            </div>
          )}

          {/* Continuity, Trajectory & Motion Pace Diagnostics */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <p className="font-semibold text-slate-800">
              Continuity, Trajectory &amp; Motion Audit
            </p>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Shot scale · Trajectory</span>
              <span className="font-mono font-semibold text-slate-900">
                {validation.motionAudit.shotScale} · {validation.motionAudit.propTrajectory}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Velocity-damping adverbs</span>
              <span
                className={`font-mono font-semibold ${
                  validation.motionAudit.dampingAdverbs.length === 0
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                {validation.motionAudit.dampingAdverbs.length === 0
                  ? '0 detected (crisp)'
                  : `WARN: ${validation.motionAudit.dampingAdverbs.join(', ')}`}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">3-plane Z-depth &amp; Frame-0 rule</span>
              <span className="font-mono font-semibold text-slate-900">
                {validation.motionAudit.hasThreePlaneDepth &&
                validation.motionAudit.hasFrame0PlateRule
                  ? 'ACTIVE'
                  : 'BASELINE'}
              </span>
            </div>
          </div>

          <ul className="divide-y divide-slate-200 text-xs">
            {validation.checkedGuards.map((guard) => (
              <li key={guard.label} className="py-2 flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-slate-800">{guard.label}</p>
                  <p className="text-slate-500 mt-0.5">{guard.detail}</p>
                </div>
                <span
                  className={`font-mono font-semibold shrink-0 ${
                    guard.passed ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {guard.passed ? 'PASS' : 'BLOCK'}
                </span>
              </li>
            ))}
          </ul>

          {validation.compiledPrompt && (
            <div className="pt-2">
              <p className="text-xs font-semibold text-slate-700 mb-1.5">
                Compiled Output String
              </p>
              <div className="p-3.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed max-h-48 overflow-y-auto">
                {validation.compiledPrompt}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Unified Freddie Voiceover Continuity Cue Sheet */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Unified Freddie Voice-Over Script (<code className="text-sm">--export-vo-script</code>)
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Record or synthesize these 4 lines in a single continuous session so Freddie&rsquo;s
              voice never mutates over the window (07), A/C (08), medicine nightstand (09), or
              sketchbook (12).
            </p>
          </div>
          <button
            type="button"
            onClick={copyUnifiedVoScript}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 self-start"
          >
            {copiedVoScript ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Copied Full Freddie Script</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Continuous VO Script</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
          {voCueSheet.voCues.map((cue) => (
            <div
              key={cue.cutId}
              className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1"
            >
              <p className="font-mono font-semibold text-indigo-700 tabular-nums">
                Cut {cue.cutId} · clip[{cue.clipIndex}] · {cue.timelineWindow}
              </p>
              <p className="text-slate-800 leading-relaxed">&ldquo;{cue.line}&rdquo;</p>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom: Hardened FFmpeg 4K 24fps CFR + Cel Cadence + Unified VO Stem Mixer */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              4K 24fps CFR Mastering, Cel Twos &amp; Unified VO Stem Mixer (
              <code className="text-sm">--vo-tracks</code>)
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
              Mix sliced Freddie VO stems onto ducked room tone (<code className="text-slate-800">volume=0.28 + amix</code>)
              alongside <code className="text-slate-800">--cel-cadence</code> and{' '}
              <code className="text-slate-800">anullsrc</code> silence synthesis.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={addSampleSilentClip}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Silent Clip</span>
            </button>
            <button
              type="button"
              onClick={copyFfmpegCommand}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {copiedCmd ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied FFmpeg Command</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy FFmpeg Command</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="cel-cadence-select"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Cel Cadence (<code className="text-xs">--cel-cadence</code>)
                </label>
                <select
                  id="cel-cadence-select"
                  value={celCadence}
                  onChange={(e) => setCelCadence(e.target.value as CelCadence)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value={CelCadence.TWOS_12IN24}>twos (12fps-in-24fps snap)</option>
                  <option value={CelCadence.ADAPTIVE_TWOS}>
                    adaptive_twos (mpdecimate + twos)
                  </option>
                  <option value={CelCadence.ONES_24FPS}>ones (24fps continuous)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="motion-tighten-select"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Pace Tighten (<code className="text-xs">--motion-tighten</code>)
                </label>
                <select
                  id="motion-tighten-select"
                  value={String(motionTighten)}
                  onChange={(e) => setMotionTighten(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="1">1.00x (Unmodified timing)</option>
                  <option value="1.08">1.08x (Subtle AI lag tighten)</option>
                  <option value="1.12">1.12x (Crisp cel tighten)</option>
                  <option value="1.18">1.18x (Brisk pacing)</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="master-output-path"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Target 4K Master Path (atomic <code className="text-xs">.tmp.mp4</code> swap)
              </label>
              <input
                id="master-output-path"
                type="text"
                value={outputPath}
                onChange={(e) => setOutputPath(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
              {clips.map((clip, index) => {
                const clipMode = clip.speechMode ?? SpeechMode.NONE;
                const effectiveTighten =
                  clipMode === SpeechMode.ONSCREEN_LIP_SYNC ? 1.0 : motionTighten;
                const inSec = clip.trimStartSec ?? 0;
                const outSec = clip.trimEndSec ?? clip.durationSec;
                const trimmedDur = Math.max(0.041667, outSec - inSec);
                return (
                  <div
                    key={clip.id}
                    className="p-3 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-medium text-slate-900 truncate">
                          [{index}] {clip.filename}
                        </p>
                        <p className="text-slate-500 mt-0.5 tabular-nums">
                          {(trimmedDur / effectiveTighten).toFixed(2)}s out ({effectiveTighten.toFixed(2)}x
                          {clipMode === SpeechMode.ONSCREEN_LIP_SYNC ? ' lip-sync locked' : ''}) ·{' '}
                          {clip.hasAudio ? 'Room tone' : 'anullsrc'}
                          {clip.voStemFilename ? ` + ${clip.voStemFilename}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleClipVoStem(clip.id, index)}
                          className={`px-2 py-1 rounded border text-xs font-medium whitespace-nowrap shrink-0 ${
                            clip.voStemFilename
                              ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {clip.voStemFilename ? 'VO Stem On' : '+ Unified VO'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleClipAudio(clip.id)}
                          className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-medium whitespace-nowrap shrink-0"
                        >
                          {clip.hasAudio ? 'Silent' : 'Voiced'}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeClip(clip.id)}
                          disabled={clips.length <= 1}
                          aria-label={`Remove ${clip.filename}`}
                          className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-100">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-slate-600">
                          Clip Speech Mode
                        </span>
                        <select
                          aria-label={`Speech mode for ${clip.filename}`}
                          value={clipMode}
                          onChange={(e) =>
                            updateClipSpeechMode(clip.id, e.target.value as SpeechMode)
                          }
                          className="px-2 py-1 rounded border border-slate-300 bg-white text-xs text-slate-800"
                        >
                          <option value={SpeechMode.NONE}>silent</option>
                          <option value={SpeechMode.OFFSCREEN_VOICEOVER}>offscreen_voiceover</option>
                          <option value={SpeechMode.ONSCREEN_LIP_SYNC}>
                            onscreen_lip_sync (1.00x lock)
                          </option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-slate-600">
                          Trim In (1/24s snap)
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={clip.durationSec}
                          step={0.041667}
                          aria-label={`Trim start seconds for ${clip.filename}`}
                          placeholder="0.000000"
                          value={clip.trimStartSec ?? ''}
                          onChange={(e) =>
                            updateClipTrim(clip.id, 'trimStartSec', e.target.value)
                          }
                          className="px-2 py-1 rounded border border-slate-300 bg-white font-mono text-xs text-slate-800"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-slate-600">
                          Trim Out (1/24s snap)
                        </span>
                        <input
                          type="number"
                          min={0.041667}
                          max={clip.durationSec}
                          step={0.041667}
                          aria-label={`Trim end seconds for ${clip.filename}`}
                          placeholder={clip.durationSec.toFixed(2)}
                          value={clip.trimEndSec ?? ''}
                          onChange={(e) =>
                            updateClipTrim(clip.id, 'trimEndSec', e.target.value)
                          }
                          className="px-2 py-1 rounded border border-slate-300 bg-white font-mono text-xs text-slate-800"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            {ffmpegResult.preview ? (
              <p className="text-xs text-slate-600 tabular-nums">
                Silent fallbacks: {ffmpegResult.preview.silentFallbackCount} · Unified VO stems
                mixed: {ffmpegResult.preview.externalVoCount}
              </p>
            ) : (
              <p className="text-xs text-rose-700 font-medium" role="alert">
                {ffmpegResult.error}
              </p>
            )}
          </div>

          <div className="lg:col-span-7 bg-slate-950 text-slate-100 rounded-lg p-4 overflow-x-auto">
            <p className="text-xs font-mono text-slate-400 mb-2">
              Generated FFmpeg 4K 24.000 fps CFR Command ({celCadence} · {motionTighten.toFixed(2)}x
              · {ffmpegResult.preview?.externalVoCount ?? 0} VO stem)
            </p>
            {ffmpegResult.preview ? (
              <pre className="text-xs font-mono leading-relaxed text-slate-100 whitespace-pre-wrap break-all">
                <code>{ffmpegResult.preview.command}</code>
              </pre>
            ) : (
              <p className="text-xs font-mono text-rose-300">
                Command generation blocked: {ffmpegResult.error}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
