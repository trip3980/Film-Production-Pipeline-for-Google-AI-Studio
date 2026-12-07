// SPDX-License-Identifier: Apache-2.0
import {
  CheckCircle2,
  Clapperboard,
  Code2,
  Film,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';

export enum WorkbenchTab {
  MOVIE_DIRECTOR = 'movie_director',
  IMPROVEMENTS = 'improvements',
  PYTHON_CODE = 'python_code',
  SHOT_MATRIX = 'shot_matrix',
  VALIDATOR_LAB = 'validator_lab',
}

interface SidebarNavProps {
  activeTab: WorkbenchTab;
  onSelectTab: (tab: WorkbenchTab) => void;
  improvementCount: number;
  cutCount: number;
  totalMovieCuts: number;
}

const NAV_ITEMS: {
  id: WorkbenchTab;
  label: string;
  sublabel: string;
  icon: typeof ShieldCheck;
}[] = [
  {
    id: WorkbenchTab.MOVIE_DIRECTOR,
    label: 'Full-Movie Director',
    sublabel: '135-scene shot decisions & runtime',
    icon: Clapperboard,
  },
  {
    id: WorkbenchTab.IMPROVEMENTS,
    label: 'Best-Practice Audit',
    sublabel: 'Before / after engineering fixes',
    icon: ShieldCheck,
  },
  {
    id: WorkbenchTab.PYTHON_CODE,
    label: 'Refactored Python (.py)',
    sublabel: 'Full source, search & download',
    icon: Code2,
  },
  {
    id: WorkbenchTab.SHOT_MATRIX,
    label: '17-Cut Scene Matrix',
    sublabel: 'Scene 01 prompts & sheet IDs',
    icon: Film,
  },
  {
    id: WorkbenchTab.VALIDATOR_LAB,
    label: 'Rule & FFmpeg Validator',
    sublabel: 'Guardrail & filtergraph tester',
    icon: SlidersHorizontal,
  },
];

export function SidebarNav({
  activeTab,
  onSelectTab,
  improvementCount,
  cutCount,
  totalMovieCuts,
}: SidebarNavProps) {
  return (
    <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col justify-between">
      <div>
        <div className="px-5 py-5 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">
            The Me Inside of Me · 135 Scenes
          </p>
          <h1 className="mt-1 text-base font-semibold tracking-tight text-slate-900 leading-snug">
            Film Production Pipeline for Google AI Studio
          </h1>
          <p className="mt-1 text-xs text-slate-600 tabular-nums">
            {cutCount}-cut pilot · {totalMovieCuts} finished shots · 24 fps
          </p>
        </div>

        <nav aria-label="Primary workbench sections" className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-start gap-3 ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-950 font-medium'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    isActive ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm leading-snug whitespace-nowrap truncate">
                    {item.label}
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5 truncate">
                    {item.sublabel}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="hidden lg:block p-4 m-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Production Guardrails Preserved</span>
        </div>
        <dl className="space-y-1.5 text-xs text-slate-600 tabular-nums">
          <div className="flex justify-between gap-2">
            <dt>Clip prefix</dt>
            <dd className="font-mono text-slate-900">15-second</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Keyframe refs / shot</dt>
            <dd className="font-mono text-slate-900">=== 1</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Camera rig</dt>
            <dd className="font-mono text-slate-900">STATIC_TRIPOD</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Fixes applied</dt>
            <dd className="font-mono text-slate-900">{improvementCount} audited</dd>
          </div>
        </dl>
      </div>
    </aside>
  );
}
