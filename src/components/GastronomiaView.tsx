import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, ChefHat, Check, History, PackageCheck } from 'lucide-react';
import type {
  DepartmentListKey,
  GastronomiaPickLog,
  LabProductionItem,
  OrderEvent,
  UserRole,
} from '../types/orders';
import {
  buildGastronomiaPickLog,
  getDepartmentLabel,
  getRoleLabel,
  isLabProductionAvailable,
  parseQuantityInput,
} from '../utils/orderLogic';

interface GastronomiaViewProps {
  labProduction: LabProductionItem[];
  pickLogs: GastronomiaPickLog[];
  role: UserRole;
  allowedLists: DepartmentListKey[];
  activeDepartment: DepartmentListKey;
  currentUid: string;
  userName: string;
  onDispatch: (event: OrderEvent) => void;
}

export const GastronomiaView: React.FC<GastronomiaViewProps> = ({
  labProduction,
  pickLogs,
  role,
  allowedLists,
  activeDepartment,
  currentUid,
  userName,
  onDispatch,
}) => {
  const canPickForNegozio = role === 'admin' || allowedLists.includes('negozio');
  const canPickForCucina = role === 'admin' || allowedLists.includes('cucina');
  const canPickAny = canPickForNegozio || canPickForCucina;
  const defaultTarget: 'negozio' | 'cucina' =
    activeDepartment === 'cucina' && canPickForCucina
      ? 'cucina'
      : canPickForNegozio
        ? 'negozio'
        : 'cucina';

  const [targetDepartment, setTargetDepartment] = useState<'negozio' | 'cucina'>(defaultTarget);
  const [piecesDrafts, setPiecesDrafts] = useState<Record<string, string>>({});
  const [historyFilter, setHistoryFilter] = useState<'all' | 'negozio' | 'cucina'>('all');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const effectiveTarget: 'negozio' | 'cucina' =
    targetDepartment === 'cucina' && canPickForCucina
      ? 'cucina'
      : canPickForNegozio
        ? 'negozio'
        : 'cucina';

  const availableItems = labProduction.filter(isLabProductionAvailable);
  const showLiveHistoryForRole = role === 'admin' || role === 'intermedio';

  const filteredLogs = pickLogs.filter((log) =>
    historyFilter === 'all' ? true : log.targetDepartment === historyFilter
  );

  const handleConfirmPick = (item: LabProductionItem) => {
    if (!canPickAny) return;
    const requestedPieces = Math.floor(parseQuantityInput(piecesDrafts[item.id] || ''));
    if (requestedPieces <= 0) return;

    const remainingPieces =
      item.initialPortions > 0 ? item.portions : item.portions > 0 ? item.portions : item.quantity;
    if (remainingPieces <= 0) return;

    const boundedPieces = Math.min(requestedPieces, remainingPieces);
    if (boundedPieces <= 0) return;

    const log = buildGastronomiaPickLog({
      productionItem: item,
      quantityPicked: 0,
      portionsPicked: boundedPieces,
      targetDepartment: effectiveTarget,
      pickedByUid: currentUid,
      pickedByName: userName,
      pickedByRole: role,
    });

    onDispatch({
      type: 'gastronomia:pick',
      log,
    });

    setPiecesDrafts((prev) => ({ ...prev, [item.id]: '' }));
    setFeedbackMsg(
      `Prelevati ${boundedPieces} pz di ${item.productName} per ${getDepartmentLabel(effectiveTarget)}.`
    );
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackMsg('');
      feedbackTimerRef.current = null;
    }, 3000);
  };

  return (
    <section aria-label="Gastronomia · Prelievo dal Laboratorio" className="space-y-2.5">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-3.5 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <ChefHat className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1
                data-sticky-heading="Gastronomia"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate"
              >
                Gastronomia · Prelievi Laboratorio
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Preleva solo per pezzi · I prodotti finiti spariscono automaticamente da qui
              </p>
            </div>
          </div>

          {canPickForNegozio && canPickForCucina ? (
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 shrink-0 self-start sm:self-auto" role="group" aria-label="Reparto destinatario prelievo">
              <button
                type="button"
                onClick={() => setTargetDepartment('negozio')}
                aria-pressed={effectiveTarget === 'negozio'}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                  effectiveTarget === 'negozio'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Per Negozio
              </button>
              <button
                type="button"
                onClick={() => setTargetDepartment('cucina')}
                aria-pressed={effectiveTarget === 'cucina'}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                  effectiveTarget === 'cucina'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Per Cucina
              </button>
            </div>
          ) : canPickAny ? (
            <span className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 self-start sm:self-auto">
              Destinazione: {getDepartmentLabel(effectiveTarget)}
            </span>
          ) : (
            <span className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 self-start sm:self-auto">
              Sola lettura · Storico e inventario
            </span>
          )}
        </div>

        {feedbackMsg && (
          <div
            role="status"
            className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 px-3 py-2 text-xs font-semibold text-teal-900 dark:text-teal-200 flex items-center gap-1.5"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{feedbackMsg}</span>
          </div>
        )}
      </div>

      {/* Available Production Inventory from Laboratorio (Exhausted hidden) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PackageCheck className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
              Disponibili in Laboratorio ({availableItems.length})
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
            Solo prodotti attivi
          </span>
        </div>

        {availableItems.length === 0 ? (
          <div className="p-6 text-center space-y-1">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Nessun prodotto disponibile in Laboratorio al momento
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Quando il Laboratorio aggiunge prodotti (o quando ci sono pezzi rimasti), appariranno qui per il prelievo.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {availableItems.map((item) => {
              const remainingPieces =
                item.initialPortions > 0
                  ? item.portions
                  : item.portions > 0
                    ? item.portions
                    : item.quantity;
              const piecesVal = piecesDrafts[item.id] ?? '';

              return (
                <div
                  key={item.id}
                  data-testid="gastronomia-item-row"
                  className="px-3 py-2 sm:px-3.5 sm:py-2.5 space-y-1.5 bg-white dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="min-w-0">
                      <p className="text-[13px] sm:text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                        {item.productName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                        <span className="font-mono">{item.dateKey}</span> ·{' '}
                        <strong className="text-slate-700 dark:text-slate-200">{item.createdByName}</strong>
                        {item.quantity > 0 && item.unit !== 'pz' ? ` · Lotto ${item.quantity} ${item.unit}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-mono tabular-nums">
                        {remainingPieces} pz disp.
                      </span>
                    </div>
                  </div>

                  {canPickAny ? (
                    <div className="grid grid-cols-12 gap-1.5 items-center">
                      <div className="col-span-5 sm:col-span-4">
                        <input
                          id={`pick-pieces-${item.id}`}
                          type="text"
                          inputMode="numeric"
                          value={piecesVal}
                          onChange={(e) =>
                            setPiecesDrafts((prev) => ({
                              ...prev,
                              [item.id]: e.target.value.replace(/[^0-9]/g, ''),
                            }))
                          }
                          aria-label={`Pezzi da prelevare di ${item.productName}`}
                          placeholder={`Pezzi (max ${remainingPieces})`}
                          data-testid={`gastro-pieces-input-${item.id}`}
                          className="w-full min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-center font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                        />
                      </div>

                      <div className="col-span-7 sm:col-span-8">
                        <button
                          type="button"
                          onClick={() => handleConfirmPick(item)}
                          data-testid={`gastro-pick-btn-${item.id}`}
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">Preleva pezzi → {getDepartmentLabel(effectiveTarget)}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Prelievo riservato ai reparti Negozio o Cucina.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Live History Section (Always prominent for Admin and Utente Intermedio) */}
      {showLiveHistoryForRole && (
        <div
          data-testid="gastronomia-history-card"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Storico Prelievi dal Laboratorio ({filteredLogs.length})
              </h2>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
              {(['all', 'negozio', 'cucina'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setHistoryFilter(f)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    historyFilter === f
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {f === 'all' ? 'Tutti' : getDepartmentLabel(f)}
                </button>
              ))}
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Nessun prelievo registrato finora.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLogs.slice(0, 60).map((log) => (
                <div
                  key={log.id}
                  data-testid="gastronomia-history-row"
                  className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white">
                      {log.productName}{' '}
                      <span className="font-mono text-teal-700 dark:text-teal-400">
                        {log.portionsPicked > 0
                          ? `${log.portionsPicked} pz`
                          : log.quantityPicked > 0
                            ? `${log.quantityPicked} ${log.unit}`
                            : ''}
                      </span>
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Prelevato da <strong>{log.pickedByName}</strong> ({getRoleLabel(log.pickedByRole)}) →{' '}
                      <strong className="text-slate-700 dark:text-slate-200">
                        {getDepartmentLabel(log.targetDepartment)}
                      </strong>
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                    {new Date(log.createdAtMs).toLocaleString('it-IT', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
