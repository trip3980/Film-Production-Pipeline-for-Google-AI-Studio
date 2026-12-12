// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileUp, Search, X } from 'lucide-react';
import {
  formatPlainHumanPlateBadge,
  isHeroVehicleSubject,
  linkedPlateToManualSlotLink,
} from '../services/plateAutoMatcher';
import type {
  LinkedReferencePlateRecord,
  ManualSlotPlateLink,
  PlateApplyScope,
  ProjectPack,
} from '../types/projectPack';

export interface SlotPlateLinkPopoverProps {
  isOpen: boolean;
  anchorRect: DOMRect | null;
  slotNumber: 1 | 2 | 3;
  sceneNumber: number;
  project: ProjectPack;
  hasManualLink?: boolean;
  onClose: () => void;
  onLinkOption: (link: ManualSlotPlateLink, scope: PlateApplyScope) => void;
  onPickDesktopFile: (file: File, scope: PlateApplyScope) => void;
  onClearManualLink?: (scope: PlateApplyScope) => void;
}

interface SearchablePlateCandidate {
  key: string;
  searchHaystack: string;
  groupLabel: string;
  humanDisplayBadge: string;
  sceneHint: string;
  manualLink: ManualSlotPlateLink;
}

export const SlotPlateLinkPopover: React.FC<SlotPlateLinkPopoverProps> = ({
  isOpen,
  anchorRect,
  slotNumber,
  sceneNumber,
  project,
  hasManualLink,
  onClose,
  onLinkOption,
  onPickDesktopFile,
  onClearManualLink,
}) => {
  const [query, setQuery] = useState<string>('');
  const [applyScope, setApplyScope] = useState<PlateApplyScope>('shot');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const candidates = useMemo<SearchablePlateCandidate[]>(() => {
    const list: SearchablePlateCandidate[] = [];
    const linkedList: LinkedReferencePlateRecord[] = Object.values(
      project.linkedPlatesById ?? {},
    );

    for (const plate of linkedList) {
      if (plate.assetType === 'stage_frame') continue;
      const link = linkedPlateToManualSlotLink(plate);
      const inCurrentScene = plate.sceneNumbers.includes(sceneNumber);
      list.push({
        key: `linked-${plate.plateId}`,
        searchHaystack:
          `${plate.humanBadgeLabel} ${plate.subjectName} ${plate.shortLookLabel} ${plate.sceneNumbers.join(' ')}`.toLowerCase(),
        groupLabel: inCurrentScene ? 'Linked (Matches This Scene)' : 'Linked Folder Plates',
        humanDisplayBadge: plate.humanBadgeLabel,
        sceneHint:
          plate.sceneNumbers.length > 0
            ? `Sc ${plate.sceneNumbers.slice(0, 4).join(', ')}${plate.sceneNumbers.length > 4 ? '…' : ''}`
            : 'Folder plate',
        manualLink: link,
      });
    }

    for (const ch of project.characterManifest) {
      const badge = formatPlainHumanPlateBadge({
        handle: ch.handle,
        label: ch.label,
        slotRole: 'character_primary_master',
        lightingClock: 'OUTFIT',
        isVehicle: false,
      });
      const inCurrentScene = ch.sceneNumbers.includes(sceneNumber);
      list.push({
        key: `char-${ch.handle}`,
        searchHaystack:
          `${badge.humanDisplayBadge} ${ch.characterName} ${ch.label} ${ch.sceneNumbers.join(' ')}`.toLowerCase(),
        groupLabel: inCurrentScene ? 'Active Scene Cast' : 'Characters & Pets',
        humanDisplayBadge: badge.humanDisplayBadge,
        sceneHint: inCurrentScene ? `Scene ${sceneNumber}` : `${ch.sceneNumbers.length} scenes`,
        manualLink: {
          handle: ch.handle,
          label: ch.label,
          humanDisplayBadge: badge.humanDisplayBadge,
          masterFilename: `${ch.handle.replace(/^@/, '')}_Outfit_Master.png`,
          lightingClock: 'OUTFIT',
          isVehicleOrCabinSubject: false,
        },
      });
    }

    for (const sc of project.sceneSheetManifest) {
      const isVeh =
        sc.kind === 'prop' ||
        isHeroVehicleSubject(sc.handle, sc.label, sc.visualDescriptor);
      const clock = /night/i.test(`${sc.handle} ${sc.label}`) ? 'NIGHT' : 'DAY';
      const badge = formatPlainHumanPlateBadge({
        handle: sc.handle,
        label: sc.label,
        slotRole: isVeh ? 'vehicle_or_prop_master' : 'location_master',
        lightingClock: clock,
        isVehicle: isVeh,
      });
      const inCurrentScene = sc.sceneNumbers.includes(sceneNumber);
      list.push({
        key: `sc-${sc.handle}`,
        searchHaystack:
          `${badge.humanDisplayBadge} ${sc.label} ${sc.sceneNumbers.join(' ')}`.toLowerCase(),
        groupLabel: isVeh
          ? 'Vehicles & Hero Props'
          : inCurrentScene
            ? 'Active Scene Locations'
            : 'Locations',
        humanDisplayBadge: badge.humanDisplayBadge,
        sceneHint: inCurrentScene ? `Scene ${sceneNumber}` : `${sc.sceneNumbers.length} scenes`,
        manualLink: {
          handle: sc.handle,
          label: sc.label,
          humanDisplayBadge: badge.humanDisplayBadge,
          masterFilename: `${sc.handle.replace(/^@/, '')}_${clock === 'NIGHT' ? 'Night' : 'Day'}_Master.png`,
          lightingClock: clock,
          isVehicleOrCabinSubject: isVeh,
        },
      });
    }

    return list;
  }, [project.linkedPlatesById, project.characterManifest, project.sceneSheetManifest, sceneNumber]);

  const filteredCandidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return candidates.slice(0, 36);
    return candidates.filter((c) => c.searchHaystack.includes(q)).slice(0, 36);
  }, [candidates, query]);

  if (!isOpen || !anchorRect || typeof document === 'undefined') {
    return null;
  }

  const widthPx = 340;
  const maxHeightPx = 390;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const left = Math.max(12, Math.min(anchorRect.left, vw - widthPx - 12));
  const openAbove = anchorRect.bottom + maxHeightPx > vh - 12 && anchorRect.top > maxHeightPx;
  const top = openAbove
    ? Math.max(12, anchorRect.top - maxHeightPx - 6)
    : Math.min(vh - maxHeightPx - 12, anchorRect.bottom + 6);

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Link Plate to Slot ${slotNumber}`}
      data-testid={`slot-link-popover-${slotNumber}`}
      onClick={(e) => e.stopPropagation()}
      style={{ top, left, width: widthPx, maxHeight: maxHeightPx }}
      className="fixed z-[9200] flex flex-col rounded-[3px] border border-white/15 bg-[#121417] text-slate-100 shadow-2xl overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/15 px-3 py-2 bg-[#0b0c0e]">
        <span className="text-xs font-semibold text-white">
          Link Plate · Slot {slotNumber}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close plate picker"
          className="inline-flex h-5 w-5 items-center justify-center rounded-[3px] text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Scope selector: This Shot vs Scene N vs Scene N Onward */}
      <div className="px-3 pt-2 pb-1.5 flex items-center justify-between gap-2 border-b border-white/10 text-[11px]">
        <span className="text-slate-400 shrink-0">Apply:</span>
        <div className="grid grid-cols-3 gap-1 rounded-[3px] border border-white/15 bg-[#0b0c0e] p-0.5 flex-1">
          <button
            type="button"
            onClick={() => setApplyScope('shot')}
            className={`px-1.5 py-0.5 rounded-[2px] font-medium whitespace-nowrap ${
              applyScope === 'shot' ? 'bg-[#171a1f] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            This Shot
          </button>
          <button
            type="button"
            onClick={() => setApplyScope('scene')}
            className={`px-1.5 py-0.5 rounded-[2px] font-medium whitespace-nowrap tabular-nums ${
              applyScope === 'scene' ? 'bg-[#171a1f] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Scene {sceneNumber}
          </button>
          <button
            type="button"
            onClick={() => setApplyScope('scene_onward')}
            title={`Propagate across Scene ${sceneNumber} onward`}
            className={`px-1.5 py-0.5 rounded-[2px] font-medium whitespace-nowrap tabular-nums ${
              applyScope === 'scene_onward'
                ? 'bg-[#2d81ff] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sc {sceneNumber}+
          </button>
        </div>
      </div>

      {/* Search bar + Desktop file chooser */}
      <div className="p-2.5 space-y-2 border-b border-white/10">
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search character, vehicle, room, or prop…"
            className="h-7 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                onPickDesktopFile(file, applyScope);
                onClose();
              }
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[3px] border border-white/15 bg-[#171a1f] px-2.5 text-xs font-medium text-slate-100 hover:bg-white/10"
          >
            <FileUp className="h-3.5 w-3.5 text-[#60a5fa]" aria-hidden="true" />
            <span>Choose Image File…</span>
          </button>

          {hasManualLink && onClearManualLink && (
            <button
              type="button"
              onClick={() => {
                onClearManualLink(applyScope);
                onClose();
              }}
              className="h-7 rounded-[3px] border border-white/15 bg-[#171a1f] px-2.5 text-xs text-amber-200 hover:bg-white/10"
            >
              Reset Auto
            </button>
          )}
        </div>
      </div>

      {/* Candidate List */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        {filteredCandidates.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-slate-400">
            No matching plates. Choose an image file above or link your plates folder.
          </p>
        ) : (
          filteredCandidates.map((cand) => (
            <button
              key={cand.key}
              type="button"
              onClick={() => {
                onLinkOption(cand.manualLink, applyScope);
                onClose();
              }}
              className="flex w-full items-center justify-between gap-2 rounded-[3px] px-2.5 py-1.5 text-left hover:bg-white/10 transition-colors"
            >
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-slate-100">
                  {cand.humanDisplayBadge}
                </div>
                <div className="truncate text-[10.5px] text-slate-400">
                  {cand.groupLabel} · {cand.sceneHint}
                </div>
              </div>
              <span className="text-[10.5px] text-[#60a5fa] whitespace-nowrap shrink-0 tabular-nums">
                {applyScope === 'scene_onward'
                  ? `Sc${sceneNumber}+`
                  : applyScope === 'scene'
                    ? `Sc${sceneNumber}`
                    : 'Link'}
              </span>
            </button>
          ))
        )}
      </div>
    </div>,
    document.body,
  );
};
