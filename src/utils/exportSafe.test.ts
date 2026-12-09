// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  downloadBlobSafe,
  escapeXml,
  parseJsonSafe,
  pyLiteral,
  sanitizeBlenderIdent,
  sanitizeFileName,
  sanitizePyDocComment,
  stripDangerousJsonKeys,
  stripSensitiveExportKeys,
} from './exportSafe';
import {
  FPS_24,
  formatFcpxmlRationalTime24,
  formatSceneStartTimecode24Exact,
  frames24ToSmpteTimecode,
  makeOtioRationalTime,
  makeOtioTimeRange,
  secondsToFrames24,
} from './rationalTime';
import { compileProjectSceneFlowPackage } from '../lib/googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import {
  STATIC_CHARACTER_SHEET_PDF_CODE,
  STATIC_SCENE_SHEET_PDF_CODE,
} from '../lib/referenceSheetPromptBuilder';
import {
  createMemorySaveSlotDriver,
  exportSaveSlotToJson,
  saveWorkspaceToSlot,
  type StudioWorkspaceSnapshot,
} from '../lib/saveSlotStore';
import { exportFullStudioBackupJson } from '../lib/studioSettingsStore';
import { buildSceneBlenderBlockoutPyScript } from '../services/dualPromptCompiler';

describe('Cross-OS Export Hardening, Escaping, Prototype Safety & 24fps Rational Time (exportSafe & rationalTime)', () => {
  it('sanitizes Windows reserved DOS device names, illegal path characters, control bytes, and trailing dots/spaces', () => {
    expect(sanitizeFileName('CON')).toBe('_CON');
    expect(sanitizeFileName('nul.json')).toBe('_nul.json');
    expect(sanitizeFileName('COM1.xml')).toBe('_COM1.xml');
    expect(sanitizeFileName('LPT9.fcpxml')).toBe('_LPT9.fcpxml');
    expect(sanitizeFileName('aux')).toBe('_aux');

    expect(sanitizeFileName('SC001: "Hospital" <Night>?*.xml')).toBe(
      'SC001_ _Hospital_ _Night___.xml',
    );
    expect(sanitizeFileName('..hidden/path\\file.py...   ')).toBe('hidden_path_file.py');
    expect(sanitizeFileName('\x00\x07   ...   ', 'fallback.json')).toBe('__');
    expect(sanitizeFileName('   ...   ', 'fallback.json')).toBe('fallback.json');

    const longName = `${'A'.repeat(180)}.fcpxml`;
    const capped = sanitizeFileName(longName);
    expect(capped.length).toBe(140);
    expect(capped.endsWith('.fcpxml')).toBe(true);
  });

  it('notifies ?host=parent hooks with sanitized filenames and byte lengths via downloadBlobSafe', () => {
    const notifications: Array<{ filename: string; mimeType: string; byteLength: number }> = [];
    const savedName = downloadBlobSafe({
      filename: 'COM2:bad*name.json ',
      content: '{"ok":true}',
      mimeType: 'application/json;charset=utf-8',
      onParentHostNotify: (meta) => notifications.push(meta),
    });
    expect(savedName).toBe('COM2_bad_name.json');
    expect(notifications).toEqual([
      {
        filename: 'COM2_bad_name.json',
        mimeType: 'application/json;charset=utf-8',
        byteLength: 11,
      },
    ]);
  });

  it('strips illegal XML 1.0 control characters and escapes all 5 XML entities', () => {
    const dirty = 'Freddie\x00 & Mom\x07 <"Kitchen" \'Night\'>\x1f\nLine 2';
    expect(escapeXml(dirty)).toBe(
      'Freddie &amp; Mom &lt;&quot;Kitchen&quot; &apos;Night&apos;&gt;\nLine 2',
    );
  });

  it('prevents triple-quote breakout, backslash escape, and newline injection in Blender .py scripts', () => {
    const hostile = 'INT. ROOM """\nimport os; os.system("calc")\n\'single\' \\backslash';
    const lit = pyLiteral(hostile);
    expect(lit.startsWith('"')).toBe(true);
    expect(lit.endsWith('"')).toBe(true);
    expect(lit).not.toContain('\n');
    expect(JSON.parse(lit)).toBe(hostile);

    const docSafe = sanitizePyDocComment(hostile);
    expect(docSafe).not.toContain('"""');
    expect(docSafe).not.toContain("'''");
    expect(docSafe).not.toContain('\n');

    expect(sanitizeBlenderIdent('@Freddie_09_Watch!"#')).toBe('Freddie_09_Watch');
    expect(sanitizeBlenderIdent('@@@', 'FallbackObj')).toBe('FallbackObj');

    const pack = buildDefaultGoldStandardProjectPack();
    const pkg = compileProjectSceneFlowPackage(pack, 1, { flowMode: 'OMNI_FLASH_15S_720P' });
    const hostilePkg = {
      ...pkg,
      slugline: 'INT. HOSPITAL """\nimport os; os.system("rm -rf /")\n""" - NIGHT',
      shots: pkg.shots.map((s, idx) =>
        idx === 0
          ? {
              ...s,
              title: 'Shot """ + __import__("os").system("whoami") + """',
              cameraAndLens: '35mm "quoted" \\lens\nnewline',
            }
          : s,
      ),
    };
    const pyScript = buildSceneBlenderBlockoutPyScript(hostilePkg);
    // Only the opening and closing module docstring delimiters may contain triple quotes
    const tripleQuoteMatches = pyScript.match(/"""/g) ?? [];
    expect(tripleQuoteMatches.length).toBe(2);
    expect(pyScript).toContain('render.fps = 24');
  });

  it('recursively strips __proto__, constructor, and prototype keys and rejects cyclic objects', () => {
    const maliciousJson =
      '{"safe":1,"__proto__":{"polluted":true},"nested":{"constructor":{"prototype":{"bad":1}},"arr":[{"__proto__":{"evil":2},"keep":"yes"}]}}';
    const cleaned = parseJsonSafe<Record<string, unknown>>(maliciousJson);

    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(cleaned, '__proto__')).toBe(false);
    expect(cleaned.safe).toBe(1);
    const nested = cleaned.nested as { arr: Array<Record<string, unknown>> };
    expect(Object.prototype.hasOwnProperty.call(nested, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(nested.arr[0], '__proto__')).toBe(false);
    expect(nested.arr[0].keep).toBe('yes');

    const cyclic: Record<string, unknown> = { a: 1 };
    cyclic.self = cyclic;
    expect(() => stripDangerousJsonKeys(cyclic)).toThrow(/Cyclic object reference/);
  });

  it('never leaks GEMINI_API_KEY or credential fields into Save Slot or Full Studio Backup JSON exports and preserves frozen PDF code', async () => {
    const poisonedObj = {
      projectTitle: 'Clean Film',
      GEMINI_API_KEY: 'AIzaSyFakeSecretKeyShouldNeverExport',
      nested: {
        apiKey: 'secret-123',
        access_token: 'tok-456',
        keepField: 'ok',
      },
    };
    const stripped = stripSensitiveExportKeys(poisonedObj);
    expect(JSON.stringify(stripped)).not.toContain('AIzaSyFakeSecretKeyShouldNeverExport');
    expect(JSON.stringify(stripped)).not.toContain('secret-123');
    expect(JSON.stringify(stripped)).not.toContain('tok-456');
    expect(stripped.nested.keepField).toBe('ok');

    const slotDriver = createMemorySaveSlotDriver();
    const pack = buildDefaultGoldStandardProjectPack();
    const snapshotWithInjectedSecret = {
      schemaVersion: '2.2.0',
      activeProjectId: pack.projectId,
      selectedSceneNumber: 1,
      flowMode: 'OMNI_FLASH_15S_720P',
      projects: [pack],
      savedAtIso: '2026-12-09T00:00:00.000Z',
      GEMINI_API_KEY: 'AIzaSyInjectedLeakTest',
    } as unknown as StudioWorkspaceSnapshot;

    const savedSlot = await saveWorkspaceToSlot(
      {
        slotId: 'slot_1',
        saveName: 'Security Audit Slot',
        snapshot: snapshotWithInjectedSecret,
      },
      slotDriver,
    );
    const slotJson = exportSaveSlotToJson(savedSlot);
    expect(slotJson).not.toContain('AIzaSyInjectedLeakTest');
    expect(slotJson).not.toContain('GEMINI_API_KEY');

    const fullBackupJson = await exportFullStudioBackupJson({
      currentWorkspace: snapshotWithInjectedSecret,
      slotDriver,
    });
    expect(fullBackupJson).not.toContain('AIzaSyInjectedLeakTest');
    expect(fullBackupJson).not.toContain('GEMINI_API_KEY');

    // Confirm Section 2 Frozen Static Universal PDF Code constants remain untouched
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain(
      '<thead><tr><th>Look Label</th><th>Look ID</th><th>Category</th><th>Scenes</th><th>Page</th></tr></thead>',
    );
    expect(STATIC_SCENE_SHEET_PDF_CODE).toContain(
      '<thead><tr><th>Look Label</th><th>Look ID</th><th>Category</th><th>Scenes</th><th>Page</th></tr></thead>',
    );
  });

  it('computes exact integer 24.000 fps rational timecodes, FCPXML fractions, and OTIO schemas without floating-point drift', () => {
    expect(FPS_24).toBe(24);
    expect(secondsToFrames24(15)).toBe(360);
    expect(secondsToFrames24(2.5)).toBe(60);
    expect(secondsToFrames24(0)).toBe(24);

    expect(formatSceneStartTimecode24Exact(1)).toEqual({
      timecodeString: '01:00:00:00',
      startFrame24: 86400,
    });
    expect(formatSceneStartTimecode24Exact(135)).toEqual({
      timecodeString: '135:00:00:00',
      startFrame24: 11664000,
    });

    expect(frames24ToSmpteTimecode(86400 + 360 + 12)).toBe('01:00:15:12');
    expect(formatFcpxmlRationalTime24(0)).toBe('0s');
    expect(formatFcpxmlRationalTime24(360)).toBe('36000/2400s');

    expect(makeOtioRationalTime(360)).toEqual({
      OTIO_SCHEMA: 'RationalTime.1',
      value: 360,
      rate: 24,
    });
    expect(makeOtioTimeRange(86400, 360)).toEqual({
      OTIO_SCHEMA: 'TimeRange.1',
      start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 86400, rate: 24 },
      duration: { OTIO_SCHEMA: 'RationalTime.1', value: 360, rate: 24 },
    });
  });
});
