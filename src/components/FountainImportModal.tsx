// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useState } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import {
  SAMPLE_FOUNTAIN_SCENE_030,
  parseFountainSceneToScriptBeats,
} from '../lib/fountainImporter';
import type { ScreenplaySceneSpec, ScriptBeatSpec } from '../lib/movieBibleData';
import { fdxXmlToFountainText, isLikelyFdxXml } from '../lib/scriptcraft/scriptDoc';

const MAX_FOUNTAIN_FILE_BYTES = 2 * 1024 * 1024;

interface FountainImportModalProps {
  isOpen: boolean;
  activeScene: ScreenplaySceneSpec;
  allScenes: ScreenplaySceneSpec[];
  onClose: () => void;
  onApplyBeats: (targetSceneNumber: number, beats: ScriptBeatSpec[], sourceLabel: string) => void;
}

export const FountainImportModal: React.FC<FountainImportModalProps> = ({
  isOpen,
  activeScene,
  allScenes,
  onClose,
  onApplyBeats,
}) => {
  const [targetSceneNum, setTargetSceneNum] = useState<number>(activeScene.sceneNumber);
  const [fountainText, setFountainText] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTargetSceneNum(activeScene.sceneNumber);
      setErrorMsg(null);
    }
  }, [isOpen, activeScene.sceneNumber]);

  if (!isOpen) return null;

  const handleLoadSample030 = () => {
    setTargetSceneNum(30);
    setFountainText(SAMPLE_FOUNTAIN_SCENE_030);
    setErrorMsg(null);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FOUNTAIN_FILE_BYTES) {
      setErrorMsg('Selected file exceeds the 2 MB screenplay text limit.');
      return;
    }
    try {
      const rawContent = await file.text();
      const content =
        file.name.toLowerCase().endsWith('.fdx') || isLikelyFdxXml(rawContent)
          ? fdxXmlToFountainText(rawContent)
          : rawContent;
      setFountainText(content);
      setErrorMsg(null);
    } catch {
      setErrorMsg('Unable to read the selected screenplay file.');
    }
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = fountainText.trim();
    if (!trimmed) {
      setErrorMsg('Paste or upload a non-empty .fountain scene excerpt before importing.');
      return;
    }

    const sceneObj =
      allScenes.find((s) => s.sceneNumber === targetSceneNum) ?? activeScene;
    const parsed = parseFountainSceneToScriptBeats(trimmed, {
      sceneNumber: sceneObj.sceneNumber,
      preferredCharacterKeys: sceneObj.characterKeys,
    });

    if (parsed.scriptBeats.length === 0) {
      setErrorMsg('No dramatic action or dialogue beats were detected in the .fountain input.');
      return;
    }

    onApplyBeats(
      sceneObj.sceneNumber,
      parsed.scriptBeats,
      parsed.slugline ?? `SC ${String(sceneObj.sceneNumber).padStart(3, '0')} .fountain Draft`,
    );
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fountain-modal-title"
      className="fixed inset-0 z-[9000] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-[#0f1624] border border-slate-800 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FileText aria-hidden="true" className="w-4 h-4 text-indigo-400" />
            <h2
              id="fountain-modal-title"
              className="font-display text-base font-semibold text-slate-50"
            >
              Import .fountain Screenplay Scene
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close .fountain importer"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleApply} className="p-6 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex-1 min-w-[220px]">
              <label
                htmlFor="fountain-target-scene"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Target Scene (1–135)
              </label>
              <select
                id="fountain-target-scene"
                value={targetSceneNum}
                onChange={(e) => setTargetSceneNum(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700/80 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
              >
                {allScenes.map((s) => (
                  <option key={s.sceneNumber} value={s.sceneNumber}>
                    SC {String(s.sceneNumber).padStart(3, '0')} — {s.slugline}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/80 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0">
                <Upload aria-hidden="true" className="w-3.5 h-3.5 text-indigo-300" />
                <span>Upload .fountain / .fdx</span>
                <input
                  type="file"
                  accept=".fountain,.fdx,.txt,text/plain,application/xml,text/xml"
                  onChange={(e) => void handleFileUpload(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={handleLoadSample030}
                className="px-3 py-2 text-xs font-medium text-indigo-200 bg-indigo-500/15 border border-indigo-500/35 hover:bg-indigo-500/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Load Sample Scene 030
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="fountain-textarea"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Screenplay Scene Text (.fountain format)
            </label>
            <textarea
              id="fountain-textarea"
              rows={11}
              value={fountainText}
              onChange={(e) => {
                setFountainText(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={`INT. JOHN J. CALLEN'S LAW OFFICE - DAY\n\nCALLEN\nI was saying that the court has appointed me your legal guardian...`}
              className="w-full p-3 text-xs font-mono text-slate-100 placeholder:text-slate-500 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-rose-400">
              {errorMsg}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Compile Theatrical Cuts from .fountain
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
