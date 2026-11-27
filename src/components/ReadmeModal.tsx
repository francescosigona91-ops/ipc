import React from 'react';
import { BookOpen, Download, MoonStar, RefreshCw, ShieldCheck, Sparkles, X } from 'lucide-react';
import { APP_VERSION, CHANGELOG_RELEASES } from '../utils/appVersion';

interface ReadmeModalProps {
  open: boolean;
  onClose: () => void;
  currentVersion?: string;
  hasPendingChange?: boolean;
  isCheckingUpdate?: boolean;
  isUpdating?: boolean;
  updateCheckMessage?: string;
  onCheckForUpdates?: () => Promise<boolean>;
  onApplyUpdate?: () => Promise<void>;
}

export const ReadmeModal: React.FC<ReadmeModalProps> = ({
  open,
  onClose,
  currentVersion = APP_VERSION,
  hasPendingChange = false,
  isCheckingUpdate = false,
  isUpdating = false,
  updateCheckMessage = '',
  onCheckForUpdates,
  onApplyUpdate,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="readme-modal-title"
    >
      <div className="w-full max-w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 shadow-xl max-h-[90vh] overflow-y-auto overflow-x-hidden space-y-5">
        <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" aria-hidden="true" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-slate-900 dark:bg-teal-700 text-white flex items-center justify-center shrink-0">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="readme-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
                README — Ordini IPC, Liste &amp; Sicurezza
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Guida rapida alle liste separate, ai livelli utente e alle protezioni attive
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi README e guida sicurezza"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* App Version & Manual Update Check */}
        <section className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Versione installata: <span className="font-mono text-teal-800 dark:text-teal-300">v{currentVersion}</span>
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {updateCheckMessage ||
                (hasPendingChange
                  ? 'È disponibile una nuova versione pronta per il download.'
                  : 'Quando esce un aggiornamento l’app avvisa automaticamente per scaricarlo.')}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasPendingChange && onApplyUpdate ? (
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => void onApplyUpdate()}
                className="min-h-[40px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{isUpdating ? 'Aggiornamento...' : 'Scarica e aggiorna'}</span>
              </button>
            ) : (
              onCheckForUpdates && (
                <button
                  type="button"
                  disabled={isCheckingUpdate}
                  onClick={() => void onCheckForUpdates()}
                  className="min-h-[40px] px-3.5 rounded-xl border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-slate-700 disabled:opacity-60 text-xs font-semibold text-teal-900 dark:text-teal-200 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${isCheckingUpdate ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{isCheckingUpdate ? 'Controllo...' : 'Controlla aggiornamenti'}</span>
                </button>
              )
            )}
          </div>
        </section>

        {/* Section 1: Changelog & Updates */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Novità e aggiornamenti di Ordini IPC
            </h3>
          </div>

          <div className="space-y-3">
            {CHANGELOG_RELEASES.map((release) => (
              <div
                key={release.version}
                className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1.5"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  <span className="font-mono text-teal-700 dark:text-teal-400">v{release.version}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{release.title}</span>
                </p>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc list-inside">
                  {release.highlights.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed list-disc list-inside pt-1">
            <li>
              <strong>Sezione Pane collegata in tempo reale</strong>: le quantità inserite in Laboratorio e in Chiusura si sommano alle Baguette congelate, mentre il pane cotto di Negozio le sottrae. Pane pappa al pomodoro e Altro pane restano voci indipendenti.
            </li>
            <li>
              <strong>Gastronomia &amp; Prodotto oggi</strong>: il Laboratorio registra la produzione giornaliera; Negozio e Cucina prelevano le quantità necessarie con storico live visibile ad Admin e Utente Intermedio.
            </li>
            <li>
              <strong>Protezione liste &amp; Casella Messaggi (7 giorni)</strong>: la modifica di una lista lavorata da un collega richiede conferma e invia un messaggio automatico all’Admin (cancellato dopo 7 giorni).
            </li>
            <li>
              <strong>Livelli Base, Intermedio e Admin</strong>: l’Admin assegna a ogni singolo utente il livello, le liste accessibili (una, due o tutte e tre) e i privilegi speciali individuali o condivisi per l’Utente Intermedio.
            </li>
          </ul>
        </section>

        {/* Section 2: Security Protocols */}
        <section className="rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/50 dark:bg-teal-950/30 p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Protocolli di Sicurezza e Persistenza Cloud
            </h3>
          </div>
          <ul className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed list-disc list-inside">
            <li>
              <strong>Blocco preventivo dei dati (Accesso su approvazione)</strong>: nessun ordine, lista fornitori o elenco colleghi viene caricato finché l’Admin (esclusivamente <span className="font-mono font-semibold">francescosigona91@gmail.com</span> come titolare principale) non approva l’account Google.
            </li>
            <li>
              <strong>Isolamento per lista lato database</strong>: i server Cloud Firestore verificano che ogni utente scriva solo nelle liste (Negozio, Laboratorio, Cucina) assegnate al proprio profilo.
            </li>
            <li>
              <strong>Protezione della privacy</strong>: gli indirizzi email dei colleghi sono consultabili solo dall’Admin principale.
            </li>
            <li>
              <strong>Revoca, espulsione o eliminazione istantanea</strong>: rimuovendo o espellendo un account, l’accesso al database viene revocato in tempo reale su tutti i dispositivi.
            </li>
          </ul>
        </section>

        {/* Section 3: Operating Notes */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center gap-2">
            <MoonStar className="h-4 w-4 text-slate-700 dark:text-slate-300 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Orari automatici e notifiche
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            L’app ricorda gli ordini alle <strong>15:00</strong> tutti i giorni escluso il <strong>Sabato</strong>. Dopo le <strong>20:00</strong> propone automaticamente l’<strong>Inventario Chiusura</strong>. Installando l’app su Android o iOS puoi usarla a schermo intero come app nativa.
          </p>
        </section>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-teal-700 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-600 transition-colors"
        >
          Chiudi guida
        </button>
      </div>
    </div>
  );
};
