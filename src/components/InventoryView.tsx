import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Trash2, X } from 'lucide-react';
import { Company, StockItem, StockSummaryRow, Voucher } from '../types/tally';
import { formatAmount } from '../utils/accounting';
import { TallyConfirmConfig } from './TallyDialogs';

interface InventoryViewProps {
  company: Company;
  stockRows: StockSummaryRow[];
  vouchers: Voucher[];
  onCreateItem: (data: Omit<StockItem, 'id' | 'ownerId' | 'companyId'>) => Promise<string | void>;
  onUpdateItem: (id: string, data: Omit<StockItem, 'id' | 'ownerId' | 'companyId'>) => Promise<void>;
  onDeleteItem: (id: string, cascadeVouchers?: boolean) => Promise<void>;
  onShowError: (message: string, title?: string) => void;
  onRequestConfirm: (config: TallyConfirmConfig) => void;
  saving: boolean;
}

function formatPlainNumber(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(val));
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  company,
  stockRows,
  vouchers,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onShowError,
  onRequestConfirm,
  saving,
}) => {
  const sym = company.currencySymbol || '₹';
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StockItem | null>(null);
  const [activeRowIdx, setActiveRowIdx] = useState(0);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [unit, setUnit] = useState('Nos');
  const [hsnCode, setHsnCode] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [openingQty, setOpeningQty] = useState('0');
  const [openingRate, setOpeningRate] = useState('0');
  const [reorderLevel, setReorderLevel] = useState('5');

  const openCreate = useCallback(() => {
    setEditing(null);
    setName('');
    setSku('');
    setUnit('Nos');
    setHsnCode('');
    setGstRate('18');
    setOpeningQty('0');
    setOpeningRate('0');
    setReorderLevel('5');
    setModalOpen(true);
  }, []);

  const openEdit = useCallback((item: StockItem) => {
    setEditing(item);
    setName(item.name);
    setSku(item.sku);
    setUnit(item.unit);
    setHsnCode(item.hsnCode);
    setGstRate(String(item.gstRate));
    setOpeningQty(String(item.openingQty));
    setOpeningRate(String(item.openingRate));
    setReorderLevel(String(item.reorderLevel));
    setModalOpen(true);
  }, []);

  const validateAndBuildPayload = useCallback(() => {
    const trimmed = name.trim();
    if (!trimmed) {
      onShowError('Stock Item Name cannot be blank.', 'Invalid Stock Item');
      return null;
    }
    const dupName = stockRows.find(
      (r) =>
        r.item.id !== editing?.id &&
        r.item.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (dupName) {
      onShowError(
        `Name already exists! Stock Item '${dupName.item.name}' is already created.`,
        'Duplicate Stock Item'
      );
      return null;
    }
    const trimmedSku = sku.trim();
    if (trimmedSku) {
      const dupSku = stockRows.find(
        (r) =>
          r.item.id !== editing?.id &&
          r.item.sku.trim().toLowerCase() === trimmedSku.toLowerCase()
      );
      if (dupSku) {
        onShowError(
          `SKU '${trimmedSku}' is already assigned to '${dupSku.item.name}'.`,
          'Duplicate SKU / Part No.'
        );
        return null;
      }
    }
    return {
      name: trimmed,
      sku: trimmedSku,
      unit: unit.trim() || 'Nos',
      hsnCode: hsnCode.trim(),
      gstRate: Number(gstRate) || 0,
      openingQty: Math.max(0, Number(openingQty) || 0),
      openingRate: Math.max(0, Number(openingRate) || 0),
      reorderLevel: Math.max(0, Number(reorderLevel) || 0),
    };
  }, [name, stockRows, editing, sku, unit, hsnCode, gstRate, openingQty, openingRate, reorderLevel, onShowError]);

  const executeSave = useCallback(
    async (payload: Omit<StockItem, 'id' | 'ownerId' | 'companyId'>) => {
      if (editing) {
        await onUpdateItem(editing.id, payload);
      } else {
        await onCreateItem(payload);
      }
      setModalOpen(false);
    },
    [editing, onUpdateItem, onCreateItem]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = validateAndBuildPayload();
    if (!payload) return;
    onRequestConfirm({
      title: editing ? 'Stock Item Alteration — Accept?' : 'Stock Item Creation — Accept?',
      message: `${editing ? 'Save changes to' : 'Create'} stock item '${payload.name}' (${payload.unit}, ${payload.gstRate}% GST)?`,
      confirmLabel: 'Yes (Y)',
      cancelLabel: 'No (N)',
      variant: 'accept',
      onConfirm: () => executeSave(payload),
    });
  };

  const handleAttemptDelete = useCallback(
    (item: StockItem) => {
      const usedIn = vouchers.filter((v) =>
        v.inventoryLines.some((l) => l.itemId === item.id)
      );
      if (usedIn.length > 0) {
        onRequestConfirm({
          title: 'Delete Stock Item & Linked Vouchers?',
          message: `Stock Item '${item.name}' appears in ${usedIn.length} invoice/voucher(s). Delete this stock item along with those ${usedIn.length} voucher(s)?`,
          warning:
            'Linked invoices/vouchers using this stock item will also be permanently deleted.',
          confirmLabel: `Delete Item & ${usedIn.length} Vouchers (Y)`,
          cancelLabel: 'Cancel (N)',
          variant: 'delete',
          onConfirm: async () => {
            await onDeleteItem(item.id, true);
            setModalOpen(false);
          },
        });
        return;
      }
      onRequestConfirm({
        title: 'Delete Stock Item?',
        message: `Delete stock item '${item.name}'?`,
        confirmLabel: 'Delete (Y)',
        cancelLabel: 'Cancel (N)',
        variant: 'delete',
        onConfirm: async () => {
          await onDeleteItem(item.id, false);
          setModalOpen(false);
        },
      });
    },
    [vouchers, onRequestConfirm, onDeleteItem]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return stockRows;
    return stockRows.filter(
      (r) =>
        r.item.name.toLowerCase().includes(q) ||
        r.item.sku.toLowerCase().includes(q) ||
        r.item.hsnCode.toLowerCase().includes(q)
    );
  }, [stockRows, search]);

  const totalClosingValue = useMemo(
    () => filtered.reduce((acc, r) => acc + r.closingValue, 0),
    [filtered]
  );

  useEffect(() => {
    setActiveRowIdx(0);
  }, [filtered.length]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (modalOpen) {
        if (e.ctrlKey && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          e.stopPropagation();
          const payload = validateAndBuildPayload();
          if (payload) void executeSave(payload);
        } else if (e.altKey && e.key.toLowerCase() === 'd' && editing) {
          e.preventDefault();
          e.stopPropagation();
          handleAttemptDelete(editing);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setModalOpen(false);
        }
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        e.stopPropagation();
        openCreate();
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (filtered.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveRowIdx((p) => (p + 1) % filtered.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveRowIdx((p) => (p - 1 + filtered.length) % filtered.length);
      } else if (e.key === 'Enter') {
        const activeEl = document.activeElement;
        if (activeEl && activeEl.tagName === 'BUTTON') return;
        const chosen = filtered[activeRowIdx];
        if (chosen) {
          e.preventDefault();
          openEdit(chosen.item);
        }
      } else if (e.altKey && e.key.toLowerCase() === 'd') {
        const chosen = filtered[activeRowIdx];
        if (chosen) {
          e.preventDefault();
          handleAttemptDelete(chosen.item);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    modalOpen,
    validateAndBuildPayload,
    executeSave,
    editing,
    handleAttemptDelete,
    openCreate,
    filtered,
    activeRowIdx,
    openEdit,
  ]);

  return (
    <div className="flex flex-1 flex-col p-3 sm:p-4">
      {/* Main Stock Summary Card matching TallyPrime screenshot */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-xs border border-[#9FB5CC] bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
        {/* Cobalt Header with Inline Filter & Cream + New Item Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
          <div>
            <h2 className="font-display text-sm font-bold leading-tight">Stock Summary</h2>
            <p className="mt-0.5 text-xs text-sky-100/90">{company.name}</p>
          </div>

          <div className="no-print flex items-center gap-2.5">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter item or HSN..."
              aria-label="Filter stock item or HSN"
              className="w-44 sm:w-56 rounded-xs bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1 rounded-xs bg-[#F4E3A1] px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-[#EED987] whitespace-nowrap shrink-0"
            >
              <span>+ New Item</span>
            </button>
          </div>
        </div>

        {/* Stock Summary Table */}
        {filtered.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {stockRows.length === 0
                ? 'No stock items created yet. Add products or materials to track inventory and GST billing.'
                : 'No matching stock items found.'}
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xs bg-[#1E538C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16416E]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Stock Item (Alt+C)</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#C9D8E8] bg-[#EEF4FA] text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/70 dark:text-sky-400">
                  <th className="px-5 py-2.5">Item Name / HSN</th>
                  <th className="px-4 py-2.5 text-right">Opening Qty</th>
                  <th className="px-4 py-2.5 text-right">Inwards</th>
                  <th className="px-4 py-2.5 text-right">Outwards</th>
                  <th className="px-4 py-2.5 text-right">Closing Qty</th>
                  <th className="px-4 py-2.5 text-right">Avg Rate</th>
                  <th className="px-5 py-2.5 text-right">Closing Value</th>
                  <th className="no-print px-4 py-2.5 text-right w-20">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                {filtered.map((r, idx) => (
                  <tr
                    key={r.item.id}
                    onMouseEnter={() => setActiveRowIdx(idx)}
                    onClick={() => openEdit(r.item)}
                    className={`cursor-pointer transition-colors ${
                      activeRowIdx === idx
                        ? 'bg-[#FCE588]/45 dark:bg-amber-400/20'
                        : 'hover:bg-sky-50/50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="px-5 py-3">
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                        {r.item.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {r.item.sku ? `${r.item.sku} · ` : ''}HSN {r.item.hsnCode || '—'} · GST {r.item.gstRate}%
                        {r.isLowStock && (
                          <span className="ml-2 font-medium text-amber-700 dark:text-amber-400">
                            · Low Stock
                          </span>
                        )}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {r.openingQty} {r.item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                      {r.inwardQty !== 0 ? `+${r.inwardQty}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-orange-700 dark:text-orange-400 whitespace-nowrap tabular-nums">
                      {r.outwardQty !== 0 ? `-${r.outwardQty}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                      {r.closingQty} {r.item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatPlainNumber(r.avgRate)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                      {formatAmount(r.closingValue, sym)}
                    </td>
                    <td
                      className="no-print px-4 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(r.item)}
                          className="rounded-xs p-1.5 text-slate-500 hover:bg-white hover:text-[#1E538C] dark:hover:bg-slate-800"
                          title="Alter Stock Item"
                          aria-label={`Alter ${r.item.name}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAttemptDelete(r.item)}
                          className="rounded-xs p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                          title="Delete Stock Item (Alt+D)"
                          aria-label={`Delete ${r.item.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-900 bg-white dark:border-slate-300 dark:bg-slate-900">
                  <td
                    colSpan={6}
                    className="px-4 py-3 text-right text-xs font-bold text-slate-900 dark:text-white"
                  >
                    Grand Total Stock Valuation
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs sm:text-sm font-bold text-[#1E538C] dark:text-sky-400 whitespace-nowrap tabular-nums">
                    {formatAmount(totalClosingValue, sym)}
                  </td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            </table>

            <div className="flex-1 min-h-[120px] bg-white dark:bg-slate-900" />
          </div>
        )}
      </div>

      {/* Stock Item Creation / Alteration Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-xs border-2 border-[#1E538C] bg-[#FCFBF4] shadow-2xl dark:border-sky-600 dark:bg-slate-900">
            <div className="flex items-center justify-between bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
              <div>
                <h3 className="font-display text-sm font-bold">
                  {editing ? 'Stock Item Alteration' : 'Stock Item Creation'}
                </h3>
                <p className="font-mono text-[10px] text-sky-100/90">
                  {company.name} · Enter: Next · Ctrl+A: Accept · Esc: Quit
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xs p-1 text-sky-100 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                const target = e.target as HTMLElement;
                if (target.tagName !== 'INPUT' && target.tagName !== 'SELECT') return;
                const form = e.currentTarget;
                const focusables = Array.from(
                  form.querySelectorAll<HTMLElement>(
                    'input:not([disabled]):not([type="hidden"]), select:not([disabled]), button[type="submit"]:not([disabled])'
                  )
                );
                const idx = focusables.indexOf(target);
                if (idx >= 0 && idx < focusables.length - 1) {
                  const next = focusables[idx + 1];
                  if (next.tagName !== 'BUTTON') {
                    e.preventDefault();
                    next.focus();
                    if (next instanceof HTMLInputElement && next.type !== 'number') {
                      next.select();
                    }
                  }
                }
              }}
              className="space-y-3.5 p-5"
            >
              <div>
                <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                  Item Name *
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    SKU / Part No.
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    Units *
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  >
                    <option value="Nos">Nos</option>
                    <option value="Pcs">Pcs</option>
                    <option value="Kg">Kg</option>
                    <option value="Box">Box</option>
                    <option value="Ltr">Ltr</option>
                    <option value="Mtr">Mtr</option>
                    <option value="Set">Set</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    HSN / SAC Code
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={hsnCode}
                    onChange={(e) => setHsnCode(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    GST Rate (%)
                  </label>
                  <select
                    value={gstRate}
                    onChange={(e) => setGstRate(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  >
                    <option value="0">0%</option>
                    <option value="5">5%</option>
                    <option value="12">12%</option>
                    <option value="18">18%</option>
                    <option value="28">28%</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    Opening Qty
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={openingQty}
                    onChange={(e) => setOpeningQty(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    Rate ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={openingRate}
                    onChange={(e) => setOpeningRate(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    Reorder Level
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={reorderLevel}
                    onChange={(e) => setReorderLevel(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#C9D8E8] pt-3.5 dark:border-slate-800">
                <div>
                  {editing && (
                    <button
                      type="button"
                      onClick={() => handleAttemptDelete(editing)}
                      className="rounded-xs border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-slate-800 dark:text-red-400"
                    >
                      Alt+D: Delete
                    </button>
                  )}
                </div>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-xs border border-[#9FB5CC] bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    Quit (Esc)
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xs bg-[#1E538C] px-5 py-1.5 text-xs font-semibold text-white hover:bg-[#16416E] disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Accept (Ctrl+A)'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
