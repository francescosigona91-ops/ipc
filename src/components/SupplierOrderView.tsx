import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardList,
  Croissant,
  Flame,
  Package,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  DepartmentListKey,
  DepartmentStockItem,
  LabProductionItem,
  OrderItem,
  OrderListLock,
  PaneState,
  Supplier,
  UserRole,
} from '../types/orders';
import { LAB_PRODUCTION_UNITS } from '../types/orders';
import {
  getDepartmentLabel,
  getRoleLabel,
  getSupplierProducts,
  isLabProductionAvailable,
  parseQuantityInput,
} from '../utils/orderLogic';
import { QuantityControl } from './QuantityControl';

export type DepartmentOrdersSubTab = 'orders' | 'extra';

interface SupplierOrderViewProps {
  supplier: Supplier;
  department: DepartmentListKey;
  items: OrderItem[];
  role: UserRole;
  isScheduledToday: boolean;
  canClear?: boolean;
  foreignLock?: OrderListLock | null;
  paneState?: PaneState;
  labProduction?: LabProductionItem[];
  departmentStock?: Record<'negozio' | 'cucina', DepartmentStockItem[]>;
  subTab?: DepartmentOrdersSubTab;
  onSubTabChange?: (next: DepartmentOrdersSubTab) => void;
  onSetQuantity: (
    productId: string,
    name: string,
    unit: string,
    quantity: number,
    quantityText?: 'ok'
  ) => void;
  onToggleOrdered: (productId: string, ordered: boolean) => void;
  onClearSupplier: (onlyOrdered: boolean) => void;
  onAddBaguetteFromLab?: (quantity: number) => void;
  onCookBaguetteFromNegozio?: (quantity: number) => void;
  onAddLabProduction?: (params: {
    productName: string;
    quantity: number;
    unit: string;
    portions: number;
  }) => void;
  onDeleteLabProduction?: (itemId: string) => void;
  onSetDepartmentStockAvailable?: (
    department: 'negozio' | 'cucina',
    stockItemId: string,
    nextAvailable: number
  ) => void;
}

