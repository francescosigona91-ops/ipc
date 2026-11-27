import React, { useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardCheck,
  Copy,
  Download,
  MessageCircle,
  MoonStar,
} from 'lucide-react';
import type { ClosingCountEntry, ClosingInventoryItem, UserRole } from '../types/orders';
import {
  formatClosingInventoryText,
  getRoleLabel,
  isClosingBaguetteItem,
  parseQuantityInput,
} from '../utils/orderLogic';
import { QuantityControl } from './QuantityControl';

interface ClosingInventoryViewProps {
  catalog: ClosingInventoryItem[];
  counts: Record<string, ClosingCountEntry>;
  baguetteCongelateTotal: number;
  closingBaguetteAddedToday: number;
  isEveningMode: boolean;
  effectiveDate: Date;
  onSetCount: (itemId: string, quantity: number) => void;
  onAddBaguetteFromChiusura: (itemId: string, quantity: number) => void;
  onToggleChecked: (itemId: string, checked: boolean) => void;
}

export const ClosingInventoryView: React.FC<ClosingInventoryViewProps> = ({
  catalog,
  counts,
  baguetteCongelateTotal,
  closingBaguetteAddedToday,
  isEveningMode,
  effectiveDate,
  onSetCount,
  onAddBaguetteFromChiusura,
  onToggleChecked,
}) => {
  const [copied, setCopied] = useState(false);
  const [showExportDrawer, setShowExportDrawer] = useState(false);
  const [baguetteAddDraft, setBaguetteAddDraft] = useState('');
  const qtyInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const verifiedCount = catalog.filter((item) => counts[item.id]?.checked).length;
  const exportText = formatClosingInventoryText(catalog, counts, effectiveDate);
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(exportText)}`;

  const focusNextInput = (currentIndex: number) => {
    const nextInput = qtyInputRefs.current[currentIndex + 1];
    if (nextInput) {
      nextInput.focus();
      nextInput.select();
      nextInput.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else {
      qtyInputRefs.current[currentIndex]?.blur();
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = exportText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([exportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `inventario-chiusura.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section aria-label="Inventario Chiusura" className="space-y-2.5">
      {/* Compact Header Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-slate-900 dark:bg-teal-700 text-white flex items-center justify-center shrink-0">
            <MoonStar className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1
              data-sticky-heading="Inventario Chiusura"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate"
            >
              Inventario Chiusura
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {isEveningMode ? 'Turno serale (dopo le 20:00)' : 'Accesso libero per tutto il team'}
              <span aria-hidden="true"> · </span>
              <span className="font-semibold text-teal-700 dark:text-teal-400">
                {verifiedCount}/{catalog.length} verificati
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Checklist Rows */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {catalog.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <ClipboardCheck className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Nessuna voce di chiusura configurata
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              L’Admin può definire le voci dell’inventario chiusura dalla sezione Gestione Admin.
            </p>
          </div>
        ) : (
          <div>
            {catalog.map((item, idx) => {
              const entry = counts[item.id];
              const qty = entry ? entry.quantity : 0;
              const checked = entry ? entry.checked : false;
              const updatedBy: UserRole | undefined = entry?.updatedBy;
              const isLinkedBaguette = isClosingBaguetteItem(item);

              return (
                <div
                  key={item.id}
                  data-testid="closing-item-row"
                  className={`border-b border-slate-100 dark:border-slate-800 last:border-b-0 px-2.5 sm:px-3.5 py-1.5 sm:py-2 space-y-1.5 transition-colors ${
                    checked
                      ? 'bg-teal-50/50 dark:bg-teal-950/30'
                      : 'bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleChecked(item.id, !checked)}
                        aria-label={
                          checked
                            ? `Segna ${item.name} da verificare`
                            : `Segna ${item.name} come verificato`
                        }
                        aria-pressed={checked}
                        className={`min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg shrink-0 transition-colors ${
                          checked
                            ? 'text-teal-700 dark:text-teal-300 bg-teal-100/80 dark:bg-teal-900/40'
                            : 'text-slate-400 hover:text-teal-700 dark:hover:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40'
                        }`}
                      >
                        {checked ? (
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Circle className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-[13px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                            {item.name}
                          </p>
                          {isLinkedBaguette && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                              + Pane ({baguetteCongelateTotal} pz)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                          <span className={checked ? 'text-teal-700 dark:text-teal-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                            {checked ? 'Verificato' : 'Da controllare'}
                          </span>
                          {updatedBy && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{getRoleLabel(updatedBy)}</span>
                            </>
                          )}
                          {isLinkedBaguette && closingBaguetteAddedToday > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-teal-700 dark:text-teal-400 font-semibold">
                                +{closingBaguetteAddedToday} sommate oggi
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <QuantityControl
                      value={qty}
                      unit={item.unit}
                      isLast={idx === catalog.length - 1}
                      inputRef={(el) => {
                        qtyInputRefs.current[idx] = el;
                      }}
                      onPressEnter={() => focusNextInput(idx)}
                      onChange={(nextQty) => onSetCount(item.id, nextQty)}
                      decreaseAriaLabel={`Diminuisci inventario ${item.name}`}
                      increaseAriaLabel={`Aumenta inventario ${item.name}`}
                      inputAriaLabel={`Quantità inventario ${item.name}`}
                    />
                  </div>

                  {isLinkedBaguette && (
                    <div className="ml-11 sm:ml-12 rounded-xl border border-teal-200/80 dark:border-teal-900 bg-teal-50/60 dark:bg-teal-950/30 p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-teal-950 dark:text-teal-200">
                        Aggiungi quantità a Baguette congelate (scheda Pane):
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={baguetteAddDraft}
                          onChange={(e) => setBaguetteAddDraft(e.target.value.replace(/[^0-9.,]/g, ''))}
                          placeholder="Es. 10"
                          aria-label="Quantità Baguette congelate da sommare in Pane"
                          data-testid="chiusura-baguette-add-input"
                          className="w-20 min-h-[36px] rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 px-2 text-center font-mono text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          data-testid="chiusura-baguette-add-btn"
                          onClick={() => {
                            const val = parseQuantityInput(baguetteAddDraft);
                            if (val <= 0) return;
                            onAddBaguetteFromChiusura(item.id, val);
                            setBaguetteAddDraft('');
                          }}
                          className="min-h-[36px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white whitespace-nowrap"
                        >
                          + Somma a Pane
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Essential Export Bar with Collapsible Preview */}
      {catalog.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-2.5 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Copiato!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Copia</span>
                </>
              )}
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>.txt</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowExportDrawer((v) => !v)}
            aria-expanded={showExportDrawer}
            className="w-full min-h-[36px] pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <span>Anteprima testo inventario chiusura</span>
            {showExportDrawer ? (
              <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showExportDrawer && (
            <textarea
              readOnly
              aria-label="Anteprima inventario chiusura"
              value={exportText}
              rows={6}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none"
            />
          )}
        </div>
      )}
    </section>
  );
};
