import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import {
  AppScreen,
  Ledger,
  ReportTab,
  StockItem,
  VoucherType,
} from '../types/tally';

interface GoToModalProps {
  isOpen: boolean;
  onClose: () => void;
  ledgers: Ledger[];
  stockItems: StockItem[];
  onNavigate: (
    screen: AppScreen,
    opts?: { reportTab?: ReportTab; voucherType?: VoucherType; ledgerId?: string }
  ) => void;
}

interface GoToEntry {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  action: () => void;
}

export const GoToModal: React.FC<GoToModalProps> = ({
  isOpen,
  onClose,
  ledgers,
  stockItems,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const items = useMemo<GoToEntry[]>(() => {
    const base: GoToEntry[] = [
      { id: 'gw', label: 'Gateway of Tally', category: 'Screen', shortcut: 'Esc', action: () => onNavigate('gateway') },
      { id: 'db', label: 'Day Book (All Vouchers)', category: 'Register', shortcut: 'K', action: () => onNavigate('daybook') },
      { id: 'bs', label: 'Balance Sheet', category: 'Financial Report', shortcut: 'B', action: () => onNavigate('reports', { reportTab: 'balance-sheet' }) },
      { id: 'pl', label: 'Profit & Loss A/c', category: 'Financial Report', shortcut: 'P', action: () => onNavigate('reports', { reportTab: 'profit-loss' }) },
      { id: 'tb', label: 'Trial Balance', category: 'Financial Report', shortcut: 'T', action: () => onNavigate('reports', { reportTab: 'trial-balance' }) },
      { id: 'gst', label: 'GST Summary (GSTR-1 / 3B)', category: 'Tax Report', shortcut: 'O', action: () => onNavigate('reports', { reportTab: 'gst-summary' }) },
      { id: 'out', label: 'Receivables & Payables (Outstanding)', category: 'Report', shortcut: 'R', action: () => onNavigate('reports', { reportTab: 'outstanding' }) },
      { id: 'stk', label: 'Stock Summary & Inventory', category: 'Inventory', shortcut: 'S', action: () => onNavigate('inventory') },
      { id: 'led', label: 'Chart of Accounts & Ledgers', category: 'Masters', shortcut: 'H', action: () => onNavigate('ledgers') },
      { id: 'v_sales', label: 'Create Sales Invoice', category: 'Voucher', shortcut: 'F8', action: () => onNavigate('vouchers', { voucherType: 'Sales' }) },
      { id: 'v_pur', label: 'Create Purchase Voucher', category: 'Voucher', shortcut: 'F9', action: () => onNavigate('vouchers', { voucherType: 'Purchase' }) },
      { id: 'v_rcp', label: 'Create Receipt Voucher', category: 'Voucher', shortcut: 'F6', action: () => onNavigate('vouchers', { voucherType: 'Receipt' }) },
      { id: 'v_pmt', label: 'Create Payment Voucher', category: 'Voucher', shortcut: 'F5', action: () => onNavigate('vouchers', { voucherType: 'Payment' }) },
      { id: 'v_cnt', label: 'Create Contra Voucher', category: 'Voucher', shortcut: 'F4', action: () => onNavigate('vouchers', { voucherType: 'Contra' }) },
      { id: 'v_jrn', label: 'Create Journal Voucher', category: 'Voucher', shortcut: 'F7', action: () => onNavigate('vouchers', { voucherType: 'Journal' }) },
      { id: 'v_cn', label: 'Create Credit Note (Sales Return)', category: 'Voucher', shortcut: 'Alt+F6', action: () => onNavigate('vouchers', { voucherType: 'Credit Note' }) },
      { id: 'v_dn', label: 'Create Debit Note (Purchase Return)', category: 'Voucher', shortcut: 'Alt+F5', action: () => onNavigate('vouchers', { voucherType: 'Debit Note' }) },
    ];

    for (const l of ledgers) {
      base.push({
        id: `l_${l.id}`,
        label: `Ledger: ${l.name}`,
        category: l.group,
        action: () => onNavigate('ledgers', { ledgerId: l.id }),
      });
    }

    for (const s of stockItems) {
      base.push({
        id: `s_${s.id}`,
        label: `Stock Item: ${s.name}`,
        category: `HSN ${s.hsnCode || '-'} · ${s.gstRate}% GST`,
        action: () => onNavigate('inventory'),
      });
    }

    return base;
  }, [ledgers, stockItems, onNavigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 18);
    return items
      .filter(
        (i) =>
          i.label.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [items, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-16 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Go To Quick Navigation"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xs border-2 border-[#1E538C] bg-white shadow-2xl dark:border-sky-600 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#1E538C] px-4 py-2 text-white dark:bg-[#133A63]">
          <span className="font-display text-xs font-bold">Go To (Alt+G)</span>
          <span className="font-mono text-[10px] text-sky-100/90">↑↓ + Enter · Esc: Close</span>
        </div>
        <div className="flex items-center gap-3 border-b border-[#C9D8E8] bg-[#FCFBF4] px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
          <Search className="h-4 w-4 text-[#1E538C] dark:text-sky-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && filtered.length > 0) {
                e.preventDefault();
                setActiveIdx((p) => (p + 1) % filtered.length);
              } else if (e.key === 'ArrowUp' && filtered.length > 0) {
                e.preventDefault();
                setActiveIdx((p) => (p - 1 + filtered.length) % filtered.length);
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                filtered[activeIdx].action();
                onClose();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Go To report, voucher type, ledger, or stock item..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
          />
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-xs text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-700"
            aria-label="Close Go To menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[#E6EEF6] dark:divide-slate-800">
          {filtered.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">
              No matching reports or ledgers found.
            </p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  item.action();
                  onClose();
                }}
                className={`flex w-full items-center justify-between px-4 py-2.5 text-left transition-colors ${
                  idx === activeIdx
                    ? 'bg-[#FCE588] dark:bg-amber-400/20'
                    : 'hover:bg-sky-50/50 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                    {item.label}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {item.category}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.shortcut && (
                    <span className="font-mono text-xs font-bold text-[#1E538C] dark:text-sky-400">
                      {item.shortcut}
                    </span>
                  )}
                  <ArrowRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
