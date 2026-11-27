import React, { useState } from 'react';
import { AlertTriangle, MailCheck, ShieldAlert, X } from 'lucide-react';
import type { DepartmentListKey, OrderListLock } from '../types/orders';
import { getDepartmentLabel, getRoleLabel } from '../utils/orderLogic';

interface OrderOverrideConfirmModalProps {
  open: boolean;
  lock: OrderListLock | null;
  department: DepartmentListKey;
  supplierName: string;
  actionSummary: string;
  onCancel: () => void;
  onConfirm: (note?: string) => void;
}

export const OrderOverrideConfirmModal: React.FC<OrderOverrideConfirmModalProps> = ({
  open,
  lock,
  department,
  supplierName,
  actionSummary,
  onCancel,
  onConfirm,
}) => {
  const [note, setNote] = useState('');

  if (!open || !lock) return null;

  const formattedTime = (() => {
    try {
      return new Date(lock.updatedAtMs || Date.parse(lock.updatedAt)).toLocaleString('it-IT', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  })();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    setNote('');
    onConfirm(trimmed || undefined);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/65 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="override-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[calc(100vw-1rem)] sm:max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 p-4 sm:p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto overflow-x-hidden"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="override-modal-title" className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                Lista già lavorata da un altro utente
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {supplierName} · {getDepartmentLabel(department)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setNote('');
              onCancel();
            }}
            aria-label="Annulla modifica lista"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-xl border border-amber-200 dark:border-amber-900/80 bg-amber-50/70 dark:bg-amber-950/40 p-3 space-y-1.5 text-xs">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <p className="font-semibold text-amber-950 dark:text-amber-100">
                Compilata da: <strong>{lock.editorName}</strong> ({getRoleLabel(lock.editorRole)})
                {formattedTime ? ` · ${formattedTime}` : ''}
              </p>
              <p className="text-amber-900 dark:text-amber-200 break-words">
                Operazione richiesta: <strong>{actionSummary}</strong>
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="override-note-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Nota per l’Admin (facoltativa)
          </label>
          <input
            id="override-note-input"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={160}
            placeholder="Es. Aggiunto quantitativo mancante dopo controllo frigo..."
            className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <MailCheck className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            Confermando, verrà inviata una notifica automatica all’Admin e registrata nella{' '}
            <strong>Casella Messaggi</strong> (conservazione automatica 7 giorni).
          </p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setNote('');
              onCancel();
            }}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            Annulla
          </button>
          <button
            type="submit"
            data-testid="confirm-override-btn"
            className="flex-1 min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 px-4 text-xs sm:text-sm font-semibold text-white transition-colors"
          >
            Conferma e avvisa Admin
          </button>
        </div>
      </form>
    </div>
  );
};
