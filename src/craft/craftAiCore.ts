// SPDX-License-Identifier: Apache-2.0
/**
 * Centralized AI provider & job coordinator modeled on `storytold/craft-libs` (`craft-ai-core`):
 * - Isolates 100% of optional `@google/genai` SDK access into ONE module (`src/craft/craftAiCore.ts`)
 *   so every prompt compiler, timeline exporter, and screenplay parser remains 100% pure and deterministic (`Pure, no I/O`).
 * - Implements `craft-ai-core` domain boundaries:
 *   1. `consent`: checks explicit `aiModelsEnabled` (`AI-MODELS`) before any network request,
 *   2. `connections`: resolves active runtime Gemini API key without ever exposing or serializing secrets,
 *   3. `models`: pins active `@google/genai` model aliases (`gemini-4-hydrogen`),
 *   4. `jobs`: manages `AbortController` scopes so stale overlapping requests cancel cleanly,
 *   5. `requests`: executes text and structured-JSON `ai.models.generateContent` calls with `User-Agent: aistudio-build`,
 *   6. `history`: records sanitized metadata-only request audit entries (never storing API keys).
 */
import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { resolveActiveGeminiApiKey } from '../lib/studioSettingsStore';

export { Type, type Schema };

export const CRAFT_AI_DEFAULT_TEXT_MODEL = 'gemini-4-hydrogen' as const;

export type CraftAiModelId = typeof CRAFT_AI_DEFAULT_TEXT_MODEL;

export type CraftAiJobStatus = 'running' | 'completed' | 'cancelled' | 'skipped_offline' | 'failed';

export interface CraftAiHistoryRecord {
  jobId: string;
  scopeKey: string;
  model: CraftAiModelId;
  startedAtIso: string;
  finishedAtIso: string;
  status: CraftAiJobStatus;
  errorMessage?: string;
}

export interface CraftAiGenerateTextRequest {
  /** Logical scope key (e.g. `'bubble.polish'`, `'refSheet.enrich'`) — cancels any in-flight job on the same scope */
  scopeKey: string;
  contents: string;
  systemInstruction?: string;
  responseMimeType?: 'text/plain' | 'application/json';
  responseSchema?: Schema;
  aiModelsEnabled?: boolean;
  apiKeyOverride?: string | null;
  externalSignal?: AbortSignal;
  model?: CraftAiModelId;
}

export interface CraftAiGenerateResult {
  ok: boolean;
  usedAi: boolean;
  status: CraftAiJobStatus;
  text: string;
  reason?: string;
}

const activeJobsByScope = new Map<string, { jobId: string; controller: AbortController }>();
const recentAiHistory: CraftAiHistoryRecord[] = [];
const MAX_AI_HISTORY = 30;
let nextJobSeq = 1;

function recordAiHistory(entry: CraftAiHistoryRecord): void {
  recentAiHistory.push(entry);
  if (recentAiHistory.length > MAX_AI_HISTORY) {
    recentAiHistory.splice(0, recentAiHistory.length - MAX_AI_HISTORY);
  }
}

