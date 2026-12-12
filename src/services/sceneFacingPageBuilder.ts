// SPDX-License-Identifier: Apache-2.0
/**
 * Script Supervisor's Facing Page — Per-Scene 1-Page Editorial Inventory
 * Modeled on `storytold/craft-libs` (`craft-timeline`) and `storytold/filmcraft`.
 *
 * Produces crisp, pure HTML formatted for both interactive desktop app preview
 * and pixel-perfect 1-page `Letter Landscape` Print-to-PDF binder printing.
 * Zero changes to frozen referenceSheetPromptBuilder.ts.
 */

import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import type { LinkedReferencePlateRecord } from '../types/projectPack';
import {
  type InterchangeClip,
  type InterchangeProject,
  buildInterchangeProject,
} from '../lib/craftTimelineInterchange';
import { collectSceneRequiredPlates } from './plateAutoMatcher';
import { escapeXml } from '../utils/exportSafe';

export interface BuildSceneFacingPageParams {
  scenePackage: CompiledSceneFlowPackage;
  interchangeProject?: InterchangeProject;
  linkedPlatesById?: Record<string, LinkedReferencePlateRecord>;
  projectTitle?: string;
  eighthsLabel?: string;
  isFullBinder?: boolean;
}

function getScriptLiningNotation(deliveryType: string, spokenLine?: string): {
  badge: string;
  description: string;
  cssClass: string;
} {
  if (deliveryType === 'vocal_nonverbal') {
    return {
      badge: '〰 Vocal Sound (Mouth SFX)',
      description: 'Solo human mouth vocalization without mechanical SFX',
      cssClass: 'lining-os-vo',
    };
  }
  const hasSpoken = Boolean(spokenLine && spokenLine.trim().length > 0);
  if (deliveryType === 'onscreen' || (hasSpoken && deliveryType !== 'offscreen_os' && deliveryType !== 'voiceover_vo')) {
    return {
      badge: '━━ On-Cam Dialogue',
      description: 'Solid script supervisor line',
      cssClass: 'lining-oncam',
    };
  }
  if (deliveryType === 'offscreen_os' || deliveryType === 'voiceover_vo') {
    return {
      badge: '〰〰 Off-Screen / VO',
      description: 'Wavy script supervisor line',
      cssClass: 'lining-os-vo',
    };
  }
  return {
    badge: 'MOS Action',
    description: 'Silent action or pure visual beat',
    cssClass: 'lining-mos',
  };
}

/**
 * Builds the standalone 1-Page Letter Landscape HTML document for a single scene's facing page.
 */
