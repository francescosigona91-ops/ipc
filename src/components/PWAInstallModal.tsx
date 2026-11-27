import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallModalProps {
  open: boolean;
  onClose: () => void;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({ open, onClose }) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, isInAppBrowser, install } =
    usePWAInstall();
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!open) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleNativeInstall = async () => {
    const accepted = await install();
    if (accepted) {
      onClose();
    }
  };

  const handleCopyUrl = async () => {
    if (!currentUrl) return;
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-modal-title"
    >
      <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
        <div
          className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden"
          aria-hidden="true"
        />
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="pwa-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
                Installa Ordini IPC
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Android e iOS · Funziona anche offline
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra installazione"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {isInstalled ? (
          <div className="mt-5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 p-4 text-sm text-teal-900 dark:text-teal-200">
            Ordini IPC è già installata sul tuo dispositivo in modalità app.
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {isInstallable && (
              <button
                type="button"
                onClick={handleNativeInstall}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Installa App su Android</span>
              </button>
            )}

            {(isInIframe || isInAppBrowser) && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-3">
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 leading-relaxed">
                  {isInIframe
                    ? isIOS
                      ? 'Stai visualizzando l’app in un’anteprima incorporata (iframe): su iPhone e iPad Safari può bloccare i cookie o l’installazione dentro i riquadri. Apri l’app direttamente in una scheda Safari.'
                      : 'Stai visualizzando l’app dentro un’anteprima incorporata (iframe): Android Chrome consente l’installazione solo aprendo l’app in una scheda separata.'
                    : isIOS
                      ? 'Stai usando un browser interno: apri questo indirizzo direttamente in Safari per visualizzare e installare l’app su iOS.'
                      : 'Stai usando un browser interno (es. WhatsApp o app social): apri questo indirizzo in Google Chrome per installare l’app su Android.'}
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <a
                    href={currentUrl || '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-3 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Apri in nuova scheda</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-amber-100/60 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-teal-600 shrink-0" aria-hidden="true" />
                        <span>Link copiato</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{isIOS ? 'Copia link per Safari' : 'Copia link per Chrome'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Su Android (Google Chrome / Edge)
                </h3>
                {!isInIframe && !isInAppBrowser && !isInstallable && currentUrl && (
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-1 shrink-0"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copiato</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copia link</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              <ol className="text-sm text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
                <li>
                  {isInstallable
                    ? 'Premi il pulsante verde "Installa App su Android" qui sopra.'
                    : 'Apri questa pagina direttamente in Google Chrome (fuori da anteprime o chat) e tocca il menu ⋮ in alto a destra.'}
                </li>
                <li>
                  Seleziona <strong>Aggiungi a schermata Home</strong> → <strong>Installa</strong>{' '}
                  (oppure <strong>Installa app</strong>).
                </li>
                <li>L’icona apparirà tra le tue app Android e si aprirà a schermo intero.</li>
              </ol>
            </div>

            <div
              className={`rounded-xl border p-4 space-y-2 ${
                isIOS
                  ? 'border-teal-300 dark:border-teal-700 bg-teal-50/50 dark:bg-teal-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60'
              }`}
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Su iPhone e iPad (Safari)
              </h3>
              <ol className="text-sm text-slate-600 dark:text-slate-300 space-y-2">
                <li>
                  1. Apri questa pagina in <strong>Safari</strong> e tocca l’icona{' '}
                  <Share
                    className="inline h-4 w-4 text-teal-700 dark:text-teal-400 align-text-bottom mx-0.5"
                    aria-hidden="true"
                  />
                  <strong>Condividi</strong>.
                </li>
                <li>
                  2. Scorri e seleziona{' '}
                  <PlusSquare
                    className="inline h-4 w-4 text-teal-700 dark:text-teal-400 align-text-bottom mx-0.5"
                    aria-hidden="true"
                  />
                  <strong>Aggiungi alla schermata Home</strong>.
                </li>
                <li>
                  3. Conferma con <strong>Aggiungi</strong> in alto a destra.
                </li>
              </ol>
            </div>
          </div>
        )}

        <div className="mt-5">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Modalità offline — Le modifiche verranno sincronizzate al ritorno della rete.</span>
    </div>
  );
};
