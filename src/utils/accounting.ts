import {
  BalanceSide,
  Ledger,
  LedgerBalanceSummary,
  LedgerGroup,
  LedgerStatementRow,
  StockItem,
  StockSummaryRow,
  Voucher,
} from '../types/tally';

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function formatAmount(val: number, symbol = '₹'): string {
  const abs = Math.abs(val);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${symbol} ${formatted}`;
}

export function formatCompact(val: number, symbol = '₹'): string {
  const abs = Math.abs(val);
  if (abs >= 10000000) {
    return `${symbol} ${(abs / 10000000).toFixed(2)} Cr`;
  }
  if (abs >= 100000) {
    return `${symbol} ${(abs / 100000).toFixed(2)} L`;
  }
  return formatAmount(abs, symbol);
}

export function sanitizeStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function sanitizeId(val: string): string {
  return val.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function getDefaultSideForGroup(group: LedgerGroup): BalanceSide {
  switch (group) {
    case 'Capital Account':
    case 'Loans (Liability)':
    case 'Current Liabilities':
    case 'Sundry Creditors':
    case 'Duties & Taxes':
    case 'Sales Accounts':
    case 'Indirect Incomes':
      return 'Cr';
    default:
      return 'Dr';
  }
}

export function computeLedgerBalances(
  ledgers: Ledger[],
  vouchers: Voucher[]
): LedgerBalanceSummary[] {
  const debitMap = new Map<string, number>();
  const creditMap = new Map<string, number>();

  for (const v of vouchers) {
    for (const e of v.entries) {
      if (e.type === 'Dr') {
        debitMap.set(e.ledgerId, round2((debitMap.get(e.ledgerId) || 0) + e.amount));
      } else {
        creditMap.set(e.ledgerId, round2((creditMap.get(e.ledgerId) || 0) + e.amount));
      }
    }
  }

  return ledgers.map((ledger) => {
    const openingSigned =
      ledger.openingType === 'Dr' ? ledger.openingBalance : -ledger.openingBalance;
    const periodDebit = debitMap.get(ledger.id) || 0;
    const periodCredit = creditMap.get(ledger.id) || 0;
    const closingSigned = round2(openingSigned + periodDebit - periodCredit);
    return {
      ledger,
      openingSigned,
      periodDebit,
      periodCredit,
      closingSigned,
      closingAmount: Math.abs(closingSigned),
      closingSide: closingSigned >= 0 ? 'Dr' : 'Cr',
    };
  });
}

export function computeStockSummary(
  stockItems: StockItem[],
  vouchers: Voucher[]
): StockSummaryRow[] {
  const inwardQtyMap = new Map<string, number>();
  const inwardValMap = new Map<string, number>();
  const outwardQtyMap = new Map<string, number>();
  const outwardValMap = new Map<string, number>();

  for (const v of vouchers) {
    if (v.voucherType === 'Purchase') {
      for (const line of v.inventoryLines) {
        inwardQtyMap.set(line.itemId, (inwardQtyMap.get(line.itemId) || 0) + line.qty);
        inwardValMap.set(
          line.itemId,
          round2((inwardValMap.get(line.itemId) || 0) + line.taxableAmount)
        );
      }
    } else if (v.voucherType === 'Debit Note') {
      // Purchase Return reduces inward stock
      for (const line of v.inventoryLines) {
        inwardQtyMap.set(line.itemId, (inwardQtyMap.get(line.itemId) || 0) - line.qty);
        inwardValMap.set(
          line.itemId,
          round2((inwardValMap.get(line.itemId) || 0) - line.taxableAmount)
        );
      }
    } else if (v.voucherType === 'Sales') {
      for (const line of v.inventoryLines) {
        outwardQtyMap.set(line.itemId, (outwardQtyMap.get(line.itemId) || 0) + line.qty);
        outwardValMap.set(
          line.itemId,
          round2((outwardValMap.get(line.itemId) || 0) + line.taxableAmount)
        );
      }
    } else if (v.voucherType === 'Credit Note') {
      // Sales Return reduces outward stock
      for (const line of v.inventoryLines) {
        outwardQtyMap.set(line.itemId, (outwardQtyMap.get(line.itemId) || 0) - line.qty);
        outwardValMap.set(
          line.itemId,
          round2((outwardValMap.get(line.itemId) || 0) - line.taxableAmount)
        );
      }
    }
  }

  return stockItems.map((item) => {
    const openingQty = item.openingQty;
    const openingValue = round2(item.openingQty * item.openingRate);
    const inwardQty = inwardQtyMap.get(item.id) || 0;
    const inwardValue = inwardValMap.get(item.id) || 0;
    const outwardQty = outwardQtyMap.get(item.id) || 0;
    const outwardValue = outwardValMap.get(item.id) || 0;

    const totalInQty = openingQty + inwardQty;
    const totalInVal = openingValue + inwardValue;
    const avgRate = totalInQty > 0 ? round2(totalInVal / totalInQty) : item.openingRate;
    const closingQty = round2(totalInQty - outwardQty);
    const closingValue = round2(Math.max(0, closingQty) * avgRate);

    return {
      item,
      openingQty,
      openingValue,
      inwardQty,
      inwardValue,
      outwardQty,
      outwardValue,
      closingQty,
      avgRate,
      closingValue,
      isLowStock: closingQty <= item.reorderLevel,
    };
  });
}

export interface ProfitAndLossSummary {
  openingStock: number;
  purchases: number;
  directExpenses: number;
  sales: number;
  closingStock: number;
  grossProfit: number;
  indirectIncomes: number;
  indirectExpenses: number;
  netProfit: number;
}

export function computeProfitAndLoss(
  balances: LedgerBalanceSummary[],
  stockRows: StockSummaryRow[]
): ProfitAndLossSummary {
  const sumGroupSigned = (group: LedgerGroup) =>
    round2(
      balances
        .filter((b) => b.ledger.group === group)
        .reduce((acc, b) => acc + b.closingSigned, 0)
    );

  const openingStock = round2(stockRows.reduce((acc, s) => acc + s.openingValue, 0));
  const closingStock = round2(stockRows.reduce((acc, s) => acc + s.closingValue, 0));

  // Sales & Indirect Incomes are normally Cr (negative closingSigned)
  const sales = round2(-sumGroupSigned('Sales Accounts'));
  const indirectIncomes = round2(-sumGroupSigned('Indirect Incomes'));

  // Purchases & Expenses are normally Dr (positive closingSigned)
  const purchases = round2(sumGroupSigned('Purchase Accounts'));
  const directExpenses = round2(sumGroupSigned('Direct Expenses'));
  const indirectExpenses = round2(sumGroupSigned('Indirect Expenses'));

  const grossProfit = round2(sales + closingStock - (openingStock + purchases + directExpenses));
  const netProfit = round2(grossProfit + indirectIncomes - indirectExpenses);

  return {
    openingStock,
    purchases,
    directExpenses,
    sales,
    closingStock,
    grossProfit,
    indirectIncomes,
    indirectExpenses,
    netProfit,
  };
}

export interface BalanceSheetLine {
  key: string;
  label: string;
  amount: number;
  groupFilter?: LedgerGroup;
  targetView?: 'stock-summary' | 'profit-loss' | 'trial-balance';
}

export interface BalanceSheetSummary {
  capitalAccount: number;
  loansLiability: number;
  currentLiabilities: number;
  netProfit: number;
  totalLiabilities: number;
  fixedAssets: number;
  closingStock: number;
  sundryDebtors: number;
  cashAndBank: number;
  otherCurrentAssets: number;
  totalAssets: number;
  difference: number;
  openingDiff: number;
  liabilityLines: BalanceSheetLine[];
  assetLines: BalanceSheetLine[];
}

export function computeBalanceSheet(
  balances: LedgerBalanceSummary[],
  pnl: ProfitAndLossSummary
): BalanceSheetSummary {
  const sumGroupSigned = (group: LedgerGroup) =>
    round2(
      balances
        .filter((b) => b.ledger.group === group)
        .reduce((acc, b) => acc + b.closingSigned, 0)
    );

  const liabilityLines: BalanceSheetLine[] = [];
  const assetLines: BalanceSheetLine[] = [];

  const pushGroupBySign = (
    group: LedgerGroup,
    label: string,
    normalSide: 'liability' | 'asset'
  ) => {
    const signed = sumGroupSigned(group);
    if (Math.abs(signed) < 0.005) return;
    if (signed < 0) {
      liabilityLines.push({
        key: group,
        label,
        amount: round2(-signed),
        groupFilter: group,
      });
    } else if (signed > 0) {
      assetLines.push({
        key: group,
        label,
        amount: round2(signed),
        groupFilter: group,
      });
    } else if (normalSide === 'liability') {
      liabilityLines.push({ key: group, label, amount: 0, groupFilter: group });
    }
  };

  // Standard TallyPrime Balance Sheet ordering
  pushGroupBySign('Capital Account', 'Capital Account', 'liability');
  pushGroupBySign('Loans (Liability)', 'Loans (Liability)', 'liability');
  pushGroupBySign('Current Liabilities', 'Current Liabilities', 'liability');
  pushGroupBySign('Sundry Creditors', 'Sundry Creditors', 'liability');
  pushGroupBySign('Duties & Taxes', 'Duties & Taxes', 'liability');

  pushGroupBySign('Fixed Assets', 'Fixed Assets', 'asset');
  pushGroupBySign('Sundry Debtors', 'Sundry Debtors', 'asset');
  pushGroupBySign('Cash-in-Hand', 'Cash-in-Hand', 'asset');
  pushGroupBySign('Bank Accounts', 'Bank Accounts', 'asset');
  pushGroupBySign('Current Assets', 'Current Assets', 'asset');

  if (pnl.closingStock > 0 || assetLines.length === 0) {
    assetLines.push({
      key: 'closing-stock',
      label: 'Closing Stock (Stock-in-Hand)',
      amount: round2(pnl.closingStock),
      targetView: 'stock-summary',
    });
  }

  if (pnl.netProfit >= 0) {
    if (pnl.netProfit > 0) {
      liabilityLines.push({
        key: 'pnl',
        label: 'Profit & Loss A/c (Current Period)',
        amount: round2(pnl.netProfit),
        targetView: 'profit-loss',
      });
    }
  } else {
    assetLines.push({
      key: 'pnl',
      label: 'Profit & Loss A/c (Net Loss)',
      amount: round2(Math.abs(pnl.netProfit)),
      targetView: 'profit-loss',
    });
  }

  const rawLiabilities = round2(liabilityLines.reduce((s, r) => s + r.amount, 0));
  const rawAssets = round2(assetLines.reduce((s, r) => s + r.amount, 0));
  const openingDiff = round2(rawAssets - rawLiabilities);

  if (openingDiff >= 0.01) {
    liabilityLines.push({
      key: 'opening-diff',
      label: 'Diff. in Opening Balances',
      amount: round2(openingDiff),
      targetView: 'trial-balance',
    });
  } else if (openingDiff <= -0.01) {
    assetLines.push({
      key: 'opening-diff',
      label: 'Diff. in Opening Balances',
      amount: round2(Math.abs(openingDiff)),
      targetView: 'trial-balance',
    });
  }

  const totalLiabilities = round2(liabilityLines.reduce((s, r) => s + r.amount, 0));
  const totalAssets = round2(assetLines.reduce((s, r) => s + r.amount, 0));

  // Legacy aggregate fields kept for Gateway Snapshot
  const capitalAccount = round2(-sumGroupSigned('Capital Account'));
  const loansLiability = round2(-sumGroupSigned('Loans (Liability)'));
  const currentLiabilities = round2(
    -(
      sumGroupSigned('Current Liabilities') +
      sumGroupSigned('Sundry Creditors') +
      sumGroupSigned('Duties & Taxes')
    )
  );
  const fixedAssets = round2(sumGroupSigned('Fixed Assets'));
  const closingStock = pnl.closingStock;
  const sundryDebtors = round2(sumGroupSigned('Sundry Debtors'));
  const cashAndBank = round2(sumGroupSigned('Cash-in-Hand') + sumGroupSigned('Bank Accounts'));
  const otherCurrentAssets = round2(sumGroupSigned('Current Assets'));

  return {
    capitalAccount,
    loansLiability,
    currentLiabilities,
    netProfit: pnl.netProfit,
    totalLiabilities,
    fixedAssets,
    closingStock,
    sundryDebtors,
    cashAndBank,
    otherCurrentAssets,
    totalAssets,
    difference: round2(rawAssets - rawLiabilities),
    openingDiff,
    liabilityLines,
    assetLines,
  };
}

export interface GstSummary {
  outwardTaxable: number;
  outputCgst: number;
  outputSgst: number;
  outputIgst: number;
  totalOutputTax: number;
  inwardTaxable: number;
  inputCgst: number;
  inputSgst: number;
  inputIgst: number;
  totalInputItc: number;
  netGstPayable: number;
  salesCount: number;
  purchaseCount: number;
}

export function computeGstSummary(vouchers: Voucher[]): GstSummary {
  let outwardTaxable = 0;
  let outputCgst = 0;
  let outputSgst = 0;
  let outputIgst = 0;
  let inwardTaxable = 0;
  let inputCgst = 0;
  let inputSgst = 0;
  let inputIgst = 0;
  let salesCount = 0;
  let purchaseCount = 0;

  for (const v of vouchers) {
    if (v.voucherType === 'Sales' || v.voucherType === 'Credit Note') {
      const sign = v.voucherType === 'Credit Note' ? -1 : 1;
      if (v.voucherType === 'Sales') salesCount++;
      const taxable = round2((v.totalAmount - v.taxAmount) * sign);
      const taxAmt = round2(v.taxAmount * sign);
      outwardTaxable = round2(outwardTaxable + taxable);
      if (v.isInterState) {
        outputIgst = round2(outputIgst + taxAmt);
      } else {
        const half = round2(taxAmt / 2);
        outputCgst = round2(outputCgst + half);
        outputSgst = round2(outputSgst + round2(taxAmt - half));
      }
    } else if (v.voucherType === 'Purchase' || v.voucherType === 'Debit Note') {
      const sign = v.voucherType === 'Debit Note' ? -1 : 1;
      if (v.voucherType === 'Purchase') purchaseCount++;
      const taxable = round2((v.totalAmount - v.taxAmount) * sign);
      const taxAmt = round2(v.taxAmount * sign);
      inwardTaxable = round2(inwardTaxable + taxable);
      if (v.isInterState) {
        inputIgst = round2(inputIgst + taxAmt);
      } else {
        const half = round2(taxAmt / 2);
        inputCgst = round2(inputCgst + half);
        inputSgst = round2(inputSgst + round2(taxAmt - half));
      }
    }
  }

  const totalOutputTax = round2(outputCgst + outputSgst + outputIgst);
  const totalInputItc = round2(inputCgst + inputSgst + inputIgst);
  const netGstPayable = round2(totalOutputTax - totalInputItc);

  return {
    outwardTaxable,
    outputCgst,
    outputSgst,
    outputIgst,
    totalOutputTax,
    inwardTaxable,
    inputCgst,
    inputSgst,
    inputIgst,
    totalInputItc,
    netGstPayable,
    salesCount,
    purchaseCount,
  };
}

export function computeLedgerStatement(
  ledger: Ledger,
  vouchers: Voucher[]
): LedgerStatementRow[] {
  const sorted = [...vouchers].sort((a, b) => a.date.localeCompare(b.date));
  let runningSigned =
    ledger.openingType === 'Dr' ? ledger.openingBalance : -ledger.openingBalance;

  const rows: LedgerStatementRow[] = [];

  for (const v of sorted) {
    const matching = v.entries.filter((e) => e.ledgerId === ledger.id);
    if (matching.length === 0) continue;

    const debit = round2(
      matching.filter((e) => e.type === 'Dr').reduce((s, e) => s + e.amount, 0)
    );
    const credit = round2(
      matching.filter((e) => e.type === 'Cr').reduce((s, e) => s + e.amount, 0)
    );
    runningSigned = round2(runningSigned + debit - credit);

    const counterEntries = v.entries.filter((e) => e.ledgerId !== ledger.id);
    const particulars =
      counterEntries.length > 0
        ? counterEntries.map((c) => c.ledgerName).join(', ')
        : v.partyName || v.voucherType;

    rows.push({
      voucherId: v.id,
      date: v.date,
      voucherNumber: v.voucherNumber,
      voucherType: v.voucherType,
      particulars,
      narration: v.narration,
      debit,
      credit,
      runningSigned,
    });
  }

  return rows;
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join(
    '\n'
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function isValidGstinFormat(gstin: string): boolean {
  const clean = gstin.trim().toUpperCase();
  if (!clean) return true;
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(clean);
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t]}${o > 0 ? ` ${ONES[o]}` : ''}`;
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const hundred = Math.floor((num % 1000) / 100);
  const rem = num % 100;

  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rem > 0) parts.push(twoDigitsToWords(rem));
  return parts.join(' ');
}

export function amountToIndianWords(amount: number, currencyLabel = 'INR'): string {
  const safe = round2(Math.max(0, Number(amount) || 0));
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);
  const rupeeWords = `${currencyLabel} ${integerToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${rupeeWords} and ${twoDigitsToWords(paise)} Paise Only`;
  }
  return `${rupeeWords} Only`;
}


