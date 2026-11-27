import React from 'react';
import { Download, RefreshCw, ShieldAlert } from 'lucide-react';
import type { AppVersionInfo } from '../utils/appVersion';

interface UpdatePromptBannerProps {
  visible: boolean;
  isUpdating: boolean;
  currentVersion: string;
  releaseInfo: AppVersionInfo;
  onApplyUpdate: () => Promise<void>;
}

export const UpdatePromptBanner: React.FC<UpdatePromptBannerProps> = ({
  visible,
  isUpdating,
  currentVersion,
  releaseInfo,
  onApplyUpdate,
}) => {
  if (!visible) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="mandatory-update-title"
      aria-describedby="mandatory-update-desc"
      data-testid="app-update-banner"
      className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-md rounded-2xl border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
              Aggiornamento obbligatorio
            </p>
            <h2
              id="mandatory-update-title"
              className="text-base font-bold text-slate-900 dark:text-white mt-0.5"
            >
              Nuova versione v{releaseInfo.version} disponibile
            </h2>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
              In uso: v{currentVersion} → Nuova: v{releaseInfo.version}
            </p>
          </div>
        </div>

        <p
          id="mandatory-update-desc"
          className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
        >
          Per accedere all’app e mantenere sicura la sincronizzazione con Firestore è necessario
          installare l’aggiornamento: <strong className="text-slate-900 dark:text-white">{releaseInfo.title}</strong>.
        </p>

        {releaseInfo.highlights.length > 0 && (
          <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-disc list-inside bg-slate-50 dark:bg-slate-950/70 rounded-xl p-3 border border-slate-100 dark:border-slate-800 max-h-44 overflow-y-auto">
            {releaseInfo.highlights.map((item, idx) => (
              <li key={idx} className="leading-snug">
                {item}
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          disabled={isUpdating}
          data-testid="mandatory-update-btn"
          onClick={() => void onApplyUpdate()}
          className="w-full min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-sm font-semibold text-white transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
        >
          {isUpdating ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              <span>Aggiornamento in corso...</span>
            </>
          ) : (
            <>
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Aggiorna app ora</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
