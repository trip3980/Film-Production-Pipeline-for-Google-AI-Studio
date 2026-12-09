# AGENTS.md — AI Coding Agent Instructions

Before modifying, refactoring, or extending **`Film-Production-Pipeline-for-Google-AI-Studio` (`v2.2.0`)**, read [`SKILLS.md`](./SKILLS.md) in full.

## Quick Reference Index

1. **Workflows & Invariants**: [`SKILLS.md`](./SKILLS.md)
   - **Skill 1**: Multi-Project `.fountain` Screenplay Onboarding & Two-Pass LCS Git-Diff Script Commits (`src/lib/projectOnboarder.ts`, `src/lib/projectCommitDiff.ts`)
   - **Skill 2**: Closed-Loop Character & Scene Reference Sheet Prompt + Frozen Universal PDF Code Flywheel (`src/lib/referenceSheetPromptBuilder.ts`, `src/lib/ingredientAutoPopulator.ts`)
   - **Skill 3**: 12-Trigger Theatrical Film-Language State Machine & 5-Slot Google Flow Dailies (`src/lib/filmLanguageTriggers.ts`, `src/lib/googleFlowCompiler.ts`)
   - **Skill 4**: Offline Premiere Pro `24.000 fps` `xmeml` v4 Edit -> 4K Apple ProRes 422 LT Online Conform (`src/lib/premiereDailiesXml.ts`)
   - **Skill 5**: Extending the Studio Safely (`src/craft/` `storytold/craft-libs` contract including `craftHistoryStore.ts` Undo/Redo/Crash-Recovery & `craftUpdateService.ts` macOS/Windows/Linux Downloads/Updates, browser bundle purity, memory safety, and Gold-Standard regression gate)
2. **Overview & 1-Click Portable Launchers**: [`README.md`](./README.md)
3. **Open-Source Credits & `storytold/craft-libs` Notices**: [`ATTRIBUTION.md`](./ATTRIBUTION.md) & [`NOTICE`](./NOTICE)

## Mandatory Pre-Commit Verification Gate

Run all four checks in order and confirm `0` errors before finishing any change:

```bash
npx tsc --noEmit
npm test
npm run build
npm audit
```
