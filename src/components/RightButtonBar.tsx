import React from 'react';
import { AppScreen, ReportTab, VoucherType } from '../types/tally';

interface RightButtonBarProps {
  currentScreen: AppScreen;
  activeVoucherType?: VoucherType;
  activeReportTab?: ReportTab;
  onOpenDateModal: () => void;
  onOpenCompanyModal: () => void;
  onNavigate: (
    screen: AppScreen,
    opts?: { reportTab?: ReportTab; voucherType?: VoucherType }
  ) => void;
  onCreditNote: () => void;
  onDebitNote: () => void;
}

export const RightButtonBar: React.FC<RightButtonBarProps> = ({
  currentScreen,
  activeVoucherType,
  activeReportTab,
  onOpenDateModal,
  onOpenCompanyModal,
  onNavigate,
  onCreditNote,
  onDebitNote,
}) => {
  const topButtons: Array<{
    key: string;
    label: string;
    title?: string;
    active?: boolean;
    onClick: () => void;
  }> = [
    { key: 'F2', label: 'Date', title: 'F2: Change Current Date', onClick: onOpenDateModal },
    { key: 'F3', label: 'Company', title: 'F3 / Alt+K: Company Menu', onClick: onOpenCompanyModal },
    {
      key: 'F4',
      label: 'Contra',
      title: 'F4: Contra Voucher',
      active: currentScreen === 'vouchers' && activeVoucherType === 'Contra',
      onClick: () => onNavigate('vouchers', { voucherType: 'Contra' }),
    },
    {
      key: 'F5',
      label: 'Payment',
      title: 'F5: Payment Voucher',
      active: currentScreen === 'vouchers' && activeVoucherType === 'Payment',
      onClick: () => onNavigate('vouchers', { voucherType: 'Payment' }),
    },
    {
      key: 'F6',
      label: 'Receipt',
      title: 'F6: Receipt Voucher',
      active: currentScreen === 'vouchers' && activeVoucherType === 'Receipt',
      onClick: () => onNavigate('vouchers', { voucherType: 'Receipt' }),
    },
    {
      key: 'F7',
      label: 'Journal',
      title: 'F7: Journal Voucher',
      active: currentScreen === 'vouchers' && activeVoucherType === 'Journal',
      onClick: () => onNavigate('vouchers', { voucherType: 'Journal' }),
    },
    {
      key: 'F8',
      label: 'Sales',
      title: 'F8: Sales Invoice',
      active: currentScreen === 'vouchers' && activeVoucherType === 'Sales',
      onClick: () => onNavigate('vouchers', { voucherType: 'Sales' }),
    },
    {
      key: 'F9',
      label: 'Purchase',
      title: 'F9: Purchase Voucher',
      active: currentScreen === 'vouchers' && activeVoucherType === 'Purchase',
      onClick: () => onNavigate('vouchers', { voucherType: 'Purchase' }),
    },
  ];

  const middleButtons: Array<{
    key: string;
    label: string;
    title?: string;
    active?: boolean;
    onClick: () => void;
  }> = [
    {
      key: 'CN',
      label: 'Credit Note',
      title: 'Alt+F6: Credit Note (Sales Return)',
      active: currentScreen === 'vouchers' && activeVoucherType === 'Credit Note',
      onClick: onCreditNote,
    },
    {
      key: 'DN',
      label: 'Debit Note',
      title: 'Alt+F5: Debit Note (Purchase Return)',
      active: currentScreen === 'vouchers' && activeVoucherType === 'Debit Note',
      onClick: onDebitNote,
    },
    {
      key: 'K',
      label: 'Day Book',
      title: 'Day Book',
      active: currentScreen === 'daybook',
      onClick: () => onNavigate('daybook'),
    },
    {
      key: 'S',
      label: 'Stock Summary',
      title: 'Stock Summary',
      active: currentScreen === 'inventory',
      onClick: () => onNavigate('inventory'),
    },
    {
      key: 'O',
      label: 'GST Reports',
      title: 'GST Reports (GSTR-1 / 3B)',
      active: currentScreen === 'reports' && activeReportTab === 'gst-summary',
      onClick: () => onNavigate('reports', { reportTab: 'gst-summary' }),
    },
    {
      key: 'B',
      label: 'Balance Sheet',
      title: 'Balance Sheet',
      active: currentScreen === 'reports' && activeReportTab === 'balance-sheet',
      onClick: () => onNavigate('reports', { reportTab: 'balance-sheet' }),
    },
  ];

  return (
    <aside
      aria-label="Tally Function Keys"
      className="no-print hidden sm:flex sm:w-[136px] md:w-[152px] lg:w-[172px] sm:shrink-0 sm:flex-col sm:justify-between border-l border-[#CBD8E6] bg-[#EDF3F8] p-1.5 lg:p-2 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="space-y-3 lg:space-y-4">
        <div className="space-y-1">
          {topButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              title={btn.title}
              onClick={btn.onClick}
              className={`flex w-full items-center gap-1.5 md:gap-2 lg:gap-2.5 rounded-[2px] border px-2 lg:px-2.5 py-1.5 lg:py-2 text-left text-[11px] lg:text-xs transition-colors ${
                btn.active
                  ? 'border-amber-400 bg-[#FDE68A] font-semibold text-slate-900 dark:border-amber-500 dark:bg-amber-500/25 dark:text-amber-200'
                  : 'border-[#CFDCE8] bg-white text-slate-800 hover:bg-[#FDE68A]/45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <span className="w-5 lg:w-6 font-mono text-[10px] lg:text-[11px] font-bold text-[#1F568D] dark:text-sky-400 shrink-0">
                {btn.key}
              </span>
              <span className="truncate font-medium">{btn.label}</span>
            </button>
          ))}
        </div>

        <div className="space-y-1">
          {middleButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              title={btn.title}
              onClick={btn.onClick}
              className={`flex w-full items-center gap-1.5 md:gap-2 lg:gap-2.5 rounded-[2px] border px-2 lg:px-2.5 py-1.5 lg:py-2 text-left text-[11px] lg:text-xs transition-colors ${
                btn.active
                  ? 'border-amber-400 bg-[#FDE68A] font-semibold text-slate-900 dark:border-amber-500 dark:bg-amber-500/25 dark:text-amber-200'
                  : 'border-[#CFDCE8] bg-white text-slate-800 hover:bg-[#FDE68A]/45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <span className="w-5 lg:w-6 font-mono text-[10px] lg:text-[11px] font-bold text-[#1F568D] dark:text-sky-400 shrink-0">
                {btn.key}
              </span>
              <span className="truncate font-medium">{btn.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="pt-2">
        <button
          type="button"
          onClick={() =>
            currentScreen === 'gateway'
              ? onOpenCompanyModal()
              : onNavigate('gateway')
          }
          className="flex w-full items-center gap-1.5 md:gap-2 lg:gap-2.5 rounded-[2px] border border-[#CFDCE8] bg-white px-2 lg:px-2.5 py-1.5 lg:py-2 text-left text-[11px] lg:text-xs text-slate-800 hover:bg-[#FDE68A]/45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          <span className="w-5 lg:w-6 font-mono text-[10px] lg:text-[11px] font-bold text-[#1F568D] dark:text-sky-400 shrink-0">
            Esc
          </span>
          <span className="truncate font-medium">
            {currentScreen === 'gateway' ? 'Company' : 'Gateway'}
          </span>
        </button>
      </div>
    </aside>
  );
};
