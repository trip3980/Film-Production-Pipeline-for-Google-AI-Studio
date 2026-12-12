// SPDX-License-Identifier: Apache-2.0
import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clipboard,
  Folder,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Trash2,
  Video,
} from 'lucide-react';
import {
  STUDIO_POST_FOLDERS,
  type ShotTakeEntry,
  type ShotTakeLedger,
} from '../lib/craftNaming';
import type { LinkedReferencePlateRecord, ProjectPack } from '../types/projectPack';
import { copyPlatePngToClipboard } from '../services/studioDiskService';

export interface StudioProjectTreePanelProps {
  project: ProjectPack;
  selectedSceneNumber: number;
  rootHandle: FileSystemDirectoryHandle | null;
  takeLedger: ShotTakeLedger;
  onMountRoot: () => void;
  onStageSceneTakes: (sceneNumber: number) => void;
  onStageAllTakes: () => void;
  onAutoRelinkMezzanine: () => void;
  onPurgeQueue: (onlyCompleted: boolean) => void;
  onStageActiveScenePlates: (sceneNumber: number) => void;
  onCopyPlatePng?: (fullFileName: string) => void | Promise<void>;
}

export const StudioProjectTreePanel: React.FC<StudioProjectTreePanelProps> = ({
  project,
  selectedSceneNumber,
  rootHandle,
  takeLedger,
  onMountRoot,
  onStageSceneTakes,
  onStageAllTakes,
  onAutoRelinkMezzanine,
  onPurgeQueue,
  onStageActiveScenePlates,
  onCopyPlatePng,
}) => {
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    [STUDIO_POST_FOLDERS.PROJECT]: false,
    [STUDIO_POST_FOLDERS.PLATES]: true,
    [STUDIO_POST_FOLDERS.STAGE_REFS]: true,
    [STUDIO_POST_FOLDERS.OCF_DAILIES]: true,
    [STUDIO_POST_FOLDERS.TRANSCODE_QUEUE]: false,
    [STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE]: false,
    [STUDIO_POST_FOLDERS.BLENDER_BRIDGE]: false,
    [STUDIO_POST_FOLDERS.ARTCRAFT_NATIVE]: false,
    [STUDIO_POST_FOLDERS.TURNOVER]: false,
  });

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const toggleFolder = (folderKey: string) => {
    setExpandedFolders((prev) => ({
      ...prev,
      [folderKey]: !prev[folderKey],
    }));
  };

  const platesByCategory = useMemo(() => {
    const plates = Object.values(project.linkedPlatesById ?? {});
    const charPlates: LinkedReferencePlateRecord[] = [];
    const locPlates: LinkedReferencePlateRecord[] = [];
    const petPlates: LinkedReferencePlateRecord[] = [];
    const propVehPlates: LinkedReferencePlateRecord[] = [];
    const envPlates: LinkedReferencePlateRecord[] = [];

    for (const p of plates) {
      if (p.assetType === 'character') {
        charPlates.push(p);
      } else if (p.assetType === 'pet') {
        petPlates.push(p);
      } else if (p.assetType === 'location') {
        locPlates.push(p);
      } else if (p.assetType === 'environment_layer') {
        envPlates.push(p);
      } else if (p.assetType === 'props' || p.assetType === 'vehicle') {
        propVehPlates.push(p);
      }
    }
    return {
      CHARACTERS: charPlates,
      SCENES: locPlates,
      PETS: petPlates,
      VEHICLES_PROPS: propVehPlates,
      ENVIRONMENTS: envPlates,
    };
  }, [project.linkedPlatesById]);

  const lockedStageRefs = useMemo(() => {
    return Object.values(project.lockedStageShotsByShotId ?? {}).sort((a, b) => {
      if (a.sceneNumber !== b.sceneNumber) return a.sceneNumber - b.sceneNumber;
      return a.shotNumber - b.shotNumber;
    });
  }, [project.lockedStageShotsByShotId]);

  const allTakes = useMemo(() => {
    const list: Array<{ shotId: string; take: ShotTakeEntry }> = [];
    for (const [shotId, takes] of Object.entries(takeLedger)) {
      for (const take of takes) {
        list.push({ shotId, take });
      }
    }
    return list;
  }, [takeLedger]);

  const queuedTakes = useMemo(() => {
    return allTakes.filter((item) => item.take.queuedForTranscode && !item.take.mezzanineRelPath);
  }, [allTakes]);

  const mezzanineTakes = useMemo(() => {
    return allTakes.filter((item) => Boolean(item.take.mezzanineRelPath));
  }, [allTakes]);

  const handleCopyPlatePng = async (plate: LinkedReferencePlateRecord) => {
    if (onCopyPlatePng) {
      await onCopyPlatePng(plate.filename);
      setCopiedKey(plate.plateId);
      setTimeout(() => setCopiedKey((cur) => (cur === plate.plateId ? null : cur)), 1800);
      return;
    }
    const relPath = plate.docLink?.relPath ?? `01_PLATES/${plate.filename}`;
    const ok = await copyPlatePngToClipboard(rootHandle, relPath);
    if (ok) {
      setCopiedKey(plate.plateId);
      setTimeout(() => setCopiedKey((cur) => (cur === plate.plateId ? null : cur)), 1800);
    }
  };

  const scenePad = `SC${String(selectedSceneNumber).padStart(3, '0')}`;
  const envClusterCount = Object.keys(project.environmentClustersById ?? {}).length;

  return (
    <div
      data-testid="studio-project-tree-panel"
      className="flex flex-col flex-1 min-h-0 bg-[#0b0c0e] text-slate-200 select-none overflow-y-auto"
    >
      {/* Header & Mount Status Bar */}
      <div className="p-3 border-b border-white/15 bg-[#121417] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <HardDrive className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="font-semibold text-xs tracking-wide text-white font-sans truncate">
              ArtCraft Studio Disk Spine
            </span>
          </div>
          {rootHandle ? (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[3px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 shrink-0">
              Mounted: {rootHandle.name}
            </span>
          ) : (
            <button
              type="button"
              onClick={onMountRoot}
              className="text-[11px] font-medium px-2 py-1 rounded-[3px] bg-[#171a1f] hover:bg-[#20242b] border border-white/15 text-slate-200 transition-colors shrink-0"
            >
              Mount Root Folder…
            </button>
          )}
        </div>

        {/* Batch Transcode / Media Encoder Controls Section */}
        <div className="p-2.5 rounded-[3px] bg-[#0b0c0e] border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-300 text-[11px] flex items-center gap-1.5">
              <Video className="w-3 h-3 text-amber-400" />
              <span>4K Mezzanine &amp; AME Staging</span>
            </span>
            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
              {queuedTakes.length} in 04_QUEUE
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onStageSceneTakes(selectedSceneNumber)}
              className="text-[11px] font-mono px-2 py-1 rounded-[3px] bg-[#171a1f] hover:bg-[#20242b] border border-white/15 text-amber-300 text-left truncate transition-colors"
              title={`Stage circled takes for ${scenePad} into 04_TRANSCODE_QUEUE`}
            >
              Stage {scenePad} ★
            </button>
            <button
              type="button"
              onClick={onStageAllTakes}
              className="text-[11px] font-mono px-2 py-1 rounded-[3px] bg-[#171a1f] hover:bg-[#20242b] border border-white/15 text-amber-300 text-left truncate transition-colors"
              title="Stage all circled takes across all scenes into 04_TRANSCODE_QUEUE"
            >
              Stage All ★ Takes
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onAutoRelinkMezzanine}
              className="text-[11px] font-mono px-2 py-1 rounded-[3px] bg-[#171a1f] hover:bg-[#20242b] border border-white/15 text-cyan-300 text-left flex items-center gap-1 truncate transition-colors"
              title="Auto-relink exported ProRes/4K files from 05_EDITORIAL_MEZZANINE"
            >
              <RefreshCw className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">Auto-Relink 05</span>
            </button>
            <button
              type="button"
              onClick={() => onPurgeQueue(true)}
              className="text-[11px] font-mono px-2 py-1 rounded-[3px] bg-[#171a1f] hover:bg-[#20242b] border border-white/15 text-rose-300 text-left flex items-center gap-1 truncate transition-colors"
              title="Purge already-transcoded files from 04_TRANSCODE_QUEUE"
            >
              <Trash2 className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">Purge 04 Completed</span>
            </button>
          </div>
        </div>
      </div>

      {/* Directory Skeleton Explorer Tree (Pure Picture + Dry Dialogue Only — Zero 06_SOUND) */}
      <div className="p-2 space-y-1 font-mono text-xs">
        {/* 00_PROJECT */}
        <FolderRow
          label="00_PROJECT"
          count={project.scenes.length > 0 ? 2 : 1}
          isOpen={expandedFolders[STUDIO_POST_FOLDERS.PROJECT] ?? false}
          onToggle={() => toggleFolder(STUDIO_POST_FOLDERS.PROJECT)}
        >
          <div className="pl-5 py-1 text-slate-400 text-[11px] space-y-0.5">
            <div className="break-all">{project.projectTitle}.fountain</div>
            <div className="text-slate-500">autoload_workspace.carbon.json</div>
          </div>
        </FolderRow>

        {/* 01_PLATES */}
        <FolderRow
          label="01_PLATES"
          count={Object.keys(project.linkedPlatesById ?? {}).length + envClusterCount}
          isOpen={expandedFolders[STUDIO_POST_FOLDERS.PLATES] ?? false}
          onToggle={() => toggleFolder(STUDIO_POST_FOLDERS.PLATES)}
        >
          <div className="pl-4 space-y-1 py-1">
            {Object.entries(platesByCategory).map(([catName, plates]) => (
              <div key={catName} className="space-y-0.5">
                <div className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                  <Folder className="w-3 h-3 text-slate-500" />
                  <span>{catName}</span>
                  <span className="text-slate-600 tabular-nums">
                    ({catName === 'ENVIRONMENTS' ? Math.max(plates.length, envClusterCount) : plates.length})
                  </span>
                </div>
                {plates.map((plate) => (
                  <div
                    key={plate.plateId}
                    className="flex items-center justify-between gap-2 pl-3 py-0.5 hover:bg-white/5 rounded-[3px] group"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {plate.thumbnailDataUrl ? (
                        <img
                          src={plate.thumbnailDataUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-5 h-3 object-cover rounded-[2px] border border-white/20 shrink-0"
                        />
                      ) : (
                        <div className="w-5 h-3 bg-neutral-800 rounded-[2px] shrink-0" />
                      )}
                      <span className="text-[11px] text-slate-300 break-all whitespace-normal">
                        {plate.filename}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyPlatePng(plate)}
                      className="px-1.5 py-0.5 text-[10px] rounded-[2px] bg-[#171a1f] hover:bg-[#20242b] border border-white/15 text-slate-300 flex items-center gap-1 shrink-0 transition-colors"
                      title="Copy binary PNG to clipboard (for pasting in Google Flow)"
                    >
                      {copiedKey === plate.plateId ? (
                        <span className="text-emerald-400">Copied!</span>
                      ) : (
                        <>
                          <Clipboard className="w-2.5 h-2.5 text-slate-400" />
                          <span>Copy PNG</span>
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </FolderRow>

        {/* 02_STAGE_REFS */}
        <FolderRow
          label="02_STAGE_REFS"
          count={lockedStageRefs.length}
          isOpen={expandedFolders[STUDIO_POST_FOLDERS.STAGE_REFS] ?? false}
          onToggle={() => toggleFolder(STUDIO_POST_FOLDERS.STAGE_REFS)}
        >
          <div className="pl-5 py-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 text-[11px]">
                {scenePad} StageRefs &amp; Frame-0 Locks
              </span>
              <button
                type="button"
                onClick={() => onStageActiveScenePlates(selectedSceneNumber)}
                className="text-[10px] px-2 py-0.5 rounded-[3px] bg-[#171a1f] hover:bg-[#20242b] border border-white/15 text-slate-300 transition-colors"
              >
                Stage {scenePad} Plates
              </button>
            </div>
            {lockedStageRefs.length === 0 ? (
              <div className="text-slate-500 text-[10.5px]">
                Three.js 3D blockouts &amp; approved 2D Frame-0 keyframes (`SC001_SH01_StageRef.png`)
              </div>
            ) : (
              lockedStageRefs.slice(0, 12).map((rec) => (
                <div
                  key={rec.shotId}
                  className="flex items-center justify-between gap-2 text-[10.5px] text-slate-300"
                >
                  <span className="break-all">
                    {rec.startDocLink?.relPath ?? `02_STAGE_REFS/SC${String(rec.sceneNumber).padStart(3, '0')}/${rec.shotId}_StageRef.png`}
                  </span>
                  <span className="text-[10px] text-emerald-300 shrink-0">
                    {rec.stageFrameTier === 'approved_2d_keyframe' ? 'FRAME 0 ★' : '3D BLOCKOUT'}
                  </span>
                </div>
              ))
            )}
          </div>
        </FolderRow>

        {/* 03_OCF_DAILIES */}
        <FolderRow
          label="03_OCF_DAILIES"
          count={allTakes.length}
          isOpen={expandedFolders[STUDIO_POST_FOLDERS.OCF_DAILIES] ?? false}
          onToggle={() => toggleFolder(STUDIO_POST_FOLDERS.OCF_DAILIES)}
        >
          <div className="pl-5 py-1 space-y-1">
            {allTakes.length === 0 ? (
              <div className="text-slate-500 text-[11px]">
                Pure picture OCF clips + isolated dry booth dialogue stems (`_VO_DryBooth.wav`)
              </div>
            ) : (
              allTakes.map(({ shotId, take }) => (
                <div
                  key={`${shotId}_T${take.take}`}
                  className="flex items-center justify-between gap-2 py-0.5 text-[11px] text-slate-300 hover:bg-white/5 rounded-[3px] px-1"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {take.thumbDataUrl ? (
                      <img
                        src={take.thumbDataUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-5 h-3 object-cover rounded-[2px] border border-white/20 shrink-0"
                      />
                    ) : (
                      <div className="w-5 h-3 bg-neutral-800 rounded-[2px] shrink-0" />
                    )}
                    <span className="text-amber-400 font-semibold shrink-0">
                      {take.circled ? '★' : ' '} T{String(take.take).padStart(2, '0')}
                    </span>
                    <span className="break-all whitespace-normal">{take.ocfRelPath}</span>
                  </div>
                  <span className="text-slate-500 text-[10px] shrink-0 font-mono tabular-nums">
                    {take.durationSec ? `${take.durationSec.toFixed(1)}s` : ''}
                  </span>
                </div>
              ))
            )}
          </div>
        </FolderRow>

        {/* 04_TRANSCODE_QUEUE */}
        <FolderRow
          label="04_TRANSCODE_QUEUE"
          count={queuedTakes.length}
          isOpen={expandedFolders[STUDIO_POST_FOLDERS.TRANSCODE_QUEUE] ?? false}
          onToggle={() => toggleFolder(STUDIO_POST_FOLDERS.TRANSCODE_QUEUE)}
        >
          <div className="pl-5 py-1 space-y-1">
            {queuedTakes.length === 0 ? (
              <div className="text-slate-500 text-[11px]">
                Queue empty. Use &ldquo;Stage ★ Takes&rdquo; to batch circled takes.
              </div>
            ) : (
              queuedTakes.map(({ shotId, take }) => (
                <div
                  key={`queued_${shotId}_T${take.take}`}
                  className="flex items-center justify-between gap-2 py-0.5 text-[11px] text-amber-300"
                >
                  <span className="break-all whitespace-normal">
                    {take.ocfRelPath.split('/').pop()}
                  </span>
                  <span className="text-[10px] text-amber-400/80 shrink-0">AME Queued</span>
                </div>
              ))
            )}
          </div>
        </FolderRow>

        {/* 05_EDITORIAL_MEZZANINE */}
        <FolderRow
          label="05_EDITORIAL_MEZZANINE"
          count={mezzanineTakes.length}
          isOpen={expandedFolders[STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE] ?? false}
          onToggle={() => toggleFolder(STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE)}
        >
          <div className="pl-5 py-1 space-y-1">
            {mezzanineTakes.length === 0 ? (
              <div className="text-slate-500 text-[11px]">
                3840×2160 ProRes 422 LT / 1×2 Feather-Tiled 4K Mezzanine masters
              </div>
            ) : (
              mezzanineTakes.map(({ shotId, take }) => (
                <div
                  key={`mez_${shotId}_T${take.take}`}
                  className="flex items-center justify-between gap-2 py-0.5 text-[11px] text-cyan-300"
                >
                  <span className="break-all whitespace-normal">{take.mezzanineRelPath}</span>
                  <span className="text-[10px] text-cyan-400 shrink-0">4K Ready</span>
                </div>
              ))
            )}
          </div>
        </FolderRow>

        {/* 06_BLENDER_BRIDGE */}
        <FolderRow
          label="06_BLENDER_BRIDGE"
          count={1}
          isOpen={expandedFolders[STUDIO_POST_FOLDERS.BLENDER_BRIDGE] ?? false}
          onToggle={() => toggleFolder(STUDIO_POST_FOLDERS.BLENDER_BRIDGE)}
        >
          <div className="pl-5 py-1 text-slate-500 text-[11px]">
            Optional dormant sidecar (`carbon_studio_blender_bridge.py`)
          </div>
        </FolderRow>

        {/* 07_ARTCRAFT_NATIVE */}
        <FolderRow
          label="07_ARTCRAFT_NATIVE"
          count={2}
          isOpen={expandedFolders[STUDIO_POST_FOLDERS.ARTCRAFT_NATIVE] ?? false}
          onToggle={() => toggleFolder(STUDIO_POST_FOLDERS.ARTCRAFT_NATIVE)}
        >
          <div className="pl-5 py-1 text-slate-400 text-[11px] space-y-0.5">
            <div>Scenes/{scenePad}_ArtCraft_Stage3D.json</div>
            <div>Timeline/ArtCraft_SerializedProject_3840x2160.json</div>
          </div>
        </FolderRow>

        {/* 08_TURNOVER */}
        <FolderRow
          label="08_TURNOVER"
          count={3}
          isOpen={expandedFolders[STUDIO_POST_FOLDERS.TURNOVER] ?? false}
          onToggle={() => toggleFolder(STUDIO_POST_FOLDERS.TURNOVER)}
        >
          <div className="pl-5 py-1 text-slate-400 text-[11px] space-y-0.5">
            <div>Timelines (FilmCraft .otio, FCP7 .xml, FCPXML, ALE, CMX3600 .edl)</div>
            <div>Facing_Pages (Script Supervisor Per-Scene Logs)</div>
            <div>Lined_Script (Avid ScriptSync / FilmCraft 0.21 Courier)</div>
          </div>
        </FolderRow>
      </div>
    </div>
  );
};

interface FolderRowProps {
  label: string;
  count: number;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const FolderRow: React.FC<FolderRowProps> = ({
  label,
  count,
  isOpen,
  onToggle,
  children,
}) => {
  return (
    <div className="border border-white/10 rounded-[3px] bg-[#121417] overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between p-2 text-left hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {isOpen ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
          {isOpen ? (
            <FolderOpen className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
          <span className="font-semibold text-slate-200 text-xs truncate">{label}</span>
        </div>
        <span className="text-[10px] text-slate-500 font-mono tabular-nums">{count}</span>
      </button>
      {isOpen && <div className="p-2 border-t border-white/5 bg-[#0b0c0e]">{children}</div>}
    </div>
  );
};
