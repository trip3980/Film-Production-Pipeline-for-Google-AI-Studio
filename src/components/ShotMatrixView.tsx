// SPDX-License-Identifier: Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, Search } from 'lucide-react';
import {
  CelCadence,
  CutAnimationSpec,
  DEFAULT_ANIMATION_RULES,
  PropTrajectoryMode,
  PromptProfile,
  SCENE_01_17_CUTS,
  SpeechMode,
  validateAndCompileCutPrompt,
} from '../lib/pipelineRules';

interface ShotMatrixViewProps {
  onOpenCutInValidator: (cut: CutAnimationSpec) => void;
}

const SPEECH_LABELS: Record<SpeechMode, string> = {
  [SpeechMode.NONE]: 'Silent visual cut',
  [SpeechMode.ONSCREEN_LIP_SYNC]: 'On-screen lip-sync',
  [SpeechMode.OFFSCREEN_VOICEOVER]: 'Unified VO stem',
};

const CADENCE_LABELS: Record<CelCadence, string> = {
  [CelCadence.TWOS_12IN24]: 'twos (12fps-in-24fps cel snap)',
  [CelCadence.ADAPTIVE_TWOS]: 'adaptive_twos (mpdecimate + twos)',
  [CelCadence.ONES_24FPS]: 'ones (24fps atmospheric)',
};

const TRAJECTORY_LABELS: Record<PropTrajectoryMode, string> = {
  [PropTrajectoryMode.STATIC_IN_PLACE]: 'static_in_place (anchored)',
  [PropTrajectoryMode.RETAINED_IN_HAND]: 'retained_in_hand (gripped through 15s)',
  [PropTrajectoryMode.EXIT_FRAME_CLEAN]: 'exit_frame_clean (exits border, stays out)',
  [PropTrajectoryMode.ENTER_FROM_OFFSCREEN]: 'enter_from_offscreen (empty Frame 0 -> fast drop)',
  [PropTrajectoryMode.HAND_PUPPETED_ARC]: 'hand_puppeted_arc (gripped pretend-flight swoop)',
};

