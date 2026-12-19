import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Company } from '../types/tally';
import { isValidGstinFormat } from '../utils/accounting';
import {
  APP_FOLDER_NAME,
  DeviceVaultData,
  isDesktopFolderPickerSupported,
  parseBackupFileText,
} from '../services/deviceStorage';
import {
  DriveFolderItem,
  EXCEL_FILE_NAME,
  LinkedGoogleSheetInfo,
} from '../services/spreadsheetSync';
import { TallyConfirmConfig } from './TallyDialogs';

interface CompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
  companies: Company[];
  activeCompanyId: string;
  initialMode?: 'select' | 'create' | 'alter' | 'data';
  storageMode: 'device' | 'cloud';
  linkedFolderInfo: { name: string; permissionGranted: boolean } | null;
  activeVoucherCount: number;
  workspaceTokenReady: boolean;
  driveFolders: DriveFolderItem[];
  driveFoldersLoading: boolean;
  driveFoldersError: string | null;
  linkedSheetInfo: LinkedGoogleSheetInfo | null;
  sheetSyncing: boolean;
  sheetSyncError: string | null;
  onReconnectWorkspace: () => Promise<void>;
  onRefreshDriveFolders: () => Promise<void>;
  onCreateDriveFolder: (folderName: string) => Promise<DriveFolderItem | null>;
  onCreateAndLinkGoogleSheet: (folderId: string, folderName: string) => Promise<void>;
  onSyncGoogleSheetNow: () => Promise<void>;
  onToggleGoogleSheetAutoSync: (enabled: boolean) => void;
  onUnlinkGoogleSheet: () => void;
  onDownloadExcel: () => void;
  onSelectCompany: (id: string) => void;
  onCreateCompany: (data: Omit<Company, 'id' | 'ownerId' | 'seededDemo'>) => Promise<void>;
  onUpdateCompany: (
    companyId: string,
    data: Omit<Company, 'id' | 'ownerId'>
  ) => Promise<void>;
  onDeleteCompany: (companyId: string) => Promise<void>;
  onClearActiveCompanyVouchers: () => Promise<void>;
  onWipeAllData: () => Promise<void>;
  onCreateSampleCompany: () => Promise<void>;
  onLinkDesktopFolder: () => Promise<void>;
  onSyncDesktopFolder: () => Promise<void>;
  onUnlinkDesktopFolder: () => Promise<void>;
  onDownloadBackup: (singleCompany?: Company | null) => void;
  onRestoreBackup: (vault: DeviceVaultData) => Promise<void>;
  onShowError: (message: string, title?: string) => void;
  onRequestConfirm: (config: TallyConfirmConfig) => void;
  saving: boolean;
}

