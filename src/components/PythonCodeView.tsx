// SPDX-License-Identifier: Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Search } from 'lucide-react';

type ScriptVariant = 'refactored' | 'original';

export function PythonCodeView() {
  const [variant, setVariant] = useState<ScriptVariant>('refactored');
  const [refactoredSource, setRefactoredSource] = useState<string>('');
  const [originalSource, setOriginalSource] = useState<string>('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchScripts() {
      try {
        const [refRes, origRes] = await Promise.all([
          fetch('/flores_animation_pipeline.py'),
          fetch('/assets/aistudio/flores_animation_pipeline_dbec821c.py'),
        ]);
        if (!refRes.ok) {
          throw new Error(`Unable to load refactored script (HTTP ${refRes.status})`);
        }
        const refText = await refRes.text();
        const origText = origRes.ok ? await origRes.text() : '';
        if (!cancelled) {
          setRefactoredSource(refText);
          setOriginalSource(origText);
          setLoadError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load script source');
        }
      }
    }
    void fetchScripts();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeSource = variant === 'refactored' ? refactoredSource : originalSource;

  const lines = useMemo(() => activeSource.split('\n'), [activeSource]);

  const filteredLines = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) {
      return lines.map((content, idx) => ({ lineNumber: idx + 1, content }));
    }
    return lines
      .map((content, idx) => ({ lineNumber: idx + 1, content }))
      .filter((entry) => entry.content.toLowerCase().includes(trimmed));
  }, [lines, searchQuery]);

  async function handleCopy() {
    if (!activeSource) return;
    try {
      await navigator.clipboard.writeText(activeSource);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            Python Source Inspector
          </h2>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            {variant === 'refactored'
              ? `Refactored drop-in module · ${lines.length} lines · Python 3.10+ stdlib only`
              : `Original uploaded script · ${lines.length} lines · preserved unmodified for comparison`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Select Python script version"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          >
            <button
              type="button"
              onClick={() => setVariant('refactored')}
              aria-pressed={variant === 'refactored'}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                variant === 'refactored'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Refactored (Best Practices)
            </button>
            <button
              type="button"
              onClick={() => setVariant('original')}
              aria-pressed={variant === 'original'}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                variant === 'original'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Original Attachment
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!activeSource}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Copied Source</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Copy Source</span>
              </>
            )}
          </button>

          <a
            href="/flores_animation_pipeline.py"
            download="flores_animation_pipeline.py"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-xs font-medium text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download .py</span>
          </a>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50">
          <div className="relative flex-1 max-w-md">
            <label htmlFor="python-line-search" className="sr-only">
              Filter Python lines by symbol or keyword
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="python-line-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search functions, dataclasses, FFmpeg flags (e.g. anullsrc, SpeechMode)..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
            <span>
              {searchQuery.trim()
                ? `${filteredLines.length} matching lines`
                : `Showing all ${lines.length} lines`}
            </span>
            <span>·</span>
            <code className="text-slate-800">python3 flores_animation_pipeline.py --self-test</code>
          </div>
        </div>

        {loadError ? (
          <div className="p-6 text-sm text-rose-700">{loadError}</div>
        ) : (
          <div className="bg-slate-950 text-slate-100 overflow-x-auto max-h-[640px] overflow-y-auto">
            <table className="w-full border-collapse font-mono text-xs leading-relaxed">
              <tbody>
                {filteredLines.map((row) => (
                  <tr key={row.lineNumber} className="hover:bg-slate-900/80">
                    <td className="select-none text-right pr-4 pl-4 py-0.5 text-slate-500 border-r border-slate-800 w-14 tabular-nums align-top">
                      {row.lineNumber}
                    </td>
                    <td className="pl-4 pr-6 py-0.5 whitespace-pre text-slate-100">
                      {row.content || ' '}
                    </td>
                  </tr>
                ))}
                {filteredLines.length === 0 && (
                  <tr>
                    <td colSpan={2} className="p-6 text-center text-slate-400 font-sans text-sm">
                      No lines matched "{searchQuery}".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
