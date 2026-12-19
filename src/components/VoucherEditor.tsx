import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  Printer,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  BalanceSide,
  Company,
  InventoryLine,
  LEDGER_GROUPS,
  Ledger,
  LedgerBalanceSummary,
  LedgerGroup,
  StockItem,
  StockSummaryRow,
  Voucher,
  VoucherEntry,
  VOUCHER_SHORTCUTS,
  VoucherType,
} from '../types/tally';
import {
  amountToIndianWords,
  formatAmount,
  getDefaultSideForGroup,
  isValidGstinFormat,
  round2,
} from '../utils/accounting';
import { TallyConfirmConfig } from './TallyDialogs';

interface VoucherEditorProps {
  company: Company;
  defaultDate: string;
  ledgers: Ledger[];
  balances: LedgerBalanceSummary[];
  stockItems: StockItem[];
  stockRows: StockSummaryRow[];
  vouchers: Voucher[];
  initialType: VoucherType;
  editingVoucher: Voucher | null;
  onSaveVoucher: (
    data: Omit<Voucher, 'id' | 'ownerId' | 'companyId'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteVoucher?: (id: string) => Promise<void>;
  onQuickCreateLedger: (
    data: Omit<Ledger, 'id' | 'ownerId' | 'companyId'>
  ) => Promise<string | void>;
  onQuickCreateStockItem: (
    data: Omit<StockItem, 'id' | 'ownerId' | 'companyId'>
  ) => Promise<string | void>;
  onShowError: (message: string, title?: string) => void;
  onRequestConfirm: (config: TallyConfirmConfig) => void;
  onCancel: () => void;
  saving: boolean;
}

interface DraftLine {
  itemId: string;
  customName: string;
  hsnCode: string;
  unit: string;
  qty: number;
  rate: number;
  discountPct: number;
  gstRate: number;
}

interface DraftEntry {
  ledgerId: string;
  type: BalanceSide;
  amount: number;
}

interface InvoicePreviewSnapshot {
  voucherNumber: string;
  voucherType: VoucherType;
  date: string;
  partyName: string;
  partyGstin: string;
  partyAddress: string;
  refNo: string;
  isInterState: boolean;
  lines: InventoryLine[];
  taxable: number;
  tax: number;
  roundOff: number;
  grand: number;
  narration: string;
}

const VOUCHER_HEADER_COLORS: Record<VoucherType, string> = {
  Sales: 'bg-[#146134]',
  Purchase: 'bg-[#146134]',
  Receipt: 'bg-[#14532D]',
  Payment: 'bg-[#7F1D1D]',
  Contra: 'bg-[#1E3A5F]',
  Journal: 'bg-[#78350F]',
  'Credit Note': 'bg-[#155E75]',
  'Debit Note': 'bg-[#4C1D95]',
};

const HEADER_TABS: { type: VoucherType; shortLabel: string }[] = [
  { type: 'Sales', shortLabel: 'Sales' },
  { type: 'Purchase', shortLabel: 'Purchase' },
  { type: 'Receipt', shortLabel: 'Receipt' },
  { type: 'Payment', shortLabel: 'Payment' },
  { type: 'Contra', shortLabel: 'Contra' },
  { type: 'Journal', shortLabel: 'Journal' },
  { type: 'Credit Note', shortLabel: 'CN' },
  { type: 'Debit Note', shortLabel: 'DN' },
];

function extractRefFromNarration(raw: string): { refNo: string; cleanNarration: string } {
  const match = raw.match(/^\[Ref:\s*([^\]]+)\]\s*(.*)$/i);
  if (!match) return { refNo: '', cleanNarration: raw };
  return { refNo: match[1].trim(), cleanNarration: match[2].trim() };
}

function formatPlainAmount(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(val));
}

