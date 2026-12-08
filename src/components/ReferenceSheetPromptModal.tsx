// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  type ReferenceSheetChatPromptPackage,
  buildCharacterSheetChatPromptPackage,
  buildSceneSheetChatPromptPackage,
  enrichReferenceSheetDynamicPromptWithGemini,
  listProjectCharacterTargets,
  listProjectLocationTargets,
} from '../lib/referenceSheetPromptBuilder';
import { resolveActiveGeminiApiKey } from '../lib/studioSettingsStore';
import type { ProjectPack } from '../types/projectPack';

interface ReferenceSheetPromptModalProps {
  isOpen: boolean;
  initialMode: 'character' | 'scene';
  initialTargetKey?: string;
  project: ProjectPack;
  aiModelsEnabled?: boolean;
  onClose: () => void;
}

export const ReferenceSheetPromptModal: React.FC<ReferenceSheetPromptModalProps> = ({
  isOpen,
  initialMode,
  initialTargetKey,
  project,
  aiModelsEnabled = true,
  onClose,
}) => {
  const [mode, setMode] = useState<'character' | 'scene'>(initialMode);
  const [selectedCharKey, setSelectedCharKey] = useState<string>('');
  const [selectedLocKey, setSelectedLocKey] = useState<string>('');
  const [enrichedOverride, setEnrichedOverride] =
    useState<ReferenceSheetChatPromptPackage | null>(null);
  const [isEnriching, setIsEnriching] = useState(false);
  const [copiedPart, setCopiedPart] = useState<'combined' | 'dynamic' | 'static' | null>(null);
  const enrichAbortRef = useRef<AbortController | null>(null);

  const characterTargets = useMemo(() => listProjectCharacterTargets(project), [project]);
  const locationTargets = useMemo(() => listProjectLocationTargets(project), [project]);

  useEffect(() => {
    if (!isOpen) {
      enrichAbortRef.current?.abort();
      setIsEnriching(false);
      return;
    }
    setMode(initialMode);
    setEnrichedOverride(null);
    setCopiedPart(null);

    if (initialMode === 'character') {
      const match =
        characterTargets.find((c) => c.characterKey === initialTargetKey)?.characterKey ??
        characterTargets[0]?.characterKey ??
        '';
      setSelectedCharKey(match);
      if (!selectedLocKey && locationTargets[0]) {
        setSelectedLocKey(locationTargets[0].locationKey);
      }
    } else {
      const match =
        locationTargets.find((l) => l.locationKey === initialTargetKey)?.locationKey ??
        locationTargets[0]?.locationKey ??
        '';
      setSelectedLocKey(match);
      if (!selectedCharKey && characterTargets[0]) {
        setSelectedCharKey(characterTargets[0].characterKey);
      }
    }
  }, [isOpen, initialMode, initialTargetKey, characterTargets, locationTargets]);

  const basePackage = useMemo<ReferenceSheetChatPromptPackage | null>(() => {
    if (!isOpen) return null;
    if (mode === 'character') {
      const target = selectedCharKey || characterTargets[0]?.characterKey;
      if (!target) return null;
      return buildCharacterSheetChatPromptPackage(project, target);
    }
    const target = selectedLocKey || locationTargets[0]?.locationKey;
    if (!target) return null;
    return buildSceneSheetChatPromptPackage(project, target);
  }, [isOpen, mode, selectedCharKey, selectedLocKey, characterTargets, locationTargets, project]);

  const activePackage =
    enrichedOverride &&
    basePackage &&
    enrichedOverride.kind === basePackage.kind &&
    enrichedOverride.targetKey === basePackage.targetKey
      ? enrichedOverride
      : basePackage;

  useEffect(() => {
    return () => {
      enrichAbortRef.current?.abort();
    };
  }, []);

  if (!isOpen || !activePackage) return null;

  const canUseAiModels = aiModelsEnabled && Boolean(resolveActiveGeminiApiKey().apiKey);

  const handleCopy = async (part: 'combined' | 'dynamic' | 'static', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPart(part);
      window.setTimeout(() => setCopiedPart(null), 2200);
    } catch {
      // Clipboard restricted fallback ignored silently
    }
  };

  const handleEnrichDynamicHalf = async () => {
    if (!basePackage || isEnriching || !canUseAiModels) return;
    enrichAbortRef.current?.abort();
    const controller = new AbortController();
    enrichAbortRef.current = controller;

    setIsEnriching(true);
    try {
      const enriched = await enrichReferenceSheetDynamicPromptWithGemini(basePackage, project);
      if (!controller.signal.aborted) {
        setEnrichedOverride(enriched);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsEnriching(false);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reference Sheet Prompt and Static PDF Builder Code"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#22304a] bg-[#0c121e] text-slate-100">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1d2940] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Reference Sheet Prompt + Frozen Universal PDF Code
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Dynamic screenplay visual brief paired with 100% static Letter-Landscape Python/HTML PDF builder code
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleCopy('combined', activePackage.combinedCopyForChatText)
              }
              className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300 whitespace-nowrap shrink-0"
            >
              {copiedPart === 'combined'
                ? 'Copied Full Prompt + Code'
                : 'Copy for Chat (Prompt + Static Code)'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#25344f] bg-[#121a2b] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-[#182338] hover:text-white whitespace-nowrap shrink-0"
            >
              Close
            </button>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1d2940] bg-[#090e18] px-6 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-[#1f2c44] bg-[#0f1624] p-1">
              <button
                type="button"
                onClick={() => {
                  enrichAbortRef.current?.abort();
                  setIsEnriching(false);
                  setMode('character');
                  setEnrichedOverride(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'character'
                    ? 'bg-amber-400/15 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Character Sheet + Code
              </button>
              <button
                type="button"
                onClick={() => {
                  enrichAbortRef.current?.abort();
                  setIsEnriching(false);
                  setMode('scene');
                  setEnrichedOverride(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'scene'
                    ? 'bg-amber-400/15 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Scene & 360° Sheet + Code
              </button>
            </div>

            {mode === 'character' ? (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span className="text-slate-400">Character:</span>
                <select
                  aria-label="Select Character for Reference Sheet Prompt"
                  value={selectedCharKey}
                  onChange={(e) => {
                    enrichAbortRef.current?.abort();
                    setIsEnriching(false);
                    setSelectedCharKey(e.target.value);
                    setEnrichedOverride(null);
                  }}
                  className="rounded-lg border border-[#24324c] bg-[#11192a] px-3 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                >
                  {characterTargets.map((c) => (
                    <option key={c.characterKey} value={c.characterKey}>
                      {c.characterName} ({c.lookCount} {c.lookCount === 1 ? 'look' : 'looks'} ·{' '}
                      {c.sceneCount} scenes)
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span className="text-slate-400">Location:</span>
                <select
                  aria-label="Select Location for Reference Sheet Prompt"
                  value={selectedLocKey}
                  onChange={(e) => {
                    enrichAbortRef.current?.abort();
                    setIsEnriching(false);
                    setSelectedLocKey(e.target.value);
                    setEnrichedOverride(null);
                  }}
                  className="rounded-lg border border-[#24324c] bg-[#11192a] px-3 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                >
                  {locationTargets.map((l) => (
                    <option key={l.locationKey} value={l.locationKey}>
                      {l.locationName} ({l.plateCount} {l.plateCount === 1 ? 'plate' : 'plates'} ·{' '}
                      {l.sceneCount} scenes)
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="flex items-center gap-3">
            {canUseAiModels && (
              <button
                type="button"
                disabled={isEnriching}
                onClick={handleEnrichDynamicHalf}
                className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-400/20 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isEnriching
                  ? 'Refining Dynamic Brief...'
                  : activePackage.usedGeminiEnrichment
                    ? 'Dynamic Brief Refined with Gemini'
                    : 'Refine Dynamic Brief with Gemini'}
              </button>
            )}
            <span className="text-xs text-slate-400 tabular-nums">
              {activePackage.sceneNumbers.length} linked scenes · Static PDF code locked
            </span>
          </div>
        </div>

        {/* Two-Pane Body: Dynamic Prompt Half vs. 100% Static Frozen PDF Code Half */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-6 lg:grid-cols-2">
          {/* Pane 1: Dynamic Prompt Half */}
          <div className="flex flex-col rounded-lg border border-[#1e2b44] bg-[#090d16]">
            <div className="flex items-center justify-between gap-2 border-b border-[#1b273d] px-4 py-2.5">
              <div>
                <h3 className="text-xs font-semibold text-slate-200">
                  1. Dynamic Screenplay Brief ({activePackage.targetTitle})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Outfits, eras, lighting clocks, 360° 4-wall passes &amp; #FAF5E8 props
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('dynamic', activePackage.dynamicPromptHalf)}
                className="rounded-md border border-[#263552] bg-[#121a2b] px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
              >
                {copiedPart === 'dynamic' ? 'Copied Brief' : 'Copy Brief Only'}
              </button>
            </div>
            <pre className="max-h-[52vh] flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap">
              {activePackage.dynamicPromptHalf}
            </pre>
          </div>

          {/* Pane 2: 100% Static Frozen PDF Builder Code */}
          <div className="flex flex-col rounded-lg border border-[#1e2b44] bg-[#090d16]">
            <div className="flex items-center justify-between gap-2 border-b border-[#1b273d] px-4 py-2.5">
              <div>
                <h3 className="text-xs font-semibold text-slate-200">
                  2. Frozen Static Universal PDF Builder Code
                </h3>
                <p className="text-[11px] text-slate-400">
                  Byte-identical constant · Letter Landscape · 114mm #FAF5E8 frame · Page-1 Index
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('static', activePackage.staticPdfCodeHalf)}
                className="rounded-md border border-[#263552] bg-[#121a2b] px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
              >
                {copiedPart === 'static' ? 'Copied Static Code' : 'Copy Code Only'}
              </button>
            </div>
            <pre className="max-h-[52vh] flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-emerald-200/90 whitespace-pre">
              {activePackage.staticPdfCodeHalf}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
