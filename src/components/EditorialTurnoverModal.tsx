// SPDX-License-Identifier: Apache-2.0
/**
 * EditorialTurnoverModal — Script Supervisor Facing Page & 08_TURNOVER Interchange Hub
 * Follows `storytold/craft-libs` (`craft-timeline`) and `storytold/filmcraft`.
 *
 * Brutalist ArtCraft UI (`rounded-[3px]`, `border-white/15`, `#121417` panel surfaces, Geist Mono badges):
 * 1. Live interactive Scene Facing Page preview with crisp 1-Page Letter Landscape Print-to-PDF.
 * 2. Real-time ImportExportReport readiness summary (Mezzanine / OCF Daily / Unshot Slug counts).
 * 3. FPS (24.00 vs 23.976) and OCF Fallback toggles.
 * 4. Multi-format turnover exports: FCP7 XML (.xml), OTIO (.otio), Avid ALE (.ale), CMX 3600 EDL (.edl),
 *    Avid ScriptSync/FilmCraft Lined Script (.txt), and complete 08_TURNOVER .zip bundle.
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  Film,
  Layers,
  Printer,
  X,
} from 'lucide-react';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import type { ProjectPack } from '../types/projectPack';
import {
  type InterchangeFps,
  buildInterchangeProject,
  buildRelativeZipArchive,
  serializeArtCraftVideoTimelineJson,
  serializeAvidAle,
  serializeAvidFilmCraftLinedScriptTxt,
  serializeCmx3600Edl,
  serializeFcp7Xmeml,
  serializeOtioJson,
} from '../lib/craftTimelineInterchange';
import {
  buildFullBinderFacingPagesHtml,
  buildSceneFacingPageHtml,
} from '../services/sceneFacingPageBuilder';
import { copyTextSafe, downloadBlobSafe } from '../utils/exportSafe';

export interface EditorialTurnoverModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenePackage: CompiledSceneFlowPackage;
  project: ProjectPack;
  allScenePackages?: CompiledSceneFlowPackage[];
  initialTab?: 'facing_page' | 'turnover_files';
}

export const EditorialTurnoverModal: React.FC<EditorialTurnoverModalProps> = ({
  isOpen,
  onClose,
  scenePackage,
  project,
  allScenePackages,
  initialTab = 'facing_page',
}) => {
  const [activeTab, setActiveTab] = useState<'facing_page' | 'turnover_files'>(initialTab);
  const [fps, setFps] = useState<InterchangeFps>(24);
  const [allowOcfFallback, setAllowOcfFallback] = useState<boolean>(true);
  const [allowFrame0AnimaticFallback, setAllowFrame0AnimaticFallback] = useState<boolean>(true);
  const [scope, setScope] = useState<'scene' | 'project'>('scene');
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const sceneCode = scenePackage.sceneCode;
  const projectTitle = project.projectTitle || 'The Me Inside of Me';
  const linkedPlatesById = project.linkedPlatesById ?? {};

  const ledgerMediaMaps = useMemo(() => {
    const circleTakesByShotId: Record<string, string> = {};
    const mezzanineFilesByShotId: Record<string, string> = {};
    const ocfFilesByShotId: Record<string, string> = {};
    const approvedFrame0FilesByShotId: Record<string, string> = {};
    const ledger = project.shotTakeLedger ?? {};
    for (const [shotId, takes] of Object.entries(ledger)) {
      if (!takes || takes.length === 0) continue;
      const winningTake = takes.find((t) => t.circled) ?? takes[takes.length - 1]!;
      const takeCode = `T${String(winningTake.take).padStart(2, '0')}`;
      circleTakesByShotId[shotId] = winningTake.circled ? `★${takeCode}` : takeCode;
      if (winningTake.mezzanineRelPath) {
        const mezLeaf = winningTake.mezzanineRelPath.split(/[/\\]/).pop();
        if (mezLeaf) mezzanineFilesByShotId[shotId] = mezLeaf;
      }
      if (winningTake.ocfRelPath) {
        const ocfLeaf = winningTake.ocfRelPath.split(/[/\\]/).pop();
        if (ocfLeaf) ocfFilesByShotId[shotId] = ocfLeaf;
      }
    }
    for (const [shotId, lockedRec] of Object.entries(project.lockedStageShotsByShotId ?? {})) {
      if (lockedRec?.stageFrameTier === 'approved_2d_keyframe') {
        const rel = lockedRec.startDocLink?.relPath ?? `${shotId}_StageRef.png`;
        const leaf = rel.split(/[/\\]/).pop() || `${shotId}_StageRef.png`;
        approvedFrame0FilesByShotId[shotId] = leaf;
      }
    }
    return {
      circleTakesByShotId,
      mezzanineFilesByShotId,
      ocfFilesByShotId,
      approvedFrame0FilesByShotId,
    };
  }, [project.shotTakeLedger, project.lockedStageShotsByShotId]);

  // Build Interchange Project representation
  const interchangeProject = useMemo(() => {
    return buildInterchangeProject(scenePackage, {
      fps,
      allowOcfFallback,
      allowFrame0AnimaticFallback,
      projectTitle,
      startHour: 1,
      circleTakesByShotId: ledgerMediaMaps.circleTakesByShotId,
      mezzanineFilesByShotId: ledgerMediaMaps.mezzanineFilesByShotId,
      ocfFilesByShotId: ledgerMediaMaps.ocfFilesByShotId,
      approvedFrame0FilesByShotId: ledgerMediaMaps.approvedFrame0FilesByShotId,
      twoShotBridgesByDepartureShotId: project.twoShotTransitionBridgesByShotId,
    });
  }, [
    scenePackage,
    fps,
    allowOcfFallback,
    allowFrame0AnimaticFallback,
    projectTitle,
    ledgerMediaMaps,
    project.twoShotTransitionBridgesByShotId,
  ]);

  // Generate Facing Page HTML
  const facingHtml = useMemo(() => {
    if (scope === 'project' && allScenePackages && allScenePackages.length > 0) {
      return buildFullBinderFacingPagesHtml({
        scenePackages: allScenePackages,
        linkedPlatesById,
        projectTitle,
      });
    }
    return buildSceneFacingPageHtml({
      scenePackage,
      interchangeProject,
      linkedPlatesById,
      projectTitle,
    });
  }, [scope, allScenePackages, scenePackage, interchangeProject, linkedPlatesById, projectTitle]);

  const report = interchangeProject.report;

  if (!isOpen) return null;

  const handleCopyFacingHtml = async () => {
    const ok = await copyTextSafe(facingHtml);
    if (ok) {
      setCopyStatus('Copied HTML!');
      window.setTimeout(() => setCopyStatus(null), 2000);
    }
  };

  const handleDownloadSingleFile = (
    format:
      | 'artcraft_json'
      | 'otio'
      | 'lined_txt'
      | 'facing_html'
      | 'xmeml'
      | 'ale'
      | 'edl',
  ) => {
    const sceneSpec = project.scenes.find((s) => s.sceneNumber === scenePackage.sceneNumber);
    switch (format) {
      case 'artcraft_json': {
        const json = serializeArtCraftVideoTimelineJson(interchangeProject);
        downloadBlobSafe({
          filename: `${sceneCode}_ArtCraft_Timeline.json`,
          content: json,
          mimeType: 'application/json;charset=utf-8',
        });
        break;
      }
      case 'otio': {
        const otio = serializeOtioJson(interchangeProject);
        downloadBlobSafe({
          filename: `${sceneCode}_FilmCraft_Timeline.otio`,
          content: otio,
          mimeType: 'application/json;charset=utf-8',
        });
        break;
      }
      case 'xmeml': {
        const xml = serializeFcp7Xmeml(interchangeProject);
        downloadBlobSafe({
          filename: `${sceneCode}_FCP7_Premiere_24fps.xml`,
          content: xml,
          mimeType: 'application/xml;charset=utf-8',
        });
        break;
      }
      case 'ale': {
        const ale = serializeAvidAle(interchangeProject);
        downloadBlobSafe({
          filename: `${sceneCode}_Avid_BinMetadata.ale`,
          content: ale,
          mimeType: 'text/plain;charset=utf-8',
        });
        break;
      }
      case 'edl': {
        const edl = serializeCmx3600Edl(interchangeProject);
        downloadBlobSafe({
          filename: `${sceneCode}_CMX3600_Timeline.edl`,
          content: edl,
          mimeType: 'text/plain;charset=utf-8',
        });
        break;
      }
      case 'lined_txt': {
        if (sceneSpec) {
          const txt = serializeAvidFilmCraftLinedScriptTxt(sceneSpec, interchangeProject);
          downloadBlobSafe({
            filename: `${sceneCode}_Avid_FilmCraft_Lined_Script.txt`,
            content: txt,
            mimeType: 'text/plain;charset=utf-8',
          });
        }
        break;
      }
      case 'facing_html': {
        downloadBlobSafe({
          filename: `${sceneCode}_Script_Supervisor_Facing_Page.html`,
          content: facingHtml,
          mimeType: 'text/html;charset=utf-8',
        });
        break;
      }
    }
  };

  const handlePrintFacingPage = () => {
    try {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.focus();
        iframeRef.current.contentWindow.print();
        return;
      }
    } catch {
      // Restricted iframe print context falls back to HTML download
    }
    handleDownloadSingleFile('facing_html');
  };

  const handleDownloadTurnoverZip = () => {
    setIsExportingZip(true);
    try {
      const sceneSpec = project.scenes.find((s) => s.sceneNumber === scenePackage.sceneNumber);
      const artcraftJson = serializeArtCraftVideoTimelineJson(interchangeProject);
      const otio = serializeOtioJson(interchangeProject);
      const xml = serializeFcp7Xmeml(interchangeProject);
      const ale = serializeAvidAle(interchangeProject);
      const edl = serializeCmx3600Edl(interchangeProject);
      const linedTxt = sceneSpec
        ? serializeAvidFilmCraftLinedScriptTxt(sceneSpec, interchangeProject)
        : '';

      const zipEntries = [
        {
          path: `07_ARTCRAFT_NATIVE/Timeline/${sceneCode}_ArtCraft_Timeline.json`,
          content: artcraftJson,
        },
        {
          path: `08_TURNOVER/Timelines/${sceneCode}_FilmCraft_Timeline.otio`,
          content: otio,
        },
        ...(linedTxt
          ? [
              {
                path: `08_TURNOVER/Lined_Script/${sceneCode}_Avid_FilmCraft_Lined_Script.txt`,
                content: linedTxt,
              },
            ]
          : []),
        {
          path: `08_TURNOVER/Facing_Pages/${sceneCode}_Script_Supervisor_Facing_Page.html`,
          content: facingHtml,
        },
        {
          path: `08_TURNOVER/Timelines/${sceneCode}_FCP7_Premiere_24fps.xml`,
          content: xml,
        },
        {
          path: `08_TURNOVER/Timelines/${sceneCode}_Avid_BinMetadata.ale`,
          content: ale,
        },
        {
          path: `08_TURNOVER/Timelines/${sceneCode}_CMX3600_Timeline.edl`,
          content: edl,
        },
      ];

      const zipBytes = buildRelativeZipArchive(zipEntries);
      downloadBlobSafe({
        filename: `${sceneCode}_08_TURNOVER_Package.zip`,
        content: zipBytes,
        mimeType: 'application/zip',
      });
    } finally {
      setIsExportingZip(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-[9600] flex items-center justify-center bg-black/80 p-3 sm:p-5"
    >
      <div className="flex flex-col w-full max-w-[1240px] h-[92vh] max-h-[960px] bg-[#121417] border border-white/15 rounded-[3px] shadow-2xl overflow-hidden">
        {/* Top Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-white/15 bg-[#171a1f] shrink-0">
          <div className="flex items-center gap-3">
            <Film className="w-4 h-4 text-slate-300" />
            <div>
              <h2 id={titleId} className="text-sm font-bold text-white tracking-tight flex items-center gap-2">
                <span>ArtCraft &amp; FilmCraft Editorial Turnover</span>
                <span className="font-mono text-xs px-1.5 py-0.5 rounded-[3px] bg-[#0b0c0e] border border-white/15 text-slate-300">
                  {sceneCode}
                </span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[3px] bg-[#0b0c0e] border border-white/15 text-emerald-300">
                  PURE VIDEO + DRY DIALOGUE
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 font-mono truncate max-w-[620px]">
                {scenePackage.slugline}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View Switcher Tabs */}
            <div className="inline-flex rounded-[3px] border border-white/15 bg-[#0b0c0e] p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('facing_page')}
                className={`px-3 py-1 text-xs font-medium rounded-[2px] transition-colors flex items-center gap-1.5 ${
                  activeTab === 'facing_page'
                    ? 'bg-[#171a1f] text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Facing Page</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('turnover_files')}
                className={`px-3 py-1 text-xs font-medium rounded-[2px] transition-colors flex items-center gap-1.5 ${
                  activeTab === 'turnover_files'
                    ? 'bg-[#171a1f] text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>07_ARTCRAFT &amp; 08_TURNOVER</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-[3px] text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Close dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Global Controls & Readiness Bar */}
        <div className="px-4 py-2 border-b border-white/15 bg-[#0e1013] flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            {/* FPS Selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 text-[11px]">Timebase:</span>
              <div className="inline-flex rounded-[3px] border border-white/15 bg-[#171a1f] p-0.5 font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => setFps(24)}
                  className={`px-2 py-0.5 rounded-[2px] ${fps === 24 ? 'bg-white/15 text-white font-bold' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  24.00
                </button>
                <button
                  type="button"
                  onClick={() => setFps(23.976)}
                  className={`px-2 py-0.5 rounded-[2px] ${fps === 23.976 ? 'bg-white/15 text-white font-bold' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  23.976 NDF
                </button>
              </div>
            </div>

            {/* OCF Fallback Toggle */}
            <label className="flex items-center gap-1.5 text-slate-300 text-[11px] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allowOcfFallback}
                onChange={(e) => setAllowOcfFallback(e.target.checked)}
                className="rounded-[2px] border-white/20 bg-[#171a1f] text-blue-500 focus:ring-0 focus:ring-offset-0"
              />
              <span>Allow 03_OCF_DAILIES</span>
            </label>

            {/* Approved Frame-0 Animatic Fallback Toggle */}
            <label className="flex items-center gap-1.5 text-slate-300 text-[11px] cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="turnover-include-frame0-checkbox"
                checked={allowFrame0AnimaticFallback}
                onChange={(e) => setAllowFrame0AnimaticFallback(e.target.checked)}
                className="rounded-[2px] border-white/20 bg-[#171a1f] text-blue-500 focus:ring-0 focus:ring-offset-0"
              />
              <span>Include Frame-0 Animatic Stills for Unshot Cuts</span>
            </label>

            {/* Binder Scope Toggle */}
            {allScenePackages && allScenePackages.length > 1 && (
              <div className="flex items-center gap-1.5 pl-2 border-l border-white/15">
                <span className="text-slate-400 text-[11px]">Scope:</span>
                <div className="inline-flex rounded-[3px] border border-white/15 bg-[#171a1f] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setScope('scene')}
                    className={`px-2 py-0.5 rounded-[2px] ${scope === 'scene' ? 'bg-white/15 text-white' : 'text-slate-400'}`}
                  >
                    Scene {scenePackage.sceneNumber}
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('project')}
                    className={`px-2 py-0.5 rounded-[2px] ${scope === 'project' ? 'bg-white/15 text-white' : 'text-slate-400'}`}
                  >
                    Full Binder ({allScenePackages.length} Sc)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Readiness Tally */}
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
            <span className="text-slate-400">{report.totalShots} Timeline Clips</span>
            {report.bridgedTransitionCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-[2px] bg-white/10 text-slate-200 border border-white/20 font-semibold">
                2-Shot Bridges: {report.bridgedTransitionCount}
              </span>
            )}
            <span className="px-1.5 py-0.5 rounded-[2px] bg-emerald-950/60 text-emerald-400 border border-emerald-800/60 font-semibold">
              Mezzanine: {report.mezzanineCount}
            </span>
            <span className="px-1.5 py-0.5 rounded-[2px] bg-amber-950/60 text-amber-400 border border-amber-800/60 font-semibold">
              OCF Daily: {report.ocfFallbackCount}
            </span>
            <span className="px-1.5 py-0.5 rounded-[2px] bg-sky-950/60 text-sky-300 border border-sky-800/60 font-semibold">
              Frame-0: {report.approvedFrame0Count}
            </span>
            <span className="px-1.5 py-0.5 rounded-[2px] bg-rose-950/60 text-rose-400 border border-rose-800/60 font-semibold">
              Unshot: {report.unshotSlugCount}
            </span>
            <span className="text-slate-400 pl-1 border-l border-white/15">
              {report.startTimecode} → {report.endTimecode}
            </span>
          </div>
        </div>

        {/* Warnings Banner if any */}
        {report.warnings.length > 0 && (
          <div className="px-4 py-1.5 bg-amber-950/30 border-b border-amber-800/40 text-[11px] text-amber-300 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 truncate">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-semibold">Editorial Media Notice:</span>
              <span className="truncate">{report.warnings[0]}</span>
              {report.warnings.length > 1 && (
                <span className="text-amber-400/80 font-mono">
                  (+{report.warnings.length - 1} more)
                </span>
              )}
            </div>
            <span className="text-amber-400/60 text-[10px] shrink-0 font-mono">
              VideoTrack 1 + AudioTrack 1 (Dialogue_Dry_Sync) Only
            </span>
          </div>
        )}

        {/* Tab 1: Facing Page Preview */}
        {activeTab === 'facing_page' && (
          <div className="flex-1 flex flex-col min-h-0 bg-[#0b0c0e]">
            {/* Facing Page Action Bar */}
            <div className="px-4 py-2 border-b border-white/15 bg-[#171a1f] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span className="font-medium">1-Page Letter Landscape Script Supervisor Inventory</span>
                <span className="text-slate-400 font-mono text-[11px]">(3840×2160 · VideoTrack 1 + Dry Dialogue Sync)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrintFacingPage}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[3px] border border-white/15 bg-[#0b0c0e] text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-400" />
                  <span>Print / Save 1-Page PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyFacingHtml}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[3px] border border-white/15 bg-[#0b0c0e] text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                >
                  {copyStatus ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span>{copyStatus ?? 'Copy HTML'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSingleFile('facing_html')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[3px] border border-white/15 bg-[#0b0c0e] text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-slate-400" />
                  <span>Download .html</span>
                </button>
              </div>
            </div>

            {/* Live Iframe Canvas */}
            <div className="flex-1 min-h-0 p-3 overflow-hidden bg-[#0b0c0e]">
              <iframe
                ref={iframeRef}
                srcDoc={facingHtml}
                title={`${sceneCode} Facing Page`}
                className="w-full h-full rounded-[3px] border border-white/10 bg-white"
              />
            </div>
          </div>
        )}

        {/* Tab 2: 07_ARTCRAFT_NATIVE & 08_TURNOVER Formats */}
        {activeTab === 'turnover_files' && (
          <div className="flex-1 flex flex-col min-h-0 bg-[#0e1013] p-4 sm:p-6 overflow-y-auto">
            <div className="max-w-4xl mx-auto w-full space-y-6">
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  Tier-1 ArtCraft &amp; FilmCraft Deliverables + Secondary NLE Translators
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Exports pure picture (<code className="text-slate-300">VideoTrack 1</code>) + isolated dry booth dialogue (<code className="text-slate-300">AudioTrack 1: Dialogue_Dry_Sync</code>) with zero synthetic music, score, or SFX tracks. Consecutive 2-shot natural threshold bridges merge cleanly into frame-exact spans.
                </p>
              </div>

              {/* Formats Grid — ArtCraft & FilmCraft Tier-1 First */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. ArtCraft Native Video Editor Timeline JSON (Tier-1 Primary #1) */}
                <div className="p-3.5 rounded-[3px] border border-white/25 bg-[#14161b] space-y-2 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-white">1. ArtCraft Video Editor Timeline (Primary)</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[2px] bg-white/10 text-slate-200">
                        SerializedProject (.json)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Native <code className="text-slate-300">07_ARTCRAFT_NATIVE/Timeline/{sceneCode}_ArtCraft_Timeline.json</code> (<code className="text-slate-300">3840×2160</code>, <code className="text-slate-300">VideoTrack 1</code> + <code className="text-slate-300">Dialogue_Dry_Sync</code>).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadSingleFile('artcraft_json')}
                    className="w-full mt-2 inline-flex items-center justify-center gap-1.5 h-7 text-xs font-medium rounded-[3px] border border-white/15 bg-[#1a1d24] text-slate-200 hover:text-white hover:border-white/30 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download ArtCraft Timeline (.json)</span>
                  </button>
                </div>

                {/* 2. FilmCraft & Universal OpenTimelineIO (Tier-1 Primary #2) */}
                <div className="p-3.5 rounded-[3px] border border-white/25 bg-[#14161b] space-y-2 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-white">2. FilmCraft &amp; Universal OTIO (Primary)</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[2px] bg-white/10 text-slate-200">
                        Timeline.1 (.otio)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Includes FilmCraft #3256 <code className="text-slate-300">Box2d.1 available_image_bounds</code> (3840×2160), 2-shot threshold cross markers, and dry dialogue stems.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadSingleFile('otio')}
                    className="w-full mt-2 inline-flex items-center justify-center gap-1.5 h-7 text-xs font-medium rounded-[3px] border border-white/15 bg-[#1a1d24] text-slate-200 hover:text-white hover:border-white/30 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download FilmCraft OTIO (.otio)</span>
                  </button>
                </div>

                {/* 3. FilmCraft 0.21 / Avid ScriptSync Lined Script */}
                <div className="p-3.5 rounded-[3px] border border-white/15 bg-[#14161b] space-y-2 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-white">3. FilmCraft 0.21 &amp; Avid Lined Script</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[2px] bg-white/10 text-slate-300">
                        Lined Script (.txt)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Standard US Letter Courier indentations (0 scene/action, 22 character, 10 dialogue, 16 paren) for <code className="text-slate-300">08_TURNOVER/Lined_Script/</code>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadSingleFile('lined_txt')}
                    className="w-full mt-2 inline-flex items-center justify-center gap-1.5 h-7 text-xs font-medium rounded-[3px] border border-white/15 bg-[#1a1d24] text-slate-200 hover:text-white hover:border-white/30 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Lined Script (.txt)</span>
                  </button>
                </div>

                {/* 4. Script Supervisor Facing Page HTML */}
                <div className="p-3.5 rounded-[3px] border border-white/15 bg-[#14161b] space-y-2 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-white">4. Script Supervisor Facing Page</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[2px] bg-white/10 text-slate-300">
                        HTML (.html)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Standalone 1-page Letter Landscape report with untruncated plate filenames, 2-shot threshold bridges, and dry booth dialogue stems.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadSingleFile('facing_html')}
                    className="w-full mt-2 inline-flex items-center justify-center gap-1.5 h-7 text-xs font-medium rounded-[3px] border border-white/15 bg-[#1a1d24] text-slate-200 hover:text-white hover:border-white/30 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Facing HTML</span>
                  </button>
                </div>

                {/* 5. Secondary: Adobe Premiere / Resolve FCP7 XML */}
                <div className="p-3.5 rounded-[3px] border border-white/15 bg-[#14161b] space-y-2 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-white">5. Adobe Premiere / Resolve XML (Secondary)</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[2px] bg-white/10 text-slate-300">
                        xmeml v4 (.xml)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Full 3840×2160 samplecharacteristics on sequence &amp; file nodes with pure V1 video + mono <code className="text-slate-300">Dialogue_Dry_Sync</code> track.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadSingleFile('xmeml')}
                    className="w-full mt-2 inline-flex items-center justify-center gap-1.5 h-7 text-xs font-medium rounded-[3px] border border-white/15 bg-[#1a1d24] text-slate-200 hover:text-white hover:border-white/30 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Premiere XML</span>
                  </button>
                </div>

                {/* 6. Secondary: Avid ALE & CMX 3600 EDL */}
                <div className="p-3.5 rounded-[3px] border border-white/15 bg-[#14161b] space-y-2 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-white">6. Avid ALE &amp; CMX 3600 EDL (Secondary)</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[2px] bg-white/10 text-slate-300">
                        .ale / .edl
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Tab-delimited Avid bin log (<code className="text-slate-300">{sceneCode}R01</code>) and CMX 3600 edit decision list with dry dialogue stem references.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadSingleFile('ale')}
                      className="inline-flex items-center justify-center gap-1.5 h-7 text-xs font-medium rounded-[3px] border border-white/15 bg-[#1a1d24] text-slate-200 hover:text-white hover:border-white/30 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .ale</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadSingleFile('edl')}
                      className="inline-flex items-center justify-center gap-1.5 h-7 text-xs font-medium rounded-[3px] border border-white/15 bg-[#1a1d24] text-slate-200 hover:text-white hover:border-white/30 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .edl</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Master Bundle Download Banner — Single #2d81ff Primary CTA */}
              <div className="p-4 rounded-[3px] border border-white/20 bg-[#171a1f] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>Complete 07_ARTCRAFT_NATIVE + 08_TURNOVER Package</span>
                    <span className="font-mono text-xs px-1.5 py-0.5 rounded-[2px] bg-white/10 text-slate-300">
                      .zip bundle
                    </span>
                  </h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Packages ArtCraft Native Timeline JSON, FilmCraft OTIO, Lined Script, Facing Page, Premiere XML, Avid ALE, and CMX 3600 EDL.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="export-turnover-bundle-btn"
                  disabled={isExportingZip}
                  onClick={handleDownloadTurnoverZip}
                  className="px-4 py-2 text-xs font-bold rounded-[3px] bg-[#2d81ff] hover:bg-[#3f8cff] text-white transition-colors flex items-center gap-2 cursor-pointer shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>{isExportingZip ? 'Building ZIP…' : 'Export Turnover Bundle (.zip)'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
