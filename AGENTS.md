# AGENTS.md — AI Coding Agent Instructions

Before modifying, refactoring, or extending **`Film-Production-Pipeline-for-Google-AI-Studio` (`v2.2.0`)**, read [`SKILLS.md`](./SKILLS.md) in full.

## Quick Reference Index

1. **Workflows & Invariants**: [`SKILLS.md`](./SKILLS.md)
   - **Skill 1**: Multi-Project `.fountain` Screenplay Onboarding & Two-Pass LCS Git-Diff Script Commits (`src/lib/projectOnboarder.ts`, `src/lib/projectCommitDiff.ts`)
   - **Skill 2**: Closed-Loop Character & Scene Reference Sheet Prompt + Frozen Universal PDF Code Flywheel & `.png`/`.jpg`/`.webp` Flow Image Plates (`src/lib/referenceSheetPromptBuilder.ts`, `src/lib/ingredientAutoPopulator.ts`)
   - **Skill 3**: 12-Trigger Theatrical Film-Language, Screenplay Dialogue/V.O., Cascading Bubbles & Deduplicated 6-Shot Continuity Batches (`src/lib/filmLanguageTriggers.ts`, `src/services/dualPromptCompiler.ts`, `src/lib/googleFlowCompiler.ts`)
   - **Skill 4**: Cross-Suite Offline `24.000 fps` Edit (`SC<NNN>_SH<NN>.mp4` across Adobe Premiere `xmeml`, Apple Final Cut `FCPXML` 1.10 & ArtCraft `OTIO`) -> 4K Apple ProRes 422 LT Online Conform (`src/lib/editorialInterchange.ts`, `src/lib/premiereDailiesXml.ts`)
   - **Skill 5**: Extending the Studio Safely (`src/craft/` `storytold/craft-libs` & `storytold/artcraft` contract, `src/craft/craftAiCore.ts` single `@google/genai` boundary, `craftHistoryStore.ts` Undo/Redo/Crash-Recovery, `craftUpdateService.ts` macOS/Windows/Linux Downloads/Updates, browser bundle purity, and Gold-Standard regression gate)
   - **Skill 6**: Native Google Flow Workspace Optimization (`Agent Settings -> Memory`, `Characters` Shared Voice Lock, `Library` & `Collections` 1:1 `SC<NNN>_SH<NN>.mp4` NLE Sync, and `Tools -> Create Tool` — `src/services/flowWorkspaceOptimizer.ts`, `src/components/GoogleFlowWorkspaceModal.tsx`)
2. **Overview & 1-Click Portable Launchers**: [`README.md`](./README.md)
3. **Open-Source Credits & `storytold/craft-libs` Notices**: [`ATTRIBUTION.md`](./ATTRIBUTION.md) & [`NOTICE`](./NOTICE)

## Mandatory Pre-Commit Verification Gate

Run all checks in order and confirm `0` errors and `0` vulnerabilities before finishing any change:

```bash
npx tsc --noEmit
npm run typecheck
npm test
npm run build
npm audit
```
