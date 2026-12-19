import React, { useEffect, useMemo, useState } from 'react';
import { Download, Plus, Printer, Trash2 } from 'lucide-react';
import { Company, Voucher, VoucherType } from '../types/tally';
import { exportToCsv, formatAmount, round2 } from '../utils/accounting';
import { TallyConfirmConfig } from './TallyDialogs';

interface DayBookViewProps {
  company: Company;
  vouchers: Voucher[];
  onEditVoucher: (voucher: Voucher) => void;
  onNewVoucher: (type: VoucherType) => void;
  onDeleteVoucher: (voucherId: string) => Promise<void>;
  onDeleteVouchersBatch: (voucherIds: string[]) => Promise<void>;
  onRequestConfirm: (config: TallyConfirmConfig) => void;
}

export const DayBookView: React.FC<DayBookViewProps> = ({
  company,
  vouchers,
  onEditVoucher,
  onNewVoucher,
  onDeleteVoucher,
  onDeleteVouchersBatch,
  onRequestConfirm,
}) => {
  const sym = company.currencySymbol || '₹';
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | VoucherType>('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...vouchers]
      .filter((v) => {
        if (typeFilter !== 'All' && v.voucherType !== typeFilter) return false;
        if (dateFrom && v.date < dateFrom) return false;
        if (dateTo && v.date > dateTo) return false;
        if (!q) return true;
        return (
          v.voucherNumber.toLowerCase().includes(q) ||
          v.partyName.toLowerCase().includes(q) ||
          v.narration.toLowerCase().includes(q) ||
          v.entries.some((e) => e.ledgerName.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [vouchers, typeFilter, dateFrom, dateTo, search]);

  useEffect(() => {
    setActiveIdx(0);
  }, [filtered.length, typeFilter]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        e.stopPropagation();
        onNewVoucher(typeFilter === 'All' ? 'Sales' : typeFilter);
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
        setActiveIdx((p) => (p + 1) % filtered.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((p) => (p - 1 + filtered.length) % filtered.length);
      } else if (e.key === 'Enter') {
        const activeEl = document.activeElement;
        if (activeEl && activeEl.tagName === 'BUTTON') return;
        const chosen = filtered[activeIdx];
        if (chosen) {
          e.preventDefault();
          onEditVoucher(chosen);
        }
      } else if (e.altKey && e.key.toLowerCase() === 'd') {
        const chosen = filtered[activeIdx];
        if (chosen) {
          e.preventDefault();
          onRequestConfirm({
            title: 'Delete Voucher?',
            message: `Delete ${chosen.voucherType} voucher ${chosen.voucherNumber} (${formatAmount(chosen.totalAmount, sym)})?`,
            confirmLabel: 'Delete (Y)',
            cancelLabel: 'Cancel (N)',
            variant: 'delete',
            onConfirm: () => onDeleteVoucher(chosen.id),
          });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filtered,
    activeIdx,
    onEditVoucher,
    onNewVoucher,
    typeFilter,
    onRequestConfirm,
    onDeleteVoucher,
    sym,
  ]);

  const totals = useMemo(
    () =>
      filtered.reduce(
        (acc, v) => ({
          tax: round2(acc.tax + v.taxAmount),
          amount: round2(acc.amount + v.totalAmount),
        }),
        { tax: 0, amount: 0 }
      ),
    [filtered]
  );

  const handleExport = () => {
    exportToCsv(
      `${company.name.replace(/\s+/g, '_')}_DayBook.csv`,
      ['Date', 'Voucher No', 'Type', 'Particulars', 'Narration', 'Tax Amount', 'Total Amount'],
      filtered.map((v) => [
        v.date,
        v.voucherNumber,
        v.voucherType,
        v.partyName || v.entries[0]?.ledgerName || '',
        v.narration,
        v.taxAmount,
        v.totalAmount,
      ])
    );
  };

  return (
    <div className="flex flex-1 flex-col p-3 sm:p-4">
      <div className="flex flex-1 flex-col overflow-hidden rounded-xs border border-[#9FB5CC] bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
        {/* Cobalt Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
          <div>
            <h2 className="font-display text-sm font-bold leading-tight">Day Book</h2>
            <p className="mt-0.5 text-xs text-sky-100/90">
              {company.name} · {filtered.length} Vouchers · ↑↓ + Enter to Alter · Alt+D to Delete
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search voucher, party..."
              aria-label="Search vouchers"
              className="w-40 sm:w-48 rounded-xs bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
            <input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-xs bg-white px-2 py-1.5 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
            <input
              type="date"
              aria-label="To date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-xs bg-white px-2 py-1.5 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1 rounded-xs bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-sky-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-xs bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    title: 'Delete Filtered Vouchers?',
                    message: `Permanently delete ${filtered.length} ${typeFilter === 'All' ? '' : `${typeFilter} `}voucher(s) currently shown in Day Book?`,
                    confirmLabel: `Delete All ${filtered.length} (Y)`,
                    cancelLabel: 'Cancel (N)',
                    variant: 'delete',
                    onConfirm: () => onDeleteVouchersBatch(filtered.map((v) => v.id)),
                  })
                }
                className="inline-flex items-center gap-1 rounded-xs bg-red-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete ({filtered.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNewVoucher(typeFilter === 'All' ? 'Sales' : typeFilter)}
              className="inline-flex items-center gap-1 rounded-xs bg-[#F4E3A1] px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-[#EED987] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Voucher (Alt+C)</span>
            </button>
          </div>
        </div>

        {/* Voucher Type Strip (TallyPrime sharp strip) */}
        <div className="no-print flex flex-wrap items-center gap-1 border-b border-[#C9D8E8] bg-[#EEF4FA] px-4 py-2 dark:border-slate-700 dark:bg-slate-800/70">
          {(
            [
              'All',
              'Sales',
              'Purchase',
              'Receipt',
              'Payment',
              'Contra',
              'Journal',
              'Credit Note',
              'Debit Note',
            ] as const
          ).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`rounded-xs px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                typeFilter === t
                  ? 'bg-[#1E538C] text-white'
                  : 'text-[#1E538C] hover:bg-white dark:text-sky-300 dark:hover:bg-slate-700'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Register Table */}
        {filtered.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              No vouchers match the selected filters.
            </p>
            <button
              type="button"
              onClick={() => onNewVoucher(typeFilter === 'All' ? 'Sales' : typeFilter)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xs bg-[#1E538C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16416E]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Record Voucher (Alt+C)</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#C9D8E8] bg-[#F7FAFC] text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/40 dark:text-sky-400">
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Particulars</th>
                  <th className="px-4 py-2.5">Vch Type</th>
                  <th className="px-4 py-2.5">Vch No.</th>
                  <th className="px-4 py-2.5 text-right">Tax</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="no-print px-5 py-2.5 w-12 text-right">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                {filtered.map((v, idx) => (
                  <tr
                    key={v.id}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => onEditVoucher(v)}
                    className={`cursor-pointer transition-colors ${
                      activeIdx === idx
                        ? 'bg-[#FCE588]/65 dark:bg-amber-400/20'
                        : 'hover:bg-sky-50/50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="px-5 py-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {v.date}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                        {v.partyName || v.entries[0]?.ledgerName}
                      </p>
                      {v.narration && (
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-md">
                          {v.narration}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {v.voucherType}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {v.voucherNumber}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {v.taxAmount > 0 ? formatAmount(v.taxAmount, sym) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                      {formatAmount(v.totalAmount, sym)}
                    </td>
                    <td
                      className="no-print px-5 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onRequestConfirm({
                            title: 'Delete Voucher?',
                            message: `Delete ${v.voucherType} voucher ${v.voucherNumber} (${formatAmount(v.totalAmount, sym)})?`,
                            confirmLabel: 'Delete (Y)',
                            cancelLabel: 'Cancel (N)',
                            variant: 'delete',
                            onConfirm: () => onDeleteVoucher(v.id),
                          })
                        }
                        className="rounded-xs p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        aria-label={`Delete voucher ${v.voucherNumber}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-900 bg-white font-bold dark:border-slate-300 dark:bg-slate-900">
                  <td colSpan={4} className="px-5 py-3 text-right text-xs text-slate-900 dark:text-white">
                    Grand Total ({filtered.length} Vouchers)
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                    {formatAmount(totals.tax, sym)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs sm:text-sm text-[#1E538C] dark:text-sky-400 tabular-nums">
                    {formatAmount(totals.amount, sym)}
                  </td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            </table>

            <div className="flex-1 min-h-[100px] bg-white dark:bg-slate-900" />
          </div>
        )}
      </div>
    </div>
  );
};