export function buildSceneFacingPageHtml(params: BuildSceneFacingPageParams): string {
  const { scenePackage, linkedPlatesById = {}, projectTitle = 'The Me Inside of Me' } = params;
  const project = params.interchangeProject ?? buildInterchangeProject(scenePackage, { projectTitle });
  const requiredPlates = collectSceneRequiredPlates(scenePackage, linkedPlatesById);

  const sceneCode = scenePackage.sceneCode;
  const slugline = scenePackage.slugline;
  const era = scenePackage.era || 'July 1981';
  const lighting = scenePackage.lightingClock || 'DAY';
  const pageCountLabel = params.eighthsLabel || scenePackage.pages || '1 pg';
  const totalFrames = project.totalDurationFrames;
  const totalSec = project.report.totalDurationSec;

  const mezCount = project.report.mezzanineCount;
  const ocfCount = project.report.ocfFallbackCount;
  const frame0Count = project.report.approvedFrame0Count;
  const slugCount = project.report.unshotSlugCount;

  // Plates Table HTML
  const platesRowsHtml = requiredPlates.length === 0
    ? `<tr><td colspan="5" class="empty-cell">No reference image plates required for ${escapeXml(sceneCode)}.</td></tr>`
    : requiredPlates.map((plate) => {
        const catUpper = plate.assetType.toUpperCase();
        const subFolder =
          plate.assetType === 'character'
            ? 'CHARACTERS'
            : plate.assetType === 'location'
              ? 'SCENES'
              : plate.assetType === 'pet'
                ? 'PETS'
                : plate.assetType === 'environment_layer'
                  ? 'ENVIRONMENTS'
                  : 'VEHICLES_PROPS';
        const relTurnoverPath = `01_PLATES/${subFolder}/${plate.fullFileName}`;
        const statusClass = plate.isLinked ? 'status-linked' : 'status-unlinked';
        const statusLabel = plate.isLinked ? 'LINKED' : 'UNLINKED / NEEDED';

        return `
          <tr>
            <td class="plate-cat"><span class="cat-chip cat-${plate.assetType}">${catUpper}</span></td>
            <td class="plate-handle font-mono">${escapeXml(plate.handle)}</td>
            <td class="plate-name font-mono break-all">${escapeXml(plate.fullFileName)}</td>
            <td class="plate-rel font-mono text-muted break-all">${escapeXml(relTurnoverPath)}</td>
            <td class="plate-status"><span class="badge ${statusClass}">${statusLabel}</span></td>
          </tr>`;
      }).join('');

  // Shots Table HTML
  const shotRowsHtml = project.clips.map((clip: InterchangeClip) => {
    const lining = getScriptLiningNotation(clip.deliveryType, clip.dialogueLine);
    const tierClass =
      clip.resolution.tier === 'MEZZANINE'
        ? 'tier-mez'
        : clip.resolution.tier === 'OCF_DAILY'
          ? 'tier-ocf'
          : clip.resolution.tier === 'APPROVED_FRAME0_ANIMATIC_STILL'
            ? 'tier-frame0'
            : 'tier-slug';

    const castList = clip.castLabels.length > 0 ? clip.castLabels.join(', ') : 'None';
    const propList = clip.propHandles.length > 0 ? clip.propHandles.join(' ') : '—';
    const dialoguePreview = clip.dialogueLine ? `“${clip.dialogueLine}”` : clip.actionSummary;
    const slateDisplay = clip.bridgedArrivalShotId
      ? `${escapeXml(clip.shotId)}<br/><span class="text-muted text-[9px]">→ ${escapeXml(clip.bridgedArrivalShotId)} (2-SHOT BRIDGE)</span>`
      : escapeXml(clip.shotId);
    const dryStemNote = clip.dryDialogueStemFileName
      ? `<br/><span class="text-muted text-[9px]">Dry Stem: ${escapeXml(clip.dryDialogueStemFileName)}</span>`
      : '';

    return `
      <tr>
        <td class="col-slate font-mono font-bold">${slateDisplay}</td>
        <td class="col-lining"><span class="lining-badge ${lining.cssClass}">${escapeXml(lining.badge)}</span></td>
        <td class="col-lens font-mono">${escapeXml(clip.shotScaleLabel)}<br/><span class="text-muted">${clip.lensMm}mm</span></td>
        <td class="col-tc font-mono text-right">${clip.recordStartTimecode}<br/><span class="text-muted">${clip.recordDurationFrames}f · ${Number((clip.recordDurationFrames / 24).toFixed(1))}s</span></td>
        <td class="col-take font-mono text-center"><span class="take-pill">${escapeXml(clip.resolution.takeLabel)}</span></td>
        <td class="col-tier font-mono break-all"><span class="tier-badge ${tierClass}">${clip.resolution.tier}</span><br/><span class="text-muted text-[9px]">${escapeXml(clip.resolution.fileName)}</span>${dryStemNote}</td>
        <td class="col-cast"><span class="cast-names">${escapeXml(castList)}</span><br/><span class="prop-handles font-mono text-muted text-[9.5px]">${escapeXml(propList)}</span></td>
        <td class="col-cue text-[10px] break-words">${escapeXml(dialoguePreview)}</td>
        <td class="col-notes"><div class="blank-notes-line"></div></td>
      </tr>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>${escapeXml(sceneCode)} Script Supervisor Facing Page — ${escapeXml(projectTitle)}</title>
  <style>
    /* CSS Reset & Base */
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #0b0c0e;
      color: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 11px;
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .font-mono { font-family: ui-monospace, SFMono-Regular, "Geist Mono", Menlo, Monaco, Consolas, monospace; }
    .font-bold { font-weight: 700; }
    .break-all { word-break: break-all; }
    .break-words { word-break: break-word; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .text-muted { color: #94a3b8; }
    .text-\\[9px\\] { font-size: 9px; }
    .text-\\[9\\.5px\\] { font-size: 9.5px; }
    .text-\\[10px\\] { font-size: 10px; }

    /* Page Canvas */
    .facing-page {
      max-width: 1100px;
      margin: 16px auto;
      background: #121417;
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 3px;
      padding: 18px 22px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);
    }

    /* Scene Header Bar */
    .header-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      border-bottom: 2px solid rgba(255, 255, 255, 0.2);
      padding-bottom: 12px;
      margin-bottom: 14px;
    }
    .header-left { display: flex; align-items: baseline; gap: 10px; }
    .scene-title { font-size: 18px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; }
    .scene-slug { font-size: 13px; font-weight: 600; color: #cbd5e1; }
    .header-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11px; }
    .meta-pill {
      background: #171a1f;
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 3px;
      padding: 2px 7px;
      font-weight: 500;
    }
    .tally-pill {
      border-radius: 3px;
      padding: 2px 7px;
      font-weight: 600;
      font-size: 10.5px;
    }
    .tally-mez { background: rgba(34, 197, 94, 0.15); color: #4ade80; border: 1px solid rgba(34, 197, 94, 0.3); }
    .tally-ocf { background: rgba(234, 179, 8, 0.15); color: #facc15; border: 1px solid rgba(234, 179, 8, 0.3); }
    .tally-frame0 { background: rgba(59, 130, 246, 0.15); color: #93c5fd; border: 1px solid rgba(59, 130, 246, 0.35); }
    .tally-slug { background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3); }

    /* Section Headings */
    .section-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #94a3b8;
      margin: 12px 0 6px 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    /* Tables */
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
      margin-bottom: 12px;
    }
    th {
      background: #171a1f;
      color: #cbd5e1;
      font-weight: 600;
      text-align: left;
      padding: 5px 6px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      font-size: 10px;
      letter-spacing: 0.02em;
    }
    td {
      padding: 5px 6px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      vertical-align: top;
    }
    tr:nth-child(even) { background: rgba(255, 255, 255, 0.02); }

    /* Plates Table */
    .cat-chip {
      font-size: 9px;
      font-weight: 700;
      padding: 1px 4px;
      border-radius: 2px;
    }
    .cat-character { background: #2e1065; color: #c084fc; border: 1px solid #7e22ce; }
    .cat-location { background: #064e3b; color: #6ee7b7; border: 1px solid #059669; }
    .cat-props { background: #451a03; color: #fdba74; border: 1px solid #d97706; }
    .cat-vehicle { background: #1e3a8a; color: #93c5fd; border: 1px solid #2563eb; }
    .cat-pet { background: #14532d; color: #86efac; border: 1px solid #16a34a; }

    .badge {
      display: inline-block;
      font-size: 9px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 2px;
    }
    .status-linked { background: rgba(34, 197, 94, 0.15); color: #4ade80; border: 1px solid rgba(34, 197, 94, 0.4); }
    .status-unlinked { background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); }

    /* Lining Badges */
    .lining-badge {
      display: inline-block;
      font-size: 9.5px;
      font-weight: 700;
      padding: 1.5px 5px;
      border-radius: 2px;
      white-space: nowrap;
    }
    .lining-oncam { background: rgba(59, 130, 246, 0.15); color: #93c5fd; border: 1px solid rgba(59, 130, 246, 0.4); }
    .lining-os-vo { background: rgba(168, 85, 247, 0.15); color: #d8b4fe; border: 1px solid rgba(168, 85, 247, 0.4); }
    .lining-mos { background: rgba(148, 163, 184, 0.15); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.3); }

    /* Tiers */
    .tier-badge {
      font-size: 9px;
      font-weight: 700;
      padding: 1px 4px;
      border-radius: 2px;
    }
    .tier-mez { background: rgba(34, 197, 94, 0.2); color: #86efac; border: 1px solid rgba(34, 197, 94, 0.5); }
    .tier-ocf { background: rgba(234, 179, 8, 0.2); color: #fde047; border: 1px solid rgba(234, 179, 8, 0.5); }
    .tier-frame0 { background: rgba(59, 130, 246, 0.2); color: #93c5fd; border: 1px solid rgba(59, 130, 246, 0.5); }
    .tier-slug { background: rgba(239, 68, 68, 0.2); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.5); }

    .take-pill {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      background: #171a1f;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 3px;
      padding: 1px 5px;
    }

    /* Blank Notes Column */
    .blank-notes-line {
      height: 22px;
      border-bottom: 1px dashed rgba(255, 255, 255, 0.2);
    }

    /* Print Styles: Crisp high-contrast 1-page landscape PDF */
    @media print {
      @page {
        size: letter landscape;
        margin: 0.3in;
      }
      html, body {
        background: #ffffff !important;
        color: #0b0c0e !important;
        font-size: 10px;
      }
      .facing-page {
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        border: none !important;
        box-shadow: none !important;
        page-break-after: always;
        break-after: page;
      }
      .header-bar { border-bottom: 2px solid #000000 !important; }
      .scene-title { color: #000000 !important; }
      .scene-slug { color: #1e293b !important; }
      .meta-pill { background: #f1f5f9 !important; border: 1px solid #cbd5e1 !important; color: #0f172a !important; }
      .tally-pill { border: 1px solid #000000 !important; }
      .tally-mez { background: #dcfce7 !important; color: #166534 !important; }
      .tally-ocf { background: #fef9c3 !important; color: #854d0e !important; }
      .tally-slug { background: #fee2e2 !important; color: #991b1b !important; }
      th {
        background: #f8fafc !important;
        color: #0f172a !important;
        border: 1px solid #94a3b8 !important;
      }
      td {
        border: 1px solid #cbd5e1 !important;
        color: #0f172a !important;
      }
      tr:nth-child(even) { background: #f8fafc !important; }
      .text-muted { color: #64748b !important; }
      .blank-notes-line { border-bottom: 1px dashed #94a3b8 !important; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="facing-page">
    <!-- Scene Header Bar -->
    <header class="header-bar">
      <div class="header-left">
        <span class="scene-title font-mono">${escapeXml(sceneCode)}</span>
        <span class="scene-slug font-mono">${escapeXml(slugline)}</span>
      </div>
      <div class="header-meta">
        <span class="meta-pill font-mono">${escapeXml(pageCountLabel)}</span>
        <span class="meta-pill font-mono">${escapeXml(era)} · ${escapeXml(lighting)}</span>
        <span class="meta-pill font-mono">${totalSec}s · ${totalFrames} frames</span>
        <span class="tally-pill tally-mez">Mezzanine: ${mezCount}</span>
        <span class="tally-pill tally-ocf">OCF Daily: ${ocfCount}</span>
        <span class="tally-pill tally-frame0">Frame-0: ${frame0Count}</span>
        <span class="tally-pill tally-slug">Unshot: ${slugCount}</span>
      </div>
    </header>

    <!-- Required Reference Plates Table -->
    <section>
      <div class="section-title">
        <span>Scene Required Reference Plates Inventory (${requiredPlates.length} Plates)</span>
        <span class="font-mono text-muted text-[9.5px]">01_PLATES/...</span>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width: 80px;">Category</th>
            <th style="width: 140px;">Handle</th>
            <th>Required Master Filename (Full Untruncated)</th>
            <th>Turnover Relative Path</th>
            <th style="width: 120px;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${platesRowsHtml}
        </tbody>
      </table>
    </section>

    <!-- Script Supervisor Facing Page Table -->
    <section>
      <div class="section-title">
        <span>Script Supervisor Editorial Facing Table (${project.clips.length} Setups · Assembly V1)</span>
        <span class="font-mono text-muted text-[9.5px]">TC ${project.startTimecode} -> ${project.endTimecode}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width: 70px;">Setup/Slate</th>
            <th style="width: 110px;">Script Lining</th>
            <th style="width: 85px;">Size · Lens</th>
            <th style="width: 105px;" class="text-right">TC &amp; Dur</th>
            <th style="width: 48px;" class="text-center">Take</th>
            <th style="width: 160px;">Primary Editorial File &amp; Tier</th>
            <th style="width: 160px;">Cast &amp; Active Props</th>
            <th>Dialogue Cue / Continuity Beat</th>
            <th style="width: 100px;">Editor Notes</th>
          </tr>
        </thead>
        <tbody>
          ${shotRowsHtml}
        </tbody>
      </table>
    </section>
  </div>
</body>
</html>`;
}

/**
 * Builds a multi-page binder HTML containing the facing page for every scene in the project.
 */
export function buildFullBinderFacingPagesHtml(params: {
  scenePackages: CompiledSceneFlowPackage[];
  linkedPlatesById?: Record<string, LinkedReferencePlateRecord>;
  projectTitle?: string;
}): string {
  const { scenePackages, linkedPlatesById = {}, projectTitle = 'The Me Inside of Me' } = params;
  const pagesHtml = scenePackages
    .map((scenePackage) => buildSceneFacingPageHtml({ scenePackage, linkedPlatesById, projectTitle, isFullBinder: true }))
    // Extract inner body content of each page for concatenating
    .map((doc) => {
      const match = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(doc);
      return match ? match[1] : doc;
    })
    .join('\n<div style="page-break-after: always; break-after: page;"></div>\n');

  // Wrap in single master HTML shell
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Complete Production Binder Facing Pages — ${escapeXml(projectTitle)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0;
      background: #0b0c0e; color: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 11px; line-height: 1.35;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .font-mono { font-family: ui-monospace, SFMono-Regular, "Geist Mono", Menlo, Monaco, Consolas, monospace; }
    .font-bold { font-weight: 700; }
    .break-all { word-break: break-all; }
    .break-words { word-break: break-word; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .text-muted { color: #94a3b8; }
    .facing-page {
      max-width: 1100px; margin: 20px auto; background: #121417;
      border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 3px; padding: 18px 22px;
    }
    .header-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 2px solid rgba(255, 255, 255, 0.2); padding-bottom: 12px; margin-bottom: 14px; }
    .header-left { display: flex; align-items: baseline; gap: 10px; }
    .scene-title { font-size: 18px; font-weight: 800; color: #ffffff; }
    .scene-slug { font-size: 13px; font-weight: 600; color: #cbd5e1; }
    .header-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11px; }
    .meta-pill { background: #171a1f; border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 3px; padding: 2px 7px; }
    .tally-pill { border-radius: 3px; padding: 2px 7px; font-weight: 600; font-size: 10.5px; }
    .tally-mez { background: rgba(34, 197, 94, 0.15); color: #4ade80; border: 1px solid rgba(34, 197, 94, 0.3); }
    .tally-ocf { background: rgba(234, 179, 8, 0.15); color: #facc15; border: 1px solid rgba(234, 179, 8, 0.3); }
    .tally-slug { background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3); }
    .section-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; margin: 12px 0 6px 0; display: flex; align-items: center; justify-content: space-between; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-bottom: 12px; }
    th { background: #171a1f; color: #cbd5e1; font-weight: 600; text-align: left; padding: 5px 6px; border: 1px solid rgba(255, 255, 255, 0.12); font-size: 10px; }
    td { padding: 5px 6px; border: 1px solid rgba(255, 255, 255, 0.1); vertical-align: top; }
    tr:nth-child(even) { background: rgba(255, 255, 255, 0.02); }
    .cat-chip { font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 2px; }
    .cat-character { background: #2e1065; color: #c084fc; border: 1px solid #7e22ce; }
    .cat-location { background: #064e3b; color: #6ee7b7; border: 1px solid #059669; }
    .cat-props { background: #451a03; color: #fdba74; border: 1px solid #d97706; }
    .cat-vehicle { background: #1e3a8a; color: #93c5fd; border: 1px solid #2563eb; }
    .cat-pet { background: #14532d; color: #86efac; border: 1px solid #16a34a; }
    .badge { display: inline-block; font-size: 9px; font-weight: 700; padding: 1px 5px; border-radius: 2px; }
    .status-linked { background: rgba(34, 197, 94, 0.15); color: #4ade80; border: 1px solid rgba(34, 197, 94, 0.4); }
    .status-unlinked { background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); }
    .lining-badge { display: inline-block; font-size: 9.5px; font-weight: 700; padding: 1.5px 5px; border-radius: 2px; }
    .lining-oncam { background: rgba(59, 130, 246, 0.15); color: #93c5fd; border: 1px solid rgba(59, 130, 246, 0.4); }
    .lining-os-vo { background: rgba(168, 85, 247, 0.15); color: #d8b4fe; border: 1px solid rgba(168, 85, 247, 0.4); }
    .lining-mos { background: rgba(148, 163, 184, 0.15); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.3); }
    .tier-badge { font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 2px; }
    .tier-mez { background: rgba(34, 197, 94, 0.2); color: #86efac; border: 1px solid rgba(34, 197, 94, 0.5); }
    .tier-ocf { background: rgba(234, 179, 8, 0.2); color: #fde047; border: 1px solid rgba(234, 179, 8, 0.5); }
    .tier-slug { background: rgba(239, 68, 68, 0.2); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.5); }
    .take-pill { display: inline-block; font-size: 10px; font-weight: 700; background: #171a1f; border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 3px; padding: 1px 5px; }
    .blank-notes-line { height: 22px; border-bottom: 1px dashed rgba(255, 255, 255, 0.2); }
    @media print {
      @page { size: letter landscape; margin: 0.3in; }
      html, body { background: #ffffff !important; color: #0b0c0e !important; }
      .facing-page { max-width: 100% !important; margin: 0 0 20px 0 !important; padding: 0 !important; background: #ffffff !important; border: none !important; page-break-after: always; break-after: page; }
      .header-bar { border-bottom: 2px solid #000 !important; }
      .scene-title { color: #000 !important; }
      .scene-slug { color: #1e293b !important; }
      th { background: #f8fafc !important; color: #0f172a !important; border: 1px solid #94a3b8 !important; }
      td { border: 1px solid #cbd5e1 !important; color: #0f172a !important; }
      tr:nth-child(even) { background: #f8fafc !important; }
      .text-muted { color: #64748b !important; }
      .blank-notes-line { border-bottom: 1px dashed #94a3b8 !important; }
    }
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;
}
