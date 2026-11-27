import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Download, RefreshCw, Sparkles } from 'lucide-react';
import type { AppVersionInfo } from '../utils/appVersion';

interface ReleaseNewsStripProps {
  releaseInfo: AppVersionInfo;
  hasPendingChange: boolean;
  isUpdating: boolean;
  onApplyUpdate: () => Promise<void>;
  onOpenChangelog: () => void;
}

export const ReleaseNewsStrip: React.FC<ReleaseNewsStripProps> = ({
  releaseInfo,
  hasPendingChange,
  isUpdating,
  onApplyUpdate,
  onOpenChangelog,
}) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <section
      aria-label={`Novità aggiornamento v${releaseInfo.version}`}
      data-testid="release-news-strip"
      className={`rounded-2xl border bg-white dark:bg-slate-900 px-3.5 py-2.5 sm:px-4 sm:py-3 ${
        hasPendingChange
          ? 'border-teal-300 dark:border-teal-700'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex items-center gap-2 text-left min-w-0 flex-1 min-h-[36px] group"
        >
          <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug truncate">
            Novità <span className="font-mono text-teal-700 dark:text-teal-400">v{releaseInfo.version}</span>
            <span aria-hidden="true" className="text-slate-400 font-normal"> · </span>
            <span className="font-medium text-slate-600 dark:text-slate-300">{releaseInfo.title}</span>
          </p>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 shrink-0" aria-hidden="true" />
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasPendingChange && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => void onApplyUpdate()}
              className="min-h-[36px] px-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {isUpdating ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span>Aggiorno...</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Aggiorna</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenChangelog}
            className="min-h-[36px] px-2 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline underline-offset-4 whitespace-nowrap"
          >
            Guida
          </button>
        </div>
      </div>

      {expanded && releaseInfo.highlights.length > 0 && (
        <ul className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc list-inside">
          {releaseInfo.highlights.map((item, idx) => (
            <li key={idx} className="leading-snug">
              {item}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
