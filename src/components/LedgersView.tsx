import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Edit3,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import {
  BalanceSide,
  Company,
  LEDGER_GROUPS,
  Ledger,
  LedgerBalanceSummary,
  LedgerGroup,
  Voucher,
} from '../types/tally';
import {
  computeLedgerStatement,
  exportToCsv,
  formatAmount,
  getDefaultSideForGroup,
  isValidGstinFormat,
  round2,
} from '../utils/accounting';
import { TallyConfirmConfig } from './TallyDialogs';

interface LedgersViewProps {
  company: Company;
  ledgers: Ledger[];
  balances: LedgerBalanceSummary[];
  vouchers: Voucher[];
  selectedLedgerId: string | null;
  onSelectLedger: (id: string | null) => void;
  onCreateLedger: (data: Omit<Ledger, 'id' | 'ownerId' | 'companyId'>) => Promise<string | void>;
  onUpdateLedger: (id: string, data: Omit<Ledger, 'id' | 'ownerId' | 'companyId'>) => Promise<void>;
  onDeleteLedger: (id: string, cascadeVouchers?: boolean) => Promise<void>;
  onDeleteVoucher: (voucherId: string) => Promise<void>;
  onOpenVoucher: (voucher: Voucher) => void;
  onShowError: (message: string, title?: string) => void;
  onRequestConfirm: (config: TallyConfirmConfig) => void;
  saving: boolean;
}

function advanceTallyField(e: React.KeyboardEvent<HTMLFormElement>) {
  if (e.key !== 'Enter') return;
  const target = e.target as HTMLElement;
  if (
    target.tagName !== 'INPUT' &&
    target.tagName !== 'SELECT'
  ) {
    return;
  }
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
}

