/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Download } from 'lucide-react';
import { ImprovementsView } from './components/ImprovementsView';
import { MovieDirectorView } from './components/MovieDirectorView';
import { PythonCodeView } from './components/PythonCodeView';
import { ShotMatrixView } from './components/ShotMatrixView';
import { SidebarNav, WorkbenchTab } from './components/SidebarNav';
import { ValidatorLabView } from './components/ValidatorLabView';
import {
   type PlanMode,
  TOTAL_COMPILED_MOVIE_CUTS,
} from './lib/cinematographyCompiler';
import { type ScriptBeatSpec } from './lib/movieBibleData';
import {
  BEST_PRACTICE_IMPROVEMENTS,
  CutAnimationSpec,
  SCENE_01_17_CUTS,
} from './lib/pipelineRules';

const TAB_TITLES: Record<WorkbenchTab, string> = {
  [WorkbenchTab.MOVIE_DIRECTOR]: 'Full-Movie Director (135 Scenes)',
  [WorkbenchTab.IMPROVEMENTS]: 'Best-Practice Audit',
  [WorkbenchTab.PYTHON_CODE]: 'Refactored Python (.py)',
  [WorkbenchTab.SHOT_MATRIX]: '17-Cut Scene Matrix',
  [WorkbenchTab.VALIDATOR_LAB]: 'Rule & FFmpeg Validator',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>(WorkbenchTab.MOVIE_DIRECTOR);
  const [validatorCut, setValidatorCut] = useState<CutAnimationSpec>(SCENE_01_17_CUTS[14]); // Cut 11A default
  const [validatorOpenNonce, setValidatorOpenNonce] = useState<number>(0);
  const [selectedDirectorSceneNum, setSelectedDirectorSceneNum] = useState<number>(30);
  const [planModeByScene, setPlanModeByScene] = useState<Record<number, PlanMode>>({});
  const [customBeatsByScene, setCustomBeatsByScene] = useState<
    Record<number, ScriptBeatSpec[]>
  >({});
  const [fountainNoticeByScene, setFountainNoticeByScene] = useState<Record<number, string>>({});

  function handleOpenCutInValidator(cut: CutAnimationSpec) {
    setValidatorCut(cut);
    setValidatorOpenNonce((prev) => prev + 1);
    setActiveTab(WorkbenchTab.VALIDATOR_LAB);
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900">
      <SidebarNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        improvementCount={BEST_PRACTICE_IMPROVEMENTS.length}
        cutCount={SCENE_01_17_CUTS.length}
        totalMovieCuts={TOTAL_COMPILED_MOVIE_CUTS}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">
              Film Production Pipeline for Google AI Studio · v1.4.0
            </span>
            <span className="text-slate-300">/</span>
            <span className="font-semibold text-slate-900">{TAB_TITLES[activeTab]}</span>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="/flores_animation_pipeline.py"
              download="flores_animation_pipeline.py"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-xs font-medium text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Refactored .py</span>
            </a>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === WorkbenchTab.MOVIE_DIRECTOR && (
            <MovieDirectorView
              onOpenCutInValidator={handleOpenCutInValidator}
              selectedSceneNum={selectedDirectorSceneNum}
              onSelectSceneNum={setSelectedDirectorSceneNum}
              planModeByScene={planModeByScene}
              onChangePlanModeByScene={setPlanModeByScene}
              customBeatsByScene={customBeatsByScene}
              onChangeCustomBeatsByScene={setCustomBeatsByScene}
              fountainNoticeByScene={fountainNoticeByScene}
              onChangeFountainNoticeByScene={setFountainNoticeByScene}
            />
          )}
          {activeTab === WorkbenchTab.IMPROVEMENTS && (
            <ImprovementsView
              onOpenPythonCode={() => setActiveTab(WorkbenchTab.PYTHON_CODE)}
            />
          )}
          {activeTab === WorkbenchTab.PYTHON_CODE && <PythonCodeView />}
          {activeTab === WorkbenchTab.SHOT_MATRIX && (
            <ShotMatrixView onOpenCutInValidator={handleOpenCutInValidator} />
          )}
          {activeTab === WorkbenchTab.VALIDATOR_LAB && (
            <ValidatorLabView
              key={`${validatorCut.cutId}-${validatorOpenNonce}`}
              initialCut={validatorCut}
            />
          )}
        </main>
      </div>
    </div>
  );
}
