import React, { useEffect, useMemo, useState } from 'react';
import {
  AppScreen,
  Company,
  LedgerBalanceSummary,
  ReportTab,
  StockSummaryRow,
  Voucher,
  VoucherType,
} from '../types/tally';
import {
  BalanceSheetSummary,
  formatAmount,
  ProfitAndLossSummary,
} from '../utils/accounting';

interface GatewayViewProps {
  company: Company;
  currentDate: string;
  balances: LedgerBalanceSummary[];
  stockRows: StockSummaryRow[];
  vouchers: Voucher[];
  pnl: ProfitAndLossSummary;
  bs: BalanceSheetSummary;
  onNavigate: (
    screen: AppScreen,
    opts?: { reportTab?: ReportTab; voucherType?: VoucherType; voucherId?: string }
  ) => void;
  onOpenDateModal: () => void;
  onOpenCreateMaster: () => void;
  onOpenAlterMaster: () => void;
}

function formatTallyDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const mon = months[Math.max(0, Number(m) - 1)] || m;
  return `${d}-${mon}-${y}`;
}

function getFiscalPeriodLabel(fyStart: string): string {
  if (!fyStart || !/^\d{4}-\d{2}-\d{2}$/.test(fyStart)) {
    return '01-Apr-2026 to 31-Mar-2027';
  }
  const startYear = Number(fyStart.slice(0, 4));
  const endYear = startYear + 1;
  return `${formatTallyDate(fyStart)} to 31-Mar-${endYear}`;
}

