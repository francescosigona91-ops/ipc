import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  MessageCircle,
  X,
} from 'lucide-react';
import type {
  DepartmentListKey,
  ExportScope,
  OrderItem,
  Supplier,
  WeekdayKey,
} from '../types/orders';
import {
  findMissingSuggestedSuppliers,
  formatDayWhatsAppText,
  formatSupplierWhatsAppText,
  getDayOrderChecklistProgress,
  getDepartmentLabel,
} from '../utils/orderLogic';

interface ExportPanelProps {
  department: DepartmentListKey;
  selectedSupplier: Supplier | undefined;
  proposedSuppliers: Supplier[];
  activeSuppliersForDay: Supplier[];
  ordersBySupplier: Record<string, OrderItem[]>;
  selectedDay: WeekdayKey;
  compact?: boolean;
  onSelectSupplier?: (supplierId: string) => void;
}

type PendingExportAction = 'copy' | 'whatsapp' | 'download';

export const ExportPanel: React.FC<ExportPanelProps> = ({
  department,
  selectedSupplier,
  proposedSuppliers,
  activeSuppliersForDay,
  ordersBySupplier,
  selectedDay,
  compact = false,
  onSelectSupplier,
}) => {
  const [scope, setScope] = useState<ExportScope>('supplier');
  const [onlyPending, setOnlyPending] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<PendingExportAction | null>(null);
  const [showPreview, setShowPreview] = useState<boolean>(true);
  const [showChecklistMissing, setShowChecklistMissing] = useState<boolean>(false);

  const exportedText = useMemo(() => {
    if (scope === 'supplier') {
      if (!selectedSupplier) return '';
      return formatSupplierWhatsAppText(
        selectedSupplier,
        ordersBySupplier[selectedSupplier.id] || [],
        { onlyPending, department }
      );
    }
    return formatDayWhatsAppText(activeSuppliersForDay, ordersBySupplier, selectedDay, {
      onlyPending,
      department,
    });
  }, [
    scope,
    selectedSupplier,
    activeSuppliersForDay,
    ordersBySupplier,
    selectedDay,
    onlyPending,
    department,
  ]);

  const checklistProgress = useMemo(() => {
    const suggested = activeSuppliersForDay.length > 0 ? activeSuppliersForDay : proposedSuppliers;
    return getDayOrderChecklistProgress(suggested, ordersBySupplier, department);
  }, [activeSuppliersForDay, proposedSuppliers, ordersBySupplier, department]);

  const missingSuggested = useMemo(
    () =>
      findMissingSuggestedSuppliers({
        proposedSuppliers,
        activeSuppliersForDay,
        ordersBySupplier,
        selectedSupplier,
        scope,
        department,
      }),
    [
      proposedSuppliers,
      activeSuppliersForDay,
      ordersBySupplier,
      selectedSupplier,
      scope,
      department,
    ]
  );

  const performCopy = async () => {
    if (!exportedText) return;
    try {
      await navigator.clipboard.writeText(exportedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = exportedText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const performDownload = () => {
    if (!exportedText) return;
    const baseName =
      scope === 'supplier' && selectedSupplier
        ? `${department}-${selectedSupplier.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
        : `ordini-${department}-${selectedDay}`;
    const blob = new Blob([exportedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ordine-${baseName}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(exportedText)}`;

  const handleTriggerAction = (
    action: PendingExportAction,
    e?: React.MouseEvent<HTMLAnchorElement>
  ) => {
    if (missingSuggested.length > 0) {
      e?.preventDefault();
      setPendingAction(action);
      return;
    }
    if (action === 'copy') {
      void performCopy();
    } else if (action === 'download') {
      performDownload();
    }
  };

  const handleConfirmProceed = () => {
    const action = pendingAction;
    setPendingAction(null);
    if (action === 'copy') {
      void performCopy();
    } else if (action === 'download') {
      performDownload();
    }
  };

  return (
    <>
      <section
        aria-label="Esporta ordine WhatsApp"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MessageCircle className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              WhatsApp · {getDepartmentLabel(department)}
            </h2>
          </div>
        </div>

        {/* Collapsible Background Checklist Status */}
        {checklistProgress.total > 0 && (
          <div
            data-testid="background-checklist-status"
            className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2 text-xs"
          >
            {checklistProgress.missing.length === 0 ? (
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <CheckCircle2
                  className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0"
                  aria-hidden="true"
                />
                <p className="leading-snug tabular-nums">
                  Tutti i <strong className="text-slate-900 dark:text-white">{checklistProgress.total}</strong> fornitori di {getDepartmentLabel(department)} compilati
                </p>
              </div>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => setShowChecklistMissing((v) => !v)}
                  aria-expanded={showChecklistMissing}
                  className="w-full flex items-center justify-between gap-2 text-left text-slate-700 dark:text-slate-200"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <AlertTriangle
                      className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate tabular-nums">
                      Checklist {getDepartmentLabel(department)}: <strong>{checklistProgress.compiled}/{checklistProgress.total}</strong>
                    </span>
                  </span>
                  <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold shrink-0">
                    <span>{checklistProgress.missing.length} da controllare</span>
                    {showChecklistMissing ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                </button>
                {showChecklistMissing && (
                  <p className="mt-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-800 text-amber-700 dark:text-amber-400 font-semibold leading-snug">
                    {checklistProgress.missing.map((s) => s.name).join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Scope Switcher */}
        <div
          className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl"
          role="tablist"
          aria-label="Ambito esportazione"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'supplier'}
            onClick={() => setScope('supplier')}
            className={`min-h-[38px] px-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate ${
              scope === 'supplier'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Questo fornitore
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'day_all'}
            onClick={() => setScope('day_all')}
            className={`min-h-[38px] px-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate ${
              scope === 'day_all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Tutti di oggi
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer min-h-[34px]">
          <input
            type="checkbox"
            checked={onlyPending}
            onChange={(e) => setOnlyPending(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-teal-700 focus:ring-teal-600"
          />
          <span>Escludi già ordinati</span>
        </label>

        {/* Primary Export Actions First for Essential Flow */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => handleTriggerAction('copy')}
            data-testid="export-copy-btn"
            className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 active:scale-[0.99] transition-all whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Copiato per WhatsApp!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Copia messaggio</span>
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => handleTriggerAction('whatsapp', e)}
              data-testid="export-whatsapp-btn"
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Apri WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => handleTriggerAction('download')}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Scarica .txt</span>
            </button>
          </div>
        </div>

        {/* Collapsible Message Preview */}
        <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            aria-expanded={showPreview}
            className="w-full min-h-[38px] flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <span>Anteprima testo messaggio</span>
            {showPreview ? (
              <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showPreview && (
            <div className="mt-2">
              <label htmlFor={`whatsapp-preview-${compact ? 'mobile' : 'desktop'}`} className="sr-only">
                Anteprima messaggio WhatsApp
              </label>
              <textarea
                id={`whatsapp-preview-${compact ? 'mobile' : 'desktop'}`}
                readOnly
                value={exportedText}
                rows={compact ? 7 : 7}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              />
            </div>
          )}
        </div>
      </section>

      {/* Missing Suggested Suppliers Confirmation Dialog */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="missing-suppliers-dialog-title"
          data-testid="missing-suppliers-confirm-modal"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xl space-y-4">
            <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" aria-hidden="true" />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3
                    id="missing-suppliers-dialog-title"
                    className="text-base font-bold text-slate-900 dark:text-white"
                  >
                    Fornitori non compilati ({getDepartmentLabel(department)})
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    Prima di esportare, risulta che questi fornitori previsti oggi per{' '}
                    <strong>{getDepartmentLabel(department)}</strong> sono ancora a zero prodotti:
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                aria-label="Chiudi controllo fornitori"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {missingSuggested.map((sup) => (
                <div
                  key={sup.id}
                  data-testid={`missing-supplier-item-${sup.id}`}
                  className="px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2"
                >
                  <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {sup.name}
                  </span>
                  {onSelectSupplier && (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingAction(null);
                        onSelectSupplier(sup.id);
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <span>Compila</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                Annulla
              </button>

              {pendingAction === 'whatsapp' ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setPendingAction(null)}
                  data-testid="confirm-proceed-export"
                  className="flex-1 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 px-4 text-xs font-semibold text-white flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Prosegui su WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmProceed}
                  data-testid="confirm-proceed-export"
                  className="flex-1 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 px-4 text-xs font-semibold text-white whitespace-nowrap"
                >
                  {pendingAction === 'copy' ? 'Prosegui e copia' : 'Prosegui e scarica'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
