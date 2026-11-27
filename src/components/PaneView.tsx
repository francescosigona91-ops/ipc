import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Croissant,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { OrderEvent, PaneState } from '../types/orders';
import { buildAltroPaneItem, parseQuantityInput } from '../utils/orderLogic';
import { QuantityControl } from './QuantityControl';

interface PaneViewProps {
  paneState: PaneState;
  userName: string;
  onDispatch: (event: OrderEvent) => void;
}

export const PaneView: React.FC<PaneViewProps> = ({
  paneState,
  userName,
  onDispatch,
}) => {
  // Draft state for Baguette congelate (strictly requires confirmation modal before saving)
  const [baguetteDraft, setBaguetteDraft] = useState<string>(String(paneState.baguetteCongelate));
  const [confirmPendingQty, setConfirmPendingQty] = useState<number | null>(null);

  // Local draft for editable "Altro pane" type name
  const [altroNameDraft, setAltroNameDraft] = useState<string>(paneState.altroPaneName || '');
  const [extraName, setExtraName] = useState('');
  const [extraQty, setExtraQty] = useState('1');
  const [extraError, setExtraError] = useState('');

  useEffect(() => {
    setBaguetteDraft(String(paneState.baguetteCongelate));
  }, [paneState.baguetteCongelate]);

  useEffect(() => {
    setAltroNameDraft(paneState.altroPaneName || '');
  }, [paneState.altroPaneName]);

  const parsedBaguetteDraft = parseQuantityInput(baguetteDraft);
  const hasBaguetteChange = parsedBaguetteDraft !== paneState.baguetteCongelate;

  const requestManualBaguetteConfirm = (targetQty: number) => {
    const clean = Math.max(0, Math.round(targetQty * 100) / 100);
    setConfirmPendingQty(clean);
  };

  const handleConfirmManualBaguette = () => {
    if (confirmPendingQty === null) return;
    onDispatch({
      type: 'pane:set_baguette_manual',
      quantity: confirmPendingQty,
      actorName: userName,
      updatedAt: new Date().toISOString(),
    });
    setConfirmPendingQty(null);
  };

  const commitAltroName = (nextName: string) => {
    onDispatch({
      type: 'pane:set_altro_pane',
      name: nextName.trim(),
      quantity: paneState.altroPaneQty,
      actorName: userName,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddExtraBreadItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = extraName.trim();
    if (!cleanName) {
      setExtraError('Inserisci il tipo di pane.');
      return;
    }
    const qty = parseQuantityInput(extraQty);
    setExtraError('');
    onDispatch({
      type: 'pane:altro_item_add',
      item: buildAltroPaneItem(cleanName, qty, 'pz'),
      updatedAt: new Date().toISOString(),
    });
    setExtraName('');
    setExtraQty('1');
  };

  return (
    <section aria-label="Gestione Pane" className="space-y-2.5">
      {/* Compact Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-amber-600 dark:bg-amber-700 text-white flex items-center justify-center shrink-0">
            <Croissant className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1
              data-sticky-heading="Pane"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate"
            >
              Sezione Pane
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Baguette congelate sincronizzate · Pappa al pomodoro · Altro pane
            </p>
          </div>
        </div>
      </div>

      {/* CARD 1: BAGUETTE CONGELATE (LINKED TO LABORATORIO +, CHIUSURA +, NEGOZIO -) */}
      <div
        data-testid="pane-baguette-card"
        className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 p-3 sm:p-3.5 space-y-2.5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Baguette congelate
              </h2>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800">
                Collegata tra reparti
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-teal-700 text-white px-3.5 py-2 text-center shrink-0 self-start sm:self-auto">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-teal-100">
              Totale attuale
            </span>
            <span
              data-testid="pane-baguette-total"
              className="font-mono text-xl font-bold tabular-nums leading-tight"
            >
              {paneState.baguetteCongelate} <span className="text-xs font-sans font-semibold">pz</span>
            </span>
          </div>
        </div>

        {/* Daily Linked Breakdown */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-2 min-w-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center justify-center gap-1">
              <ArrowUpRight className="h-3 w-3 text-teal-600 shrink-0" aria-hidden="true" />
              <span>Lab oggi</span>
            </p>
            <p className="font-mono text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums mt-0.5">
              +{paneState.baguetteLabAggiunteOggi}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-2 min-w-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center justify-center gap-1">
              <ArrowUpRight className="h-3 w-3 text-teal-600 shrink-0" aria-hidden="true" />
              <span>Chiusura</span>
            </p>
            <p className="font-mono text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums mt-0.5">
              +{paneState.baguetteChiusuraAggiunteOggi}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-2 min-w-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center justify-center gap-1">
              <ArrowDownLeft className="h-3 w-3 text-amber-600 shrink-0" aria-hidden="true" />
              <span>Cotte Neg.</span>
            </p>
            <p className="font-mono text-sm font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
              −{paneState.baguetteCotteNegozioOggi}
            </p>
          </div>
        </div>

        {/* Manual Adjustment (Confirmed Explicitly) */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Correzione manuale scorta (con conferma)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Modifica il numero e premi Applica per confermare.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
              <button
                type="button"
                onClick={() =>
                  setBaguetteDraft(String(Math.max(0, Math.round((parsedBaguetteDraft - 1) * 100) / 100)))
                }
                aria-label="Diminuisci bozza Baguette congelate"
                className="min-h-[42px] min-w-[40px] flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-l-xl"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                type="text"
                inputMode="decimal"
                aria-label="Nuova quantità manuale Baguette congelate"
                data-testid="pane-baguette-manual-input"
                value={baguetteDraft}
                onChange={(e) => setBaguetteDraft(e.target.value.replace(/[^0-9.,]/g, ''))}
                className="w-16 min-h-[40px] bg-transparent text-center font-mono text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  setBaguetteDraft(String(Math.round((parsedBaguetteDraft + 1) * 100) / 100))
                }
                aria-label="Aumenta bozza Baguette congelate"
                className="min-h-[42px] min-w-[40px] flex items-center justify-center text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 rounded-r-xl"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              data-testid="pane-baguette-apply-manual"
              disabled={!hasBaguetteChange}
              onClick={() => requestManualBaguetteConfirm(parsedBaguetteDraft)}
              className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-teal-700 disabled:opacity-40 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-600 transition-colors flex items-center gap-1.5"
            >
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Applica modifica</span>
            </button>
          </div>
        </div>
      </div>

      {/* CARD 2: PANE PAPPA AL POMODORO (STANDALONE) */}
      <div
        data-testid="pane-pappa-card"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 sm:px-3.5 sm:py-2.5 flex items-center justify-between gap-2.5"
      >
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
            Pane pappa al pomodoro
          </h2>
        </div>

        <QuantityControl
          value={paneState.panePappaPomodoro}
          unit="pz"
          onChange={(nextQty) =>
            onDispatch({
              type: 'pane:set_pappa_pomodoro',
              quantity: nextQty,
              actorName: userName,
              updatedAt: new Date().toISOString(),
            })
          }
          decreaseAriaLabel="Diminuisci Pane pappa al pomodoro"
          increaseAriaLabel="Aumenta Pane pappa al pomodoro"
          inputAriaLabel="Quantità Pane pappa al pomodoro"
        />
      </div>

      {/* CARD 3: ALTRO PANE (EDITABLE TYPE NAME + STANDALONE CUSTOM LIST) */}
      <div
        data-testid="pane-altro-card"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
      >
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Altro pane
          </h2>
        </div>

        {/* Editable primary Altro Pane row */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex-1 min-w-0">
            <label htmlFor="altro-pane-type-input" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Tipologia pane modificabile
            </label>
            <input
              id="altro-pane-type-input"
              data-testid="altro-pane-name-input"
              type="text"
              value={altroNameDraft}
              maxLength={80}
              onChange={(e) => setAltroNameDraft(e.target.value)}
              onBlur={() => {
                if (altroNameDraft.trim() !== (paneState.altroPaneName || '').trim()) {
                  commitAltroName(altroNameDraft);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitAltroName(altroNameDraft);
                }
              }}
              placeholder="Es. Pane integrale, Ciabatta, Focaccia..."
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="flex items-end justify-end shrink-0">
            <QuantityControl
              value={paneState.altroPaneQty}
              unit="pz"
              onChange={(nextQty) =>
                onDispatch({
                  type: 'pane:set_altro_pane',
                  name: altroNameDraft.trim(),
                  quantity: nextQty,
                  actorName: userName,
                  updatedAt: new Date().toISOString(),
                })
              }
              decreaseAriaLabel="Diminuisci Altro pane"
              increaseAriaLabel="Aumenta Altro pane"
              inputAriaLabel="Quantità Altro pane"
            />
          </div>
        </div>

        {/* Optional additional custom bread entries */}
        <form onSubmit={handleAddExtraBreadItem} className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Aggiungi un’altra tipologia in elenco
          </p>
          <div className="grid grid-cols-12 gap-2">
            <input
              type="text"
              value={extraName}
              onChange={(e) => {
                setExtraName(e.target.value);
                if (extraError) setExtraError('');
              }}
              placeholder="Es. Filone rustico..."
              aria-label="Nuova tipologia di pane"
              className="col-span-6 sm:col-span-7 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs sm:text-sm text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
            />
            <input
              type="text"
              inputMode="decimal"
              value={extraQty}
              onChange={(e) => setExtraQty(e.target.value.replace(/[^0-9.,]/g, ''))}
              placeholder="Qtà"
              aria-label="Quantità nuova tipologia di pane"
              className="col-span-3 sm:col-span-2 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-center font-mono text-sm font-bold text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
            />
            <button
              type="submit"
              className="col-span-3 min-h-[42px] rounded-xl bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white flex items-center justify-center gap-1"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Aggiungi</span>
            </button>
          </div>
          {extraError && (
            <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
              {extraError}
            </p>
          )}
        </form>

        {paneState.altroPaneItems.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {paneState.altroPaneItems.map((entry) => (
              <div
                key={entry.id}
                className="px-3 py-1.5 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {entry.name}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <QuantityControl
                    value={entry.quantity}
                    unit={entry.unit}
                    onChange={(nextQty) =>
                      onDispatch({
                        type: 'pane:altro_item_update',
                        itemId: entry.id,
                        name: entry.name,
                        quantity: nextQty,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    decreaseAriaLabel={`Diminuisci ${entry.name}`}
                    increaseAriaLabel={`Aumenta ${entry.name}`}
                    inputAriaLabel={`Quantità ${entry.name}`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onDispatch({
                        type: 'pane:altro_item_delete',
                        itemId: entry.id,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    aria-label={`Rimuovi ${entry.name}`}
                    className="min-h-[42px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal for Manual Edit on Linked Baguette Congelate */}
      {confirmPendingQty !== null && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/65 backdrop-blur-sm p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-baguette-manual-title"
        >
          <div className="w-full max-w-[calc(100vw-1rem)] sm:max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xl space-y-4 overflow-x-hidden">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="confirm-baguette-manual-title" className="text-base font-bold text-slate-900 dark:text-white">
                    Conferma modifica manuale Baguette congelate
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Questo valore è condiviso con Laboratorio, Chiusura e Negozio.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmPendingQty(null)}
                aria-label="Annulla conferma baguette"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-800 dark:text-slate-200">
              Stai per aggiornare <strong>Baguette congelate</strong> da{' '}
              <span className="font-mono font-bold">{paneState.baguetteCongelate} pz</span> a{' '}
              <span className="font-mono font-bold text-teal-700 dark:text-teal-400">{confirmPendingQty} pz</span>. Confermi?
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmPendingQty(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Annulla
              </button>
              <button
                type="button"
                data-testid="pane-baguette-confirm-yes"
                onClick={handleConfirmManualBaguette}
                className="flex-1 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-sm font-semibold text-white"
              >
                Conferma
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