export const VoucherEditor: React.FC<VoucherEditorProps> = ({
  company,
  defaultDate,
  ledgers,
  balances,
  stockItems,
  stockRows,
  vouchers,
  initialType,
  editingVoucher,
  onSaveVoucher,
  onDeleteVoucher,
  onQuickCreateLedger,
  onQuickCreateStockItem,
  onShowError,
  onRequestConfirm,
  onCancel,
  saving,
}) => {
  const sym = company.currencySymbol || '₹';
  const formRef = useRef<HTMLFormElement>(null);

  const [voucherType, setVoucherType] = useState<VoucherType>(
    editingVoucher?.voucherType || initialType
  );
  const [date, setDate] = useState<string>(editingVoucher?.date || defaultDate);
  const [voucherNumber, setVoucherNumber] = useState<string>('');
  const [refNo, setRefNo] = useState<string>('');
  const [isInterState, setIsInterState] = useState<boolean>(
    editingVoucher?.isInterState || false
  );
  const [roundOffEnabled, setRoundOffEnabled] = useState<boolean>(true);
  const [narration, setNarration] = useState<string>('');
  const [partyLedgerId, setPartyLedgerId] = useState<string>(
    editingVoucher?.partyLedgerId || ''
  );
  const [accountLedgerId, setAccountLedgerId] = useState<string>('');
  const [primaryLedgerId, setPrimaryLedgerId] = useState<string>('');
  const [itemMode, setItemMode] = useState<boolean>(
    editingVoucher
      ? editingVoucher.inventoryLines.length > 0
      : initialType === 'Sales' ||
          initialType === 'Purchase' ||
          initialType === 'Credit Note' ||
          initialType === 'Debit Note'
  );
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [draftEntries, setDraftEntries] = useState<DraftEntry[]>([]);
  const [previewSnapshot, setPreviewSnapshot] =
    useState<InvoicePreviewSnapshot | null>(null);

  // Quick Master Creation (Alt+C) inside Voucher Entry
  const [quickLedgerOpen, setQuickLedgerOpen] = useState(false);
  const [qlName, setQlName] = useState('');
  const [qlGroup, setQlGroup] = useState<LedgerGroup>('Sundry Debtors');
  const [qlOpening, setQlOpening] = useState('0');
  const [qlSide, setQlSide] = useState<BalanceSide>('Dr');
  const [qlGstin, setQlGstin] = useState('');

  const [quickItemOpen, setQuickItemOpen] = useState(false);
  const [qiName, setQiName] = useState('');
  const [qiUnit, setQiUnit] = useState('Pcs');
  const [qiHsn, setQiHsn] = useState('');
  const [qiGst, setQiGst] = useState('18');
  const [qiRate, setQiRate] = useState('0');

  const isInventoryType =
    voucherType === 'Sales' ||
    voucherType === 'Purchase' ||
    voucherType === 'Credit Note' ||
    voucherType === 'Debit Note';

  const isOutputGst = voucherType === 'Sales' || voucherType === 'Credit Note';

  // Sync voucherType when parent F4-F9 / Alt+F5 / Alt+F6 changes initialType
  useEffect(() => {
    if (!editingVoucher) {
      setVoucherType(initialType);
    }
  }, [initialType, editingVoucher]);

  // Sync working date (F2) for new vouchers
  useEffect(() => {
    if (!editingVoucher) {
      setDate(defaultDate);
    }
  }, [defaultDate, editingVoucher]);

  const cashBankLedgers = useMemo(
    () =>
      ledgers.filter(
        (l) => l.group === 'Cash-in-Hand' || l.group === 'Bank Accounts'
      ),
    [ledgers]
  );

  const taxLedgers = useMemo(
    () => ledgers.filter((l) => l.group === 'Duties & Taxes'),
    [ledgers]
  );

  const partyOptions = useMemo(() => {
    const wantsDebtor = voucherType === 'Sales' || voucherType === 'Credit Note';
    const preferredGroups = wantsDebtor
      ? new Set(['Sundry Debtors', 'Cash-in-Hand', 'Bank Accounts'])
      : new Set(['Sundry Creditors', 'Cash-in-Hand', 'Bank Accounts']);
    return [...ledgers].sort((a, b) => {
      const aPref = preferredGroups.has(a.group) ? 0 : 1;
      const bPref = preferredGroups.has(b.group) ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      return a.name.localeCompare(b.name);
    });
  }, [ledgers, voucherType]);

  const accountOptions = useMemo(() => {
    const preferredGroup = isOutputGst ? 'Sales Accounts' : 'Purchase Accounts';
    return [...ledgers].sort((a, b) => {
      const aPref = a.group === preferredGroup ? 0 : 1;
      const bPref = b.group === preferredGroup ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      return a.name.localeCompare(b.name);
    });
  }, [ledgers, isOutputGst]);

  const balanceMap = useMemo(() => {
    const map = new Map<string, LedgerBalanceSummary>();
    for (const b of balances) {
      map.set(b.ledger.id, b);
    }
    return map;
  }, [balances]);

  const stockMap = useMemo(() => {
    const map = new Map<string, StockSummaryRow>();
    for (const r of stockRows) {
      map.set(r.item.id, r);
    }
    return map;
  }, [stockRows]);

  const renderLedgerBalanceHint = (ledgerId: string) => {
    const b = balanceMap.get(ledgerId);
    if (!b) return null;
    const isNegCash = b.ledger.group === 'Cash-in-Hand' && b.closingSigned < 0;
    return (
      <p
        className={`mt-1 font-mono text-[11px] ${
          isNegCash
            ? 'font-semibold text-red-600 dark:text-red-400'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        Cur Bal: {formatAmount(b.closingAmount, sym)} {b.closingSide}
        {isNegCash ? ' (Negative)' : ''}
      </p>
    );
  };

  const resetForVoucherType = useCallback(
    (vType: VoucherType, vList: Voucher[]) => {
      const prefixMap: Record<VoucherType, string> = {
        Sales: 'INV-26-27',
        Purchase: 'PUR-26-27',
        Receipt: 'RCP-26-27',
        Payment: 'PMT-26-27',
        Contra: 'CNT-26-27',
        Journal: 'JRN-26-27',
        'Credit Note': 'CN-26-27',
        'Debit Note': 'DN-26-27',
      };
      const count = vList.filter((v) => v.voucherType === vType).length + 1;
      setVoucherNumber(`${prefixMap[vType]}/${String(count).padStart(4, '0')}`);
      setRefNo('');
      setNarration('');
      setIsInterState(false);
      setRoundOffEnabled(true);

      if (
        vType === 'Sales' ||
        vType === 'Purchase' ||
        vType === 'Credit Note' ||
        vType === 'Debit Note'
      ) {
        const wantsDebtor = vType === 'Sales' || vType === 'Credit Note';
        const defaultAcct = ledgers.find((l) =>
          wantsDebtor
            ? l.group === 'Sales Accounts'
            : l.group === 'Purchase Accounts'
        );
        setPartyLedgerId('');
        setAccountLedgerId(defaultAcct?.id || '');
        setItemMode(true);
        setDraftLines([
          {
            itemId: '',
            customName: '',
            hsnCode: '',
            unit: 'Pcs',
            qty: 1,
            rate: 0,
            discountPct: 0,
            gstRate: 18,
          },
        ]);
      } else if (vType === 'Receipt' || vType === 'Payment' || vType === 'Contra') {
        setItemMode(false);
        const bankOrCash = cashBankLedgers[0]?.id || ledgers[0]?.id || '';
        const other =
          vType === 'Contra'
            ? cashBankLedgers.find((l) => l.id !== bankOrCash)?.id || ''
            : ledgers.find(
                (l) =>
                  l.id !== bankOrCash &&
                  l.group !== 'Cash-in-Hand' &&
                  l.group !== 'Bank Accounts'
              )?.id ||
              ledgers.find((l) => l.id !== bankOrCash)?.id ||
              '';
        setPrimaryLedgerId(bankOrCash);
        setDraftEntries([
          {
            ledgerId: other,
            type: vType === 'Receipt' || vType === 'Contra' ? 'Cr' : 'Dr',
            amount: 0,
          },
        ]);
      } else {
        setItemMode(false);
        setDraftEntries([
          { ledgerId: ledgers[0]?.id || '', type: 'Dr', amount: 0 },
          { ledgerId: ledgers[1]?.id || ledgers[0]?.id || '', type: 'Cr', amount: 0 },
        ]);
      }
    },
    [ledgers, cashBankLedgers]
  );

  // Sync defaults when voucherType or editingVoucher changes
  useEffect(() => {
    if (editingVoucher) {
      const parsed = extractRefFromNarration(editingVoucher.narration);
      setVoucherType(editingVoucher.voucherType);
      setDate(editingVoucher.date);
      setVoucherNumber(editingVoucher.voucherNumber);
      setIsInterState(editingVoucher.isInterState);
      setRefNo(parsed.refNo);
      setNarration(parsed.cleanNarration);
      setPartyLedgerId(editingVoucher.partyLedgerId);

      if (editingVoucher.inventoryLines.length > 0) {
        setItemMode(true);
        setDraftLines(
          editingVoucher.inventoryLines.map((l) => {
            const matched = stockItems.find((s) => s.id === l.itemId);
            return {
              itemId: matched ? matched.id : '',
              customName: matched && matched.name === l.itemName ? '' : l.itemName,
              hsnCode: matched?.hsnCode || '',
              unit: l.unit || matched?.unit || 'Pcs',
              qty: l.qty,
              rate: l.rate,
              discountPct: l.discountPct,
              gstRate: l.gstRate,
            };
          })
        );
        const acctEntry = editingVoucher.entries.find(
          (e) =>
            e.ledgerId !== editingVoucher.partyLedgerId &&
            !taxLedgers.some((t) => t.id === e.ledgerId)
        );
        setAccountLedgerId(acctEntry?.ledgerId || '');
      } else {
        setItemMode(false);
        if (
          editingVoucher.voucherType === 'Receipt' ||
          editingVoucher.voucherType === 'Payment' ||
          editingVoucher.voucherType === 'Contra'
        ) {
          const primarySide: BalanceSide =
            editingVoucher.voucherType === 'Receipt' ||
            editingVoucher.voucherType === 'Contra'
              ? 'Dr'
              : 'Cr';
          const primaryEntry =
            editingVoucher.entries.find((e) => e.type === primarySide) ||
            editingVoucher.entries[0];
          const counterEntries = editingVoucher.entries.filter(
            (e) => e !== primaryEntry
          );
          setPrimaryLedgerId(primaryEntry?.ledgerId || '');
          setDraftEntries(
            counterEntries.length > 0
              ? counterEntries.map((e) => ({
                  ledgerId: e.ledgerId,
                  type: e.type,
                  amount: e.amount,
                }))
              : [{ ledgerId: '', type: primarySide === 'Dr' ? 'Cr' : 'Dr', amount: 0 }]
          );
        } else {
          setDraftEntries(
            editingVoucher.entries.map((e) => ({
              ledgerId: e.ledgerId,
              type: e.type,
              amount: e.amount,
            }))
          );
        }
      }
      return;
    }

    resetForVoucherType(voucherType, vouchers);
  }, [voucherType, editingVoucher, ledgers.length]);

  const calculatedLines: InventoryLine[] = useMemo(() => {
    return draftLines.map((line, idx) => {
      const item = stockItems.find((s) => s.id === line.itemId);
      const resolvedName = line.customName.trim() || item?.name || '';
      const resolvedId = item
        ? item.id
        : resolvedName
          ? `custom_item_${idx + 1}`
          : '';
      const resolvedUnit = line.unit.trim() || item?.unit || 'Pcs';
      const gross = round2((Number(line.qty) || 0) * (Number(line.rate) || 0));
      const disc = round2(gross * ((Number(line.discountPct) || 0) / 100));
      const taxableAmount = round2(Math.max(0, gross - disc));
      const taxAmount = round2(taxableAmount * ((Number(line.gstRate) || 0) / 100));
      const total = round2(taxableAmount + taxAmount);
      return {
        itemId: resolvedId,
        itemName: resolvedName || 'Item',
        unit: resolvedUnit,
        qty: Number(line.qty) || 0,
        rate: Number(line.rate) || 0,
        discountPct: Number(line.discountPct) || 0,
        gstRate: Number(line.gstRate) || 0,
        taxableAmount,
        taxAmount,
        total,
      };
    });
  }, [draftLines, stockItems]);

  const itemTotals = useMemo(() => {
    const taxable = round2(
      calculatedLines.reduce((s, l) => s + l.taxableAmount, 0)
    );
    const tax = round2(calculatedLines.reduce((s, l) => s + l.taxAmount, 0));
    const rawGrand = round2(taxable + tax);
    const grand = roundOffEnabled ? Math.round(rawGrand) : rawGrand;
    const roundOff = round2(grand - rawGrand);
    const cgst = round2(tax / 2);
    const sgst = round2(tax - cgst);
    return { taxable, tax, cgst, sgst, rawGrand, roundOff, grand };
  }, [calculatedLines, roundOffEnabled]);

  const journalTotals = useMemo(() => {
    if (voucherType === 'Receipt' || voucherType === 'Payment' || voucherType === 'Contra') {
      const sum = round2(
        draftEntries.reduce((s, e) => s + (Number(e.amount) || 0), 0)
      );
      return { dr: sum, cr: sum, diff: 0 };
    }
    const dr = round2(
      draftEntries
        .filter((e) => e.type === 'Dr')
        .reduce((s, e) => s + (Number(e.amount) || 0), 0)
    );
    const cr = round2(
      draftEntries
        .filter((e) => e.type === 'Cr')
        .reduce((s, e) => s + (Number(e.amount) || 0), 0)
    );
    return { dr, cr, diff: round2(dr - cr) };
  }, [draftEntries, voucherType]);

  // TallyPrime Validation + Soft Warning Generator
  const validateAndBuildVoucher = useCallback((): {
    payload: Omit<Voucher, 'id' | 'ownerId' | 'companyId'>;
    warning?: string;
    preview: InvoicePreviewSnapshot;
  } | null => {
    if (ledgers.length < 2) {
      onShowError(
        'Cannot pass a double-entry voucher with fewer than 2 ledgers. Create ledgers in Chart of Accounts first (or click + New Party / Alt+C).',
        'Insufficient Ledgers'
      );
      return null;
    }

    const cleanVchNo = voucherNumber.trim();
    if (!cleanVchNo) {
      onShowError('Voucher Number cannot be blank.', 'Invalid Voucher Number');
      return null;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      onShowError('Please enter a valid Voucher Date.', 'Invalid Date');
      return null;
    }

    const duplicateVch = vouchers.find(
      (v) =>
        v.id !== editingVoucher?.id &&
        v.voucherType === voucherType &&
        v.voucherNumber.trim().toLowerCase() === cleanVchNo.toLowerCase()
    );
    if (duplicateVch) {
      onShowError(
        `Duplicate Voucher Number! '${cleanVchNo}' already exists in ${voucherType} Register.`,
        'Duplicate Voucher No.'
      );
      return null;
    }

    const warnings: string[] = [];

    if (company.financialYearStart && date < company.financialYearStart) {
      warnings.push(
        `Date (${date}) is earlier than Books Beginning date (${company.financialYearStart}).`
      );
    }

    const combinedNarration = refNo.trim()
      ? `[Ref: ${refNo.trim()}]${narration.trim() ? ` ${narration.trim()}` : ''}`
      : narration.trim();

    let payload: Omit<Voucher, 'id' | 'ownerId' | 'companyId'>;
    let preview: InvoicePreviewSnapshot;

    if (itemMode && isInventoryType) {
      const party = ledgers.find((l) => l.id === partyLedgerId);
      const acct = ledgers.find((l) => l.id === accountLedgerId);
      if (!party) {
        onShowError('Party A/c Name cannot be blank.', 'Missing Party Ledger');
        return null;
      }
      if (!acct) {
        onShowError(
          `Please select ${isOutputGst ? 'Sales' : 'Purchase'} Ledger.`,
          'Missing Account Ledger'
        );
        return null;
      }
      if (party.id === acct.id) {
        onShowError('Party Account and Sales/Purchase Ledger cannot be the same.');
        return null;
      }

      for (let i = 0; i < draftLines.length; i++) {
        const raw = draftLines[i];
        const calc = calculatedLines[i];
        const hasName = Boolean(raw.itemId || raw.customName.trim());
        if (!hasName || !calc.itemId) {
          onShowError(
            `Row #${i + 1}: Select a Stock Item or type a custom service/item name.`,
            'Missing Item Name'
          );
          return null;
        }
        if (calc.qty <= 0) {
          onShowError(`Row #${i + 1}: Quantity must be greater than zero.`);
          return null;
        }
      }

      if (itemTotals.grand <= 0) {
        onShowError('Grand Total must be greater than zero.');
        return null;
      }

      if (itemTotals.tax > 0 && taxLedgers.length === 0) {
        onShowError(
          'GST tax amount is calculated, but no "Duties & Taxes" ledger (CGST/SGST/IGST) exists in this company. Press Alt+C to create a GST ledger.',
          'Missing Duties & Taxes Ledger'
        );
        return null;
      }

      // Check Negative Stock for outward movements (Sales / Debit Note)
      if (voucherType === 'Sales' || voucherType === 'Debit Note') {
        const qtyByItem = new Map<string, number>();
        for (let i = 0; i < draftLines.length; i++) {
          const rawId = draftLines[i].itemId;
          if (!rawId) continue;
          qtyByItem.set(rawId, (qtyByItem.get(rawId) || 0) + calculatedLines[i].qty);
        }
        for (const [itemId, outQty] of qtyByItem.entries()) {
          const row = stockMap.get(itemId);
          if (row) {
            const existingOut =
              editingVoucher &&
              (editingVoucher.voucherType === 'Sales' ||
                editingVoucher.voucherType === 'Debit Note')
                ? editingVoucher.inventoryLines
                    .filter((l) => l.itemId === itemId)
                    .reduce((s, l) => s + l.qty, 0)
                : 0;
            const available = round2(row.closingQty + existingOut);
            if (outQty > available) {
              warnings.push(
                `Negative Stock! '${row.item.name}' has ${available} ${row.item.unit} available, issuing ${outQty} ${row.item.unit}.`
              );
            }
          }
        }
      }

      const entries: VoucherEntry[] = [];
      const isPartyDr = voucherType === 'Sales' || voucherType === 'Debit Note';
      const partySide: BalanceSide = isPartyDr ? 'Dr' : 'Cr';
      const acctSide: BalanceSide = isPartyDr ? 'Cr' : 'Dr';

      entries.push({
        ledgerId: party.id,
        ledgerName: party.name,
        type: partySide,
        amount: itemTotals.grand,
      });

      const roundOffLedger = ledgers.find((l) =>
        l.name.toLowerCase().includes('round')
      );
      const acctCreditOrDebit =
        roundOffLedger || itemTotals.taxable + itemTotals.roundOff <= 0
          ? itemTotals.taxable
          : round2(itemTotals.taxable + itemTotals.roundOff);

      if (itemTotals.tax > 0 && taxLedgers.length > 0) {
        entries.push({
          ledgerId: acct.id,
          ledgerName: acct.name,
          type: acctSide,
          amount: acctCreditOrDebit,
        });

        if (isInterState) {
          const igstLedger =
            taxLedgers.find((t) => t.name.toLowerCase().includes('igst')) ||
            taxLedgers[0];
          entries.push({
            ledgerId: igstLedger.id,
            ledgerName: igstLedger.name,
            type: acctSide,
            amount: itemTotals.tax,
          });
        } else {
          const cgstLedger =
            taxLedgers.find((t) => t.name.toLowerCase().includes('cgst')) ||
            taxLedgers[0];
          const sgstLedger =
            taxLedgers.find((t) => t.name.toLowerCase().includes('sgst')) ||
            taxLedgers[0];
          if (cgstLedger.id === sgstLedger.id) {
            entries.push({
              ledgerId: cgstLedger.id,
              ledgerName: cgstLedger.name,
              type: acctSide,
              amount: itemTotals.tax,
            });
          } else {
            entries.push({
              ledgerId: cgstLedger.id,
              ledgerName: cgstLedger.name,
              type: acctSide,
              amount: itemTotals.cgst,
            });
            entries.push({
              ledgerId: sgstLedger.id,
              ledgerName: sgstLedger.name,
              type: acctSide,
              amount: itemTotals.sgst,
            });
          }
        }
      } else {
        entries.push({
          ledgerId: acct.id,
          ledgerName: acct.name,
          type: acctSide,
          amount: roundOffLedger ? itemTotals.rawGrand : itemTotals.grand,
        });
      }

      if (roundOffLedger && Math.abs(itemTotals.roundOff) > 0.001) {
        const roSide: BalanceSide =
          itemTotals.roundOff > 0 ? acctSide : partySide;
        entries.push({
          ledgerId: roundOffLedger.id,
          ledgerName: roundOffLedger.name,
          type: roSide,
          amount: Math.abs(itemTotals.roundOff),
        });
      }

      payload = {
        voucherNumber: cleanVchNo,
        voucherType,
        date,
        partyLedgerId: party.id,
        partyName: party.name,
        narration: combinedNarration.slice(0, 500),
        totalAmount: itemTotals.grand,
        taxAmount: itemTotals.tax,
        isInterState,
        entries,
        inventoryLines: calculatedLines,
      };

      preview = {
        voucherNumber: cleanVchNo,
        voucherType,
        date,
        partyName: party.name,
        partyGstin: party.gstin,
        partyAddress: party.address,
        refNo: refNo.trim(),
        isInterState,
        lines: calculatedLines,
        taxable: itemTotals.taxable,
        tax: itemTotals.tax,
        roundOff: itemTotals.roundOff,
        grand: itemTotals.grand,
        narration: narration.trim(),
      };
    } else if (
      voucherType === 'Receipt' ||
      voucherType === 'Payment' ||
      voucherType === 'Contra'
    ) {
      const primary = ledgers.find((l) => l.id === primaryLedgerId);
      if (!primary) {
        onShowError(
          `Please select the ${voucherType === 'Contra' ? 'Destination Cash/Bank' : 'Cash or Bank'} Account.`,
          'Missing Account'
        );
        return null;
      }
      if (
        voucherType === 'Contra' &&
        primary.group !== 'Cash-in-Hand' &&
        primary.group !== 'Bank Accounts'
      ) {
        onShowError(
          'Contra Voucher (F4) allows only Cash-in-Hand or Bank Accounts.',
          'Invalid Contra Ledger'
        );
        return null;
      }

      const validLines = draftEntries.filter((e) => e.ledgerId && e.amount > 0);
      if (validLines.length === 0) {
        onShowError('Enter at least one Particulars account with an amount greater than zero.');
        return null;
      }

      for (const line of validLines) {
        if (line.ledgerId === primary.id) {
          onShowError(
            `Cannot debit and credit the same account ('${primary.name}') in a ${voucherType} voucher.`,
            'Same Ledger Error'
          );
          return null;
        }
        if (voucherType === 'Contra') {
          const counter = ledgers.find((l) => l.id === line.ledgerId);
          if (
            counter &&
            counter.group !== 'Cash-in-Hand' &&
            counter.group !== 'Bank Accounts'
          ) {
            onShowError(
              `Ledger '${counter.name}' is under '${counter.group}'. Contra vouchers only allow Cash or Bank transfers (use Payment/Receipt instead).`,
              'Invalid Contra Account'
            );
            return null;
          }
        }
      }

      const total = round2(validLines.reduce((s, e) => s + Number(e.amount), 0));
      const primarySide: BalanceSide =
        voucherType === 'Receipt' || voucherType === 'Contra' ? 'Dr' : 'Cr';
      const counterSide: BalanceSide = primarySide === 'Dr' ? 'Cr' : 'Dr';

      const entries: VoucherEntry[] = [
        {
          ledgerId: primary.id,
          ledgerName: primary.name,
          type: primarySide,
          amount: total,
        },
        ...validLines.map((line) => {
          const led = ledgers.find((l) => l.id === line.ledgerId);
          return {
            ledgerId: line.ledgerId,
            ledgerName: led?.name || 'Account',
            type: counterSide,
            amount: round2(Number(line.amount)),
          };
        }),
      ];

      const firstParty = ledgers.find((l) => l.id === validLines[0].ledgerId);
      payload = {
        voucherNumber: cleanVchNo,
        voucherType,
        date,
        partyLedgerId: firstParty?.id || primary.id,
        partyName: firstParty?.name || primary.name,
        narration: combinedNarration.slice(0, 500),
        totalAmount: total,
        taxAmount: 0,
        isInterState: false,
        entries,
        inventoryLines: [],
      };
      preview = {
        voucherNumber: cleanVchNo,
        voucherType,
        date,
        partyName: payload.partyName,
        partyGstin: firstParty?.gstin || '',
        partyAddress: firstParty?.address || '',
        refNo: '',
        isInterState: false,
        lines: [],
        taxable: total,
        tax: 0,
        roundOff: 0,
        grand: total,
        narration: narration.trim(),
      };
    } else {
      const valid = draftEntries.filter((e) => e.ledgerId && e.amount > 0);
      if (valid.length < 2) {
        onShowError(
          'A double-entry accounting voucher requires at least 2 ledger lines with amounts > 0.',
          'Incomplete Voucher'
        );
        return null;
      }
      if (Math.abs(journalTotals.diff) > 0.01) {
        onShowError(
          `Voucher Totals do not match! Debit (${formatAmount(journalTotals.dr, sym)}) ≠ Credit (${formatAmount(journalTotals.cr, sym)}). Difference: ${formatAmount(Math.abs(journalTotals.diff), sym)}.`,
          'Debit / Credit Mismatch'
        );
        return null;
      }

      const entries: VoucherEntry[] = valid.map((e) => ({
        ledgerId: e.ledgerId,
        ledgerName: ledgers.find((l) => l.id === e.ledgerId)?.name || 'Account',
        type: e.type,
        amount: round2(Number(e.amount)),
      }));
      const partyLed =
        ledgers.find((l) => l.id === partyLedgerId) ||
        ledgers.find((l) => l.id === entries[0].ledgerId);

      payload = {
        voucherNumber: cleanVchNo,
        voucherType,
        date,
        partyLedgerId: partyLed?.id || '',
        partyName: partyLed?.name || entries[0].ledgerName,
        narration: combinedNarration.slice(0, 500),
        totalAmount: journalTotals.dr,
        taxAmount: 0,
        isInterState,
        entries,
        inventoryLines: [],
      };
      preview = {
        voucherNumber: cleanVchNo,
        voucherType,
        date,
        partyName: payload.partyName,
        partyGstin: partyLed?.gstin || '',
        partyAddress: partyLed?.address || '',
        refNo: '',
        isInterState,
        lines: [],
        taxable: journalTotals.dr,
        tax: 0,
        roundOff: 0,
        grand: journalTotals.dr,
        narration: narration.trim(),
      };
    }

    // Check Negative Cash across all Cash-in-Hand entries affected by this voucher
    for (const e of payload.entries) {
      const bal = balanceMap.get(e.ledgerId);
      if (bal && bal.ledger.group === 'Cash-in-Hand') {
        const prevSigned = editingVoucher
          ? editingVoucher.entries
              .filter((old) => old.ledgerId === e.ledgerId)
              .reduce((acc, old) => acc + (old.type === 'Dr' ? old.amount : -old.amount), 0)
          : 0;
        const delta = e.type === 'Dr' ? e.amount : -e.amount;
        const projected = round2(bal.closingSigned - prevSigned + delta);
        if (projected < 0) {
          warnings.push(
            `Negative Cash! '${bal.ledger.name}' closing balance will become -${formatAmount(Math.abs(projected), sym)}.`
          );
        }
      }
    }

    return {
      payload,
      warning: warnings.length > 0 ? warnings.join(' ') : undefined,
      preview,
    };
  }, [
    ledgers,
    voucherNumber,
    date,
    vouchers,
    editingVoucher,
    voucherType,
    company.financialYearStart,
    refNo,
    narration,
    itemMode,
    isInventoryType,
    partyLedgerId,
    accountLedgerId,
    isOutputGst,
    draftLines,
    calculatedLines,
    itemTotals,
    taxLedgers,
    stockMap,
    isInterState,
    primaryLedgerId,
    draftEntries,
    journalTotals,
    sym,
    balanceMap,
    onShowError,
  ]);

  const executeSave = useCallback(
    async (
      payload: Omit<Voucher, 'id' | 'ownerId' | 'companyId'>,
      openPrintAfter?: InvoicePreviewSnapshot
    ) => {
      await onSaveVoucher(payload, editingVoucher?.id);
      if (openPrintAfter) {
        setPreviewSnapshot(openPrintAfter);
      }
      if (!editingVoucher) {
        const simulatedNext = [
          ...vouchers,
          { ...payload, id: 'temp', ownerId: '', companyId: company.id },
        ];
        resetForVoucherType(voucherType, simulatedNext);
      }
    },
    [onSaveVoucher, editingVoucher, vouchers, company.id, resetForVoucherType, voucherType]
  );

  const triggerConfirmAccept = useCallback(
    (openPrintAfter = false) => {
      const result = validateAndBuildVoucher();
      if (!result) return;
      onRequestConfirm({
        title: editingVoucher ? 'Alter Voucher — Accept?' : 'Voucher Creation — Accept?',
        message: `Accept ${result.payload.voucherType} Voucher ${result.payload.voucherNumber} for ${formatAmount(result.payload.totalAmount, sym)}?`,
        warning: result.warning,
        confirmLabel: 'Yes (Y)',
        cancelLabel: 'No (N)',
        variant: 'accept',
        onConfirm: () =>
          executeSave(result.payload, openPrintAfter ? result.preview : undefined),
      });
    },
    [validateAndBuildVoucher, onRequestConfirm, editingVoucher, sym, executeSave]
  );

  const triggerFastSave = useCallback(() => {
    const result = validateAndBuildVoucher();
    if (!result) return;
    if (result.warning) {
      onRequestConfirm({
        title: 'Accounting Warning — Accept?',
        message: `Save ${result.payload.voucherType} ${result.payload.voucherNumber}?`,
        warning: result.warning,
        confirmLabel: 'Accept (Y)',
        cancelLabel: 'Cancel (N)',
        variant: 'accept',
        onConfirm: () => executeSave(result.payload),
      });
      return;
    }
    void executeSave(result.payload);
  }, [validateAndBuildVoucher, onRequestConfirm, executeSave]);

  // Voucher Keyboard Shortcuts: Ctrl+A (Fast Accept), Ctrl+H (Mode), Alt+C (Quick Master), Alt+D (Delete)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (quickLedgerOpen || quickItemOpen || previewSnapshot) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setQuickLedgerOpen(false);
          setQuickItemOpen(false);
          setPreviewSnapshot(null);
        }
        return;
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        e.stopPropagation();
        triggerFastSave();
        return;
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'h' && isInventoryType) {
        e.preventDefault();
        e.stopPropagation();
        setItemMode((v) => !v);
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        e.stopPropagation();
        if (itemMode && isInventoryType) {
          setQuickItemOpen(true);
        } else {
          setQlGroup(isOutputGst ? 'Sundry Debtors' : 'Sundry Creditors');
          setQlSide(isOutputGst ? 'Dr' : 'Cr');
          setQuickLedgerOpen(true);
        }
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 'd' && editingVoucher && onDeleteVoucher) {
        e.preventDefault();
        e.stopPropagation();
        onRequestConfirm({
          title: 'Delete Voucher?',
          message: `Permanently delete ${editingVoucher.voucherType} voucher ${editingVoucher.voucherNumber}?`,
          confirmLabel: 'Delete (Y)',
          cancelLabel: 'Cancel (N)',
          variant: 'delete',
          onConfirm: () => onDeleteVoucher(editingVoucher.id),
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    quickLedgerOpen,
    quickItemOpen,
    previewSnapshot,
    triggerFastSave,
    itemMode,
    isInventoryType,
    isOutputGst,
    editingVoucher,
    onDeleteVoucher,
    onRequestConfirm,
  ]);

  // TallyPrime Enter-key focus advance across form fields
  const handleEnterAdvance = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter') return;
    const target = e.target as HTMLElement;
    if (target.dataset.tallyLastField === 'true') {
      if (target.tagName === 'TEXTAREA' && e.shiftKey) return;
      e.preventDefault();
      triggerConfirmAccept(false);
      return;
    }
    if (target.tagName === 'INPUT' || target.tagName === 'SELECT') {
      e.preventDefault();
      const formEl = formRef.current;
      if (!formEl) return;
      const focusables = Array.from(
        formEl.querySelectorAll<HTMLElement>(
          'input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
        )
      );
      const idx = focusables.indexOf(target);
      if (idx >= 0 && idx < focusables.length - 1) {
        focusables[idx + 1].focus();
      } else {
        triggerConfirmAccept(false);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerConfirmAccept(false);
  };

  const handleQuickLedgerSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = qlName.trim();
    if (!trimmed) {
      onShowError('Ledger Name cannot be blank.');
      return;
    }
    if (ledgers.some((l) => l.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      onShowError(`Ledger '${trimmed}' already exists!`, 'Duplicate Ledger Name');
      return;
    }
    if (!isValidGstinFormat(qlGstin)) {
      onShowError('Invalid GSTIN format. Must be a valid 15-character GSTIN.', 'Invalid GSTIN');
      return;
    }
    const createdId = await onQuickCreateLedger({
      name: trimmed,
      group: qlGroup,
      openingBalance: Math.max(0, Number(qlOpening) || 0),
      openingType: qlSide,
      gstin: qlGstin.trim().toUpperCase(),
      phone: '',
      address: '',
    });
    if (createdId && isInventoryType) {
      if (qlGroup === 'Sales Accounts' || qlGroup === 'Purchase Accounts') {
        setAccountLedgerId(createdId);
      } else {
        setPartyLedgerId(createdId);
      }
    }
    setQlName('');
    setQlOpening('0');
    setQlGstin('');
    setQuickLedgerOpen(false);
  };

  const handleQuickStockSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = qiName.trim();
    if (!trimmed) {
      onShowError('Stock Item Name cannot be blank.');
      return;
    }
    if (stockItems.some((s) => s.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      onShowError(`Stock Item '${trimmed}' already exists!`, 'Duplicate Stock Item');
      return;
    }
    const rateNum = Math.max(0, Number(qiRate) || 0);
    const gstNum = Math.min(100, Math.max(0, Number(qiGst) || 0));
    const createdId = await onQuickCreateStockItem({
      name: trimmed,
      sku: '',
      unit: qiUnit || 'Pcs',
      hsnCode: qiHsn.trim(),
      gstRate: gstNum,
      openingQty: 0,
      openingRate: rateNum,
      reorderLevel: 5,
    });
    if (createdId) {
      setDraftLines((prev) => [
        ...prev,
        {
          itemId: createdId,
          customName: '',
          hsnCode: qiHsn.trim(),
          unit: qiUnit || 'Pcs',
          qty: 1,
          rate: rateNum,
          discountPct: 0,
          gstRate: gstNum,
        },
      ]);
    }
    setQiName('');
    setQiHsn('');
    setQiRate('0');
    setQuickItemOpen(false);
  };

  const addEmptyRow = () => {
    setDraftLines((prev) => [
      ...prev,
      {
        itemId: '',
        customName: '',
        hsnCode: '',
        unit: 'Pcs',
        qty: 1,
        rate: 0,
        discountPct: 0,
        gstRate: 18,
      },
    ]);
  };

  const openNewPartyModal = () => {
    const defaultGroup: LedgerGroup = isOutputGst ? 'Sundry Debtors' : 'Sundry Creditors';
    setQlGroup(defaultGroup);
    setQlSide(getDefaultSideForGroup(defaultGroup));
    setQuickLedgerOpen(true);
  };

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      onKeyDown={handleEnterAdvance}
      className="flex flex-1 flex-col bg-[#F4F2E6] dark:bg-[#0B111B]"
    >
      {/* Green / Voucher Header Bar (matches TallyPrime Voucher Strip) */}
      <div
        className={`no-print flex flex-wrap items-center justify-between gap-2.5 px-4 py-2 text-white ${VOUCHER_HEADER_COLORS[voucherType]}`}
      >
        <div className="flex items-center gap-2.5">
          <h2 className="font-display text-sm font-bold tracking-tight whitespace-nowrap">
            {editingVoucher ? `${voucherType} Alteration` : `${voucherType} Voucher`}
          </h2>
          <label className="flex items-center gap-1.5 text-xs text-white/85">
            <span>No.</span>
            <input
              type="text"
              required
              maxLength={40}
              value={voucherNumber}
              onChange={(e) => setVoucherNumber(e.target.value)}
              aria-label="Voucher Number"
              className="w-36 rounded-xs border border-white/25 bg-white/10 px-2.5 py-0.5 font-mono text-xs font-medium text-white placeholder:text-white/50 focus:border-amber-200 focus:bg-white/20 focus:outline-none"
            />
          </label>
        </div>

        {/* Voucher Type Switcher Tabs + Working Date */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {HEADER_TABS.map((tab) => {
              const active = voucherType === tab.type;
              return (
                <button
                  key={tab.type}
                  type="button"
                  disabled={!!editingVoucher}
                  onClick={() => setVoucherType(tab.type)}
                  title={`${tab.type} (${VOUCHER_SHORTCUTS[tab.type]})`}
                  className={`rounded-xs px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#F3E2A2] text-slate-900 shadow-xs'
                      : 'bg-white/12 text-white hover:bg-white/22'
                  } disabled:opacity-60`}
                >
                  {tab.shortLabel}
                </button>
              );
            })}
          </div>

          <label className="flex items-center gap-1.5 text-xs font-medium text-white/90 ml-1">
            <span>Date:</span>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Voucher Date"
              className="rounded-xs bg-white px-2.5 py-1 font-mono text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
          </label>
        </div>
      </div>

      {/* Main Voucher Canvas */}
      <div className="flex-1 space-y-4 p-4 sm:p-5">
        {itemMode && isInventoryType ? (
          <>
            {/* Top 4-Column Party, Ledger, GST Type, Ref/PO Card */}
            <div className="rounded-sm border border-[#DCD7C2] bg-[#FCFBF4] p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-12 items-start">
                <div className="lg:col-span-4">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Party A/c Name *
                    </label>
                    <button
                      type="button"
                      onClick={openNewPartyModal}
                      className="text-xs font-semibold text-[#1F4E78] hover:underline dark:text-sky-400"
                    >
                      + New Party
                    </button>
                  </div>
                  <select
                    required
                    value={partyLedgerId}
                    onChange={(e) => setPartyLedgerId(e.target.value)}
                    className="mt-1.5 w-full rounded-xs border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  >
                    <option value="">-- Select Customer / Supplier / Cash --</option>
                    {partyOptions.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.group})
                      </option>
                    ))}
                  </select>
                  {renderLedgerBalanceHint(partyLedgerId)}
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {isOutputGst ? 'Sales Ledger *' : 'Purchase Ledger *'}
                  </label>
                  <select
                    required
                    value={accountLedgerId}
                    onChange={(e) => setAccountLedgerId(e.target.value)}
                    className="mt-1.5 w-full rounded-xs border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  >
                    <option value="">
                      {isOutputGst ? '-- Select Sales Account --' : '-- Select Purchase Account --'}
                    </option>
                    {accountOptions.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  {renderLedgerBalanceHint(accountLedgerId)}
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                    GST Tax Type
                  </label>
                  <select
                    value={isInterState ? 'inter' : 'intra'}
                    onChange={(e) => setIsInterState(e.target.value === 'inter')}
                    className="mt-1.5 w-full rounded-xs border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1F4E78] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="intra">CGST + SGST (Local)</option>
                    <option value="inter">IGST (Inter-State)</option>
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Ref / PO No.
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={refNo}
                    onChange={(e) => setRefNo(e.target.value)}
                    placeholder="Optional"
                    className="mt-1.5 w-full rounded-xs border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
              </div>
            </div>

            {/* Name of Item & Billing Particulars Table Card */}
            <div className="overflow-hidden rounded-sm border border-[#DCD7C2] bg-[#FCFBF4] dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD7C2] bg-[#F5F2E4] px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/70">
                <div className="flex items-center gap-3">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Name of Item &amp; Billing Particulars
                  </h3>
                  <button
                    type="button"
                    onClick={() => setItemMode(false)}
                    className="text-[11px] font-medium text-slate-500 hover:text-[#1F4E78] hover:underline dark:text-slate-400 dark:hover:text-sky-400"
                  >
                    Ctrl+H: Accounting Mode
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setQuickItemOpen(true)}
                    className="text-xs font-semibold text-[#1F4E78] hover:underline dark:text-sky-400"
                  >
                    + New Stock Item
                  </button>
                  <button
                    type="button"
                    onClick={addEmptyRow}
                    className="inline-flex items-center gap-1 rounded-xs bg-[#1F4E78] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#173C5E] dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Row</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#DCD7C2] bg-[#FAF8EE] text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                      <th className="w-10 px-3 py-2 text-center">#</th>
                      <th className="min-w-[240px] px-3 py-2">Stock Item / Description</th>
                      <th className="w-24 px-2 py-2">HSN/SAC</th>
                      <th className="w-20 px-2 py-2 text-right">Qty</th>
                      <th className="w-20 px-2 py-2">Unit</th>
                      <th className="w-28 px-2 py-2 text-right">Rate ({sym})</th>
                      <th className="w-16 px-2 py-2 text-right">Disc %</th>
                      <th className="w-20 px-2 py-2 text-right">GST %</th>
                      <th className="w-28 px-3 py-2 text-right">Amount</th>
                      <th className="w-9 px-2 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE8D9] dark:divide-slate-800">
                    {draftLines.map((line, idx) => {
                      const calc = calculatedLines[idx];
                      const stk = line.itemId ? stockMap.get(line.itemId) : undefined;
                      const isLowForIssue =
                        (voucherType === 'Sales' || voucherType === 'Debit Note') &&
                        stk &&
                        line.qty > stk.closingQty;
                      const standardGstChoices = [0, 5, 12, 18, 28];
                      const gstChoices = standardGstChoices.includes(line.gstRate)
                        ? standardGstChoices
                        : [...standardGstChoices, line.gstRate].sort((a, b) => a - b);

                      return (
                        <tr key={idx}>
                          <td className="px-3 py-2.5 text-center align-top font-mono text-xs text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 align-top space-y-1.5">
                            <select
                              value={line.itemId}
                              onChange={(e) => {
                                const it = stockItems.find((s) => s.id === e.target.value);
                                setDraftLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          itemId: e.target.value,
                                          customName: it ? '' : row.customName,
                                          hsnCode: it ? it.hsnCode : row.hsnCode,
                                          unit: it ? it.unit : row.unit || 'Pcs',
                                          rate: it ? it.openingRate : row.rate,
                                          gstRate: it ? it.gstRate : row.gstRate,
                                        }
                                      : row
                                  )
                                );
                              }}
                              className="w-full rounded-xs border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="">-- Pick Stock Item or Type Below --</option>
                              {stockItems.map((it) => (
                                <option key={it.id} value={it.id}>
                                  {it.name} ({it.unit})
                                </option>
                              ))}
                            </select>

                            <input
                              type="text"
                              maxLength={120}
                              value={line.customName}
                              onChange={(e) =>
                                setDraftLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, customName: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Or type custom service / item name..."
                              className="w-full rounded-xs border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />

                            {stk && (
                              <p
                                className={`font-mono text-[11px] ${
                                  isLowForIssue
                                    ? 'font-semibold text-amber-700 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                Avail: {stk.closingQty} {stk.item.unit}
                                {isLowForIssue ? ' (Negative Stock)' : ''}
                              </p>
                            )}
                          </td>

                          <td className="px-2 py-2 align-top">
                            <input
                              type="text"
                              maxLength={20}
                              value={line.hsnCode}
                              onChange={(e) =>
                                setDraftLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, hsnCode: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="HSN"
                              className="w-full rounded-xs border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </td>

                          <td className="px-2 py-2 align-top">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={line.qty}
                              onChange={(e) =>
                                setDraftLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, qty: Number(e.target.value) } : row
                                  )
                                )
                              }
                              className="w-full rounded-xs border border-slate-300 bg-white px-2 py-1.5 text-right font-mono text-xs text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </td>

                          <td className="px-2 py-2 align-top">
                            <input
                              type="text"
                              maxLength={20}
                              value={line.unit}
                              onChange={(e) =>
                                setDraftLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, unit: e.target.value } : row
                                  )
                                )
                              }
                              className="w-full rounded-xs border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </td>

                          <td className="px-2 py-2 align-top">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={line.rate}
                              onChange={(e) =>
                                setDraftLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, rate: Number(e.target.value) } : row
                                  )
                                )
                              }
                              className="w-full rounded-xs border border-slate-300 bg-white px-2 py-1.5 text-right font-mono text-xs text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </td>

                          <td className="px-2 py-2 align-top">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="any"
                              value={line.discountPct}
                              onChange={(e) =>
                                setDraftLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, discountPct: Number(e.target.value) }
                                      : row
                                  )
                                )
                              }
                              className="w-full rounded-xs border border-slate-300 bg-white px-2 py-1.5 text-right font-mono text-xs text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </td>

                          <td className="px-2 py-2 align-top">
                            <select
                              value={line.gstRate}
                              onChange={(e) =>
                                setDraftLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, gstRate: Number(e.target.value) }
                                      : row
                                  )
                                )
                              }
                              className="w-full rounded-xs border border-slate-300 bg-white px-1.5 py-1.5 text-right font-mono text-xs text-slate-900 focus:border-[#1F4E78] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              {gstChoices.map((g) => (
                                <option key={g} value={g}>
                                  {g}%
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="px-3 py-3 text-right align-top font-mono text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                            {formatPlainAmount(calc?.taxableAmount || 0)}
                          </td>

                          <td className="px-2 py-2 align-top text-center">
                            {draftLines.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftLines((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                                aria-label="Remove item row"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom 2-Column Split: Narration/Words & Tax Summary */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 items-stretch">
              <div className="flex flex-col justify-between rounded-sm border border-[#DCD7C2] bg-[#FCFBF4] p-4 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Narration
                  </label>
                  <textarea
                    rows={3}
                    data-tally-last-field="true"
                    maxLength={440}
                    value={narration}
                    onChange={(e) => setNarration(e.target.value)}
                    placeholder="Being goods sold / purchased..."
                    className="mt-1.5 w-full rounded-xs border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div className="mt-3 border-t border-[#ECE8D9] pt-2.5 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Amount in Words:{' '}
                  </span>
                  <span>{amountToIndianWords(itemTotals.grand)}</span>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-sm border border-[#DCD7C2] bg-[#FCFBF4] p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                    <span>Taxable Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatAmount(itemTotals.taxable, sym)}
                    </span>
                  </div>

                  {isInterState ? (
                    <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                      <span>{isOutputGst ? 'Output IGST' : 'Input IGST'}</span>
                      <span className="font-mono tabular-nums">
                        {formatAmount(itemTotals.tax, sym)}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                        <span>{isOutputGst ? 'Output CGST' : 'Input CGST'}</span>
                        <span className="font-mono tabular-nums">
                          {formatAmount(itemTotals.cgst, sym)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                        <span>{isOutputGst ? 'Output SGST' : 'Input SGST'}</span>
                        <span className="font-mono tabular-nums">
                          {formatAmount(itemTotals.sgst, sym)}
                        </span>
                      </div>
                    </>
                  )}

                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={roundOffEnabled}
                        onChange={(e) => setRoundOffEnabled(e.target.checked)}
                        className="h-3.5 w-3.5 rounded-xs accent-[#1F4E78]"
                      />
                      <span>Round Off</span>
                    </label>
                    <span className="font-mono tabular-nums">
                      {itemTotals.roundOff >= 0
                        ? `+${itemTotals.roundOff.toFixed(2)}`
                        : itemTotals.roundOff.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t-2 border-slate-900 pt-2.5 dark:border-slate-300">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    Grand Total
                  </span>
                  <span className="font-mono text-lg font-bold text-[#1F4E78] dark:text-sky-400 tabular-nums">
                    {formatAmount(itemTotals.grand, sym)}
                  </span>
                </div>
              </div>
            </div>
          </>
        ) : (
          /* Receipt / Payment / Contra / Journal / Accounting Mode Card */
          <div className="space-y-4 rounded-sm border border-[#DCD7C2] bg-[#FCFBF4] p-5 dark:border-slate-800 dark:bg-slate-900">
            {isInventoryType && (
              <div className="flex items-center justify-between border-b border-[#ECE8D9] pb-3 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Accounting Voucher Mode ({voucherType})
                </span>
                <button
                  type="button"
                  onClick={() => setItemMode(true)}
                  className="rounded-xs border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#1F4E78] hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-400"
                >
                  Ctrl+H: Switch to Item Invoice
                </button>
              </div>
            )}

            {voucherType === 'Receipt' || voucherType === 'Payment' || voucherType === 'Contra' ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="w-full max-w-md">
                    <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {voucherType === 'Receipt'
                        ? 'Account (Cash / Bank — Dr)'
                        : voucherType === 'Payment'
                          ? 'Account (Cash / Bank — Cr)'
                          : 'Account (Destination Cash / Bank — Dr)'}
                    </label>
                    <select
                      required
                      value={primaryLedgerId}
                      onChange={(e) => setPrimaryLedgerId(e.target.value)}
                      className="mt-1.5 w-full rounded-xs border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="">Select Cash or Bank Ledger</option>
                      {(cashBankLedgers.length > 0 ? cashBankLedgers : ledgers).map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} ({l.group})
                        </option>
                      ))}
                    </select>
                    {renderLedgerBalanceHint(primaryLedgerId)}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setQlGroup('Bank Accounts');
                      setQlSide('Dr');
                      setQuickLedgerOpen(true);
                    }}
                    className="text-xs font-semibold text-[#1F4E78] hover:underline dark:text-sky-400"
                  >
                    + Alt+C: New Ledger
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xs border border-[#DCD7C2] dark:border-slate-800">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#DCD7C2] bg-[#FAF8EE] text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                        <th className="px-3 py-2">
                          {voucherType === 'Receipt'
                            ? 'Particulars — Received From (Cr)'
                            : voucherType === 'Payment'
                              ? 'Particulars — Paid To / Expense (Dr)'
                              : 'Particulars — Source Cash / Bank (Cr)'}
                        </th>
                        <th className="w-44 px-3 py-2 text-right">Amount ({sym})</th>
                        <th className="w-10 px-2 py-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE8D9] dark:divide-slate-800">
                      {draftEntries.map((entry, idx) => (
                        <tr key={idx}>
                          <td className="p-2 align-top">
                            <select
                              value={entry.ledgerId}
                              onChange={(e) =>
                                setDraftEntries((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, ledgerId: e.target.value } : row
                                  )
                                )
                              }
                              className="w-full rounded-xs border border-slate-300 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="">Select Account</option>
                              {(voucherType === 'Contra' && cashBankLedgers.length > 0
                                ? cashBankLedgers
                                : ledgers
                              ).map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.name} ({l.group})
                                </option>
                              ))}
                            </select>
                            {renderLedgerBalanceHint(entry.ledgerId)}
                          </td>
                          <td className="p-2 align-top">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={entry.amount || ''}
                              onChange={(e) =>
                                setDraftEntries((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, amount: Number(e.target.value) }
                                      : row
                                  )
                                )
                              }
                              placeholder="0.00"
                              className="w-full rounded-xs border border-slate-300 bg-white px-3 py-2 text-right font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </td>
                          <td className="p-2 text-center align-top">
                            {draftEntries.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftEntries((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                aria-label="Remove row"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftEntries((prev) => [
                        ...prev,
                        {
                          ledgerId: '',
                          type:
                            voucherType === 'Receipt' || voucherType === 'Contra'
                              ? 'Cr'
                              : 'Dr',
                          amount: 0,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 rounded-xs border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Particulars Line</span>
                  </button>
                  <p className="font-mono text-sm font-bold text-[#1F4E78] dark:text-sky-400">
                    Total: {formatAmount(journalTotals.dr, sym)}
                  </p>
                </div>
              </div>
            ) : (
              /* Full Double-Entry Journal / Accounting Grid */
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-xs border border-[#DCD7C2] dark:border-slate-800">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#DCD7C2] bg-[#FAF8EE] text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                        <th className="w-24 px-3 py-2">By / To</th>
                        <th className="px-3 py-2">Particulars (Ledger Account)</th>
                        <th className="w-44 px-3 py-2 text-right">Amount ({sym})</th>
                        <th className="w-10 px-2 py-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE8D9] dark:divide-slate-800">
                      {draftEntries.map((entry, idx) => (
                        <tr key={idx}>
                          <td className="p-2 align-top">
                            <select
                              value={entry.type}
                              onChange={(e) =>
                                setDraftEntries((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, type: e.target.value as BalanceSide }
                                      : row
                                  )
                                )
                              }
                              className="w-full rounded-xs border border-slate-300 bg-white px-2 py-2 font-mono text-sm font-semibold dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="Dr">Dr</option>
                              <option value="Cr">Cr</option>
                            </select>
                          </td>
                          <td className="p-2 align-top">
                            <select
                              value={entry.ledgerId}
                              onChange={(e) =>
                                setDraftEntries((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, ledgerId: e.target.value } : row
                                  )
                                )
                              }
                              className="w-full rounded-xs border border-slate-300 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="">Select Ledger</option>
                              {ledgers.map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.name} ({l.group})
                                </option>
                              ))}
                            </select>
                            {renderLedgerBalanceHint(entry.ledgerId)}
                          </td>
                          <td className="p-2 align-top">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={entry.amount || ''}
                              onChange={(e) =>
                                setDraftEntries((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, amount: Number(e.target.value) }
                                      : row
                                  )
                                )
                              }
                              placeholder="0.00"
                              className="w-full rounded-xs border border-slate-300 bg-white px-3 py-2 text-right font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </td>
                          <td className="p-2 text-center align-top">
                            {draftEntries.length > 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftEntries((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                aria-label="Remove entry"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftEntries((prev) => [
                        ...prev,
                        { ledgerId: '', type: 'Cr', amount: 0 },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 rounded-xs border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Dr/Cr Line</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-4 font-mono text-xs">
                    <span className="text-slate-700 dark:text-slate-300">
                      Dr: <strong>{formatAmount(journalTotals.dr, sym)}</strong>
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">
                      Cr: <strong>{formatAmount(journalTotals.cr, sym)}</strong>
                    </span>
                    <span
                      className={`font-semibold ${
                        Math.abs(journalTotals.diff) < 0.01
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {Math.abs(journalTotals.diff) < 0.01
                        ? 'Balanced'
                        : `Diff: ${formatAmount(Math.abs(journalTotals.diff), sym)}`}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                Narration
              </label>
              <input
                type="text"
                data-tally-last-field="true"
                maxLength={500}
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder="Being entry passed / reference bill no."
                className="mt-1.5 w-full rounded-xs border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1F4E78] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>
        )}
      </div>

      {/* Anchored Footer Bar matching Screenshot */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[#DCD7C2] bg-[#F2EFE0] px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[38px] rounded-xs border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Quit (Esc)
          </button>

          {editingVoucher && onDeleteVoucher && (
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                onRequestConfirm({
                  title: 'Delete Voucher?',
                  message: `Permanently delete ${editingVoucher.voucherType} voucher ${editingVoucher.voucherNumber}?`,
                  confirmLabel: 'Delete (Y)',
                  cancelLabel: 'Cancel (N)',
                  variant: 'delete',
                  onConfirm: () => onDeleteVoucher(editingVoucher.id),
                })
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xs border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-slate-800 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Alt+D: Delete</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {itemMode && isInventoryType && (
            <button
              type="button"
              disabled={saving}
              onClick={() => triggerConfirmAccept(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xs border border-[#1F4E78] bg-white px-4 py-1.5 text-xs font-semibold text-[#1F4E78] hover:bg-sky-50 disabled:opacity-60 dark:border-sky-500 dark:bg-slate-800 dark:text-sky-400 dark:hover:bg-slate-700"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Save &amp; Print Invoice</span>
            </button>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xs bg-[#1F4E78] px-5 py-1.5 text-xs font-semibold text-white hover:bg-[#173C5E] disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Accept & Save (Ctrl+A)'}</span>
          </button>
        </div>
      </div>

      {/* Quick Create Ledger Modal (Alt+C / + New Party) */}
      {quickLedgerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-sm border-2 border-[#1F4E78] bg-white shadow-2xl dark:border-sky-600 dark:bg-slate-900">
            <div className="flex items-center justify-between bg-[#1F4E78] px-4 py-2.5 text-white">
              <span className="text-xs font-bold">Ledger Creation (Secondary · Alt+C)</span>
              <button type="button" onClick={() => setQuickLedgerOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Name *
                </label>
                <input
                  type="text"
                  autoFocus
                  value={qlName}
                  onChange={(e) => setQlName(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Under Group
                </label>
                <select
                  value={qlGroup}
                  onChange={(e) => {
                    const g = e.target.value as LedgerGroup;
                    setQlGroup(g);
                    setQlSide(getDefaultSideForGroup(g));
                  }}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {LEDGER_GROUPS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Opening Bal ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={qlOpening}
                    onChange={(e) => setQlOpening(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Dr / Cr
                  </label>
                  <select
                    value={qlSide}
                    onChange={(e) => setQlSide(e.target.value as BalanceSide)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="Dr">Dr</option>
                    <option value="Cr">Cr</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  GSTIN (Optional)
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={qlGstin}
                  onChange={(e) => setQlGstin(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickLedgerOpen(false)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={(e) => void handleQuickLedgerSave(e)}
                  className="rounded bg-[#1F4E78] px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Create &amp; Select
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Create Stock Item Modal (Alt+C / + New Stock Item) */}
      {quickItemOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-sm border-2 border-[#1F4E78] bg-white shadow-2xl dark:border-sky-600 dark:bg-slate-900">
            <div className="flex items-center justify-between bg-[#1F4E78] px-4 py-2.5 text-white">
              <span className="text-xs font-bold">Stock Item Creation (Secondary · Alt+C)</span>
              <button type="button" onClick={() => setQuickItemOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Item Name *
                </label>
                <input
                  type="text"
                  autoFocus
                  value={qiName}
                  onChange={(e) => setQiName(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Units
                  </label>
                  <select
                    value={qiUnit}
                    onChange={(e) => setQiUnit(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="Pcs">Pcs</option>
                    <option value="Nos">Nos</option>
                    <option value="Kg">Kg</option>
                    <option value="Box">Box</option>
                    <option value="Ltr">Ltr</option>
                    <option value="Mtr">Mtr</option>
                    <option value="Set">Set</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    GST %
                  </label>
                  <select
                    value={qiGst}
                    onChange={(e) => setQiGst(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="0">0%</option>
                    <option value="5">5%</option>
                    <option value="12">12%</option>
                    <option value="18">18%</option>
                    <option value="28">28%</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    HSN/SAC
                  </label>
                  <input
                    type="text"
                    value={qiHsn}
                    onChange={(e) => setQiHsn(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Standard Rate ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={qiRate}
                    onChange={(e) => setQiRate(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickItemOpen(false)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={(e) => void handleQuickStockSave(e)}
                  className="rounded bg-[#1F4E78] px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Create &amp; Add Line
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable GST Tax Invoice Modal */}
      {previewSnapshot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl bg-white p-8 text-slate-900 shadow-2xl">
            <div className="no-print mb-5 flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="text-xs font-medium text-slate-500">
                Tax Invoice / Voucher Preview
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F4E78] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#173C5E]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSnapshot(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="border border-slate-300 p-6">
              <div className="flex items-start justify-between border-b border-slate-300 pb-4">
                <div>
                  <h3 className="font-display text-lg font-bold">{company.name}</h3>
                  {company.address && <p className="text-xs text-slate-600">{company.address}</p>}
                  {company.gstin && (
                    <p className="mt-1 font-mono text-xs">GSTIN: {company.gstin}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {previewSnapshot.voucherType === 'Sales'
                      ? 'Tax Invoice'
                      : previewSnapshot.voucherType === 'Purchase'
                        ? 'Purchase Voucher'
                        : previewSnapshot.voucherType}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold">
                    {previewSnapshot.voucherNumber}
                  </p>
                  <p className="font-mono text-xs text-slate-600">
                    Date: {previewSnapshot.date}
                  </p>
                  {previewSnapshot.refNo && (
                    <p className="font-mono text-xs text-slate-600">
                      Ref/PO: {previewSnapshot.refNo}
                    </p>
                  )}
                </div>
              </div>

              <div className="border-b border-slate-300 py-3">
                <p className="text-xs font-medium text-slate-500">Party Details</p>
                <p className="text-sm font-semibold">{previewSnapshot.partyName}</p>
                {previewSnapshot.partyAddress && (
                  <p className="text-xs text-slate-600">{previewSnapshot.partyAddress}</p>
                )}
                {previewSnapshot.partyGstin && (
                  <p className="font-mono text-xs">GSTIN: {previewSnapshot.partyGstin}</p>
                )}
              </div>

              <table className="mt-4 w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-300 font-semibold">
                    <th className="py-2">#</th>
                    <th className="py-2">Description of Goods</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Rate</th>
                    <th className="py-2 text-right">GST</th>
                    <th className="py-2 text-right">Taxable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewSnapshot.lines.map((line, i) => (
                    <tr key={i}>
                      <td className="py-2 font-mono">{i + 1}</td>
                      <td className="py-2 font-medium">{line.itemName}</td>
                      <td className="py-2 text-right font-mono">
                        {line.qty} {line.unit}
                      </td>
                      <td className="py-2 text-right font-mono">{formatAmount(line.rate, sym)}</td>
                      <td className="py-2 text-right font-mono">{line.gstRate}%</td>
                      <td className="py-2 text-right font-mono font-semibold">
                        {formatAmount(line.taxableAmount, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-slate-300 pt-3">
                <div className="text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">Amount in Words: </span>
                  {amountToIndianWords(previewSnapshot.grand)}
                </div>
                <div className="w-60 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span>Taxable Value</span>
                    <span className="font-mono">{formatAmount(previewSnapshot.taxable, sym)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total GST</span>
                    <span className="font-mono">{formatAmount(previewSnapshot.tax, sym)}</span>
                  </div>
                  {Math.abs(previewSnapshot.roundOff) > 0.001 && (
                    <div className="flex justify-between">
                      <span>Round Off</span>
                      <span className="font-mono">
                        {previewSnapshot.roundOff >= 0
                          ? `+${previewSnapshot.roundOff.toFixed(2)}`
                          : previewSnapshot.roundOff.toFixed(2)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-bold">
                    <span>Grand Total</span>
                    <span className="font-mono">{formatAmount(previewSnapshot.grand, sym)}</span>
                  </div>
                </div>
              </div>

              {previewSnapshot.narration && (
                <p className="mt-4 text-xs text-slate-600">
                  Remarks: {previewSnapshot.narration}
                </p>
              )}

              <div className="mt-8 flex items-center justify-between text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Computer Generated Voucher
                </span>
                <span>Authorised Signatory</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
