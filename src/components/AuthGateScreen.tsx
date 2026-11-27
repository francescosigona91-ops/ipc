import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  HelpCircle,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { RoomMemberPublic } from '../types/orders';
import { LATEST_RELEASE_NOTES } from '../utils/appVersion';

interface AuthGateScreenProps {
  roomCode: string;
  currentMember: RoomMemberPublic | null;
  signedInEmail?: string;
  adminEmail: string;
  adminClaimed: boolean;
  authSubmitting: boolean;
  authError: string;
  suggestExternalBrowser?: boolean;
  kickedReason: string;
  isDark: boolean;
  isInstalled?: boolean;
  onToggleDark: () => void;
  onOpenReadme: () => void;
  onOpenInstall?: () => void;
  onSubmitAuth: (displayName: string, forceAccountChooser?: boolean) => Promise<boolean>;
  onCancelAuth?: () => void;
  onResetCache?: () => Promise<void>;
  onRefreshStatus: () => Promise<void>;
  onLogout: () => void;
  onChangeRoom: (roomCode: string) => void;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  roomCode,
  currentMember,
  signedInEmail = '',
  adminEmail,
  authSubmitting,
  authError,
  suggestExternalBrowser = false,
  kickedReason,
  isDark,
  isInstalled = false,
  onToggleDark,
  onOpenReadme,
  onOpenInstall,
  onSubmitAuth,
  onCancelAuth,
  onResetCache,
  onRefreshStatus,
  onLogout,
  onChangeRoom,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [showRoomEditor, setShowRoomEditor] = useState(false);
  const [roomDraft, setRoomDraft] = useState(roomCode);
  const [showHelpGuide, setShowHelpGuide] = useState(false);
  const [showCancelStalled, setShowCancelStalled] = useState(false);