export const CompanyModal: React.FC<CompanyModalProps> = ({
  isOpen,
  onClose,
  companies,
  activeCompanyId,
  initialMode,
  storageMode,
  linkedFolderInfo,
  activeVoucherCount,
  workspaceTokenReady,
  driveFolders,
  driveFoldersLoading,
  driveFoldersError,
  linkedSheetInfo,
  sheetSyncing,
  sheetSyncError,
  onReconnectWorkspace,
  onRefreshDriveFolders,
  onCreateDriveFolder,
  onCreateAndLinkGoogleSheet,
  onSyncGoogleSheetNow,
  onToggleGoogleSheetAutoSync,
  onUnlinkGoogleSheet,
  onDownloadExcel,
  onSelectCompany,
  onCreateCompany,
  onUpdateCompany,
  onDeleteCompany,
  onClearActiveCompanyVouchers,
  onWipeAllData,
  onCreateSampleCompany,
  onLinkDesktopFolder,
  onSyncDesktopFolder,
  onUnlinkDesktopFolder,
  onDownloadBackup,
  onRestoreBackup,
  onShowError,
  onRequestConfirm,
  saving,
}) => {
  const [mode, setMode] = useState<'select' | 'create' | 'alter' | 'data'>(
    initialMode || (companies.length === 0 ? 'create' : 'select')
  );
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [selectedDriveFolderId, setSelectedDriveFolderId] = useState('root');
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [financialYearStart, setFinancialYearStart] = useState('2026-04-01');
  const [currencySymbol, setCurrencySymbol] = useState('₹');
  const [gstin, setGstin] = useState('');
  const [state, setState] = useState('West Bengal');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const activeCompany = companies.find((c) => c.id === activeCompanyId) || null;
  const folderPickerAvailable = isDesktopFolderPickerSupported();

  useEffect(() => {
    if (!isOpen) return;
    const targetMode = initialMode || (companies.length === 0 ? 'create' : 'select');
    setMode(targetMode);
    if (targetMode === 'alter' && activeCompany) {
      setName(activeCompany.name);
      setFinancialYearStart(activeCompany.financialYearStart);
      setCurrencySymbol(activeCompany.currencySymbol);
      setGstin(activeCompany.gstin);
      setState(activeCompany.state);
      setAddress(activeCompany.address);
      setPhone(activeCompany.phone);
      setEmail(activeCompany.email);
    } else if (targetMode === 'create') {
      setName('');
      setFinancialYearStart('2026-04-01');
      setCurrencySymbol('₹');
      setGstin('');
      setState('West Bengal');
      setAddress('');
      setPhone('');
      setEmail('');
    }
    const curIdx = companies.findIndex((c) => c.id === activeCompanyId);
    setSelectedIdx(curIdx >= 0 ? curIdx : 0);
  }, [isOpen, initialMode, companies, activeCompanyId, activeCompany]);

  const switchToAlter = useCallback(() => {
    if (!activeCompany) return;
    setName(activeCompany.name);
    setFinancialYearStart(activeCompany.financialYearStart);
    setCurrencySymbol(activeCompany.currencySymbol);
    setGstin(activeCompany.gstin);
    setState(activeCompany.state);
    setAddress(activeCompany.address);
    setPhone(activeCompany.phone);
    setEmail(activeCompany.email);
    setMode('alter');
  }, [activeCompany]);

  const switchToCreate = useCallback(() => {
    setName('');
    setFinancialYearStart('2026-04-01');
    setCurrencySymbol('₹');
    setGstin('');
    setState('West Bengal');
    setAddress('');
    setPhone('');
    setEmail('');
    setMode('create');
  }, []);

  const validateCompanyForm = useCallback(() => {
    const trimmed = name.trim();
    if (!trimmed) {
      onShowError('Company Name cannot be blank.', 'Invalid Company Name');
      return null;
    }
    const dup = companies.find(
      (c) =>
        (mode !== 'alter' || c.id !== activeCompanyId) &&
        c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (dup) {
      onShowError(
        `Company '${dup.name}' already exists! Choose a distinct Company Name.`,
        'Duplicate Company'
      );
      return null;
    }
    if (!isValidGstinFormat(gstin)) {
      onShowError(
        'Invalid GSTIN format. Must be 15 characters (e.g. 19AABCA4821M1Z5) or leave blank.',
        'Invalid GSTIN'
      );
      return null;
    }
    return {
      name: trimmed,
      financialYearStart,
      currencySymbol,
      gstin: gstin.trim().toUpperCase(),
      state: state.trim(),
      address: address.trim(),
      phone: phone.trim(),
      email: email.trim(),
    };
  }, [name, companies, mode, activeCompanyId, gstin, financialYearStart, currencySymbol, state, address, phone, email, onShowError]);

  const executeSave = useCallback(
    async (payload: Omit<Company, 'id' | 'ownerId' | 'seededDemo'>) => {
      if (mode === 'alter' && activeCompany) {
        await onUpdateCompany(activeCompany.id, {
          ...payload,
          seededDemo: activeCompany.seededDemo,
        });
      } else {
        await onCreateCompany(payload);
      }
      setMode('select');
      onClose();
    },
    [mode, activeCompany, onUpdateCompany, onCreateCompany, onClose]
  );

  const handleAttemptDeleteCompany = useCallback(
    (company: Company) => {
      onRequestConfirm({
        title: 'Delete Company? (Alt+D)',
        message: `Permanently delete company '${company.name}' along with ALL its ledgers, stock items, and vouchers?`,
        warning:
          'This removes all accounting records for this company unless you have saved a backup file.',
        confirmLabel: 'Delete Company (Y)',
        cancelLabel: 'Cancel (N)',
        variant: 'delete',
        onConfirm: async () => {
          await onDeleteCompany(company.id);
          setMode('select');
        },
      });
    },
    [onRequestConfirm, onDeleteCompany]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (mode === 'select' && companies.length > 0) {
        const target = e.target as HTMLElement | null;
        if (target && target.tagName === 'INPUT') return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedIdx((p) => (p + 1) % companies.length);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedIdx((p) => (p - 1 + companies.length) % companies.length);
        } else if (e.key === 'Enter') {
          const activeEl = document.activeElement;
          if (activeEl && activeEl.tagName === 'BUTTON') return;
          const chosen = companies[selectedIdx];
          if (chosen) {
            e.preventDefault();
            onSelectCompany(chosen.id);
            onClose();
          }
        } else if (e.altKey && e.key.toLowerCase() === 'd') {
          const chosen = companies[selectedIdx];
          if (chosen) {
            e.preventDefault();
            e.stopPropagation();
            handleAttemptDeleteCompany(chosen);
          }
        }
      } else if (mode === 'create' || mode === 'alter') {
        if (e.ctrlKey && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          e.stopPropagation();
          const payload = validateCompanyForm();
          if (payload) void executeSave(payload);
        } else if (
          mode === 'alter' &&
          activeCompany &&
          e.altKey &&
          e.key.toLowerCase() === 'd'
        ) {
          e.preventDefault();
          e.stopPropagation();
          handleAttemptDeleteCompany(activeCompany);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    isOpen,
    mode,
    companies,
    selectedIdx,
    activeCompany,
    onSelectCompany,
    onClose,
    validateCompanyForm,
    executeSave,
    handleAttemptDeleteCompany,
  ]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = validateCompanyForm();
    if (!payload) return;
    onRequestConfirm({
      title: mode === 'alter' ? 'Company Alteration — Accept?' : 'Company Creation — Accept?',
      message: `${mode === 'alter' ? 'Update' : 'Create'} company '${payload.name}' (FY from ${payload.financialYearStart})?`,
      confirmLabel: 'Yes (Y)',
      cancelLabel: 'No (N)',
      variant: 'accept',
      onConfirm: () => executeSave(payload),
    });
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupFileText(text);
      onRequestConfirm({
        title: 'Restore Backup File — Accept?',
        message: `Restore ${parsed.companies.length} ${parsed.companies.length === 1 ? 'company' : 'companies'}, ${parsed.ledgers.length} ledgers, ${parsed.stockItems.length} stock items, and ${parsed.vouchers.length} vouchers from '${file.name}'?`,
        confirmLabel: 'Restore (Y)',
        cancelLabel: 'Cancel (N)',
        variant: 'accept',
        onConfirm: async () => {
          await onRestoreBackup(parsed);
          setMode('select');
          onClose();
        },
      });
    } catch (err) {
      onShowError(
        err instanceof Error ? err.message : 'Unable to read backup file.',
        'Invalid Backup File'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="company-modal-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xs border-2 border-[#1E538C] bg-[#FCFBF4] shadow-2xl dark:border-sky-600 dark:bg-slate-900">
        <div className="flex items-center justify-between bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-4 w-4 text-[#F4E3A1]" aria-hidden="true" />
            <div>
              <h2 id="company-modal-title" className="font-display text-sm font-bold">
                Company &amp; Data Management (F3 / Alt+Y)
              </h2>
              <p className="font-mono text-[10px] text-sky-100/90">
                ↑↓ + Enter: Select · Alt+D: Delete · Ctrl+A: Accept · Esc: Quit
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-xs text-sky-100 hover:bg-white/10 hover:text-white"
            aria-label="Close company dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C9D8E8] bg-[#EEF4FA] px-5 py-2 dark:border-slate-700 dark:bg-slate-800/70">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setMode('select')}
              className={`rounded-xs px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === 'select'
                  ? 'bg-[#1E538C] text-white'
                  : 'text-[#1E538C] hover:bg-white dark:text-sky-300 dark:hover:bg-slate-700'
              }`}
            >
              Select ({companies.length})
            </button>
            <button
              type="button"
              onClick={switchToCreate}
              className={`inline-flex items-center gap-1 rounded-xs px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === 'create'
                  ? 'bg-[#1E538C] text-white'
                  : 'text-[#1E538C] hover:bg-white dark:text-sky-300 dark:hover:bg-slate-700'
              }`}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create</span>
            </button>
            {activeCompany && (
              <button
                type="button"
                onClick={switchToAlter}
                className={`inline-flex items-center gap-1 rounded-xs px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'alter'
                    ? 'bg-[#1E538C] text-white'
                    : 'text-[#1E538C] hover:bg-white dark:text-sky-300 dark:hover:bg-slate-700'
                }`}
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Alter</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode('data')}
              className={`inline-flex items-center gap-1 rounded-xs px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === 'data'
                  ? 'bg-[#1E538C] text-white'
                  : 'text-[#1E538C] hover:bg-white dark:text-sky-300 dark:hover:bg-slate-700'
              }`}
            >
              <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Data / Backup</span>
            </button>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              await onCreateSampleCompany();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-xs bg-[#F4E3A1] px-3 py-1 text-xs font-semibold text-slate-900 hover:bg-[#EED987] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{saving ? 'Creating...' : 'Load Sample'}</span>
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto bg-white p-5 dark:bg-slate-900">
          {mode === 'data' ? (
            <div className="space-y-4">
              {/* 1. Google Drive Folder -> Auto-Updating Google Sheet */}
              <div className="rounded-xs border border-[#1E538C]/35 bg-[#F4F9FD] p-4 dark:border-sky-600/50 dark:bg-sky-950/25">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E538C] dark:text-sky-300">
                      Google Drive Folder → Live Google Sheet
                    </h3>
                  </div>
                  {workspaceTokenReady && (
                    <button
                      type="button"
                      disabled={driveFoldersLoading}
                      onClick={() => void onRefreshDriveFolders()}
                      className="inline-flex items-center gap-1 rounded-xs border border-[#9FB5CC] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E538C] hover:bg-[#EEF4FA] disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-sky-300"
                    >
                      <RefreshCw className={`h-3 w-3 ${driveFoldersLoading ? 'animate-spin' : ''}`} />
                      <span>Refresh Folders</span>
                    </button>
                  )}
                </div>

                {!workspaceTokenReady ? (
                  <div className="mt-3 space-y-2.5">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Reconnect Google Drive &amp; Sheets to browse your folders and automatically
                      create/update a live Google Sheet with all your TallyPrime data.
                    </p>
                    <button
                      type="button"
                      onClick={() => void onReconnectWorkspace()}
                      className="inline-flex items-center gap-2 rounded-xs bg-[#1E538C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16416E]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Connect Google Drive &amp; Sheets</span>
                    </button>
                  </div>
                ) : linkedSheetInfo ? (
                  <div className="mt-3 space-y-3">
                    <div className="rounded-xs border border-emerald-200 bg-white p-3 dark:border-emerald-800/70 dark:bg-slate-900">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-emerald-800 dark:text-emerald-400">
                            Connected Sheet: {linkedSheetInfo.sheetTitle}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                            Folder: <strong className="text-slate-800 dark:text-slate-200">{linkedSheetInfo.folderName}</strong>
                            {linkedSheetInfo.lastSyncedAt
                              ? ` · Last updated: ${new Date(linkedSheetInfo.lastSyncedAt).toLocaleString('en-IN')}`
                              : ''}
                          </p>
                        </div>
                        <a
                          href={linkedSheetInfo.spreadsheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xs border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0"
                        >
                          <span>Open Sheet</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={linkedSheetInfo.autoSync}
                            onChange={(e) => onToggleGoogleSheetAutoSync(e.target.checked)}
                            className="h-3.5 w-3.5 accent-[#1E538C]"
                          />
                          <span>Auto-upload &amp; update on every change</span>
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={sheetSyncing}
                            onClick={() =>
                              onRequestConfirm({
                                title: 'Update Google Sheet Now?',
                                message: `Overwrite all TallyPrime tabs in '${linkedSheetInfo.sheetTitle}' inside '${linkedSheetInfo.folderName}' with the latest data?`,
                                confirmLabel: 'Update Sheet (Y)',
                                cancelLabel: 'Cancel (N)',
                                variant: 'accept',
                                onConfirm: onSyncGoogleSheetNow,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-xs bg-[#1E538C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#16416E] disabled:opacity-60"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${sheetSyncing ? 'animate-spin' : ''}`} />
                            <span>{sheetSyncing ? 'Syncing...' : 'Sync Now'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={sheetSyncing}
                            onClick={() =>
                              onRequestConfirm({
                                title: 'Unlink Google Sheet?',
                                message: `Stop auto-syncing to '${linkedSheetInfo.sheetTitle}'? The spreadsheet file in Google Drive will not be deleted.`,
                                confirmLabel: 'Unlink (Y)',
                                cancelLabel: 'Cancel (N)',
                                variant: 'delete',
                                onConfirm: () => onUnlinkGoogleSheet(),
                              })
                            }
                            className="rounded-xs border border-[#9FB5CC] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          >
                            Unlink
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-3">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Select a folder in your Google Drive. A new Google Sheet with tabs for
                      Company, Ledgers, Stock Summary, Day Book, Balance Sheet &amp; P&amp;L will
                      be created there and auto-updated whenever data changes.
                    </p>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <select
                        value={selectedDriveFolderId}
                        onChange={(e) => setSelectedDriveFolderId(e.target.value)}
                        className="flex-1 rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                      >
                        <option value="root">My Drive (Root Folder)</option>
                        {driveFolders.map((folder) => (
                          <option key={folder.id} value={folder.id}>
                            📁 {folder.name}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={sheetSyncing || driveFoldersLoading}
                        onClick={() => {
                          const targetFolder = driveFolders.find((f) => f.id === selectedDriveFolderId);
                          const folderName = targetFolder ? targetFolder.name : 'My Drive';
                          onRequestConfirm({
                            title: 'Create & Link Google Sheet?',
                            message: `Create a new Google Sheet named 'TallyPrime Cloud Data' inside Google Drive folder '${folderName}' and auto-upload all current TallyPrime records?`,
                            confirmLabel: 'Create Sheet (Y)',
                            cancelLabel: 'Cancel (N)',
                            variant: 'accept',
                            onConfirm: () =>
                              onCreateAndLinkGoogleSheet(selectedDriveFolderId, folderName),
                          });
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#1E538C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16416E] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>{sheetSyncing ? 'Creating...' : 'Create & Auto-Sync Sheet'}</span>
                      </button>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        placeholder="Or create new Drive folder (e.g. TallyPrime-Cloud)..."
                        className="flex-1 rounded-xs border border-[#C9D8E8] bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={creatingFolder || !newFolderName.trim()}
                        onClick={async () => {
                          setCreatingFolder(true);
                          try {
                            const created = await onCreateDriveFolder(newFolderName.trim());
                            if (created) {
                              setSelectedDriveFolderId(created.id);
                              setNewFolderName('');
                            }
                          } finally {
                            setCreatingFolder(false);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xs border border-[#1E538C] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E538C] hover:bg-[#EEF4FA] disabled:opacity-50 dark:border-sky-500 dark:bg-slate-800 dark:text-sky-300 whitespace-nowrap shrink-0"
                      >
                        <FolderPlus className="h-3.5 w-3.5" />
                        <span>{creatingFolder ? 'Creating...' : 'New Folder'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {driveFoldersError && (
                  <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                    {driveFoldersError}
                  </p>
                )}
                {sheetSyncError && (
                  <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                    {sheetSyncError}
                  </p>
                )}
              </div>

              {/* 2. Computer Folder (Mac / Windows) -> Auto-Updating Excel (.xlsx) */}
              <div className="rounded-xs border border-[#C9D8E8] bg-[#FCFBF4] p-4 dark:border-slate-700 dark:bg-slate-800/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E538C] dark:text-sky-400">
                      Folder Setup → Sheet-Wise Excel Backup (.xlsx)
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      Select a folder on your MacBook or Windows PC to create &amp; auto-update{' '}
                      <span className="font-mono font-semibold">{EXCEL_FILE_NAME}</span> as a
                      backup with separate sheets for <span className="font-medium">Company, Ledgers, Stock Summary, Day Book, Voucher Entries, Balance Sheet &amp; Profit &amp; Loss</span>.
                    </p>
                  </div>
                </div>

                {folderPickerAvailable && (
                  <div className="mt-3 border-t border-[#E6EEF6] pt-3 dark:border-slate-700">
                    {linkedFolderInfo ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                            Linked Folder: {linkedFolderInfo.name}/{EXCEL_FILE_NAME}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">
                            {linkedFolderInfo.permissionGranted
                              ? `Auto-updating ${EXCEL_FILE_NAME} whenever data changes`
                              : 'Click Sync Excel Now to grant write access for this session'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={onSyncDesktopFolder}
                            className="inline-flex items-center gap-1 rounded-xs bg-[#1E538C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#16416E]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Sync Excel Now</span>
                          </button>
                          <button
                            type="button"
                            onClick={onUnlinkDesktopFolder}
                            className="rounded-xs border border-[#9FB5CC] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          >
                            Unlink
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={onLinkDesktopFolder}
                          className="inline-flex items-center gap-1.5 rounded-xs bg-[#1E538C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#16416E]"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>Select Folder (Auto-Create Excel)</span>
                        </button>
                        <button
                          type="button"
                          onClick={onDownloadExcel}
                          className="inline-flex items-center gap-1.5 rounded-xs border border-[#9FB5CC] bg-[#F4E3A1] px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-[#EED987]"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          <span>Download Excel (.xlsx)</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {!folderPickerAvailable && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={onDownloadExcel}
                      className="inline-flex items-center gap-1.5 rounded-xs border border-[#9FB5CC] bg-[#F4E3A1] px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-[#EED987]"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      <span>Download Excel (.xlsx)</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Backup to Device File (MacBook / Android / iOS) */}
              <div className="rounded-xs border border-[#C9D8E8] bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E538C] dark:text-sky-400">
                  Backup Data File (MacBook · Windows · Android · iOS)
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Download a complete <span className="font-mono font-semibold">{APP_FOLDER_NAME}</span>{' '}
                  backup file to your device storage to keep a permanent copy or move between devices.
                </p>
                <div className="mt-3 flex flex-wrap gap-2.5">
                  {activeCompany && (
                    <button
                      type="button"
                      onClick={() => onDownloadBackup(activeCompany)}
                      className="inline-flex items-center gap-1.5 rounded-xs bg-[#1E538C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#16416E]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Backup Active Company</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDownloadBackup(null)}
                    disabled={companies.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-xs border border-[#9FB5CC] bg-[#F4E3A1] px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-[#EED987] disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Backup All Companies ({companies.length})</span>
                  </button>
                </div>
              </div>

              {/* Restore from Device File */}
              <div className="rounded-xs border border-[#C9D8E8] bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E538C] dark:text-sky-400">
                  Restore Backup File
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Select a saved <span className="font-mono font-semibold">{APP_FOLDER_NAME}_*.json</span>{' '}
                  backup file from your device storage.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFilePicked}
                  className="hidden"
                />
                  <div className="mt-3">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xs border border-[#1E538C] bg-white px-4 py-2 text-xs font-semibold text-[#1E538C] hover:bg-[#EEF4FA] disabled:opacity-50 dark:border-sky-500 dark:bg-slate-800 dark:text-sky-300"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Select Backup File to Restore...</span>
                    </button>
                  </div>
                </div>

                {/* Delete / Reset Data Options */}
                <div className="rounded-xs border border-red-200 bg-red-50/40 p-4 dark:border-red-900/60 dark:bg-red-950/20">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-red-700 dark:text-red-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-red-800 dark:text-red-400">
                      Delete Company &amp; Tally Data
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Permanently delete a company, clear all vouchers in the active company, or wipe all stored data.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {activeCompany && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleAttemptDeleteCompany(activeCompany)}
                        className="inline-flex items-center gap-1.5 rounded-xs border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:bg-slate-800 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete Active Company</span>
                      </button>
                    )}

                    {activeCompany && activeVoucherCount > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          onRequestConfirm({
                            title: 'Delete All Vouchers?',
                            message: `Delete all ${activeVoucherCount} voucher(s) of '${activeCompany.name}'? Company profile, ledgers, and stock items will be kept.`,
                            confirmLabel: 'Delete Vouchers (Y)',
                            cancelLabel: 'Cancel (N)',
                            variant: 'delete',
                            onConfirm: onClearActiveCompanyVouchers,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xs border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:bg-slate-800 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Clear All Vouchers ({activeVoucherCount})</span>
                      </button>
                    )}

                    {companies.length > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          onRequestConfirm({
                            title: 'Delete ALL Companies & Data?',
                            message: `Permanently delete ALL ${companies.length} ${companies.length === 1 ? 'company' : 'companies'}, ledgers, stock items, and vouchers from ${storageMode === 'device' ? 'device storage' : 'cloud storage'}?`,
                            warning:
                              'Everything will be erased cleanly. Download a backup above if you want to keep a copy.',
                            confirmLabel: 'Erase Everything (Y)',
                            cancelLabel: 'Cancel (N)',
                            variant: 'delete',
                            onConfirm: async () => {
                              await onWipeAllData();
                              setMode('select');
                            },
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xs bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Reset All Data ({companies.length})</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
          ) : mode === 'select' ? (
            companies.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  No companies created yet. Create your first company, load the sample company, or restore a backup file.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={switchToCreate}
                    className="rounded-xs bg-[#1E538C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16416E]"
                  >
                    Create New Company
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('data')}
                    className="rounded-xs border border-[#9FB5CC] bg-white px-4 py-2 text-xs font-semibold text-[#1E538C] hover:bg-[#EEF4FA]"
                  >
                    Restore Backup File
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-[#E6EEF6] rounded-xs border border-[#9FB5CC] dark:divide-slate-800 dark:border-slate-700">
                {companies.map((c, idx) => {
                  const isActive = c.id === activeCompanyId;
                  const isRowFocused = idx === selectedIdx;
                  return (
                    <div
                      key={c.id}
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={() => {
                        onSelectCompany(c.id);
                        onClose();
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                        isRowFocused
                          ? 'bg-[#FCE588] dark:bg-amber-400/20'
                          : isActive
                            ? 'bg-[#EEF4FA] dark:bg-sky-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {c.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          FY {c.financialYearStart} · {c.currencySymbol}
                          {c.gstin ? ` · GSTIN ${c.gstin}` : ''}
                        </p>
                      </div>
                      <div
                        className="flex shrink-0 items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isActive && (
                          <Check className="mr-1 h-4 w-4 shrink-0 text-[#1E538C] dark:text-sky-400" />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCompany(c.id);
                            setName(c.name);
                            setFinancialYearStart(c.financialYearStart);
                            setCurrencySymbol(c.currencySymbol);
                            setGstin(c.gstin);
                            setState(c.state);
                            setAddress(c.address);
                            setPhone(c.phone);
                            setEmail(c.email);
                            setMode('alter');
                          }}
                          className="rounded-xs p-1.5 text-slate-600 hover:bg-white hover:text-[#1E538C] dark:text-slate-300 dark:hover:bg-slate-800"
                          title="Alter Company"
                          aria-label={`Alter ${c.name}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleAttemptDeleteCompany(c)}
                          className="rounded-xs p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600 dark:text-slate-300 dark:hover:bg-red-950/40"
                          title="Delete Company (Alt+D)"
                          aria-label={`Delete ${c.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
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
                  }
                }
              }}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                  Company Name *
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Ghosh Enterprises Pvt. Ltd."
                  className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    Financial Year Begins
                  </label>
                  <input
                    type="date"
                    required
                    value={financialYearStart}
                    onChange={(e) => setFinancialYearStart(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    Base Currency
                  </label>
                  <select
                    value={currencySymbol}
                    onChange={(e) => setCurrencySymbol(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  >
                    <option value="₹">₹ (INR - India)</option>
                    <option value="৳">৳ (BDT - Bangladesh)</option>
                    <option value="$">$ (USD)</option>
                    <option value="€">€ (EUR)</option>
                    <option value="£">£ (GBP)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    GSTIN / Tax ID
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
                    State / Jurisdiction
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    Phone
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                    Email
                  </label>
                  <input
                    type="email"
                    maxLength={100}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                  Registered Address
                </label>
                <input
                  type="text"
                  maxLength={250}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                />
              </div>

              <div className="flex items-center justify-between gap-2.5 border-t border-[#C9D8E8] pt-3.5 dark:border-slate-800">
                <div>
                  {mode === 'alter' && activeCompany && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleAttemptDeleteCompany(activeCompany)}
                      className="inline-flex items-center gap-1.5 rounded-xs border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-900 dark:bg-slate-800 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Alt+D: Delete Company</span>
                    </button>
                  )}
                </div>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xs border border-[#9FB5CC] bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    Quit (Esc)
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xs bg-[#1E538C] px-5 py-1.5 text-xs font-semibold text-white hover:bg-[#16416E] disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : mode === 'alter' ? 'Accept Alterations (Ctrl+A)' : 'Accept (Ctrl+A)'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