export const LedgersView: React.FC<LedgersViewProps> = ({
  company,
  ledgers,
  balances,
  vouchers,
  selectedLedgerId,
  onSelectLedger,
  onCreateLedger,
  onUpdateLedger,
  onDeleteLedger,
  onDeleteVoucher,
  onOpenVoucher,
  onShowError,
  onRequestConfirm,
  saving,
}) => {
  const sym = company.currencySymbol || '₹';
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<'All' | LedgerGroup>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLedger, setEditingLedger] = useState<Ledger | null>(null);
  const [activeRowIdx, setActiveRowIdx] = useState(0);
  const [stmtRowIdx, setStmtRowIdx] = useState(0);

  // Form state
  const [name, setName] = useState('');
  const [group, setGroup] = useState<LedgerGroup>('Sundry Debtors');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingType, setOpeningType] = useState<BalanceSide>('Dr');
  const [gstin, setGstin] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  const openCreateModal = useCallback(() => {
    setEditingLedger(null);
    setName('');
    setGroup('Sundry Debtors');
    setOpeningBalance('0');
    setOpeningType('Dr');
    setGstin('');
    setPhone('');
    setAddress('');
    setModalOpen(true);
  }, []);

  const openEditModal = useCallback((l: Ledger) => {
    setEditingLedger(l);
    setName(l.name);
    setGroup(l.group);
    setOpeningBalance(String(l.openingBalance));
    setOpeningType(l.openingType);
    setGstin(l.gstin);
    setPhone(l.phone);
    setAddress(l.address);
    setModalOpen(true);
  }, []);

  const validateAndBuildPayload = useCallback(() => {
    const trimmed = name.trim();
    if (!trimmed) {
      onShowError('Ledger Name cannot be blank.', 'Invalid Ledger Name');
      return null;
    }
    const duplicate = ledgers.find(
      (l) =>
        l.id !== editingLedger?.id &&
        l.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      onShowError(
        `Name already exists! Ledger '${duplicate.name}' is already in ${duplicate.group}.`,
        'Duplicate Ledger Name'
      );
      return null;
    }
    if (!isValidGstinFormat(gstin)) {
      onShowError(
        'Invalid Party GSTIN format. Must be 15 characters (e.g., 19AABCA4821M1Z5) or leave blank.',
        'Invalid GSTIN'
      );
      return null;
    }
    const ob = Number(openingBalance);
    if (Number.isNaN(ob) || ob < 0) {
      onShowError('Opening Balance must be zero or a positive number.');
      return null;
    }
    return {
      name: trimmed,
      group,
      openingBalance: ob,
      openingType,
      gstin: gstin.trim().toUpperCase(),
      phone: phone.trim(),
      address: address.trim(),
    };
  }, [name, ledgers, editingLedger, gstin, openingBalance, group, openingType, phone, address, onShowError]);

  const executeSave = useCallback(
    async (payload: Omit<Ledger, 'id' | 'ownerId' | 'companyId'>) => {
      if (editingLedger) {
        await onUpdateLedger(editingLedger.id, payload);
      } else {
        await onCreateLedger(payload);
      }
      setModalOpen(false);
    },
    [editingLedger, onUpdateLedger, onCreateLedger]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = validateAndBuildPayload();
    if (!payload) return;
    onRequestConfirm({
      title: editingLedger ? 'Ledger Alteration — Accept?' : 'Ledger Creation — Accept?',
      message: `${editingLedger ? 'Save changes to' : 'Create'} ledger '${payload.name}' under ${payload.group}?`,
      confirmLabel: 'Yes (Y)',
      cancelLabel: 'No (N)',
      variant: 'accept',
      onConfirm: () => executeSave(payload),
    });
  };

  const handleAttemptDelete = useCallback(
    (ledger: Ledger) => {
      const usedIn = vouchers.filter((v) =>
        v.entries.some((e) => e.ledgerId === ledger.id)
      );
      if (usedIn.length > 0) {
        onRequestConfirm({
          title: 'Delete Ledger & Linked Vouchers?',
          message: `Ledger '${ledger.name}' is used in ${usedIn.length} voucher transaction(s). Delete this ledger along with its ${usedIn.length} voucher(s)?`,
          warning:
            'In TallyPrime, deleting an active ledger requires removing its linked vouchers together.',
          confirmLabel: `Delete Ledger & ${usedIn.length} Vouchers (Y)`,
          cancelLabel: 'Cancel (N)',
          variant: 'delete',
          onConfirm: async () => {
            await onDeleteLedger(ledger.id, true);
            setModalOpen(false);
          },
        });
        return;
      }
      onRequestConfirm({
        title: 'Delete Ledger?',
        message: `Delete ledger '${ledger.name}' (${ledger.group})?`,
        confirmLabel: 'Delete (Y)',
        cancelLabel: 'Cancel (N)',
        variant: 'delete',
        onConfirm: async () => {
          await onDeleteLedger(ledger.id, false);
          setModalOpen(false);
        },
      });
    },
    [vouchers, onRequestConfirm, onDeleteLedger]
  );

  const filteredBalances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return balances.filter((b) => {
      if (groupFilter !== 'All' && b.ledger.group !== groupFilter) return false;
      if (!q) return true;
      return (
        b.ledger.name.toLowerCase().includes(q) ||
        b.ledger.group.toLowerCase().includes(q) ||
        b.ledger.gstin.toLowerCase().includes(q)
      );
    });
  }, [balances, groupFilter, search]);

  const lobbyTotals = useMemo(
    () =>
      filteredBalances.reduce(
        (acc, b) => ({
          debit: round2(acc.debit + b.periodDebit),
          credit: round2(acc.credit + b.periodCredit),
        }),
        { debit: 0, credit: 0 }
      ),
    [filteredBalances]
  );

  const selectedBalance = useMemo(
    () => balances.find((b) => b.ledger.id === selectedLedgerId) || null,
    [balances, selectedLedgerId]
  );

  const statementRows = useMemo(() => {
    if (!selectedBalance) return [];
    return computeLedgerStatement(selectedBalance.ledger, vouchers);
  }, [selectedBalance, vouchers]);

  useEffect(() => {
    setActiveRowIdx(0);
  }, [filteredBalances.length]);

  useEffect(() => {
    setStmtRowIdx(0);
  }, [selectedLedgerId, statementRows.length]);

  // Keyboard navigation + Alt+C + Alt+E + Ctrl+A + Alt+D inside LedgersView
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (modalOpen) {
        if (e.ctrlKey && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          e.stopPropagation();
          const payload = validateAndBuildPayload();
          if (payload) void executeSave(payload);
        } else if (e.altKey && e.key.toLowerCase() === 'd' && editingLedger) {
          e.preventDefault();
          e.stopPropagation();
          handleAttemptDelete(editingLedger);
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
        openCreateModal();
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 'e' && selectedBalance) {
        e.preventDefault();
        e.stopPropagation();
        openEditModal(selectedBalance.ledger);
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

      if (selectedBalance) {
        if (statementRows.length === 0) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setStmtRowIdx((p) => (p + 1) % statementRows.length);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setStmtRowIdx((p) => (p - 1 + statementRows.length) % statementRows.length);
        } else if (e.key === 'Enter') {
          const activeEl = document.activeElement;
          if (activeEl && activeEl.tagName === 'BUTTON') return;
          const row = statementRows[stmtRowIdx];
          if (row) {
            const v = vouchers.find((x) => x.id === row.voucherId);
            if (v) {
              e.preventDefault();
              onOpenVoucher(v);
            }
          }
        } else if (e.altKey && e.key.toLowerCase() === 'd') {
          const row = statementRows[stmtRowIdx];
          if (row) {
            e.preventDefault();
            onRequestConfirm({
              title: 'Delete Voucher?',
              message: `Delete ${row.voucherType} voucher ${row.voucherNumber} (${row.date})?`,
              confirmLabel: 'Delete (Y)',
              cancelLabel: 'Cancel (N)',
              variant: 'delete',
              onConfirm: () => onDeleteVoucher(row.voucherId),
            });
          }
        }
        return;
      }

      if (filteredBalances.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveRowIdx((p) => (p + 1) % filteredBalances.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveRowIdx((p) => (p - 1 + filteredBalances.length) % filteredBalances.length);
      } else if (e.key === 'Enter') {
        const activeEl = document.activeElement;
        if (activeEl && activeEl.tagName === 'BUTTON') return;
        const chosen = filteredBalances[activeRowIdx];
        if (chosen) {
          e.preventDefault();
          onSelectLedger(chosen.ledger.id);
        }
      } else if (e.altKey && e.key.toLowerCase() === 'd') {
        const chosen = filteredBalances[activeRowIdx];
        if (chosen) {
          e.preventDefault();
          handleAttemptDelete(chosen.ledger);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    modalOpen,
    validateAndBuildPayload,
    executeSave,
    editingLedger,
    handleAttemptDelete,
    openCreateModal,
    openEditModal,
    selectedBalance,
    statementRows,
    stmtRowIdx,
    vouchers,
    onOpenVoucher,
    onRequestConfirm,
    onDeleteVoucher,
    filteredBalances,
    activeRowIdx,
    onSelectLedger,
  ]);

  const ledgerModal = modalOpen ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xs border-2 border-[#1E538C] bg-[#FCFBF4] shadow-2xl dark:border-sky-600 dark:bg-slate-900">
        <div className="flex items-center justify-between bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
          <div>
            <h3 className="font-display text-sm font-bold">
              {editingLedger ? 'Ledger Alteration' : 'Ledger Creation'}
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

        <form onSubmit={handleSubmit} onKeyDown={advanceTallyField} className="space-y-3.5 p-5">
          <div>
            <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
              Name *
            </label>
            <input
              type="text"
              autoFocus
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., SBI Current Account or ABC Traders"
              className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
              Under Group *
            </label>
            <select
              value={group}
              onChange={(e) => {
                const g = e.target.value as LedgerGroup;
                setGroup(g);
                if (!editingLedger) setOpeningType(getDefaultSideForGroup(g));
              }}
              className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
            >
              {LEDGER_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                Opening Balance ({sym})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                Dr / Cr
              </label>
              <select
                value={openingType}
                onChange={(e) => setOpeningType(e.target.value as BalanceSide)}
                className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
              >
                <option value="Dr">Dr (Debit)</option>
                <option value="Cr">Cr (Credit)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                Party GSTIN / UIN
              </label>
              <input
                type="text"
                maxLength={20}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="19AABCA4821M1Z5"
                className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                Phone / Mobile
              </label>
              <input
                type="text"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
              Mailing Address
            </label>
            <input
              type="text"
              maxLength={250}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
            />
          </div>

          <div className="flex items-center justify-between border-t border-[#C9D8E8] pt-3.5 dark:border-slate-800">
            <div>
              {editingLedger && (
                <button
                  type="button"
                  onClick={() => handleAttemptDelete(editingLedger)}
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
  ) : null;

  // Inner View: Ledger Vouchers Statement (TallyPrime Sheet)
  if (selectedBalance) {
    const l = selectedBalance.ledger;
    return (
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <div className="flex flex-1 flex-col overflow-hidden rounded-xs border border-[#9FB5CC] bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
          {/* Cobalt Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
            <div>
              <h2 className="font-display text-sm font-bold leading-tight">
                Ledger Vouchers: {l.name}
              </h2>
              <p className="mt-0.5 text-xs text-sky-100/90">
                {company.name} · {l.group}
                {l.gstin ? ` · GSTIN ${l.gstin}` : ''}
                {l.phone ? ` · ${l.phone}` : ''}
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openEditModal(l)}
                className="inline-flex items-center gap-1.5 rounded-xs bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 whitespace-nowrap"
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Alter (Alt+E)</span>
              </button>
              <button
                type="button"
                onClick={() => handleAttemptDelete(l)}
                className="inline-flex items-center gap-1.5 rounded-xs bg-red-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete Ledger</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `${l.name.replace(/\s+/g, '_')}_Statement.csv`,
                    ['Date', 'Particulars', 'Vch Type', 'Vch No', 'Debit', 'Credit', 'Balance'],
                    statementRows.map((r) => [
                      r.date,
                      r.particulars,
                      r.voucherType,
                      r.voucherNumber,
                      r.debit,
                      r.credit,
                      `${Math.abs(r.runningSigned)} ${r.runningSigned >= 0 ? 'Dr' : 'Cr'}`,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xs bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-sky-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xs bg-[#F4E3A1] px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-[#EED987] whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectLedger(null)}
                className="inline-flex items-center gap-1.5 rounded-xs border border-white/30 bg-[#143C66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2F50] whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>All Ledgers (Esc)</span>
              </button>
            </div>
          </div>

          {/* 4-Cell Balance Bar */}
          <div className="grid grid-cols-2 divide-x divide-[#C9D8E8] border-b border-[#C9D8E8] bg-[#EEF4FA] text-xs sm:grid-cols-4 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800/70">
            <div className="px-5 py-2.5">
              <span className="font-semibold text-[#1E538C] dark:text-sky-400">Opening Balance</span>
              <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {formatAmount(l.openingBalance, sym)} {l.openingType}
              </p>
            </div>
            <div className="px-5 py-2.5">
              <span className="font-semibold text-[#1E538C] dark:text-sky-400">Total Debit</span>
              <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {formatAmount(selectedBalance.periodDebit, sym)}
              </p>
            </div>
            <div className="px-5 py-2.5">
              <span className="font-semibold text-[#1E538C] dark:text-sky-400">Total Credit</span>
              <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {formatAmount(selectedBalance.periodCredit, sym)}
              </p>
            </div>
            <div className="px-5 py-2.5">
              <span className="font-semibold text-[#1E538C] dark:text-sky-400">Closing Balance</span>
              <p className="mt-0.5 font-mono font-bold text-[#1E538C] dark:text-sky-300 tabular-nums">
                {formatAmount(selectedBalance.closingAmount, sym)} {selectedBalance.closingSide}
              </p>
            </div>
          </div>

          {/* Statement Table */}
          <div className="flex flex-1 flex-col overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#C9D8E8] bg-[#F7FAFC] text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/40 dark:text-sky-400">
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Particulars</th>
                  <th className="px-4 py-2.5">Vch Type / No.</th>
                  <th className="px-4 py-2.5 text-right">Debit</th>
                  <th className="px-4 py-2.5 text-right">Credit</th>
                  <th className="px-5 py-2.5 text-right">Running Bal</th>
                  <th className="no-print px-4 py-2.5 text-right w-12">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                <tr className="bg-[#FCFBF4] text-xs dark:bg-slate-800/30">
                  <td className="px-5 py-2.5 font-mono text-slate-600 dark:text-slate-400">
                    {company.financialYearStart}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-slate-800 dark:text-slate-200">
                    Opening Balance
                  </td>
                  <td className="px-4 py-2.5 text-slate-400">—</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {l.openingType === 'Dr' && l.openingBalance > 0
                      ? formatAmount(l.openingBalance, sym)
                      : ''}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {l.openingType === 'Cr' && l.openingBalance > 0
                      ? formatAmount(l.openingBalance, sym)
                      : ''}
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono font-bold tabular-nums">
                    {formatAmount(l.openingBalance, sym)} {l.openingType}
                  </td>
                  <td className="no-print" />
                </tr>

                {statementRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-xs text-slate-500">
                      No voucher transactions recorded for this ledger yet.
                    </td>
                  </tr>
                ) : (
                  statementRows.map((row, idx) => (
                    <tr
                      key={row.voucherId}
                      onMouseEnter={() => setStmtRowIdx(idx)}
                      onClick={() => {
                        const found = vouchers.find((v) => v.id === row.voucherId);
                        if (found) onOpenVoucher(found);
                      }}
                      className={`cursor-pointer transition-colors ${
                        stmtRowIdx === idx
                          ? 'bg-[#FCE588]/65 dark:bg-amber-400/20'
                          : 'hover:bg-sky-50/50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="px-5 py-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.date}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                          {row.particulars}
                        </p>
                        {row.narration && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-sm">
                            {row.narration}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.voucherType} · <span className="font-mono font-semibold">{row.voucherNumber}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                        {row.debit > 0 ? formatAmount(row.debit, sym) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                        {row.credit > 0 ? formatAmount(row.credit, sym) : '—'}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                        {formatAmount(Math.abs(row.runningSigned), sym)}{' '}
                        <span className="text-[11px] font-normal text-slate-500">
                          {row.runningSigned >= 0 ? 'Dr' : 'Cr'}
                        </span>
                      </td>
                      <td
                        className="no-print px-4 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onRequestConfirm({
                              title: 'Delete Voucher?',
                              message: `Delete ${row.voucherType} voucher ${row.voucherNumber} (${row.date})?`,
                              confirmLabel: 'Delete (Y)',
                              cancelLabel: 'Cancel (N)',
                              variant: 'delete',
                              onConfirm: () => onDeleteVoucher(row.voucherId),
                            })
                          }
                          className="rounded-xs p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                          title="Delete Voucher (Alt+D)"
                          aria-label={`Delete voucher ${row.voucherNumber}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-900 bg-white font-bold dark:border-slate-300 dark:bg-slate-900">
                  <td colSpan={3} className="px-5 py-3 text-right text-xs text-slate-900 dark:text-white">
                    Current Totals &amp; Closing Balance
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 dark:text-white tabular-nums">
                    {formatAmount(selectedBalance.periodDebit, sym)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 dark:text-white tabular-nums">
                    {formatAmount(selectedBalance.periodCredit, sym)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs sm:text-sm text-[#1E538C] dark:text-sky-400 tabular-nums">
                    {formatAmount(selectedBalance.closingAmount, sym)} {selectedBalance.closingSide}
                  </td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            </table>

            <div className="flex-1 min-h-[100px] bg-white dark:bg-slate-900" />
          </div>
        </div>
        {ledgerModal}
      </div>
    );
  }

  // Lobby View: Chart of Accounts / List of Ledgers (TallyPrime Sheet)
  return (
    <div className="flex flex-1 flex-col p-3 sm:p-4">
      <div className="flex flex-1 flex-col overflow-hidden rounded-xs border border-[#9FB5CC] bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
        {/* Cobalt Header with Inline Filter & Cream + New Ledger Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
          <div>
            <h2 className="font-display text-sm font-bold leading-tight">
              Chart of Accounts &amp; List of Ledgers
            </h2>
            <p className="mt-0.5 text-xs text-sky-100/90">
              {company.name} · {filteredBalances.length} of {ledgers.length} Ledgers · ↑↓ + Enter to Inspect
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter ledger or GSTIN..."
              aria-label="Filter ledgers"
              className="w-44 sm:w-52 rounded-xs bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value as 'All' | LedgerGroup)}
              aria-label="Filter by account group"
              className="rounded-xs bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              <option value="All">All Groups</option>
              {LEDGER_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1 rounded-xs bg-[#F4E3A1] px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-[#EED987] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Ledger (Alt+C)</span>
            </button>
          </div>
        </div>

        {/* Ledger Table */}
        {filteredBalances.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              No ledgers match your filter. Create your first customer, vendor, bank, or expense ledger.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xs bg-[#1E538C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16416E]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create First Ledger (Alt+C)</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#C9D8E8] bg-[#EEF4FA] text-xs font-semibold text-[#1E538C] dark:border-slate-700 dark:bg-slate-800/70 dark:text-sky-400">
                  <th className="px-5 py-2.5">Ledger Name</th>
                  <th className="px-4 py-2.5">Under Group</th>
                  <th className="px-4 py-2.5 text-right">Opening Bal</th>
                  <th className="px-4 py-2.5 text-right">Period Debit</th>
                  <th className="px-4 py-2.5 text-right">Period Credit</th>
                  <th className="px-4 py-2.5 text-right">Closing Balance</th>
                  <th className="no-print px-5 py-2.5 text-right w-20">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
                {filteredBalances.map((b, idx) => (
                  <tr
                    key={b.ledger.id}
                    onMouseEnter={() => setActiveRowIdx(idx)}
                    onClick={() => onSelectLedger(b.ledger.id)}
                    className={`cursor-pointer transition-colors ${
                      activeRowIdx === idx
                        ? 'bg-[#FCE588]/65 dark:bg-amber-400/20'
                        : 'hover:bg-sky-50/50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="px-5 py-3">
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                        {b.ledger.name}
                      </p>
                      {b.ledger.gstin && (
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          GSTIN {b.ledger.gstin}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {b.ledger.group}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {b.ledger.openingBalance > 0
                        ? `${formatAmount(b.ledger.openingBalance, sym)} ${b.ledger.openingType}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {b.periodDebit > 0 ? formatAmount(b.periodDebit, sym) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {b.periodCredit > 0 ? formatAmount(b.periodCredit, sym) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                      {formatAmount(b.closingAmount, sym)}{' '}
                      <span className="text-[11px] font-normal text-slate-500">{b.closingSide}</span>
                    </td>
                    <td
                      className="no-print px-5 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(b.ledger)}
                          className="rounded-xs p-1.5 text-slate-500 hover:bg-white hover:text-[#1E538C] dark:hover:bg-slate-800"
                          aria-label={`Edit ${b.ledger.name}`}
                          title="Alter Ledger"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAttemptDelete(b.ledger)}
                          className="rounded-xs p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                          aria-label={`Delete ${b.ledger.name}`}
                          title="Delete Ledger (Alt+D)"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-900 bg-white font-bold dark:border-slate-300 dark:bg-slate-900">
                  <td colSpan={3} className="px-5 py-3 text-right text-xs text-slate-900 dark:text-white">
                    Grand Total (Period Turnover)
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 dark:text-white tabular-nums">
                    {formatAmount(lobbyTotals.debit, sym)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 dark:text-white tabular-nums">
                    {formatAmount(lobbyTotals.credit, sym)}
                  </td>
                  <td colSpan={2} className="px-5 py-3 text-right text-xs text-slate-500">
                    {filteredBalances.length} Accounts
                  </td>
                </tr>
              </tfoot>
            </table>

            <div className="flex-1 min-h-[100px] bg-white dark:bg-slate-900" />
          </div>
        )}
      </div>
      {ledgerModal}
    </div>
  );
};