export const GatewayView: React.FC<GatewayViewProps> = ({
  company,
  currentDate,
  balances,
  stockRows,
  vouchers,
  pnl,
  bs,
  onNavigate,
  onOpenDateModal,
  onOpenCreateMaster,
  onOpenAlterMaster,
}) => {
  const sym = company.currencySymbol || '₹';
  const cashAndBankSide = bs.cashAndBank >= 0 ? 'Dr' : 'Cr';

  const lastEntryDate = useMemo(() => {
    if (vouchers.length === 0) return 'No Vouchers Entered';
    const sorted = [...vouchers].sort((a, b) => b.date.localeCompare(a.date));
    return formatTallyDate(sorted[0].date);
  }, [vouchers]);

  const menuSections = useMemo(
    () => [
      {
        title: 'MASTERS',
        items: [
          { id: 'create', label: 'Create', keyHint: 'C', action: onOpenCreateMaster },
          { id: 'alter', label: 'Alter', keyHint: 'A', action: onOpenAlterMaster },
          {
            id: 'coa',
            label: 'Chart of Accounts',
            keyHint: 'H',
            action: () => onNavigate('ledgers'),
          },
        ],
      },
      {
        title: 'TRANSACTIONS',
        items: [
          {
            id: 'vouchers',
            label: 'Vouchers',
            keyHint: 'V',
            action: () => onNavigate('vouchers', { voucherType: 'Sales' }),
          },
          {
            id: 'daybook',
            label: 'Day Book',
            keyHint: 'K',
            action: () => onNavigate('daybook'),
          },
        ],
      },
      {
        title: 'UTILITIES',
        items: [
          {
            id: 'ledger-vch',
            label: 'Ledger Vouchers',
            keyHint: 'L',
            action: () => onNavigate('ledgers'),
          },
          {
            id: 'outstanding',
            label: 'Outstandings (Receivable / Payable)',
            keyHint: 'R',
            action: () => onNavigate('reports', { reportTab: 'outstanding' }),
          },
        ],
      },
      {
        title: 'REPORTS',
        items: [
          {
            id: 'balance-sheet',
            label: 'Balance Sheet',
            keyHint: 'B',
            action: () => onNavigate('reports', { reportTab: 'balance-sheet' }),
          },
          {
            id: 'profit-loss',
            label: 'Profit & Loss A/c',
            keyHint: 'P',
            action: () => onNavigate('reports', { reportTab: 'profit-loss' }),
          },
          {
            id: 'stock-summary',
            label: 'Stock Summary',
            keyHint: 'S',
            action: () => onNavigate('inventory'),
          },
          {
            id: 'trial-balance',
            label: 'Trial Balance',
            keyHint: 'T',
            action: () => onNavigate('reports', { reportTab: 'trial-balance' }),
          },
          {
            id: 'gst-reports',
            label: 'GST Reports (GSTR-1 / 3B)',
            keyHint: 'O',
            action: () => onNavigate('reports', { reportTab: 'gst-summary' }),
          },
        ],
      },
    ],
    [onNavigate, onOpenCreateMaster, onOpenAlterMaster]
  );

  const flatItems = useMemo(
    () => menuSections.flatMap((s) => s.items),
    [menuSections]
  );

  const [selectedIndex, setSelectedIndex] = useState<number>(3);

  useEffect(() => {
    const handleArrowNav = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % flatItems.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      } else if (e.key === 'Enter') {
        const activeEl = document.activeElement;
        if (activeEl && activeEl.tagName === 'BUTTON') return;
        e.preventDefault();
        flatItems[selectedIndex]?.action();
      } else {
        const ch = e.key.toLowerCase();
        const match = flatItems.find((it) => it.keyHint.toLowerCase() === ch);
        if (match && !e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          match.action();
        }
      }
    };
    window.addEventListener('keydown', handleArrowNav);
    return () => window.removeEventListener('keydown', handleArrowNav);
  }, [flatItems, selectedIndex]);

  let runningFlatIdx = -1;

  return (
    <div className="grid min-h-[calc(100vh-3rem)] grid-cols-1 sm:grid-cols-12">
      {/* Left Pure White Tally Company & Snapshot Pane */}
      <div className="flex flex-col justify-between bg-white px-4 py-4 sm:col-span-7 sm:px-4 md:px-5 md:py-5 lg:px-6 lg:py-6 dark:bg-[#0E1624]">
        <div className="space-y-4 lg:space-y-5">
          {/* Period & Current Date */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE6F0] pb-3 lg:pb-4 dark:border-slate-800">
            <div>
              <p className="text-[10px] lg:text-[11px] font-semibold uppercase tracking-wider text-[#1F568D] dark:text-sky-400">
                CURRENT PERIOD
              </p>
              <p className="mt-1 font-mono text-xs lg:text-sm font-bold text-slate-900 dark:text-white">
                {getFiscalPeriodLabel(company.financialYearStart)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] lg:text-[11px] font-semibold uppercase tracking-wider text-[#1F568D] dark:text-sky-400">
                CURRENT DATE
              </p>
              <button
                type="button"
                onClick={onOpenDateModal}
                className="mt-1 border-b border-dotted border-slate-600 font-mono text-xs lg:text-sm font-bold text-slate-900 hover:text-[#1F568D] dark:border-slate-400 dark:text-white"
                title="Click or press F2 to change Current Date"
              >
                {formatTallyDate(currentDate)}
              </button>
            </div>
          </div>

          {/* Company Name & Date of Last Entry */}
          <div className="flex flex-wrap items-start justify-between gap-3 pt-0.5">
            <div>
              <p className="text-[10px] lg:text-[11px] font-semibold uppercase tracking-wider text-[#1F568D] dark:text-sky-400">
                NAME OF COMPANY
              </p>
              <h1 className="mt-1 font-display text-base lg:text-lg font-bold text-slate-900 dark:text-white">
                {company.name}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {company.state || 'West Bengal'}
                {company.gstin ? ` · GSTIN ${company.gstin}` : ''}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] lg:text-[11px] font-semibold uppercase tracking-wider text-[#1F568D] dark:text-sky-400">
                DATE OF LAST ENTRY
              </p>
              <p className="mt-1.5 font-mono text-xs lg:text-sm font-medium text-slate-800 dark:text-slate-200">
                {lastEntryDate}
              </p>
            </div>
          </div>

          {/* Financial Snapshot Table */}
          <div className="mt-1 overflow-hidden border border-[#C7D6E6] bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C7D6E6] bg-[#F2F6FA] px-3 py-2 lg:px-4 lg:py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
              <span className="text-xs font-semibold text-[#1F568D] dark:text-sky-400">
                Financial Snapshot ({sym})
              </span>
              <span className="font-mono text-[11px] lg:text-xs text-slate-500 dark:text-slate-400">
                {balances.length} Ledgers · {stockRows.length} Stock Items · {vouchers.length} Vouchers
              </span>
            </div>

            <div className="grid grid-cols-2 divide-x divide-y divide-[#E4ECF4] md:grid-cols-3 dark:divide-slate-800">
              <div className="p-3 lg:p-4">
                <p className="text-[11px] lg:text-xs text-slate-500 dark:text-slate-400">Total Sales</p>
                <p className="mt-1 font-mono text-sm lg:text-base font-bold text-slate-900 dark:text-white">
                  {formatAmount(pnl.sales, sym)}
                </p>
              </div>
              <div className="p-3 lg:p-4">
                <p className="text-[11px] lg:text-xs text-slate-500 dark:text-slate-400">Total Purchases</p>
                <p className="mt-1 font-mono text-sm lg:text-base font-bold text-slate-900 dark:text-white">
                  {formatAmount(pnl.purchases, sym)}
                </p>
              </div>
              <div className="p-3 lg:p-4">
                <p className="text-[11px] lg:text-xs text-slate-500 dark:text-slate-400">Cash &amp; Bank Balance</p>
                <p className="mt-1 font-mono text-sm lg:text-base font-bold text-slate-900 dark:text-white">
                  {formatAmount(bs.cashAndBank, sym)}{' '}
                  <span className="text-[11px] font-normal text-slate-500">{cashAndBankSide}</span>
                </p>
              </div>
              <div className="p-3 lg:p-4">
                <p className="text-[11px] lg:text-xs text-slate-500 dark:text-slate-400">Sundry Receivables</p>
                <p className="mt-1 font-mono text-sm lg:text-base font-bold text-slate-900 dark:text-white">
                  {formatAmount(bs.sundryDebtors, sym)}
                </p>
              </div>
              <div className="p-3 lg:p-4">
                <p className="text-[11px] lg:text-xs text-slate-500 dark:text-slate-400">Closing Stock Value</p>
                <p className="mt-1 font-mono text-sm lg:text-base font-bold text-slate-900 dark:text-white">
                  {formatAmount(bs.closingStock, sym)}
                </p>
              </div>
              <div className="p-3 lg:p-4">
                <p className="text-[11px] lg:text-xs text-slate-500 dark:text-slate-400">
                  {pnl.netProfit >= 0 ? 'Net Profit' : 'Net Loss'}
                </p>
                <p
                  className={`mt-1 font-mono text-sm lg:text-base font-bold ${
                    pnl.netProfit >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatAmount(pnl.netProfit, sym)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Quick Action Strip */}
        <div className="mt-6 flex flex-wrap items-center gap-2 pt-3">
          <button
            type="button"
            onClick={() => onNavigate('vouchers', { voucherType: 'Sales' })}
            className="min-h-[38px] lg:min-h-[40px] rounded-[2px] bg-[#1F568D] px-3 py-1.5 lg:px-4 lg:py-2 text-[11px] lg:text-xs font-semibold text-white hover:bg-[#17436E] whitespace-nowrap shrink-0"
          >
            + New GST Sales Bill (F8)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('vouchers', { voucherType: 'Purchase' })}
            className="min-h-[38px] lg:min-h-[40px] rounded-[2px] border border-[#C7D6E6] bg-white px-3 py-1.5 lg:px-4 lg:py-2 text-[11px] lg:text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            + Purchase Bill (F9)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('vouchers', { voucherType: 'Receipt' })}
            className="min-h-[38px] lg:min-h-[40px] rounded-[2px] border border-[#C7D6E6] bg-white px-3 py-1.5 lg:px-4 lg:py-2 text-[11px] lg:text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            + Receipt (F6)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('vouchers', { voucherType: 'Payment' })}
            className="min-h-[38px] lg:min-h-[40px] rounded-[2px] border border-[#C7D6E6] bg-white px-3 py-1.5 lg:px-4 lg:py-2 text-[11px] lg:text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            + Payment (F5)
          </button>
        </div>
      </div>

      {/* Center-Right Gateway of Tally Menu Column (flush under top bar, exact screenshot style) */}
      <div className="flex items-start justify-center border-t border-[#CBD8E6] bg-[#EAF2F8] px-4 pb-6 pt-0 sm:col-span-5 sm:border-t-0 sm:border-l sm:px-3 md:px-4 lg:px-8 dark:border-slate-800 dark:bg-[#111C2D]">
        <div className="w-full max-w-[390px] border-x border-b border-[#B7CCE0] bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
          <div className="divide-y divide-[#E4ECF4] dark:divide-slate-800">
            {menuSections.map((section) => (
              <div key={section.title} className="py-1 lg:py-1.5">
                <p className="px-4 lg:px-5 py-1 lg:py-1.5 text-[10px] lg:text-[11px] font-semibold uppercase tracking-wider text-[#1F568D] dark:text-sky-400">
                  {section.title}
                </p>
                <div>
                  {section.items.map((item) => {
                    runningFlatIdx += 1;
                    const idx = runningFlatIdx;
                    const isSelected = selectedIndex === idx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={item.action}
                        className={`flex min-h-[34px] lg:min-h-[38px] w-full items-center justify-between px-4 lg:px-5 py-1 lg:py-1.5 text-left text-xs lg:text-sm transition-colors ${
                          isSelected
                            ? 'bg-[#FCE588] font-semibold text-slate-900 dark:bg-amber-400/25 dark:text-amber-200'
                            : 'text-slate-800 hover:bg-[#FCE588]/45 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate pr-2">{item.label}</span>
                        <span className="font-mono text-xs font-bold text-[#1F568D] dark:text-sky-400 shrink-0">
                          {item.keyHint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-[#DCE6F0] bg-[#F7FAFC] px-3 py-2 text-center text-[10px] lg:text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
            Use ↑ ↓ + Enter or press highlighted letter key
          </div>
        </div>
      </div>
    </div>
  );
};
