// SPDX-License-Identifier: Apache-2.0
import React, { useMemo, useState } from 'react';
import { Check, ChevronRight, Copy } from 'lucide-react';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import {
  collectSceneRequiredPlates,
  type SceneRequiredPlateItem,
} from '../services/plateAutoMatcher';
import type { LinkedReferencePlateRecord } from '../types/projectPack';
import { copyTextSafe } from '../utils/exportSafe';

export interface SceneRequiredPlatesBoxProps {
  scenePackage: CompiledSceneFlowPackage;
  linkedPlatesById?: Record<string, LinkedReferencePlateRecord>;
  masterThumbUrlsByKey?: ReadonlyMap<string, string>;
  onOpenMasterStitcher?: (handle?: `@${string}`) => void;
}

export const SceneRequiredPlatesBox: React.FC<SceneRequiredPlatesBoxProps> = ({
  scenePackage,
  linkedPlatesById,
  masterThumbUrlsByKey,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [copiedAll, setCopiedAll] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const requiredPlates: SceneRequiredPlateItem[] = useMemo(() => {
    return collectSceneRequiredPlates(scenePackage, linkedPlatesById);
  }, [scenePackage, linkedPlatesById]);

  const totalCount = requiredPlates.length;
  const linkedCount = requiredPlates.filter((p) => p.isLinked).length;
  const neededCount = totalCount - linkedCount;

  const handleCopyAll = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const text = requiredPlates.map((p) => p.fullFileName).join('\n');
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 1400);
    }
  };

  const handleCopySingle = async (key: string, filename: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyTextSafe(filename);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 1400);
    }
  };

  const formatCategoryBadge = (assetType: string): string => {
    switch (assetType) {
      case 'location':
        return 'LOCATION';
      case 'character':
        return 'CHARACTER';
      case 'vehicle':
        return 'VEHICLE';
      case 'pet':
        return 'PET';
      case 'props':
        return 'PROP';
      default:
        return assetType.toUpperCase();
    }
  };

  return (
    <div
      data-testid="scene-required-plates-box"
      className="rounded-[3px] border border-white/15 bg-[#121417] text-slate-200 overflow-hidden"
    >
      {/* Collapsed Header Bar (~36px height) */}
      <div
        role="button"
        tabIndex={0}
        data-testid="scene-required-plates-header"
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsExpanded((prev) => !prev);
          }
        }}
        className="h-9 px-3 py-1 flex items-center justify-between gap-3 cursor-pointer select-none hover:bg-white/[0.04] transition-colors"
      >
        {/* Left: ▸ Scene <N> Reference Plates */}
        <div className="flex items-center gap-2 min-w-0">
          <ChevronRight
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${
              isExpanded ? 'rotate-90 text-white' : ''
            }`}
          />
          <span className="text-xs font-semibold text-slate-100 whitespace-nowrap">
            Scene {scenePackage.sceneNumber} Reference Plates
          </span>
        </div>

        {/* Middle: Summary Chip with status indicator */}
        <div
          data-testid="scene-required-plates-chip"
          className="flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] bg-[#0b0c0e] border border-white/10 text-[11px] tabular-nums"
        >
          <span
            className={`inline-block h-1.5 w-1.5 rounded-full ${
              neededCount === 0 ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <span className="text-slate-300">
            {linkedCount}/{totalCount} linked
            {neededCount > 0 ? (
              <span className="text-amber-200/90 ml-1">· {neededCount} needed</span>
            ) : null}
          </span>
        </div>

        {/* Right: Stop-propagation button [Copy All Filenames] */}
        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            data-testid="copy-all-scene-plates-btn"
            title="Copy plain newline-separated list of all required plate filenames"
            onClick={handleCopyAll}
            className="inline-flex h-6 items-center gap-1.5 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors whitespace-nowrap"
          >
            {copiedAll ? (
              <>
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                <span>Copied All</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3 text-slate-400" aria-hidden="true" />
                <span>Copy All Filenames</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Expanded Content (when open) */}
      {isExpanded && (
        <div
          data-testid="scene-required-plates-body"
          className="border-t border-white/10 p-3 space-y-2 bg-[#0d0e11]"
        >
          {requiredPlates.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              No reference plates mapped for this scene.
            </p>
          ) : (
            <div className="space-y-1.5">
              {requiredPlates.map((plate) => {
                const thumbUrl =
                  plate.thumbnailDataUrl ||
                  (plate.linkedRecord?.assetId
                    ? masterThumbUrlsByKey?.get(plate.linkedRecord.assetId)
                    : null) ||
                  masterThumbUrlsByKey?.get(plate.handle) ||
                  null;
                const isCopied = copiedKey === plate.handle;

                return (
                  <div
                    key={plate.handle}
                    data-testid={`scene-required-plate-row-${plate.handle.replace(/^@/, '')}`}
                    className="flex items-start justify-between gap-3 p-2 rounded-[3px] border border-white/10 bg-[#14161b] hover:border-white/20 transition-colors"
                  >
                    {/* 80 × 45 16:9 Thumbnail container */}
                    <div className="w-20 aspect-video rounded-[2px] bg-[#FAF5E8] shrink-0 overflow-hidden flex items-center justify-center border border-black/15">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={plate.label}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="font-mono text-[9px] text-stone-500 uppercase tracking-wider font-medium">
                          NEEDED
                        </span>
                      )}
                    </div>

                    {/* Metadata & 100% full untruncated filename */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded-[2px] bg-[#0b0c0e] border border-white/15 text-slate-300">
                          {formatCategoryBadge(plate.assetType)}
                        </span>
                        <span className="text-xs font-medium text-slate-100">{plate.label}</span>
                      </div>

                      {/* 100% full untruncated filename (break-all whitespace-normal, zero truncate class!) */}
                      <div className="font-mono text-[11px] text-slate-300 break-all whitespace-normal select-all">
                        {plate.isLinked ? (
                          plate.fullFileName
                        ) : (
                          <span className="text-amber-200/90">
                            Unlinked / Needed: {plate.handle} ({plate.fullFileName})
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Status badge + Copy button */}
                    <div className="flex items-center gap-2 shrink-0 pt-0.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-[3px] px-2 py-0.5 font-mono text-[10.5px] uppercase font-medium border ${
                          plate.isLinked
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            plate.isLinked ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        {plate.isLinked ? 'Linked' : 'Needed'}
                      </span>

                      <button
                        type="button"
                        data-testid={`copy-plate-filename-btn-${plate.handle.replace(/^@/, '')}`}
                        title={`Copy full filename (${plate.fullFileName})`}
                        onClick={(e) => handleCopySingle(plate.handle, plate.fullFileName, e)}
                        className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3 text-slate-400" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