export function ShotMatrixView({ onOpenCutInValidator }: ShotMatrixViewProps) {
  const [selectedCutId, setSelectedCutId] = useState<string>('10D');
  const [query, setQuery] = useState<string>('');
  const [speechFilter, setSpeechFilter] = useState<'all' | SpeechMode>('all');
  const [profile, setProfile] = useState<PromptProfile>(PromptProfile.ENRICHED_GHIBLI);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const filteredCuts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SCENE_01_17_CUTS.filter((cut) => {
      if (speechFilter !== 'all' && cut.speechMode !== speechFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        cut.cutId,
        cut.title,
        cut.singleKeyframeRef,
        cut.actionPrompt,
        cut.spokenLine ?? '',
        cut.canonicalRoomRef,
        cut.shotScale,
        cut.propTrajectory,
        cut.frame0PlateRule,
        cut.depthStaging.foreground,
        cut.depthStaging.midground,
        cut.depthStaging.background,
        ...cut.canonicalPropRefs,
        ...cut.characterLookRefs,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query, speechFilter]);

  const activeCut =
    SCENE_01_17_CUTS.find((c) => c.cutId === selectedCutId) ??
    filteredCuts[0] ??
    SCENE_01_17_CUTS[0];

  const compiledActive = useMemo(
    () =>
      validateAndCompileCutPrompt({
        cutId: activeCut.cutId,
        actionPrompt: activeCut.actionPrompt,
        spokenLine: activeCut.spokenLine,
        speechMode: activeCut.speechMode,
        voiceProfileId: activeCut.voiceProfileId,
        imageRefs: [activeCut.singleKeyframeRef],
        framingLens: activeCut.framingLens,
        shotScale: activeCut.shotScale,
        isInterior: activeCut.isInterior,
        propTrajectory: activeCut.propTrajectory,
        frame0PlateRule: activeCut.frame0PlateRule,
        depthStaging: activeCut.depthStaging,
        timedBeats: activeCut.timedBeats,
        microActingNote: activeCut.microActingNote,
        recommendedCelCadence: activeCut.recommendedCelCadence,
        rules: { ...DEFAULT_ANIMATION_RULES, promptProfile: profile },
      }),
    [activeCut, profile],
  );

  async function handleCopyCompiledPrompt() {
    if (!compiledActive.compiledPrompt) return;
    try {
      await navigator.clipboard.writeText(compiledActive.compiledPrompt);
      setCopiedPrompt(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      setCopiedPrompt(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            Scene 01 — 17-Cut Continuity, Prop Trajectory &amp; Depth Matrix
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Inspect <code className="text-xs">ShotScale</code> stepping,{' '}
            <code className="text-xs">PropTrajectoryMode</code> frame-exit rules, Frame-0 plate
            hygiene, and 3-plane Z-depth across all 17 cuts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <label htmlFor="cut-matrix-search" className="sr-only">
              Search cuts by ID, trajectory, prop, depth plane, or dialogue
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="cut-matrix-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search cut, snoopy, cat, exit..."
              className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-56"
            />
          </div>

          <label htmlFor="speech-mode-filter" className="sr-only">
            Filter by speech mode
          </label>
          <select
            id="speech-mode-filter"
            value={speechFilter}
            onChange={(e) => setSpeechFilter(e.target.value as 'all' | SpeechMode)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All dialogue modes (17)</option>
            <option value={SpeechMode.NONE}>Silent visual cuts (11)</option>
            <option value={SpeechMode.OFFSCREEN_VOICEOVER}>Off-screen Freddie VO (4)</option>
            <option value={SpeechMode.ONSCREEN_LIP_SYNC}>On-screen lip-sync (2)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-4 pr-3 w-16">Cut</th>
                  <th className="py-3 px-3">Shot Title, Scale &amp; Trajectory</th>
                  <th className="py-3 px-3">Cadence</th>
                  <th className="py-3 pl-3 pr-4">Audio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredCuts.map((cut) => {
                  const selected = cut.cutId === activeCut.cutId;
                  return (
                    <tr
                      key={cut.cutId}
                      className={`transition-colors ${
                        selected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 pl-4 pr-3 font-mono text-xs font-semibold text-slate-900 tabular-nums align-top">
                        <button
                          type="button"
                          onClick={() => setSelectedCutId(cut.cutId)}
                          aria-pressed={selected}
                          className="text-left underline-offset-2 hover:underline focus:outline-none focus:underline whitespace-nowrap"
                        >
                          Cut {cut.cutId}
                        </button>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <button
                          type="button"
                          onClick={() => setSelectedCutId(cut.cutId)}
                          className="text-left group block w-full"
                        >
                          <span className="block font-medium text-slate-900 group-hover:text-indigo-700">
                            {cut.title}
                          </span>
                          <span className="block text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                            {cut.shotScale} · {cut.propTrajectory} · {cut.framingLens}
                          </span>
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700 align-top whitespace-nowrap">
                        {cut.recommendedCelCadence}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-xs text-slate-600 align-top whitespace-nowrap">
                        {SPEECH_LABELS[cut.speechMode]}
                      </td>
                    </tr>
                  );
                })}
                {filteredCuts.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-sm text-slate-500">
                      No Scene 01 cuts match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-6 xl:sticky xl:top-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <p className="text-xs font-mono text-indigo-700 font-semibold tabular-nums">
                CUT {activeCut.cutId} · {activeCut.shotScale} · {activeCut.framingLens} ·{' '}
                {CADENCE_LABELS[activeCut.recommendedCelCadence]}
              </p>
              <h3 className="mt-1 text-base font-semibold text-slate-900">{activeCut.title}</h3>
              <p className="mt-0.5 text-xs text-slate-500 font-mono">
                Anchor: {activeCut.singleKeyframeRef} · Room: {activeCut.canonicalRoomRef}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onOpenCutInValidator(activeCut)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <span>Test in Validator</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Frame-0 Keyframe Hygiene & Prop Trajectory Coding Language */}
          <div className="space-y-1.5 text-xs">
            <p className="font-semibold text-slate-800">
              Prop Trajectory Code &amp; Frame-0 Keyframe Hygiene
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-slate-700">
              <p className="font-mono text-slate-900">
                prop_trajectory = &quot;{TRAJECTORY_LABELS[activeCut.propTrajectory]}&quot;
                {activeCut.exitOrEntryVector
                  ? ` · vector="${activeCut.exitOrEntryVector}"`
                  : ''}
              </p>
              <p className="leading-relaxed">
                <span className="font-semibold text-slate-900">Frame-0 Plate Rule: </span>
                {activeCut.frame0PlateRule}
              </p>
            </div>
          </div>

          {/* 3-Plane Z-Depth Breakdown */}
          <div className="space-y-2 text-xs">
            <p className="font-semibold text-slate-800">
              3-Plane Z-Depth Staging &amp; Environmental Clock
            </p>
            <dl className="grid grid-cols-1 gap-1.5 text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div>
                <dt className="inline font-semibold text-slate-900">Foreground: </dt>
                <dd className="inline">{activeCut.depthStaging.foreground}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-900">Midground: </dt>
                <dd className="inline">{activeCut.depthStaging.midground}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-900">Background: </dt>
                <dd className="inline">{activeCut.depthStaging.background}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-900">Ambient Clock: </dt>
                <dd className="inline">{activeCut.depthStaging.environmentalClock}</dd>
              </div>
            </dl>
          </div>

          {/* Timestamped 15s Micro-Beats */}
          <div className="space-y-2 text-xs">
            <p className="font-semibold text-slate-800">
              Timestamped 15-Second Beats &amp; Secondary Overlap
            </p>
            <ul className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {activeCut.timedBeats.map((beat) => (
                <li key={beat.window} className="px-3 py-2 flex items-start gap-3">
                  <span className="font-mono font-semibold text-indigo-700 shrink-0 tabular-nums">
                    [{beat.window}]
                  </span>
                  <div className="min-w-0">
                    <span className="font-mono text-slate-500 mr-1.5">{beat.phase}:</span>
                    <span className="text-slate-800">{beat.instruction}</span>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-slate-600">
              <span className="font-semibold text-slate-800">Continuity / acting note:</span>{' '}
              {activeCut.microActingNote}
            </p>
          </div>

          {/* Compiled Prompt with Enriched vs Baseline Switcher */}
          <div className="pt-3 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div
                role="group"
                aria-label="Prompt compilation profile"
                className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setProfile(PromptProfile.ENRICHED_GHIBLI)}
                  aria-pressed={profile === PromptProfile.ENRICHED_GHIBLI}
                  className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 ${
                    profile === PromptProfile.ENRICHED_GHIBLI
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Enriched Ghibli (Trajectory + Beats)
                </button>
                <button
                  type="button"
                  onClick={() => setProfile(PromptProfile.BASELINE)}
                  aria-pressed={profile === PromptProfile.BASELINE}
                  className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 ${
                    profile === PromptProfile.BASELINE
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Baseline Single-Line
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopyCompiledPrompt}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 whitespace-nowrap shrink-0"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Prompt</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed max-h-48 overflow-y-auto">
              {compiledActive.compiledPrompt}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
