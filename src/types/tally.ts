export type LedgerGroup =
  | 'Capital Account'
  | 'Current Assets'
  | 'Current Liabilities'
  | 'Sundry Debtors'
  | 'Sundry Creditors'
  | 'Bank Accounts'
  | 'Cash-in-Hand'
  | 'Sales Accounts'
  | 'Purchase Accounts'
  | 'Direct Expenses'
  | 'Indirect Expenses'
  | 'Indirect Incomes'
  | 'Duties & Taxes'
  | 'Fixed Assets'
  | 'Loans (Liability)';

export const LEDGER_GROUPS: LedgerGroup[] = [
  'Capital Account',
  'Loans (Liability)',
  'Current Liabilities',
  'Sundry Creditors',
  'Duties & Taxes',
  'Fixed Assets',
  'Current Assets',
  'Sundry Debtors',
  'Bank Accounts',
  'Cash-in-Hand',
  'Sales Accounts',
  'Purchase Accounts',
  'Direct Expenses',
  'Indirect Expenses',
  'Indirect Incomes',
];

export type BalanceSide = 'Dr' | 'Cr';

export type VoucherType =
  | 'Contra'
  | 'Payment'
  | 'Receipt'
  | 'Journal'
  | 'Sales'
  | 'Purchase'
  | 'Credit Note'
  | 'Debit Note';

export const VOUCHER_SHORTCUTS: Record<VoucherType, string> = {
  Contra: 'F4',
  Payment: 'F5',
  Receipt: 'F6',
  Journal: 'F7',
  Sales: 'F8',
  Purchase: 'F9',
  'Credit Note': 'Alt+F6',
  'Debit Note': 'Alt+F5',
};

export interface Company {
  id: string;
  ownerId: string;
  name: string;
  financialYearStart: string;
  currencySymbol: string;
  gstin: string;
  state: string;
  address: string;
  phone: string;
  email: string;
  seededDemo: boolean;
}

export interface Ledger {
  id: string;
  ownerId: string;
  companyId: string;
  name: string;
  group: LedgerGroup;
  openingBalance: number;
  openingType: BalanceSide;
  gstin: string;
  phone: string;
  address: string;
}

export interface StockItem {
  id: string;
  ownerId: string;
  companyId: string;
  name: string;
  sku: string;
  unit: string;
  hsnCode: string;
  gstRate: number;
  openingQty: number;
  openingRate: number;
  reorderLevel: number;
}

export interface VoucherEntry {
  ledgerId: string;
  ledgerName: string;
  type: BalanceSide;
  amount: number;
}

export interface InventoryLine {
  itemId: string;
  itemName: string;
  unit: string;
  qty: number;
  rate: number;
  discountPct: number;
  gstRate: number;
  taxableAmount: number;
  taxAmount: number;
  total: number;
}

export interface Voucher {
  id: string;
  ownerId: string;
  companyId: string;
  voucherNumber: string;
  voucherType: VoucherType;
  date: string;
  partyLedgerId: string;
  partyName: string;
  narration: string;
  totalAmount: number;
  taxAmount: number;
  isInterState: boolean;
  entries: VoucherEntry[];
  inventoryLines: InventoryLine[];
}

export interface LedgerBalanceSummary {
  ledger: Ledger;
  openingSigned: number; // +Dr, -Cr
  periodDebit: number;
  periodCredit: number;
  closingSigned: number; // +Dr, -Cr
  closingAmount: number;
  closingSide: BalanceSide;
}

export interface StockSummaryRow {
  item: StockItem;
  openingQty: number;
  openingValue: number;
  inwardQty: number;
  inwardValue: number;
  outwardQty: number;
  outwardValue: number;
  closingQty: number;
  avgRate: number;
  closingValue: number;
  isLowStock: boolean;
}

export interface LedgerStatementRow {
  voucherId: string;
  date: string;
  voucherNumber: string;
  voucherType: VoucherType;
  particulars: string;
  narration: string;
  debit: number;
  credit: number;
  runningSigned: number;
}

export type AppScreen =
  | 'gateway'
  | 'vouchers'
  | 'daybook'
  | 'ledgers'
  | 'inventory'
  | 'reports';

export type ReportTab =
  | 'balance-sheet'
  | 'profit-loss'
  | 'trial-balance'
  | 'gst-summary'
  | 'outstanding';
