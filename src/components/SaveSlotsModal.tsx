// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useRef, useState } from 'react';
import {
  type SaveSlotRecord,
  type StudioWorkspaceSnapshot,
  createNewNamedSaveSlot,
  deleteOrClearSaveSlot,
  duplicateSaveSlot,
  exportSaveSlotToJson,
  listAllSaveSlots,
  loadWorkspaceFromSlot,
  parseImportedSaveSlotJson,
  renameSaveSlot,
  saveWorkspaceToSlot,
} from '../lib/saveSlotStore';

interface SaveSlotsModalProps {
  isOpen: boolean;
  currentSnapshot: StudioWorkspaceSnapshot;
  onClose: () => void;
  onLoadSnapshot: (snapshot: StudioWorkspaceSnapshot, label: string) => void;
  onDownloadTextFile: (filename: string, text: string, mimeType: string) => void;
}

function formatSlotTimestamp(iso: string | null): string {
  if (!iso) return 'Empty Slot';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export const SaveSlotsModal: React.FC<SaveSlotsModalProps> = ({
  isOpen,
  currentSnapshot,
  onClose,
  onLoadSnapshot,
  onDownloadTextFile,
}) => {
  const [autoSaveRecord, setAutoSaveRecord] = useState<SaveSlotRecord | null>(null);
  const [namedSlots, setNamedSlots] = useState<SaveSlotRecord[]>([]);
  const [editingNames, setEditingNames] = useState<Record<string, string>>({});
  const [newSlotName, setNewSlotName] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshSlots = async () => {
    const res = await listAllSaveSlots();
    setAutoSaveRecord(res.autoSaveRecord);
    setNamedSlots(res.namedSlots);
    const namesMap: Record<string, string> = {};
    for (const s of res.namedSlots) {
      namesMap[s.slotId] = s.saveName;
    }
    setEditingNames(namesMap);
  };

  useEffect(() => {
    if (!isOpen) return;
    setStatusNote(null);
    void refreshSlots();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSaveHere = async (slot: SaveSlotRecord) => {
    const typedName = editingNames[slot.slotId]?.trim();
    const cleanName =
      typedName && !typedName.endsWith('— Empty')
        ? typedName
        : `${currentSnapshot.projects.find((p) => p.projectId === currentSnapshot.activeProjectId)?.projectTitle ?? 'Project'} — SC ${String(currentSnapshot.selectedSceneNumber).padStart(3, '0')}`;
    const saved = await saveWorkspaceToSlot({
      slotId: slot.slotId,
      saveName: cleanName,
      snapshot: currentSnapshot,
    });
    setStatusNote(`Saved current studio workspace to ${saved.slotLabel} (“${saved.saveName}”).`);
    await refreshSlots();
  };

  const handleLoadSlot = async (slotId: string, label: string) => {
    const loaded = await loadWorkspaceFromSlot(slotId);
    if (!loaded) {
      setStatusNote(`${label} is currently empty.`);
      return;
    }
    onLoadSnapshot(loaded, label);
    onClose();
  };

  const handleRenameBlur = async (slot: SaveSlotRecord) => {
    const draft = (editingNames[slot.slotId] ?? '').trim();
    if (!draft || draft === slot.saveName) return;
    await renameSaveSlot(slot.slotId, draft);
    await refreshSlots();
  };

  const handleDuplicate = async (slotId: string) => {
    const dup = await duplicateSaveSlot(slotId);
    if (dup) {
      setStatusNote(`Duplicated into ${dup.slotLabel} (“${dup.saveName}”).`);
      await refreshSlots();
    }
  };

  const handleDeleteOrClear = async (slot: SaveSlotRecord) => {
    await deleteOrClearSaveSlot(slot.slotId);
    setStatusNote(`Cleared ${slot.slotLabel}.`);
    await refreshSlots();
  };

  const handleCreateNewSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await createNewNamedSaveSlot({
      saveName:
        newSlotName.trim() ||
        `Director Cut — SC ${String(currentSnapshot.selectedSceneNumber).padStart(3, '0')}`,
      snapshot: currentSnapshot,
    });
    setNewSlotName('');
    setStatusNote(`Created ${created.slotLabel} (“${created.saveName}”).`);
    await refreshSlots();
  };

  const handleExportJson = (slot: SaveSlotRecord) => {
    if (!slot.snapshot) return;
    const json = exportSaveSlotToJson(slot);
    const safeSlug = slot.saveName.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 48);
    onDownloadTextFile(
      `${slot.slotId}_${safeSlug || 'SaveSlot'}.json`,
      json,
      'application/json;charset=utf-8',
    );
  };

  const handleImportJsonFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = parseImportedSaveSlotJson(raw);
      const created = await createNewNamedSaveSlot({
        saveName: parsed.saveName,
        snapshot: parsed.snapshot,
      });
      setStatusNote(`Imported save file into ${created.slotLabel} (“${created.saveName}”).`);
      await refreshSlots();
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Could not import Save File (.json).');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Save and Load Studio Slots"
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#22304a] bg-[#0c121e] text-slate-100">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1d2940] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Save / Load Studio Slots (IndexedDB Vault)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Instant video-game save slots for all projects, custom scene cuts, and completion
              progress — zero 5 MB localStorage cap
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportJsonFile(e.target.files?.[0])}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-[#263552] bg-[#121a2b] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#182338] whitespace-nowrap shrink-0"
            >
              Load Save File (.json)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#25344f] bg-[#121a2b] px-3 py-2 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              Close
            </button>
          </div>
        </div>

        {statusNote && (
          <div
            role="status"
            className="mx-6 mt-4 rounded-lg border border-indigo-500/40 bg-indigo-950/50 px-4 py-2.5 text-xs text-indigo-200"
          >
            {statusNote}
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {/* Continuous Auto-Save Card */}
          <div className="rounded-xl border border-emerald-500/30 bg-[#090e18] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs text-emerald-300">
                  <span className="font-semibold">Auto-Save Slot</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-400 tabular-nums">
                    {autoSaveRecord
                      ? formatSlotTimestamp(autoSaveRecord.savedAtIso)
                      : 'Active in current session'}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-white">
                  {autoSaveRecord
                    ? `${autoSaveRecord.projectTitle} — SC ${String(autoSaveRecord.activeSceneNumber).padStart(3, '0')} (${autoSaveRecord.activeSceneSlugline})`
                    : 'Automatic continuous IndexedDB checkpoint'}
                </p>
                {autoSaveRecord && (
                  <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                    {autoSaveRecord.totalScenes} Scenes ·{' '}
                    {autoSaveRecord.totalCustomCuts.toLocaleString()} Total Cuts ·{' '}
                    {autoSaveRecord.totalCustomEditedScenes} Custom Scene Edits ·{' '}
                    {autoSaveRecord.totalCompletedShots} Rendered
                  </p>
                )}
              </div>

              {autoSaveRecord && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleLoadSlot('autosave', 'Auto-Save')}
                    className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 whitespace-nowrap shrink-0"
                  >
                    Load Auto-Save
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDuplicate('autosave')}
                    className="rounded-lg border border-[#263552] bg-[#121a2b] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#182338] whitespace-nowrap shrink-0"
                  >
                    Copy to Slot
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportJson(autoSaveRecord)}
                    className="rounded-lg border border-[#263552] bg-[#121a2b] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#182338] whitespace-nowrap shrink-0"
                  >
                    Download (.json)
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* + New Save Slot Quick Creator */}
          <form
            onSubmit={handleCreateNewSlot}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-[#1e2b44] bg-[#090d16] p-3.5"
          >
            <input
              type="text"
              aria-label="New Save Slot Name"
              value={newSlotName}
              onChange={(e) => setNewSlotName(e.target.value)}
              placeholder="Name a new checkpoint (e.g. Before Act II Trim Pass)..."
              className="min-w-[220px] flex-1 rounded-lg border border-[#24324c] bg-[#0c121e] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
            >
              + New Save Slot
            </button>
          </form>

          {/* Named Slots List (Slot 1, Slot 2, Slot 3, + Custom Slots) */}
          <div className="space-y-3">
            {namedSlots.map((slot) => {
              const hasData = Boolean(slot.snapshot);
              return (
                <div
                  key={slot.slotId}
                  className="rounded-xl border border-[#1e2b44] bg-[#090d16] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
                        <span className="font-mono font-semibold text-indigo-300">
                          {slot.slotLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatSlotTimestamp(slot.savedAtIso)}</span>
                      </div>

                      <input
                        type="text"
                        aria-label={`Save name for ${slot.slotLabel}`}
                        value={editingNames[slot.slotId] ?? slot.saveName}
                        onChange={(e) =>
                          setEditingNames((prev) => ({
                            ...prev,
                            [slot.slotId]: e.target.value,
                          }))
                        }
                        onBlur={() => void handleRenameBlur(slot)}
                        className="w-full max-w-md rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-white hover:border-[#24324c] focus:border-indigo-500 focus:bg-[#0c121e] focus:outline-none"
                      />

                      {hasData ? (
                        <p className="text-xs text-slate-400 tabular-nums">
                          {slot.projectTitle} · SC {String(slot.activeSceneNumber).padStart(3, '0')}{' '}
                          ({slot.activeSceneSlugline}) · {slot.totalScenes} Scenes ·{' '}
                          {slot.totalCustomCuts.toLocaleString()} Cuts ·{' '}
                          {slot.totalCustomEditedScenes} Edited · {slot.totalCompletedShots}{' '}
                          Rendered
                        </p>
                      ) : (
                        <p className="text-xs text-slate-500">
                          Empty slot — click “Save Here” to store a checkpoint.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveHere(slot)}
                        className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
                      >
                        Save Here
                      </button>

                      <button
                        type="button"
                        disabled={!hasData}
                        onClick={() => void handleLoadSlot(slot.slotId, slot.slotLabel)}
                        className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-3.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/25 disabled:opacity-35 whitespace-nowrap shrink-0"
                      >
                        Load
                      </button>

                      {hasData && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDuplicate(slot.slotId)}
                            className="rounded-lg border border-[#263552] bg-[#121a2b] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportJson(slot)}
                            className="rounded-lg border border-[#263552] bg-[#121a2b] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                          >
                            Download (.json)
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteOrClear(slot)}
                            className="rounded-lg border border-rose-500/35 bg-rose-950/30 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/40 whitespace-nowrap shrink-0"
                          >
                            Clear
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