export const craftAiCore = {
  consent: {
    isAllowed(aiModelsEnabled = true): boolean {
      return Boolean(aiModelsEnabled);
    },
  },

  connections: {
    getConnectionState(apiKeyOverride?: string | null): {
      configured: boolean;
      source: 'override' | 'desktop_runtime' | 'environment' | 'none';
    } {
      if (typeof apiKeyOverride === 'string' && apiKeyOverride.trim().length > 0) {
        return { configured: true, source: 'override' };
      }
      const resolved = resolveActiveGeminiApiKey();
      return {
        configured: resolved.apiKey.length > 0,
        source: resolved.source,
      };
    },
  },

  models: {
    defaultTextModel: CRAFT_AI_DEFAULT_TEXT_MODEL,
  },

  jobs: {
    cancelScope(scopeKey: string): boolean {
      const existing = activeJobsByScope.get(scopeKey);
      if (!existing) return false;
      existing.controller.abort();
      activeJobsByScope.delete(scopeKey);
      return true;
    },
    cancelAll(): number {
      let count = 0;
      for (const [, entry] of activeJobsByScope) {
        entry.controller.abort();
        count += 1;
      }
      activeJobsByScope.clear();
      return count;
    },
    isScopeRunning(scopeKey: string): boolean {
      return activeJobsByScope.has(scopeKey);
    },
  },

  history: {
    list(): readonly CraftAiHistoryRecord[] {
      return [...recentAiHistory];
    },
    clear(): void {
      recentAiHistory.length = 0;
    },
  },

  requests: {
    async generateText(req: CraftAiGenerateTextRequest): Promise<CraftAiGenerateResult> {
      const startedAtIso = new Date().toISOString();
      const model = req.model ?? CRAFT_AI_DEFAULT_TEXT_MODEL;
      const jobId = `craft-ai-${nextJobSeq}`;
      nextJobSeq += 1;

      if (!craftAiCore.consent.isAllowed(req.aiModelsEnabled ?? true)) {
        recordAiHistory({
          jobId,
          scopeKey: req.scopeKey,
          model,
          startedAtIso,
          finishedAtIso: new Date().toISOString(),
          status: 'skipped_offline',
          errorMessage: 'AI-MODELS disabled in Studio Settings.',
        });
        return {
          ok: false,
          usedAi: false,
          status: 'skipped_offline',
          text: '',
          reason: 'AI features are disabled in Studio Settings — working 100% offline.',
        };
      }

      const apiKey =
        typeof req.apiKeyOverride === 'string' && req.apiKeyOverride.trim().length > 0
          ? req.apiKeyOverride.trim()
          : resolveActiveGeminiApiKey().apiKey;

      if (!apiKey) {
        recordAiHistory({
          jobId,
          scopeKey: req.scopeKey,
          model,
          startedAtIso,
          finishedAtIso: new Date().toISOString(),
          status: 'skipped_offline',
          errorMessage: 'No active Gemini API key configured.',
        });
        return {
          ok: false,
          usedAi: false,
          status: 'skipped_offline',
          text: '',
          reason: 'No active Gemini API key configured — working 100% offline.',
        };
      }

      // Cancel any stale in-flight request on the same scopeKey before starting the fresh job
      craftAiCore.jobs.cancelScope(req.scopeKey);
      const controller = new AbortController();
      activeJobsByScope.set(req.scopeKey, { jobId, controller });

      const onExternalAbort = () => controller.abort();
      if (req.externalSignal) {
        if (req.externalSignal.aborted) {
          controller.abort();
        } else {
          req.externalSignal.addEventListener('abort', onExternalAbort, { once: true });
        }
      }

      try {
        if (controller.signal.aborted) {
          recordAiHistory({
            jobId,
            scopeKey: req.scopeKey,
            model,
            startedAtIso,
            finishedAtIso: new Date().toISOString(),
            status: 'cancelled',
          });
          return {
            ok: false,
            usedAi: false,
            status: 'cancelled',
            text: '',
            reason: 'AI request cancelled.',
          };
        }

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const response = await ai.models.generateContent({
          model,
          contents: req.contents,
          config: {
            ...(req.systemInstruction ? { systemInstruction: req.systemInstruction } : {}),
            ...(req.responseMimeType ? { responseMimeType: req.responseMimeType } : {}),
            ...(req.responseSchema ? { responseSchema: req.responseSchema } : {}),
            abortSignal: controller.signal,
          },
        });

        if (controller.signal.aborted) {
          recordAiHistory({
            jobId,
            scopeKey: req.scopeKey,
            model,
            startedAtIso,
            finishedAtIso: new Date().toISOString(),
            status: 'cancelled',
          });
          return {
            ok: false,
            usedAi: false,
            status: 'cancelled',
            text: '',
            reason: 'AI request superseded by a newer request.',
          };
        }

        const text = (response.text ?? '').trim();
        recordAiHistory({
          jobId,
          scopeKey: req.scopeKey,
          model,
          startedAtIso,
          finishedAtIso: new Date().toISOString(),
          status: 'completed',
        });
        return {
          ok: true,
          usedAi: true,
          status: 'completed',
          text,
        };
      } catch (err) {
        const isAbort =
          controller.signal.aborted ||
          (err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message)));
        const status: CraftAiJobStatus = isAbort ? 'cancelled' : 'failed';
        recordAiHistory({
          jobId,
          scopeKey: req.scopeKey,
          model,
          startedAtIso,
          finishedAtIso: new Date().toISOString(),
          status,
          errorMessage: isAbort
            ? 'Cancelled'
            : err instanceof Error
              ? err.message.slice(0, 140)
              : 'Request failed',
        });
        return {
          ok: false,
          usedAi: false,
          status,
          text: '',
          reason: isAbort
            ? 'AI request cancelled.'
            : 'Gemini request failed — preserved deterministic offline state.',
        };
      } finally {
        if (req.externalSignal) {
          req.externalSignal.removeEventListener('abort', onExternalAbort);
        }
        const current = activeJobsByScope.get(req.scopeKey);
        if (current?.jobId === jobId) {
          activeJobsByScope.delete(req.scopeKey);
        }
      }
    },
  },
};
