import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  Company,
  LedgerBalanceSummary,
  ReportTab,
  VoucherType,
} from '../types/tally';
import {
  BalanceSheetLine,
  BalanceSheetSummary,
  exportToCsv,
  formatAmount,
  GstSummary,
  ProfitAndLossSummary,
  round2,
} from '../utils/accounting';

interface ReportsViewProps {
  company: Company;
  activeTab: ReportTab;
  onChangeTab: (tab: ReportTab) => void;
  balances: LedgerBalanceSummary[];
  pnl: ProfitAndLossSummary;
  bs: BalanceSheetSummary;
  gst: GstSummary;
  onInspectLedger: (ledgerId: string) => void;
  onNewVoucher: (type: VoucherType) => void;
  onOpenStockSummary?: () => void;
}

function formatPlainNumber(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(val));
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  company,
  activeTab,
  onChangeTab,
  balances,
  pnl,
  bs,
  gst,
  onInspectLedger,
  onNewVoucher,
  onOpenStockSummary,
}) => {
  const sym = company.currencySymbol || '₹';
  const [tbIdx, setTbIdx] = useState(0);

  useEffect(() => {
    setTbIdx(0);
  }, [activeTab, balances.length]);

  useEffect(() => {
    if (activeTab !== 'trial-balance' || balances.length === 0) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setTbIdx((p) => (p + 1) % balances.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setTbIdx((p) => (p - 1 + balances.length) % balances.length);
      } else if (e.key === 'Enter') {
        const activeEl = document.activeElement;
        if (activeEl && activeEl.tagName === 'BUTTON') return;
        const chosen = balances[tbIdx];
        if (chosen) {
          e.preventDefault();
          onInspectLedger(chosen.ledger.id);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeTab, balances, tbIdx, onInspectLedger]);

  const tabs: Array<{ id: ReportTab; label: string }> = [
    { id: 'balance-sheet', label: 'Balance Sheet' },
    { id: 'profit-loss', label: 'Profit & Loss A/c' },
    { id: 'trial-balance', label: 'Trial Balance' },
    { id: 'gst-summary', label: 'GST Summary' },
    { id: 'outstanding', label: 'Receivables & Payables' },
  ];

  const trialTotals = useMemo(
    () =>
      balances.reduce(
        (acc, b) => ({
          openingDr: round2(
            acc.openingDr + (b.ledger.openingType === 'Dr' ? b.ledger.openingBalance : 0)
          ),
          openingCr: round2(
            acc.openingCr + (b.ledger.openingType === 'Cr' ? b.ledger.openingBalance : 0)
          ),
          periodDr: round2(acc.periodDr + b.periodDebit),
          periodCr: round2(acc.periodCr + b.periodCredit),
          debit: round2(acc.debit + (b.closingSide === 'Dr' ? b.closingAmount : 0)),
          credit: round2(acc.credit + (b.closingSide === 'Cr' ? b.closingAmount : 0)),
        }),
        { openingDr: 0, openingCr: 0, periodDr: 0, periodCr: 0, debit: 0, credit: 0 }
      ),
    [balances]
  );

  const debtors = useMemo(
    () => balances.filter((b) => b.ledger.group === 'Sundry Debtors' && b.closingAmount > 0),
    [balances]
  );
  const creditors = useMemo(
    () => balances.filter((b) => b.ledger.group === 'Sundry Creditors' && b.closingAmount > 0),
    [balances]
  );
  const totalReceivable = useMemo(
    () => round2(debtors.reduce((acc, d) => acc + d.closingAmount, 0)),
    [debtors]
  );
  const totalPayable = useMemo(
    () => round2(creditors.reduce((acc, c) => acc + c.closingAmount, 0)),
    [creditors]
  );

  const pnlTotal = useMemo(() => {
    const grossCarry = pnl.grossProfit >= 0 ? pnl.grossProfit : 0;
    const grossLossBf = pnl.grossProfit < 0 ? Math.abs(pnl.grossProfit) : 0;
    const netProf = pnl.netProfit >= 0 ? pnl.netProfit : 0;
    return round2(
      pnl.openingStock +
        pnl.purchases +
        pnl.directExpenses +
        grossCarry +
        grossLossBf +
        pnl.indirectExpenses +
        netProf
    );
  }, [pnl]);

  const handleExportTrialBalance = () => {
    exportToCsv(
      `${company.name.replace(/\s+/g, '_')}_TrialBalance.csv`,
      ['Ledger', 'Group', 'Opening', 'Period Debit', 'Period Credit', 'Closing Debit', 'Closing Credit'],
      balances.map((b) => [
        b.ledger.name,
        b.ledger.group,
        `${b.ledger.openingBalance} ${b.ledger.openingType}`,
        b.periodDebit,
        b.periodCredit,
        b.closingSide === 'Dr' ? b.closingAmount : 0,
        b.closingSide === 'Cr' ? b.closingAmount : 0,
      ])
    );
  };

  const handleBsDrillDown = (line: BalanceSheetLine) => {
    if (line.targetView === 'stock-summary' && onOpenStockSummary) {
      onOpenStockSummary();
      return;
    }
    if (line.targetView === 'profit-loss') {
      onChangeTab('profit-loss');
      return;
    }
    if (line.targetView === 'trial-balance') {
      onChangeTab('trial-balance');
      return;
    }
    if (line.groupFilter) {
      const matching = balances.filter(
        (b) => b.ledger.group === line.groupFilter && b.closingAmount > 0
      );
      if (matching.length === 1) {
        onInspectLedger(matching[0].ledger.id);
      } else {
        onChangeTab('trial-balance');
      }
    }
  };

  // Balance Sheet matches TallyPrime T-form layout screenshot directly
  if (activeTab === 'balance-sheet') {
    return (
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <div className="flex flex-1 flex-col overflow-hidden rounded-xs border border-[#9FB5CC] bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
          {/* Cobalt Header Bar */}
          <div className="flex items-center justify-between gap-3 bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
            <div>
              <h2 className="font-display text-sm font-bold leading-tight">Balance Sheet</h2>
              <p className="mt-0.5 text-xs text-sky-100/90">{company.name}</p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 rounded-xs bg-[#F4E3A1] px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-[#EED987] whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>
          </div>

          {/* Two-Column Liabilities | Assets Sheet */}
          <div className="grid flex-1 grid-cols-1 divide-y divide-[#C9D8E8] lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-slate-700">
            {/* Liabilities Column */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between border-b border-[#C9D8E8] bg-[#EEF4FA] px-5 py-2.5 text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/70 dark:text-sky-400">
                <span>Liabilities</span>
                <span>Amount ({sym})</span>
              </div>

              <div className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                {bs.liabilityLines.map((line) => (
                  <button
                    key={line.key}
                    type="button"
                    onClick={() => handleBsDrillDown(line)}
                    className="flex w-full items-center justify-between px-5 py-3 text-left text-xs sm:text-[13px] transition-colors hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {line.label}
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatPlainNumber(line.amount)}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-[120px]" />

              <div className="flex items-center justify-between border-t-2 border-slate-900 bg-white px-5 py-3.5 text-sm font-bold text-slate-900 dark:border-slate-300 dark:bg-slate-900 dark:text-white">
                <span>Total</span>
                <span className="font-mono tabular-nums">
                  {formatAmount(bs.totalLiabilities, sym)}
                </span>
              </div>
            </div>

            {/* Assets Column */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between border-b border-[#C9D8E8] bg-[#EEF4FA] px-5 py-2.5 text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/70 dark:text-sky-400">
                <span>Assets</span>
                <span>Amount ({sym})</span>
              </div>

              <div className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                {bs.assetLines.map((line) => (
                  <button
                    key={line.key}
                    type="button"
                    onClick={() => handleBsDrillDown(line)}
                    className="flex w-full items-center justify-between px-5 py-3 text-left text-xs sm:text-[13px] transition-colors hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {line.label}
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatPlainNumber(line.amount)}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-[120px]" />

              <div className="flex items-center justify-between border-t-2 border-slate-900 bg-white px-5 py-3.5 text-sm font-bold text-slate-900 dark:border-slate-300 dark:bg-slate-900 dark:text-white">
                <span>Total</span>
                <span className="font-mono tabular-nums">
                  {formatAmount(bs.totalAssets, sym)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const reportHeaderTitle =
    activeTab === 'profit-loss'
      ? 'Profit & Loss A/c'
      : activeTab === 'trial-balance'
        ? 'Trial Balance'
        : activeTab === 'gst-summary'
          ? 'GST Summary (GSTR-1 / GSTR-3B)'
          : 'Outstandings (Receivables & Payables)';

  return (
    <div className="flex flex-1 flex-col p-3 sm:p-4">
      <div className="flex flex-1 flex-col overflow-hidden rounded-xs border border-[#9FB5CC] bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
        {/* Cobalt Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
          <div>
            <h2 className="font-display text-sm font-bold leading-tight">{reportHeaderTitle}</h2>
            <p className="mt-0.5 text-xs text-sky-100/90">
              {company.name}
              {activeTab === 'profit-loss'
                ? ` · ${pnl.netProfit >= 0 ? 'Net Profit' : 'Net Loss'} ${formatAmount(pnl.netProfit, sym)}`
                : activeTab === 'trial-balance'
                  ? ` · ${balances.length} Accounts · ↑↓ + Enter to Inspect Ledger`
                  : activeTab === 'gst-summary'
                    ? ` · ${gst.salesCount} Outward · ${gst.purchaseCount} Inward`
                    : ` · ${debtors.length} Receivable · ${creditors.length} Payable`}
            </p>
          </div>

          <div className="no-print flex items-center gap-2 shrink-0">
            {activeTab === 'trial-balance' && (
              <button
                type="button"
                onClick={handleExportTrialBalance}
                className="inline-flex items-center gap-1.5 rounded-xs bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-sky-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xs bg-[#F4E3A1] px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-[#EED987] whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Crisp TallyPrime Report Switcher Strip */}
        <div className="no-print flex flex-wrap items-center gap-1 border-b border-[#C9D8E8] bg-[#EEF4FA] px-4 py-2 dark:border-slate-700 dark:bg-slate-800/70">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`rounded-xs px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-[#1E538C] text-white'
                  : 'text-[#1E538C] hover:bg-white dark:text-sky-300 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Profit & Loss A/c (Full-Height Balanced T-Account) */}
        {activeTab === 'profit-loss' && (
          <div className="grid flex-1 grid-cols-1 divide-y divide-[#C9D8E8] lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-slate-700">
            {/* Particulars (Dr) */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between border-b border-[#C9D8E8] bg-[#F7FAFC] px-5 py-2.5 text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/40 dark:text-sky-400">
                <span>Particulars (Dr)</span>
                <span>Amount ({sym})</span>
              </div>

              <div className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                <button
                  type="button"
                  onClick={() => onOpenStockSummary?.()}
                  className="flex w-full items-center justify-between px-5 py-3 text-left text-xs sm:text-[13px] hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">Opening Stock</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatPlainNumber(pnl.openingStock)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab('trial-balance')}
                  className="flex w-full items-center justify-between px-5 py-3 text-left text-xs sm:text-[13px] hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">Purchase Accounts</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatPlainNumber(pnl.purchases)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab('trial-balance')}
                  className="flex w-full items-center justify-between px-5 py-3 text-left text-xs sm:text-[13px] hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">Direct Expenses</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatPlainNumber(pnl.directExpenses)}
                  </span>
                </button>
                {pnl.grossProfit >= 0 && (
                  <div className="flex items-center justify-between bg-[#FCFBF4] px-5 py-3 text-xs sm:text-[13px] font-semibold dark:bg-sky-950/20">
                    <span className="text-[#1E538C] dark:text-sky-400">Gross Profit c/o</span>
                    <span className="font-mono font-bold text-[#1E538C] dark:text-sky-300 tabular-nums">
                      {formatPlainNumber(pnl.grossProfit)}
                    </span>
                  </div>
                )}
                {pnl.grossProfit < 0 && (
                  <div className="flex items-center justify-between bg-red-50/50 px-5 py-3 text-xs sm:text-[13px] font-semibold dark:bg-red-950/20">
                    <span className="text-red-700 dark:text-red-400">Gross Loss b/f</span>
                    <span className="font-mono font-bold text-red-700 dark:text-red-400 tabular-nums">
                      {formatPlainNumber(Math.abs(pnl.grossProfit))}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onChangeTab('trial-balance')}
                  className="flex w-full items-center justify-between px-5 py-3 text-left text-xs sm:text-[13px] hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">Indirect Expenses</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatPlainNumber(pnl.indirectExpenses)}
                  </span>
                </button>
                {pnl.netProfit >= 0 && (
                  <div className="flex items-center justify-between bg-emerald-50/50 px-5 py-3 text-xs sm:text-[13px] font-bold dark:bg-emerald-950/20">
                    <span className="text-emerald-800 dark:text-emerald-300">Nett Profit</span>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatPlainNumber(pnl.netProfit)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-[100px]" />

              <div className="flex items-center justify-between border-t-2 border-slate-900 bg-white px-5 py-3.5 text-sm font-bold text-slate-900 dark:border-slate-300 dark:bg-slate-900 dark:text-white">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatAmount(pnlTotal, sym)}</span>
              </div>
            </div>

            {/* Particulars (Cr) */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between border-b border-[#C9D8E8] bg-[#F7FAFC] px-5 py-2.5 text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/40 dark:text-sky-400">
                <span>Particulars (Cr)</span>
                <span>Amount ({sym})</span>
              </div>

              <div className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeTab('trial-balance')}
                  className="flex w-full items-center justify-between px-5 py-3 text-left text-xs sm:text-[13px] hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">Sales Accounts</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatPlainNumber(pnl.sales)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStockSummary?.()}
                  className="flex w-full items-center justify-between px-5 py-3 text-left text-xs sm:text-[13px] hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">Closing Stock</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatPlainNumber(pnl.closingStock)}
                  </span>
                </button>
                {pnl.grossProfit < 0 && (
                  <div className="flex items-center justify-between bg-red-50/50 px-5 py-3 text-xs sm:text-[13px] font-semibold dark:bg-red-950/20">
                    <span className="text-red-700 dark:text-red-400">Gross Loss c/o</span>
                    <span className="font-mono font-bold text-red-700 dark:text-red-400 tabular-nums">
                      {formatPlainNumber(Math.abs(pnl.grossProfit))}
                    </span>
                  </div>
                )}
                {pnl.grossProfit >= 0 && (
                  <div className="flex items-center justify-between bg-[#FCFBF4] px-5 py-3 text-xs sm:text-[13px] font-semibold dark:bg-sky-950/20">
                    <span className="text-[#1E538C] dark:text-sky-400">Gross Profit b/f</span>
                    <span className="font-mono font-bold text-[#1E538C] dark:text-sky-300 tabular-nums">
                      {formatPlainNumber(pnl.grossProfit)}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onChangeTab('trial-balance')}
                  className="flex w-full items-center justify-between px-5 py-3 text-left text-xs sm:text-[13px] hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">Indirect Incomes</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatPlainNumber(pnl.indirectIncomes)}
                  </span>
                </button>
                {pnl.netProfit < 0 && (
                  <div className="flex items-center justify-between bg-red-50/50 px-5 py-3 text-xs sm:text-[13px] font-bold dark:bg-red-950/20">
                    <span className="text-red-700 dark:text-red-400">Nett Loss</span>
                    <span className="font-mono text-red-700 dark:text-red-400 tabular-nums">
                      {formatPlainNumber(Math.abs(pnl.netProfit))}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-[100px]" />

              <div className="flex items-center justify-between border-t-2 border-slate-900 bg-white px-5 py-3.5 text-sm font-bold text-slate-900 dark:border-slate-300 dark:bg-slate-900 dark:text-white">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatAmount(pnlTotal, sym)}</span>
              </div>
            </div>
          </div>
        )}

        {/* Trial Balance (Full-Height TallyPrime Register) */}
        {activeTab === 'trial-balance' && (
          <div className="flex flex-1 flex-col overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#C9D8E8] bg-[#F7FAFC] text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/40 dark:text-sky-400">
                  <th className="px-5 py-2.5">Particulars</th>
                  <th className="px-4 py-2.5">Account Group</th>
                  <th className="px-4 py-2.5 text-right">Period Debit</th>
                  <th className="px-4 py-2.5 text-right">Period Credit</th>
                  <th className="px-4 py-2.5 text-right">Closing Debit</th>
                  <th className="px-5 py-2.5 text-right">Closing Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                {balances.map((b, idx) => (
                  <tr
                    key={b.ledger.id}
                    onMouseEnter={() => setTbIdx(idx)}
                    onClick={() => onInspectLedger(b.ledger.id)}
                    className={`cursor-pointer transition-colors ${
                      tbIdx === idx
                        ? 'bg-[#FCE588]/65 dark:bg-amber-400/20'
                        : 'hover:bg-sky-50/50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="px-5 py-2.5 text-[13px] font-semibold text-slate-900 dark:text-white">
                      {b.ledger.name}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                      {b.ledger.group}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {b.periodDebit > 0 ? formatPlainNumber(b.periodDebit) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {b.periodCredit > 0 ? formatPlainNumber(b.periodCredit) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                      {b.closingSide === 'Dr' && b.closingAmount > 0
                        ? formatPlainNumber(b.closingAmount)
                        : '—'}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                      {b.closingSide === 'Cr' && b.closingAmount > 0
                        ? formatPlainNumber(b.closingAmount)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-900 bg-white font-bold dark:border-slate-300 dark:bg-slate-900">
                  <td className="px-5 py-3 text-xs text-slate-900 dark:text-white" colSpan={2}>
                    Grand Total
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                    {formatAmount(trialTotals.periodDr, sym)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                    {formatAmount(trialTotals.periodCr, sym)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs sm:text-sm text-[#1E538C] dark:text-sky-400 tabular-nums">
                    {formatAmount(trialTotals.debit, sym)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs sm:text-sm text-[#1E538C] dark:text-sky-400 tabular-nums">
                    {formatAmount(trialTotals.credit, sym)}
                  </td>
                </tr>
              </tfoot>
            </table>

            <div className="flex-1 min-h-[100px] bg-white dark:bg-slate-900" />
          </div>
        )}

        {/* GST Summary (Unified Full-Height Sheet) */}
        {activeTab === 'gst-summary' && (
          <div className="flex flex-1 flex-col">
            <div className="grid flex-1 grid-cols-1 divide-y divide-[#C9D8E8] lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-slate-700">
              {/* GSTR-1 Outward */}
              <div className="flex flex-col">
                <div className="flex items-center justify-between border-b border-[#C9D8E8] bg-[#F7FAFC] px-5 py-2.5 text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/40 dark:text-sky-400">
                  <span>GSTR-1 · Outward Supplies ({gst.salesCount} Invoices)</span>
                  <span>Amount ({sym})</span>
                </div>
                <div className="divide-y divide-[#E6EEF6] text-xs sm:text-[13px] dark:divide-slate-800">
                  <div className="flex justify-between px-5 py-3">
                    <span className="font-medium text-slate-800 dark:text-slate-200">Taxable Sales Value</span>
                    <span className="font-mono font-bold tabular-nums">{formatAmount(gst.outwardTaxable, sym)}</span>
                  </div>
                  <div className="flex justify-between px-5 py-3">
                    <span className="text-slate-700 dark:text-slate-300">Output CGST</span>
                    <span className="font-mono tabular-nums">{formatAmount(gst.outputCgst, sym)}</span>
                  </div>
                  <div className="flex justify-between px-5 py-3">
                    <span className="text-slate-700 dark:text-slate-300">Output SGST</span>
                    <span className="font-mono tabular-nums">{formatAmount(gst.outputSgst, sym)}</span>
                  </div>
                  <div className="flex justify-between px-5 py-3">
                    <span className="text-slate-700 dark:text-slate-300">Output IGST</span>
                    <span className="font-mono tabular-nums">{formatAmount(gst.outputIgst, sym)}</span>
                  </div>
                </div>
                <div className="flex-1 min-h-[100px]" />
                <div className="flex items-center justify-between border-t-2 border-slate-900 bg-white px-5 py-3.5 text-sm font-bold dark:border-slate-300 dark:bg-slate-900">
                  <span>Total Output Tax Liability</span>
                  <span className="font-mono tabular-nums">{formatAmount(gst.totalOutputTax, sym)}</span>
                </div>
              </div>

              {/* GSTR-3B Inward ITC */}
              <div className="flex flex-col">
                <div className="flex items-center justify-between border-b border-[#C9D8E8] bg-[#F7FAFC] px-5 py-2.5 text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/40 dark:text-sky-400">
                  <span>GSTR-3B · Inward Input Tax Credit ({gst.purchaseCount} Bills)</span>
                  <span>Amount ({sym})</span>
                </div>
                <div className="divide-y divide-[#E6EEF6] text-xs sm:text-[13px] dark:divide-slate-800">
                  <div className="flex justify-between px-5 py-3">
                    <span className="font-medium text-slate-800 dark:text-slate-200">Taxable Purchase Value</span>
                    <span className="font-mono font-bold tabular-nums">{formatAmount(gst.inwardTaxable, sym)}</span>
                  </div>
                  <div className="flex justify-between px-5 py-3">
                    <span className="text-slate-700 dark:text-slate-300">Input CGST Credit</span>
                    <span className="font-mono tabular-nums">{formatAmount(gst.inputCgst, sym)}</span>
                  </div>
                  <div className="flex justify-between px-5 py-3">
                    <span className="text-slate-700 dark:text-slate-300">Input SGST Credit</span>
                    <span className="font-mono tabular-nums">{formatAmount(gst.inputSgst, sym)}</span>
                  </div>
                  <div className="flex justify-between px-5 py-3">
                    <span className="text-slate-700 dark:text-slate-300">Input IGST Credit</span>
                    <span className="font-mono tabular-nums">{formatAmount(gst.inputIgst, sym)}</span>
                  </div>
                </div>
                <div className="flex-1 min-h-[100px]" />
                <div className="flex items-center justify-between border-t-2 border-slate-900 bg-white px-5 py-3.5 text-sm font-bold dark:border-slate-300 dark:bg-slate-900">
                  <span>Total Eligible ITC</span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatAmount(gst.totalInputItc, sym)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#C9D8E8] bg-[#FCFBF4] px-5 py-3.5 dark:border-slate-700 dark:bg-slate-800/40">
              <div>
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  {gst.netGstPayable >= 0
                    ? 'Net GST Payable (Electronic Cash Ledger)'
                    : 'Excess Input Tax Credit Carried Forward'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Output Tax Liability minus Eligible Input Tax Credit
                </p>
              </div>
              <p className="font-mono text-base sm:text-lg font-bold text-[#1E538C] dark:text-sky-400 tabular-nums">
                {formatAmount(Math.abs(gst.netGstPayable), sym)}{' '}
                <span className="text-xs font-semibold">
                  {gst.netGstPayable >= 0 ? 'Cr (Payable)' : 'Dr (ITC)'}
                </span>
              </p>
            </div>
          </div>
        )}

        {/* Receivables & Payables (Full-Height TallyPrime Outstandings) */}
        {activeTab === 'outstanding' && (
          <div className="grid flex-1 grid-cols-1 divide-y divide-[#C9D8E8] lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-slate-700">
            {/* Bills Receivable */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between border-b border-[#C9D8E8] bg-[#F7FAFC] px-5 py-2.5 text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/40 dark:text-sky-400">
                <span>Bills Receivable (Sundry Debtors)</span>
                <button
                  type="button"
                  onClick={() => onNewVoucher('Receipt')}
                  className="no-print text-xs font-bold text-[#1E538C] underline underline-offset-2 hover:text-[#143C66] dark:text-sky-300"
                >
                  + Record Receipt (F6)
                </button>
              </div>

              {debtors.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No pending receivables.
                </div>
              ) : (
                <div className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                  {debtors.map((d) => (
                    <button
                      key={d.ledger.id}
                      type="button"
                      onClick={() => onInspectLedger(d.ledger.id)}
                      className="flex w-full items-center justify-between px-5 py-3 text-left transition-colors hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                    >
                      <div>
                        <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                          {d.ledger.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {d.ledger.phone || d.ledger.gstin || 'Customer'}
                        </p>
                      </div>
                      <span className="font-mono text-xs sm:text-sm font-bold text-[#1E538C] dark:text-sky-400 tabular-nums">
                        {formatAmount(d.closingAmount, sym)} {d.closingSide}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 min-h-[100px]" />

              <div className="flex items-center justify-between border-t-2 border-slate-900 bg-white px-5 py-3.5 text-sm font-bold text-slate-900 dark:border-slate-300 dark:bg-slate-900 dark:text-white">
                <span>Total Receivable</span>
                <span className="font-mono tabular-nums">{formatAmount(totalReceivable, sym)}</span>
              </div>
            </div>

            {/* Bills Payable */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between border-b border-[#C9D8E8] bg-[#F7FAFC] px-5 py-2.5 text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/40 dark:text-sky-400">
                <span>Bills Payable (Sundry Creditors)</span>
                <button
                  type="button"
                  onClick={() => onNewVoucher('Payment')}
                  className="no-print text-xs font-bold text-[#1E538C] underline underline-offset-2 hover:text-[#143C66] dark:text-sky-300"
                >
                  + Record Payment (F5)
                </button>
              </div>

              {creditors.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No pending payables.
                </div>
              ) : (
                <div className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                  {creditors.map((c) => (
                    <button
                      key={c.ledger.id}
                      type="button"
                      onClick={() => onInspectLedger(c.ledger.id)}
                      className="flex w-full items-center justify-between px-5 py-3 text-left transition-colors hover:bg-[#FCE588]/45 dark:hover:bg-slate-800/50"
                    >
                      <div>
                        <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                          {c.ledger.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {c.ledger.phone || c.ledger.gstin || 'Supplier'}
                        </p>
                      </div>
                      <span className="font-mono text-xs sm:text-sm font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                        {formatAmount(c.closingAmount, sym)} {c.closingSide}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 min-h-[100px]" />

              <div className="flex items-center justify-between border-t-2 border-slate-900 bg-white px-5 py-3.5 text-sm font-bold text-slate-900 dark:border-slate-300 dark:bg-slate-900 dark:text-white">
                <span>Total Payable</span>
                <span className="font-mono tabular-nums">{formatAmount(totalPayable, sym)}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