export const SupplierOrderView: React.FC<SupplierOrderViewProps> = ({
  supplier,
  department,
  items,
  isScheduledToday,
  canClear = true,
  foreignLock = null,
  paneState,
  labProduction = [],
  departmentStock = { negozio: [], cucina: [] },
  subTab: controlledSubTab,
  onSubTabChange,
  onSetQuantity,
  onToggleOrdered,
  onClearSupplier,
  onAddBaguetteFromLab,
  onCookBaguetteFromNegozio,
  onAddLabProduction,
  onDeleteLabProduction,
  onSetDepartmentStockAvailable,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<DepartmentOrdersSubTab>('orders');
  const activeSubTab = controlledSubTab ?? internalSubTab;
  const setActiveSubTab = (next: DepartmentOrdersSubTab) => {
    if (onSubTabChange) {
      onSubTabChange(next);
    } else {
      setInternalSubTab(next);
    }
  };

  const [search, setSearch] = useState('');
  const [showOrderedGroup, setShowOrderedGroup] = useState(false);
  const [showExhaustedDeptStock, setShowExhaustedDeptStock] = useState(false);
  const [labBaguetteDraft, setLabBaguetteDraft] = useState('');
  const [negozioCottoDraft, setNegozioCottoDraft] = useState('');

  // Laboratorio "Prodotto oggi" form state
  const [prodTodayName, setProdTodayName] = useState('');
  const [prodTodayQty, setProdTodayQty] = useState('');
  const [prodTodayUnit, setProdTodayUnit] = useState<string>('kg');
  const [prodTodayPortions, setProdTodayPortions] = useState('');
  const [prodTodayError, setProdTodayError] = useState('');

  const qtyInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const departmentProducts = useMemo(
    () => getSupplierProducts(supplier, department),
    [supplier, department]
  );

  const itemMap = useMemo(() => {
    const map = new Map<string, OrderItem>();
    for (const item of items) {
      map.set(item.productId, item);
    }
    return map;
  }, [items]);

  const { pendingRows, orderedRows } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const seen = new Set<string>();
    const allRows: Array<{
      productId: string;
      name: string;
      unit: string;
      quantity: number;
      quantityText?: 'ok';
      ordered: boolean;
      requestedBy?: UserRole;
    }> = [];

    for (const prod of departmentProducts) {
      seen.add(prod.id);
      const active = itemMap.get(prod.id);
      allRows.push({
        productId: prod.id,
        name: prod.name,
        unit: prod.unit,
        quantity: active ? active.quantity : 0,
        quantityText: active?.quantityText,
        ordered: active ? active.ordered : false,
        requestedBy: active?.requestedBy,
      });
    }

    for (const active of items) {
      if (!seen.has(active.productId)) {
        allRows.push({
          productId: active.productId,
          name: active.name,
          unit: active.unit,
          quantity: active.quantity,
          quantityText: active.quantityText,
          ordered: active.ordered,
          requestedBy: active.requestedBy,
        });
      }
    }

    const filtered = q ? allRows.filter((r) => r.name.toLowerCase().includes(q)) : allRows;

    const pending = filtered
      .filter((r) => !r.ordered)
      .sort((a, b) => {
        const scoreA = a.quantity > 0 ? 0 : 1;
        const scoreB = b.quantity > 0 ? 0 : 1;
        return scoreA - scoreB;
      });
    const ordered = filtered.filter((r) => r.ordered && r.quantity > 0);

    return { pendingRows: pending, orderedRows: ordered };
  }, [departmentProducts, itemMap, items, search]);

  const activeCount = items.filter((i) => i.quantity > 0 && !i.ordered).length;
  const orderedCount = items.filter((i) => i.quantity > 0 && i.ordered).length;
  const totalVisibleRows = pendingRows.length + orderedRows.length;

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

  const handleSubmitLabProduction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddLabProduction) return;
    const cleanName = prodTodayName.trim();
    const rawQty = parseQuantityInput(prodTodayQty);
    const rawPieces = Math.floor(parseQuantityInput(prodTodayPortions));

    if (!cleanName) {
      setProdTodayError('Inserisci il nome del prodotto realizzato oggi.');
      return;
    }

    const effectivePieces =
      rawPieces > 0
        ? rawPieces
        : prodTodayUnit === 'pz' || prodTodayUnit === 'porzioni'
          ? Math.floor(rawQty)
          : 0;
    const effectiveQty = rawQty > 0 ? rawQty : effectivePieces;

    if (effectivePieces <= 0) {
      setProdTodayError(
        'Inserisci il numero di pezzi disponibili così Negozio e Cucina possono prelevarli da Gastronomia.'
      );
      return;
    }

    setProdTodayError('');
    onAddLabProduction({
      productName: cleanName,
      quantity: effectiveQty,
      unit: prodTodayUnit,
      portions: effectivePieces,
    });
    setProdTodayName('');
    setProdTodayQty('');
    setProdTodayPortions('');
  };

  const renderRow = (
    row: {
      productId: string;
      name: string;
      unit: string;
      quantity: number;
      quantityText?: 'ok';
      ordered: boolean;
      requestedBy?: UserRole;
    },
    idx: number,
    isLast: boolean
  ) => {
    const isSelected = row.quantity > 0 || row.quantityText === 'ok';
    return (
      <div
        key={row.productId}
        data-testid="supplier-product-row"
        className={`border-b border-slate-100 dark:border-slate-800 last:border-b-0 px-2.5 sm:px-3.5 py-1.5 sm:py-2 flex items-center justify-between gap-2 transition-colors ${
          row.ordered
            ? 'bg-slate-50 dark:bg-slate-950/50'
            : isSelected
              ? 'bg-teal-50/40 dark:bg-teal-950/25'
              : 'bg-white dark:bg-slate-900'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {isSelected ? (
            <button
              type="button"
              onClick={() => onToggleOrdered(row.productId, !row.ordered)}
              aria-label={
                row.ordered
                  ? `Segna ${row.name} da ordinare`
                  : `Segna ${row.name} come ordinato`
              }
              className={`min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg shrink-0 transition-colors ${
                row.ordered
                  ? 'text-teal-700 dark:text-teal-300 bg-teal-100/70 dark:bg-teal-900/40'
                  : 'text-slate-400 hover:text-teal-700 dark:hover:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40'
              }`}
            >
              {row.ordered ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          ) : (
            <div className="w-0.5 shrink-0" aria-hidden="true" />
          )}

          <div className="min-w-0 flex-1">
            <p
              className={`text-[13px] sm:text-sm font-semibold leading-tight truncate ${
                row.ordered
                  ? 'line-through text-slate-400 dark:text-slate-500'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {row.name}
            </p>
            {isSelected && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 truncate">
                <span
                  className={
                    row.ordered
                      ? 'text-teal-700 dark:text-teal-400 font-medium'
                      : 'text-amber-700 dark:text-amber-400 font-medium'
                  }
                >
                  {row.ordered ? 'Ordinato' : 'Da ordinare'}
                </span>
                {row.requestedBy && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{getRoleLabel(row.requestedBy)}</span>
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        <QuantityControl
          value={row.quantity}
          unit={row.unit}
          allowOk
          isOk={row.quantityText === 'ok'}
          commitOnlyOnBlurOrButton={Boolean(foreignLock)}
          isLast={isLast}
          inputRef={(el) => {
            qtyInputRefs.current[idx] = el;
          }}
          onPressEnter={() => focusNextInput(idx)}
          onChange={(nextQty, nextQtyText) =>
            onSetQuantity(row.productId, row.name, row.unit, nextQty, nextQtyText)
          }
          decreaseAriaLabel={`Diminuisci ${row.name}`}
          increaseAriaLabel={`Aumenta ${row.name}`}
          inputAriaLabel={`Quantità ${row.name}`}
        />
      </div>
    );
  };

  const renderDepartmentStockCard = (targetDept: 'negozio' | 'cucina') => {
    const stockList = departmentStock?.[targetDept] || [];
    const activeStock = stockList.filter((item) => item.available > 0);
    const exhaustedStock = stockList.filter((item) => item.available <= 0);
    const totalAvailablePieces = activeStock.reduce((acc, item) => acc + item.available, 0);

    const cardTitle =
      targetDept === 'negozio'
        ? 'Disponibili in magazzino'
        : 'Disponibili in dispensa';
    const emptyMsg =
      targetDept === 'negozio'
        ? 'Nessun prodotto disponibile in magazzino al momento.'
        : 'Nessun prodotto disponibile in dispensa al momento.';

    const renderStockRow = (item: DepartmentStockItem) => (
      <div
        key={item.id}
        data-testid={`dept-stock-row-${targetDept}`}
        className="px-3 py-2 flex items-center justify-between gap-2 bg-white dark:bg-slate-900"
      >
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-slate-900 dark:text-white truncate leading-tight">
            {item.productName}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums leading-tight mt-0.5">
            Prelevati: {item.totalPicked} pz
            {item.sold > 0 ? ` · Scaricati: ${item.sold} pz` : ''}
          </p>
        </div>

        <QuantityControl
          value={item.available}
          unit="pz"
          commitOnlyOnBlurOrButton
          onChange={(nextAvailable) => {
            onSetDepartmentStockAvailable?.(targetDept, item.id, nextAvailable);
          }}
          decreaseAriaLabel={`Diminuisci disponibilità ${item.productName}`}
          increaseAriaLabel={`Aumenta disponibilità ${item.productName}`}
          inputAriaLabel={`Disponibilità ${item.productName}`}
        />
      </div>
    );

    return (
      <div
        data-testid={`dept-stock-card-${targetDept}`}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Package className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {cardTitle}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Prelevati da Gastronomia · Se riduci i pezzi vengono registrati in Venduto
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 shrink-0">
            {totalAvailablePieces} pz
          </span>
        </div>

        {activeStock.length === 0 ? (
          <div className="p-5 text-center space-y-1">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {emptyMsg}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Preleva i pezzi dalla scheda <strong>Gastronomia</strong> per vederli e gestirli qui.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeStock.map(renderStockRow)}
          </div>
        )}

        {exhaustedStock.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowExhaustedDeptStock((v) => !v)}
              aria-expanded={showExhaustedDeptStock}
              className="w-full min-h-[38px] px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <span>Esauriti in reparto ({exhaustedStock.length})</span>
              {showExhaustedDeptStock ? (
                <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
              )}
            </button>

            {showExhaustedDeptStock && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 opacity-85">
                {exhaustedStock.map(renderStockRow)}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Sub-Tab Switcher: Separated Orders vs Non-Order Extra Operations */}
      <div
        className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700"
        role="tablist"
        aria-label={`Modalità ${getDepartmentLabel(department)}`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'orders'}
          data-testid="dept-subtab-orders"
          onClick={() => setActiveSubTab('orders')}
          className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeSubTab === 'orders'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ClipboardList className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Ordini Fornitori</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'extra'}
          data-testid="dept-subtab-extra"
          onClick={() => setActiveSubTab('extra')}
          className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeSubTab === 'extra'
              ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Extra {getDepartmentLabel(department)}</span>
        </button>
      </div>

      {activeSubTab === 'orders' ? (
        <>
          {/* Compact Essential Supplier Header */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 sm:px-3.5 sm:py-2.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h1
                data-sticky-heading={`${supplier.name} · ${getDepartmentLabel(department)}`}
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate"
              >
                {supplier.name}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="font-semibold text-teal-700 dark:text-teal-400">
                  Lista {getDepartmentLabel(department)}
                </span>
                <span aria-hidden="true"> · </span>
                <span>{isScheduledToday ? 'Proposto oggi' : 'Extra'}</span>
                <span aria-hidden="true"> · </span>
                <span className="font-semibold text-amber-700 dark:text-amber-400">
                  {activeCount} da ordinare
                </span>
                {orderedCount > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="text-teal-700 dark:text-teal-400">{orderedCount} ordinati</span>
                  </>
                )}
              </p>
            </div>

            {canClear && (activeCount > 0 || orderedCount > 0) && (
              <button
                type="button"
                onClick={() => onClearSupplier(orderedCount > 0)}
                aria-label={
                  orderedCount > 0
                    ? `Rimuovi ordinati da ${supplier.name}`
                    : `Svuota ordine ${supplier.name}`
                }
                className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{orderedCount > 0 ? 'Pulisci' : 'Svuota'}</span>
              </button>
            )}
          </div>

          {/* Foreign Editor Lock Alert Banner */}
          {foreignLock && (
            <div
              role="status"
              data-testid="foreign-lock-banner"
              className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/50 px-3 py-2 flex items-start gap-2 text-xs"
            >
              <ShieldAlert className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-amber-950 dark:text-amber-200 leading-snug">
                Lista già compilata da <strong>{foreignLock.editorName}</strong> ({getRoleLabel(foreignLock.editorRole)}). Qualsiasi modifica chiederà conferma e invierà una notifica all’Admin.
              </p>
            </div>
          )}

          {/* Quick Filter */}
          {departmentProducts.length > 4 && (
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={`Cerca prodotto ${getDepartmentLabel(department)} per ${supplier.name}`}
                placeholder={`Cerca in ${getDepartmentLabel(department)}...`}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
            </div>
          )}

          {/* Main Pending & Catalog Product List */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {totalVisibleRows === 0 ? (
              <div className="p-6 text-center space-y-1">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {departmentProducts.length === 0
                    ? `Nessun prodotto in ${getDepartmentLabel(department)} per ${supplier.name}`
                    : 'Nessun prodotto trovato'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {departmentProducts.length === 0
                    ? `Aggiungi i prodotti dedicati alla lista ${getDepartmentLabel(department)} dal pannello Admin.`
                    : 'Prova a cambiare la parola di ricerca.'}
                </p>
              </div>
            ) : (
              <div>
                {pendingRows.map((row, idx) =>
                  renderRow(row, idx, idx === pendingRows.length - 1 && !showOrderedGroup)
                )}
              </div>
            )}
          </div>

          {/* Collapsible Ordered Section (Always Closed Initially) */}
          {orderedRows.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowOrderedGroup((v) => !v)}
                aria-expanded={showOrderedGroup}
                className="w-full min-h-[40px] px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <span>
                  Già ordinati{' '}
                  <span className="font-mono text-teal-700 dark:text-teal-400">
                    ({orderedRows.length})
                  </span>
                </span>
                {showOrderedGroup ? (
                  <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </button>

              {showOrderedGroup && (
                <div className="border-t border-slate-100 dark:border-slate-800">
                  {orderedRows.map((row, idx) =>
                    renderRow(
                      row,
                      pendingRows.length + idx,
                      idx === orderedRows.length - 1
                    )
                  )}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* EXTRA REPARTO TAB (NON-ORDER WORKFLOWS SEPARATED BY DEPARTMENT) */
        <div data-testid={`dept-extra-panel-${department}`} className="space-y-2.5">
          {department === 'laboratorio' && (
            <>
              {onAddBaguetteFromLab && (
                <div
                  data-testid="lab-baguette-widget"
                  className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Croissant className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          Baguette congelate · Slegata dagli ordini
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Si somma al totale della scheda <strong>Pane</strong> ({paneState?.baguetteCongelate ?? 0} pz)
                        </p>
                      </div>
                    </div>
                    {(paneState?.baguetteLabAggiunteOggi ?? 0) > 0 && (
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 shrink-0">
                        +{paneState?.baguetteLabAggiunteOggi} oggi
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={labBaguetteDraft}
                      onChange={(e) => setLabBaguetteDraft(e.target.value.replace(/[^0-9.,]/g, ''))}
                      placeholder="Quantità pz..."
                      aria-label="Quantità Baguette congelate Laboratorio"
                      data-testid="lab-baguette-input"
                      className="flex-1 min-w-0 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono text-sm font-bold text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      data-testid="lab-baguette-submit"
                      onClick={() => {
                        const val = parseQuantityInput(labBaguetteDraft);
                        if (val <= 0) return;
                        onAddBaguetteFromLab(val);
                        setLabBaguetteDraft('');
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                    >
                      + Somma in Pane
                    </button>
                  </div>
                </div>
              )}

              {onAddLabProduction && (
                <div
                  data-testid="lab-production-card"
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ChefHat className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          Prodotto oggi · Inventario Laboratorio
                        </h2>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Indica i pezzi disponibili per il prelievo in Gastronomia (storico conservato 30 giorni)
                        </p>
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleSubmitLabProduction} className="space-y-2">
                    <input
                      type="text"
                      value={prodTodayName}
                      onChange={(e) => {
                        setProdTodayName(e.target.value);
                        if (prodTodayError) setProdTodayError('');
                      }}
                      placeholder="Es. Pappa al pomodoro, Ragù classico..."
                      aria-label="Nome preparazione prodotta oggi"
                      data-testid="lab-prod-name-input"
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                    />

                    <div className="grid grid-cols-12 gap-1.5">
                      <div className="col-span-4">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={prodTodayQty}
                          onChange={(e) => {
                            setProdTodayQty(e.target.value.replace(/[^0-9.,]/g, ''));
                            if (prodTodayError) setProdTodayError('');
                          }}
                          placeholder="Qtà lotto (es. 12)"
                          aria-label="Quantità lotto prodotta"
                          data-testid="lab-prod-qty-input"
                          className="w-full min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-center font-mono text-sm font-bold text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                        />
                      </div>
                      <div className="col-span-3">
                        <select
                          value={prodTodayUnit}
                          onChange={(e) => setProdTodayUnit(e.target.value)}
                          aria-label="Unità preparazione"
                          className="w-full min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-xs font-semibold text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                        >
                          {LAB_PRODUCTION_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={prodTodayPortions}
                          onChange={(e) => {
                            setProdTodayPortions(e.target.value.replace(/[^0-9]/g, ''));
                            if (prodTodayError) setProdTodayError('');
                          }}
                          placeholder="Pezzi (es. 24)"
                          aria-label="Numero di pezzi disponibili"
                          data-testid="lab-prod-portions-input"
                          className="w-full min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-center font-mono text-sm font-bold text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                        />
                      </div>
                    </div>

                    {prodTodayError && (
                      <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                        {prodTodayError}
                      </p>
                    )}

                    <button
                      type="submit"
                      data-testid="lab-prod-submit-btn"
                      className="w-full min-h-[38px] rounded-xl bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                    >
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Aggiungi a Prodotto oggi</span>
                    </button>
                  </form>

                  {labProduction.length > 0 && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                      {labProduction.map((prod) => {
                        const available = isLabProductionAvailable(prod);
                        const remainingPieces =
                          prod.initialPortions > 0
                            ? prod.portions
                            : prod.portions > 0
                              ? prod.portions
                              : prod.quantity;
                        return (
                          <div
                            key={prod.id}
                            className={`px-3 py-1.5 flex items-center justify-between gap-2 ${
                              !available
                                ? 'bg-slate-100/70 dark:bg-slate-950/50 opacity-75'
                                : 'bg-slate-50/60 dark:bg-slate-950/60'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate leading-tight">
                                {prod.productName}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums leading-tight">
                                {!available
                                  ? `Esaurito · Conservato 30gg (${prod.dateKey})`
                                  : `Rimasti: ${remainingPieces} pz${
                                      prod.quantity > 0 && prod.unit !== 'pz'
                                        ? ` · Lotto ${prod.quantity} ${prod.unit}`
                                        : ''
                                    } (${prod.dateKey})`}
                              </p>
                            </div>
                            {onDeleteLabProduction && (
                              <button
                                type="button"
                                onClick={() => onDeleteLabProduction(prod.id)}
                                aria-label={`Rimuovi produzione ${prod.productName}`}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-400 shrink-0"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {department === 'negozio' && (
            <>
              {onCookBaguetteFromNegozio && (
                <div
                  data-testid="negozio-pane-cotto-widget"
                  className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Flame className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          Pane cotto (Baguette cotte)
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Sottrae dalle <strong>Baguette congelate</strong> in Pane ({paneState?.baguetteCongelate ?? 0} pz rimaste)
                        </p>
                      </div>
                    </div>
                    {(paneState?.baguetteCotteNegozioOggi ?? 0) > 0 && (
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 shrink-0">
                        −{paneState?.baguetteCotteNegozioOggi} oggi
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={negozioCottoDraft}
                      onChange={(e) => setNegozioCottoDraft(e.target.value.replace(/[^0-9.,]/g, ''))}
                      placeholder="Baguette cotte (pz)..."
                      aria-label="Quantità Baguette cotte Negozio"
                      data-testid="negozio-baguette-cooked-input"
                      className="flex-1 min-w-0 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono text-sm font-bold text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      data-testid="negozio-baguette-cooked-submit"
                      onClick={() => {
                        const val = parseQuantityInput(negozioCottoDraft);
                        if (val <= 0) return;
                        onCookBaguetteFromNegozio(val);
                        setNegozioCottoDraft('');
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                    >
                      − Registra cotte
                    </button>
                  </div>
                </div>
              )}

              {renderDepartmentStockCard('negozio')}
            </>
          )}

          {department === 'cucina' && (
            <>
              {renderDepartmentStockCard('cucina')}

              <div
                data-testid="cucina-pane-summary-card"
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <Croissant className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    Stato Pane in tempo reale
                  </h2>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-2 min-w-0">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Baguette congel.</p>
                    <p className="font-mono text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums mt-0.5">
                      {paneState?.baguetteCongelate ?? 0} pz
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-2 min-w-0">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Pane pappa</p>
                    <p className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {paneState?.panePappaPomodoro ?? 0} pz
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-2 min-w-0">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {paneState?.altroPaneName || 'Altro pane'}
                    </p>
                    <p className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {paneState?.altroPaneQty ?? 0} pz
                    </p>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