  useEffect(() => {
    if (!authSubmitting) {
      setShowCancelStalled(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowCancelStalled(true);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [authSubmitting]);

  const isEmbeddedFrame =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const currentHref = typeof window !== 'undefined' ? window.location.href : '/';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmitAuth(displayName, false);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Minimal Gate Header */}
      <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          Ordini IPC
        </span>

        <div className="flex items-center gap-2 shrink-0">
          {!isInstalled && onOpenInstall && (
            <button
              type="button"
              onClick={onOpenInstall}
              className="min-h-[40px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Installa<span className="hidden sm:inline"> app</span></span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenReadme}
            aria-label="README e Sicurezza"
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <BookOpen className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <span>README<span className="hidden sm:inline"> &amp; Sicurezza</span></span>
          </button>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label={isDark ? 'Attiva modalità giorno' : 'Attiva modalità notte'}
            className="min-h-[40px] min-w-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            {isDark ? (
              <>
                <Sun className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Giorno</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-slate-700 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Notte</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Auth / Waiting Card */}
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 shadow-sm space-y-5">
          {kickedReason ? (
            <div className="space-y-4 text-center" role="alertdialog" aria-labelledby="gate-kicked-title">
              <div className="h-12 w-12 mx-auto rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 flex items-center justify-center">
                <UserX className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h1 id="gate-kicked-title" className="text-lg font-bold text-slate-900 dark:text-white">
                  Accesso revocato
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300">{kickedReason}</p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-teal-600 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors"
              >
                Cambia account Google
              </button>
            </div>
          ) : currentMember?.status === 'pending' ? (
            <div className="space-y-4 text-center" data-testid="pending-approval-screen">
              <div className="h-12 w-12 mx-auto rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <Clock className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  Richiesta in attesa di accettazione
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  La richiesta per <strong className="text-slate-900 dark:text-white">{currentMember.email}</strong> è salvata su Cloud Firestore ed è in attesa dell’Admin. Appena accettata, l’app si aprirà automaticamente.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  Stanza: {roomCode}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void onRefreshStatus()}
                  className="flex-1 min-h-[44px] rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 transition-colors flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Controlla stato</span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  Cambia account
                </button>
              </div>
            </div>
          ) : currentMember?.status === 'rejected' ? (
            <div className="space-y-4 text-center" data-testid="rejected-screen">
              <div className="h-12 w-12 mx-auto rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 flex items-center justify-center">
                <UserX className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  Richiesta non approvata
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  L’Admin non ha approvato l’accesso per <strong>{currentMember.email}</strong>.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={authSubmitting}
                  onClick={() => void onSubmitAuth(currentMember.name)}
                  className="flex-1 min-h-[44px] rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 transition-colors"
                >
                  Invia nuova richiesta
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  Cambia account
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <div className="h-11 w-11 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                  <Lock className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                    Registrazione e Accesso
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
                    Accedi con Google per inviare la richiesta all’Admin o entrare se sei già stato approvato. Le ammissioni restano salvate su Cloud Firestore anche dopo gli aggiornamenti.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 px-3.5 py-2.5 text-xs text-teal-900 dark:text-teal-200 leading-relaxed">
                Admin principale: <strong className="font-mono">{adminEmail}</strong>. Gli account già approvati non devono ripetere l’ammissione dopo gli aggiornamenti dell’app.
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    Nome visualizzato nel team (facoltativo)
                  </label>
                  <input
                    id="auth-display-name"
                    type="text"
                    maxLength={40}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Lascia vuoto o scrivi il tuo nome (es. Francesco)"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Puoi lasciarlo vuoto: in automatico verrà usato il nome del tuo account Google.
                  </p>
                </div>

                {signedInEmail && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-300 truncate">
                      Account Google: <strong className="text-slate-900 dark:text-white">{signedInEmail}</strong>
                    </span>
                    <button
                      type="button"
                      disabled={authSubmitting}
                      onClick={() => void onSubmitAuth(displayName, true)}
                      className="font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Cambia account
                    </button>
                  </div>
                )}

                {authError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-300 leading-relaxed"
                  >
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  data-testid="google-signin-btn"
                  className="w-full min-h-[46px] rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 px-4 text-sm font-semibold text-white transition-colors flex items-center justify-center gap-2"
                >
                  <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {authSubmitting
                      ? 'Verifica Google in corso...'
                      : signedInEmail
                        ? 'Continua con questo account Google'
                        : 'Accedi o Registrati con Google'}
                  </span>
                </button>

                {authSubmitting && showCancelStalled && onCancelAuth && (
                  <button
                    type="button"
                    onClick={onCancelAuth}
                    className="w-full min-h-[40px] rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3.5 text-xs font-semibold text-amber-900 dark:text-amber-200 transition-colors"
                  >
                    Il popup non risponde? Sblocca e riprova
                  </button>
                )}

                {(suggestExternalBrowser || isEmbeddedFrame) && (
                  <a
                    href={currentHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3.5 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors flex items-center justify-center text-center"
                  >
                    Apri l’app in Safari / Chrome (nuova scheda)
                  </a>
                )}
              </form>

              {/* Collapsible Step-by-Step Login Troubleshooting Guide */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
                <button
                  type="button"
                  aria-expanded={showHelpGuide}
                  onClick={() => setShowHelpGuide((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <HelpCircle className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                    <span>Non riesci ad accedere? Cosa fare</span>
                  </span>
                  {showHelpGuide ? (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  )}
                </button>

                {showHelpGuide && (
                  <div className="px-3.5 pb-3 pt-1 border-t border-slate-200/80 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    <ol className="list-decimal pl-4 space-y-1.5">
                      <li>
                        <strong className="text-slate-800 dark:text-slate-100">Consenti il popup Google</strong>: se Safari o Chrome mostra l’avviso di finestra bloccata, scegli <em>Consenti sempre</em> (su iPhone: <em>Impostazioni → Safari → Blocca popup: disattivo</em>).
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-100">Usa Safari o Chrome direttamente</strong>: se stai aprendo il link da WhatsApp, anteprima interna o app Home su iPhone e Google non rientra, apri il link in una nuova scheda del browser.
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-100">Email Admin o approvazione</strong>: entra con <span className="font-mono text-slate-800 dark:text-slate-100">{adminEmail}</span> come Admin; gli altri account Google restano in attesa finché l’Admin non li accetta.
                      </li>
                    </ol>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <a
                        href={currentHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center"
                      >
                        Apri in Safari / Chrome
                      </a>
                      {onResetCache && (
                        <button
                          type="button"
                          onClick={() => void onResetCache()}
                          className="min-h-[36px] px-3 rounded-lg bg-slate-900 dark:bg-teal-700 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                        >
                          <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>Aggiorna &amp; svuota cache</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                  <span>Database permanente Firestore · Stanza <strong className="font-mono text-slate-700 dark:text-slate-200">{roomCode}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRoomDraft(roomCode);
                    setShowRoomEditor((v) => !v);
                  }}
                  className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                >
                  Cambia
                </button>
              </div>

              {showRoomEditor && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    aria-label="Codice stanza"
                    value={roomDraft}
                    onChange={(e) => setRoomDraft(e.target.value.toUpperCase())}
                    className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs font-semibold uppercase text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onChangeRoom(roomDraft);
                      setShowRoomEditor(false);
                    }}
                    className="min-h-[40px] px-3 rounded-xl bg-slate-900 dark:bg-slate-700 text-xs font-semibold text-white"
                  >
                    Applica
                  </button>
                </div>
              )}
            </>
          )}

          {/* Always-visible compact release news summary */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                <span>
                  Novità <span className="font-mono text-teal-700 dark:text-teal-400">v{LATEST_RELEASE_NOTES.version}</span>
                </span>
              </p>
              <button
                type="button"
                onClick={onOpenReadme}
                className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
              >
                Tutte le novità
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
              {LATEST_RELEASE_NOTES.title}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
