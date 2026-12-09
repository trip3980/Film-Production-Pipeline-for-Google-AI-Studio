// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useState } from 'react';
import {
  DIRECTOR_FRAMING_PRESETS,
  type DirectorFramingPresetId,
  type InsertDirectorShotParams,
} from '../lib/directorOverrides';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import { SpeechMode } from '../lib/pipelineRules';

interface AddShotPromptModalProps {
  isOpen: boolean;
  scenePackage: CompiledSceneFlowPackage;
  onClose: () => void;
  onAppendShot: (params: InsertDirectorShotParams) => void;
}

export const AddShotPromptModal: React.FC<AddShotPromptModalProps> = ({
  isOpen,
  scenePackage,
  onClose,
  onAppendShot,
}) => {
  const [mode, setMode] = useState<'GUIDED' | 'CUSTOM_PROMPT'>('GUIDED');
  const [title, setTitle] = useState('');
  const [shotPurpose, setShotPurpose] = useState('CUSTOM_DIRECTOR_COVERAGE_BEAT');
  const [framingPreset, setFramingPreset] = useState<DirectorFramingPresetId>('MCU_50MM');
  const [characterHandle, setCharacterHandle] = useState<string>('');
  const [roomRefOverride, setRoomRefOverride] = useState<string>('');
  const [propRefHint, setPropRefHint] = useState<string>('');
  const [actionText, setActionText] = useState('');
  const [speechMode, setSpeechMode] = useState<SpeechMode>(SpeechMode.NONE);
  const [dialogueOrVoLine, setDialogueOrVoLine] = useState('');
  const [editorialDurationSec, setEditorialDurationSec] = useState<number>(4.5);
  const [trackRole, setTrackRole] = useState<'V1_PRIMARY' | 'V2_CUTAWAY'>('V1_PRIMARY');
  const [customFlowPromptText, setCustomFlowPromptText] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const roadmap = scenePackage.roadmap;

  useEffect(() => {
    if (!isOpen) return;
    setValidationError(null);
    setTitle('');
    setShotPurpose('CUSTOM_DIRECTOR_COVERAGE_BEAT');
    setFramingPreset('MCU_50MM');
    setCharacterHandle(roadmap.characterIngredients[0]?.handle ?? '');
    setRoomRefOverride(roadmap.primarySceneIngredient.refId);
    setPropRefHint('');
    setActionText('');
    setSpeechMode(SpeechMode.NONE);
    setDialogueOrVoLine('');
    setEditorialDurationSec(4.5);
    setTrackRole('V1_PRIMARY');
    setCustomFlowPromptText('');
  }, [isOpen, roadmap]);

  if (!isOpen) return null;

  const nextShotNumber = scenePackage.totalCuts + 1;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'GUIDED' && !actionText.trim()) {
      setValidationError('Enter a physical action beat for the new shot.');
      return;
    }
    if (mode === 'CUSTOM_PROMPT' && !customFlowPromptText.trim()) {
      setValidationError('Paste or write your custom Google Flow prompt.');
      return;
    }

    const effectiveAction =
      mode === 'CUSTOM_PROMPT'
        ? actionText.trim() || customFlowPromptText.trim().split('\n')[0].slice(0, 180)
        : actionText.trim();

    onAppendShot({
      title:
        title.trim() ||
        `Custom Shot ${String(nextShotNumber).padStart(2, '0')} (${scenePackage.sceneCode})`,
      shotPurpose: shotPurpose.trim() || 'CUSTOM_DIRECTOR_COVERAGE_BEAT',
      framingPreset,
      characterHandle: characterHandle ? (characterHandle as `@${string}`) : null,
      roomRefOverride: roomRefOverride || null,
      propRefHint: propRefHint || null,
      actionText: effectiveAction,
      speechMode,
      dialogueOrVoLine: dialogueOrVoLine.trim(),
      editorialDurationSec,
      trackRole,
      roadmap,
      editorialLens: scenePackage.editorialLens,
      pacingMode: scenePackage.scenePacingMode,
      customFlowPromptText: mode === 'CUSTOM_PROMPT' ? customFlowPromptText.trim() : null,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Add Shot ${nextShotNumber} to ${scenePackage.sceneCode}`}
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#22304a] bg-[#0c121e] text-slate-100">
        <div className="flex items-center justify-between gap-4 border-b border-[#1d2940] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              + Add Shot / Prompt to {scenePackage.sceneCode} (Shot{' '}
              {String(nextShotNumber).padStart(2, '0')})
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Automatically updates the Shot Deck, 1-Click Combined Scene Prompt, and Premiere 24fps
              XML
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#25344f] bg-[#121a2b] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-6">
          <div className="flex items-center gap-1 rounded-lg border border-[#1f2c44] bg-[#090d16] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('GUIDED');
                setValidationError(null);
              }}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'GUIDED'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Guided @Ingredient Beat Builder
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('CUSTOM_PROMPT');
                setValidationError(null);
              }}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'CUSTOM_PROMPT'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Paste / Write Custom Flow Prompt
            </button>
          </div>

          {validationError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3.5 py-2 text-xs text-rose-200"
            >
              {validationError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-shot-title"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Shot Title
              </label>
              <input
                id="add-shot-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`Shot ${String(nextShotNumber).padStart(2, '0')} — Custom Coverage`}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="add-shot-framing"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Lens &amp; Framing Preset
              </label>
              <select
                id="add-shot-framing"
                value={framingPreset}
                onChange={(e) => setFramingPreset(e.target.value as DirectorFramingPresetId)}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                {DIRECTOR_FRAMING_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="add-shot-char"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Character @Handle (Max 1)
              </label>
              <select
                id="add-shot-char"
                value={characterHandle}
                onChange={(e) => setCharacterHandle(e.target.value)}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">None (Character-Free Plate)</option>
                {roadmap.characterIngredients.map((c) => (
                  <option key={c.handle} value={c.handle}>
                    {c.handle} — {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="add-shot-room"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Scene / Room Plate
              </label>
              <select
                id="add-shot-room"
                value={roomRefOverride}
                onChange={(e) => setRoomRefOverride(e.target.value)}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                {[roadmap.primarySceneIngredient, ...roadmap.subRoomSceneIngredients].map((r) => (
                  <option key={r.refId} value={r.refId}>
                    {r.handle} — {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="add-shot-prop"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Optional Prop @Handle
              </label>
              <select
                id="add-shot-prop"
                value={propRefHint}
                onChange={(e) => setPropRefHint(e.target.value)}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">None</option>
                {roadmap.propIngredients.map((p) => (
                  <option key={p.refId} value={p.refId}>
                    {p.handle} — {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {mode === 'GUIDED' ? (
            <>
              <div>
                <label
                  htmlFor="add-shot-action"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  Physical Action Beat (1.0x Real-Time Motion)
                </label>
                <textarea
                  id="add-shot-action"
                  rows={3}
                  value={actionText}
                  onChange={(e) => setActionText(e.target.value)}
                  placeholder="Describe the concrete physical action inside the locked environment plate..."
                  className="w-full rounded-lg border border-[#24324c] bg-[#090d16] p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="add-shot-speech"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Speech / Voiceover Mode
                  </label>
                  <select
                    id="add-shot-speech"
                    value={speechMode}
                    onChange={(e) => setSpeechMode(e.target.value as SpeechMode)}
                    className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value={SpeechMode.NONE}>Silent / Ambient Room Tone Only</option>
                    <option value={SpeechMode.ONSCREEN_LIP_SYNC}>Onscreen Lip-Sync Dialogue</option>
                    <option value={SpeechMode.OFFSCREEN_VOICEOVER}>
                      Offscreen Voiceover (Mouth Closed in Flow)
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="add-shot-line"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Dialogue or Editorial VO Line (Quote-Sanitized)
                  </label>
                  <input
                    id="add-shot-line"
                    type="text"
                    disabled={speechMode === SpeechMode.NONE}
                    value={dialogueOrVoLine}
                    onChange={(e) => setDialogueOrVoLine(e.target.value)}
                    placeholder={
                      speechMode === SpeechMode.NONE
                        ? 'Select Onscreen or VO mode to enter line'
                        : 'Spoken or voiceover line...'
                    }
                    className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 disabled:opacity-45 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            </>
          ) : (
            <div>
              <label
                htmlFor="add-shot-custom-prompt"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Custom Google Flow Prompt (Included Verbatim in Shot Card &amp; Combined Scene
                Prompt)
              </label>
              <textarea
                id="add-shot-custom-prompt"
                rows={6}
                value={customFlowPromptText}
                onChange={(e) => setCustomFlowPromptText(e.target.value)}
                placeholder="STYLE & CAMERA: ...&#10;CHARACTER & SCENE INGREDIENTS: ...&#10;TIMING & ACTION: ...&#10;AUDIO: ...&#10;NEGATIVE LOCK: ..."
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="add-shot-duration"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Premiere Select Duration (s)
              </label>
              <input
                id="add-shot-duration"
                type="number"
                min={1.5}
                max={13.5}
                step={0.5}
                value={editorialDurationSec}
                onChange={(e) => setEditorialDurationSec(Number(e.target.value) || 4.5)}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="add-shot-track"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Premiere Video Track
              </label>
              <select
                id="add-shot-track"
                value={trackRole}
                onChange={(e) => setTrackRole(e.target.value as 'V1_PRIMARY' | 'V2_CUTAWAY')}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="V1_PRIMARY">V1 Primary Narrative Track</option>
                <option value="V2_CUTAWAY">V2 Cutaway / Insert Track</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="add-shot-purpose"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Editorial Purpose Note
              </label>
              <input
                id="add-shot-purpose"
                type="text"
                value={shotPurpose}
                onChange={(e) => setShotPurpose(e.target.value)}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#1d2940] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#25344f] bg-[#121a2b] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
            >
              Append Shot {String(nextShotNumber).padStart(2, '0')} to Scene
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
