import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  BookOpen,
  Building2,
  Compass,
  Download,
  HardDrive,
  Home,
  LogOut,
  Moon,
  Package,
  Plus,
  Printer,
  Receipt,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  getWorkspaceAccessToken,
  googleProvider,
  handleFirestoreError,
  isFirestoreConfigured,
  OperationType,
  setWorkspaceAccessToken,
  workspaceGoogleProvider,
} from './firebase';
import { AuthGate } from './components/AuthGate';
import { CompanyModal } from './components/CompanyModal';
import { DayBookView } from './components/DayBookView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GatewayView } from './components/GatewayView';
import { GoToModal } from './components/GoToModal';
import { InventoryView } from './components/InventoryView';
import { LedgersView } from './components/LedgersView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ReportsView } from './components/ReportsView';
import { RightButtonBar } from './components/RightButtonBar';
import { VoucherEditor } from './components/VoucherEditor';
import {
  TallyConfirmConfig,
  TallyConfirmDialog,
  TallyErrorConfig,
  TallyErrorDialog,
  TallyToastBanner,
  TallyToastItem,
} from './components/TallyDialogs';
import {
  buildLocalDemoDataset,
  createCompanyDoc,
  createLedgerDoc,
  createStockItemDoc,
  createVoucherDoc,
  deleteCompanyDoc,
  deleteLedgerDoc,
  deleteStockItemDoc,
  deleteVoucherDoc,
  deleteVouchersBatchDoc,
  newDocId,
  seedDefaultLedgersForCompany,
  seedSampleCompany,
  updateCompanyDoc,
  updateLedgerDoc,
  updateStockItemDoc,
  updateVoucherDoc,
  upsertUserProfile,
} from './services/tallyStore';
import {
  APP_FOLDER_NAME,
  buildDefaultLedgersForLocalCompany,
  DeviceVaultData,
  downloadBackupFile,
  getLinkedFolderInfo,
  linkDesktopFolder,
  loadDeviceVault,
  saveDeviceVault,
  STORAGE_MODE_KEY,
  syncLinkedFolderWithPrompt,
  unlinkDesktopFolder,
  writeExcelToLinkedFolder,
} from './services/deviceStorage';
import {
  buildExcelWorkbookBytes,
  createDriveFolder,
  createLinkedGoogleSheet,
  downloadExcelFile,
  DriveFolderItem,
  EXCEL_FILE_NAME,
  LinkedGoogleSheetInfo,
  listDriveFolders,
  loadLinkedSheetInfo,
  saveLinkedSheetInfo,
  syncDataToGoogleSheet,
  WorkspaceAuthError,
} from './services/spreadsheetSync';
import {
  AppScreen,
  Company,
  Ledger,
  ReportTab,
  StockItem,
  Voucher,
  VoucherType,
} from './types/tally';
import {
  computeBalanceSheet,
  computeGstSummary,
  computeLedgerBalances,
  computeProfitAndLoss,
  computeStockSummary,
  exportToCsv,
} from './utils/accounting';

const THEME_STORAGE_KEY = 'tallyprime_theme';

function TallyWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [localDemoMode, setLocalDemoMode] = useState(false);
  const useLocalVault = localDemoMode || !isFirestoreConfigured;
  const [deviceVault, setDeviceVault] = useState<DeviceVaultData | null>(null);
  const [linkedFolderInfo, setLinkedFolderInfo] = useState<{
    name: string;
    permissionGranted: boolean;
  } | null>(null);
  const [workspaceTokenReady, setWorkspaceTokenReady] = useState(false);
  const [driveFolders, setDriveFolders] = useState<DriveFolderItem[]>([]);
  const [driveFoldersLoading, setDriveFoldersLoading] = useState(false);
  const [driveFoldersError, setDriveFoldersError] = useState<string | null>(null);
  const [linkedSheetInfo, setLinkedSheetInfo] = useState<LinkedGoogleSheetInfo | null>(null);
  const [sheetSyncing, setSheetSyncing] = useState(false);
  const [sheetSyncError, setSheetSyncError] = useState<string | null>(null);
  const sheetSyncInFlightRef = useRef(false);
  const autoSyncReadyRef = useRef(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });

  // Cloud Data State
  const [cloudCompanies, setCloudCompanies] = useState<Company[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string>('');
  const [cloudLedgers, setCloudLedgers] = useState<Ledger[]>([]);
  const [cloudStockItems, setCloudStockItems] = useState<StockItem[]>([]);
  const [cloudVouchers, setCloudVouchers] = useState<Voucher[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);

  // Tally Working Date (F2)
  const [currentDate, setCurrentDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );

  // Navigation State
  const [screen, setScreen] = useState<AppScreen>('gateway');
  const [reportTab, setReportTab] = useState<ReportTab>('balance-sheet');
  const [voucherType, setVoucherType] = useState<VoucherType>('Sales');
  const [editingVoucher, setEditingVoucher] = useState<Voucher | null>(null);
  const [selectedLedgerId, setSelectedLedgerId] = useState<string | null>(null);

  // Modals & TallyPrime Feedback
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [companyModalInitialMode, setCompanyModalInitialMode] = useState<
    'select' | 'create' | 'alter' | 'data' | undefined
  >(undefined);
  const [goToOpen, setGoToOpen] = useState(false);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [masterModalMode, setMasterModalMode] = useState<'create' | 'alter' | null>(null);
  const [masterIdx, setMasterIdx] = useState(0);

  const [tallyError, setTallyError] = useState<TallyErrorConfig | null>(null);
  const [tallyConfirm, setTallyConfirm] = useState<TallyConfirmConfig | null>(null);
  const [tallyToast, setTallyToast] = useState<TallyToastItem | null>(null);

  const showError = useCallback((message: string, title?: string) => {
    setTallyError({ message, title });
  }, []);

  const showToast = useCallback(
    (message: string, kind: 'success' | 'info' | 'warning' = 'success') => {
      const id = String(Date.now());
      setTallyToast({ id, message, kind });
      window.setTimeout(() => {
        setTallyToast((prev) => (prev?.id === id ? null : prev));
      }, 3200);
    },
    []
  );

  const requestConfirm = useCallback((config: TallyConfirmConfig) => {
    setTallyConfirm(config);
  }, []);

  const openCompanyModalWithMode = useCallback(
    (mode?: 'select' | 'create' | 'alter' | 'data') => {
      setCompanyModalInitialMode(mode);
      setCompanyModalOpen(true);
    },
    []
  );

  // Apply Dark/Light Class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  // Check previously linked computer folder (used inside Y: Data) and clear legacy device mode
  useEffect(() => {
    let active = true;
    if (localStorage.getItem(STORAGE_MODE_KEY) === 'device') {
      localStorage.removeItem(STORAGE_MODE_KEY);
    }
    void getLinkedFolderInfo().then((folder) => {
      if (active) setLinkedFolderInfo(folder);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setWorkspaceAccessToken(null);
        setWorkspaceTokenReady(false);
        setDriveFolders([]);
        setDriveFoldersError(null);
        setLinkedSheetInfo(null);
        setSheetSyncError(null);
        autoSyncReadyRef.current = false;
        return;
      }
      setLocalDemoMode(false);
      if (!isFirestoreConfigured) {
        try {
          const existing = await loadDeviceVault();
          if (existing) {
            setDeviceVault(existing);
            setActiveCompanyId(existing.activeCompanyId);
          }
        } catch (err) {
          console.error('Local vault load skipped:', err);
        }
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (snap.exists()) {
          const data = snap.data();
          if (data.activeCompanyId) {
            setActiveCompanyId(data.activeCompanyId);
          }
          if (data.theme === 'dark' || data.theme === 'light') {
            setTheme(data.theme);
          }
        }
      } catch (err) {
        console.error('User profile fetch skipped:', err);
      }
    });
    return unsub;
  }, []);

  // Subscribe to Companies when authenticated in Cloud mode
  const uid = user?.uid || '';
  useEffect(() => {
    if (!authReady || !uid || useLocalVault) return;
    setLoadingData(true);
    const q = query(
      collection(db, 'companies'),
      where('ownerId', '==', uid),
      limit(20)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Company[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Company, 'id'>),
        }));
        setCloudCompanies(list);
        setActiveCompanyId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id || '';
        });
        setLoadingData(false);
      },
      (err) => {
        setLoadingData(false);
        handleFirestoreError(err, OperationType.LIST, 'companies');
      }
    );
    return unsub;
  }, [authReady, uid, useLocalVault]);

  // Subscribe to Ledgers, StockItems, and Vouchers for verified active company (Cloud mode)
  const verifiedCompanyId = useMemo(
    () => (cloudCompanies.some((c) => c.id === activeCompanyId) ? activeCompanyId : ''),
    [cloudCompanies, activeCompanyId]
  );

  useEffect(() => {
    if (!authReady || !uid || !verifiedCompanyId || useLocalVault) {
      if (!useLocalVault) {
        setCloudLedgers([]);
        setCloudStockItems([]);
        setCloudVouchers([]);
      }
      return;
    }

    const ledgersPath = `companies/${verifiedCompanyId}/ledgers`;
    const stockPath = `companies/${verifiedCompanyId}/stockItems`;
    const vouchersPath = `companies/${verifiedCompanyId}/vouchers`;

    const unsubLedgers = onSnapshot(
      query(collection(db, ledgersPath), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        setCloudLedgers(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Ledger, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, ledgersPath)
    );

    const unsubStock = onSnapshot(
      query(collection(db, stockPath), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        setCloudStockItems(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockItem, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, stockPath)
    );

    const unsubVouchers = onSnapshot(
      query(collection(db, vouchersPath), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        setCloudVouchers(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Voucher, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, vouchersPath)
    );

    return () => {
      unsubLedgers();
      unsubStock();
      unsubVouchers();
    };
  }, [authReady, uid, verifiedCompanyId, useLocalVault]);

  // Unified active companies & per-company records
  const companies = useMemo(
    () => (useLocalVault ? deviceVault?.companies ?? [] : cloudCompanies),
    [useLocalVault, deviceVault, cloudCompanies]
  );

  const ledgers = useMemo(
    () =>
      useLocalVault
        ? (deviceVault?.ledgers ?? []).filter((l) => l.companyId === activeCompanyId)
        : cloudLedgers,
    [useLocalVault, deviceVault, activeCompanyId, cloudLedgers]
  );

  const stockItems = useMemo(
    () =>
      useLocalVault
        ? (deviceVault?.stockItems ?? []).filter((s) => s.companyId === activeCompanyId)
        : cloudStockItems,
    [useLocalVault, deviceVault, activeCompanyId, cloudStockItems]
  );

  const vouchers = useMemo(
    () =>
      useLocalVault
        ? (deviceVault?.vouchers ?? []).filter((v) => v.companyId === activeCompanyId)
        : cloudVouchers,
    [useLocalVault, deviceVault, activeCompanyId, cloudVouchers]
  );

  const commitDeviceVault = useCallback(async (nextVault: DeviceVaultData) => {
    setDeviceVault(nextVault);
    await saveDeviceVault(nextVault);
    const folder = await getLinkedFolderInfo();
    setLinkedFolderInfo(folder);
  }, []);

  // Load saved Google Sheet linkage metadata (non-secret) per user
  useEffect(() => {
    if (!uid) {
      setLinkedSheetInfo(null);
      return;
    }
    setLinkedSheetInfo(loadLinkedSheetInfo(uid));
  }, [uid]);

  const handleRefreshDriveFolders = useCallback(async (tokenOverride?: string) => {
    const token = tokenOverride || getWorkspaceAccessToken();
    if (!token) {
      setWorkspaceTokenReady(false);
      return;
    }
    setDriveFoldersLoading(true);
    setDriveFoldersError(null);
    try {
      const folders = await listDriveFolders(token);
      setDriveFolders(folders);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setWorkspaceAccessToken(null);
        setWorkspaceTokenReady(false);
        setDriveFoldersError(err.message);
      } else {
        setDriveFoldersError(
          err instanceof Error ? err.message : 'Unable to load Google Drive folders.'
        );
      }
    } finally {
      setDriveFoldersLoading(false);
    }
  }, []);

  const handleSignInGoogle = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      localStorage.setItem(STORAGE_MODE_KEY, 'cloud');
      const cred = await signInWithPopup(auth, googleProvider);
      setLocalDemoMode(false);
      if (cred.user && isFirestoreConfigured) {
        await upsertUserProfile(
          cred.user.uid,
          cred.user.displayName || cred.user.email || 'Accountant',
          activeCompanyId,
          theme
        );
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to complete Google Sign-In.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleReconnectWorkspace = useCallback(async () => {
    setDriveFoldersError(null);
    setSheetSyncError(null);
    try {
      const cred = await signInWithPopup(auth, workspaceGoogleProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      if (!oauthCred?.accessToken) {
        setDriveFoldersError('Google Drive & Sheets permission token was not returned.');
        return;
      }
      setWorkspaceAccessToken(oauthCred.accessToken);
      setWorkspaceTokenReady(true);
      await handleRefreshDriveFolders(oauthCred.accessToken);
      showToast('Google Drive & Sheets connected');
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Unable to connect Google Drive & Sheets.';
      const msg =
        rawMsg.includes('access_denied') || rawMsg.includes('403')
          ? 'Google Drive/Sheets is in Testing mode (403 access_denied). Add your Gmail under Google Cloud Console → OAuth consent screen → Test users, or use Folder Setup → Excel (.xlsx) backup below.'
          : rawMsg;
      setDriveFoldersError(msg);
      showError(msg);
    }
  }, [handleRefreshDriveFolders, showError, showToast]);

  const handleSignOut = async () => {
    localStorage.removeItem(STORAGE_MODE_KEY);
    setWorkspaceAccessToken(null);
    setWorkspaceTokenReady(false);
    setDriveFolders([]);
    setDriveFoldersError(null);
    setLinkedSheetInfo(null);
    setSheetSyncError(null);
    autoSyncReadyRef.current = false;
    if (localDemoMode) {
      setLocalDemoMode(false);
      setActiveCompanyId('');
      return;
    }
    await signOut(auth);
  };

  const activeCompany = useMemo(
    () => companies.find((c) => c.id === activeCompanyId) || null,
    [companies, activeCompanyId]
  );

  // Refresh Drive folders automatically when Y: Data tab is opened
  useEffect(() => {
    if (
      companyModalOpen &&
      companyModalInitialMode === 'data' &&
      workspaceTokenReady &&
      driveFolders.length === 0 &&
      !driveFoldersLoading
    ) {
      void handleRefreshDriveFolders();
    }
  }, [
    companyModalOpen,
    companyModalInitialMode,
    workspaceTokenReady,
    driveFolders.length,
    driveFoldersLoading,
    handleRefreshDriveFolders,
  ]);

  const handleCreateDriveFolder = useCallback(
    async (folderName: string): Promise<DriveFolderItem | null> => {
      const token = getWorkspaceAccessToken();
      if (!token) {
        setWorkspaceTokenReady(false);
        setDriveFoldersError('Please connect Google Drive & Sheets first.');
        return null;
      }
      setDriveFoldersError(null);
      try {
        const created = await createDriveFolder(token, folderName);
        setDriveFolders((prev) =>
          [...prev.filter((f) => f.id !== created.id), created].sort((a, b) =>
            a.name.localeCompare(b.name)
          )
        );
        showToast(`Created Drive folder: ${created.name}`);
        return created;
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          setWorkspaceAccessToken(null);
          setWorkspaceTokenReady(false);
          setDriveFoldersError(err.message);
        } else {
          const msg = err instanceof Error ? err.message : 'Unable to create Drive folder.';
          setDriveFoldersError(msg);
          showError(msg);
        }
        return null;
      }
    },
    [showError, showToast]
  );

  const handleCreateAndLinkGoogleSheet = useCallback(
    async (folderId: string, folderName: string) => {
      const token = getWorkspaceAccessToken();
      if (!token || !uid) {
        setWorkspaceTokenReady(false);
        setSheetSyncError('Please connect Google Drive & Sheets first.');
        return;
      }
      setSheetSyncing(true);
      setSheetSyncError(null);
      sheetSyncInFlightRef.current = true;
      try {
        const info = await createLinkedGoogleSheet(
          token,
          folderId,
          folderName,
          'TallyPrime Cloud Data',
          companies,
          activeCompany,
          ledgers,
          stockItems,
          vouchers
        );
        setLinkedSheetInfo(info);
        saveLinkedSheetInfo(uid, info);
        showToast(`Google Sheet created & synced in ${folderName}`);
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          setWorkspaceAccessToken(null);
          setWorkspaceTokenReady(false);
          setSheetSyncError(err.message);
        } else {
          const msg = err instanceof Error ? err.message : 'Unable to create Google Sheet.';
          setSheetSyncError(msg);
          showError(msg);
        }
      } finally {
        sheetSyncInFlightRef.current = false;
        setSheetSyncing(false);
      }
    },
    [uid, companies, activeCompany, ledgers, stockItems, vouchers, showError, showToast]
  );

  const handleSyncGoogleSheetNow = useCallback(async () => {
    const token = getWorkspaceAccessToken();
    if (!token || !uid || !linkedSheetInfo) {
      if (!token) {
        setWorkspaceTokenReady(false);
        setSheetSyncError('Please reconnect Google Drive & Sheets to sync.');
      }
      return;
    }
    if (sheetSyncInFlightRef.current) return;
    sheetSyncInFlightRef.current = true;
    setSheetSyncing(true);
    setSheetSyncError(null);
    try {
      const lastSyncedAt = await syncDataToGoogleSheet(
        token,
        linkedSheetInfo.spreadsheetId,
        companies,
        activeCompany,
        ledgers,
        stockItems,
        vouchers
      );
      const next: LinkedGoogleSheetInfo = { ...linkedSheetInfo, lastSyncedAt };
      setLinkedSheetInfo(next);
      saveLinkedSheetInfo(uid, next);
      showToast('Google Sheet updated successfully');
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setWorkspaceAccessToken(null);
        setWorkspaceTokenReady(false);
        setSheetSyncError(err.message);
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to update Google Sheet.';
        setSheetSyncError(msg);
        showError(msg);
      }
    } finally {
      sheetSyncInFlightRef.current = false;
      setSheetSyncing(false);
    }
  }, [uid, linkedSheetInfo, companies, activeCompany, ledgers, stockItems, vouchers, showError, showToast]);

  const handleToggleGoogleSheetAutoSync = useCallback(
    (enabled: boolean) => {
      if (!uid || !linkedSheetInfo) return;
      const next: LinkedGoogleSheetInfo = { ...linkedSheetInfo, autoSync: enabled };
      setLinkedSheetInfo(next);
      saveLinkedSheetInfo(uid, next);
      showToast(enabled ? 'Google Sheet auto-sync enabled' : 'Google Sheet auto-sync paused', 'info');
    },
    [uid, linkedSheetInfo, showToast]
  );

  const handleUnlinkGoogleSheet = useCallback(() => {
    if (!uid) return;
    saveLinkedSheetInfo(uid, null);
    setLinkedSheetInfo(null);
    setSheetSyncError(null);
    showToast('Unlinked Google Sheet', 'info');
  }, [uid, showToast]);

  const handleDownloadExcel = useCallback(() => {
    try {
      downloadExcelFile(companies, activeCompany, ledgers, stockItems, vouchers);
      showToast(`Downloaded ${EXCEL_FILE_NAME}`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to export Excel workbook.');
    }
  }, [companies, activeCompany, ledgers, stockItems, vouchers, showError, showToast]);

  const linkedSheetId = linkedSheetInfo?.spreadsheetId || '';
  const linkedSheetAutoSync = Boolean(linkedSheetInfo?.autoSync);

  // Debounced auto-sync for linked Computer Folder Excel (.xlsx) & linked Google Sheet
  useEffect(() => {
    if (!authReady || loadingData) return;
    if (!uid && !localDemoMode) return;
    if (!autoSyncReadyRef.current) {
      autoSyncReadyRef.current = true;
      return;
    }

    const timer = window.setTimeout(() => {
      if (linkedFolderInfo?.permissionGranted) {
        try {
          const bytes = buildExcelWorkbookBytes(
            companies,
            activeCompany,
            ledgers,
            stockItems,
            vouchers
          );
          void writeExcelToLinkedFolder(bytes);
        } catch {
          // ignore background excel write error
        }
      }

      if (
        uid &&
        linkedSheetId &&
        linkedSheetAutoSync &&
        workspaceTokenReady &&
        !sheetSyncInFlightRef.current
      ) {
        const token = getWorkspaceAccessToken();
        if (!token) {
          setWorkspaceTokenReady(false);
          return;
        }
        sheetSyncInFlightRef.current = true;
        setSheetSyncing(true);
        setSheetSyncError(null);
        void syncDataToGoogleSheet(
          token,
          linkedSheetId,
          companies,
          activeCompany,
          ledgers,
          stockItems,
          vouchers
        )
          .then((lastSyncedAt) => {
            setLinkedSheetInfo((prev) => {
              if (!prev || prev.spreadsheetId !== linkedSheetId) return prev;
              const updated = { ...prev, lastSyncedAt };
              saveLinkedSheetInfo(uid, updated);
              return updated;
            });
          })
          .catch((err) => {
            if (err instanceof WorkspaceAuthError) {
              setWorkspaceAccessToken(null);
              setWorkspaceTokenReady(false);
              setSheetSyncError(err.message);
            } else {
              setSheetSyncError(
                err instanceof Error ? err.message : 'Google Sheet auto-sync failed.'
              );
            }
          })
          .finally(() => {
            sheetSyncInFlightRef.current = false;
            setSheetSyncing(false);
          });
      }
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    loadingData,
    uid,
    localDemoMode,
    companies,
    activeCompany,
    ledgers,
    stockItems,
    vouchers,
    linkedFolderInfo?.permissionGranted,
    linkedSheetId,
    linkedSheetAutoSync,
    workspaceTokenReady,
  ]);

  const navigate = useCallback(
    (
      nextScreen: AppScreen,
      opts?: {
        reportTab?: ReportTab;
        voucherType?: VoucherType;
        voucherId?: string;
        ledgerId?: string;
      }
    ) => {
      setScreen(nextScreen);
      if (opts?.reportTab) setReportTab(opts.reportTab);
      if (opts?.voucherType) {
        setVoucherType(opts.voucherType);
        setEditingVoucher(null);
      }
      if (opts?.voucherId) {
        const found = vouchers.find((v) => v.id === opts.voucherId) || null;
        setEditingVoucher(found);
      } else if (nextScreen !== 'vouchers') {
        setEditingVoucher(null);
      }
      if (opts?.ledgerId !== undefined) {
        setSelectedLedgerId(opts.ledgerId);
      } else if (nextScreen !== 'ledgers') {
        setSelectedLedgerId(null);
      }
    },
    [vouchers]
  );

  // Derived Accounting Reports
  const balances = useMemo(
    () => computeLedgerBalances(ledgers, vouchers),
    [ledgers, vouchers]
  );
  const stockRows = useMemo(
    () => computeStockSummary(stockItems, vouchers),
    [stockItems, vouchers]
  );
  const pnl = useMemo(
    () => computeProfitAndLoss(balances, stockRows),
    [balances, stockRows]
  );
  const bs = useMemo(
    () => computeBalanceSheet(balances, pnl),
    [balances, pnl]
  );
  const gst = useMemo(() => computeGstSummary(vouchers), [vouchers]);

  const handleGlobalExport = useCallback(() => {
    if (!activeCompany) return;
    const prefix = activeCompany.name.replace(/\s+/g, '_');
    if (screen === 'inventory') {
      exportToCsv(
        `${prefix}_StockSummary.csv`,
        ['Item', 'SKU', 'HSN', 'GST %', 'Closing Qty', 'Avg Rate', 'Closing Value'],
        stockRows.map((r) => [
          r.item.name,
          r.item.sku,
          r.item.hsnCode,
          r.item.gstRate,
          r.closingQty,
          r.avgRate,
          r.closingValue,
        ])
      );
    } else if (screen === 'ledgers' || (screen === 'reports' && reportTab === 'trial-balance')) {
      exportToCsv(
        `${prefix}_TrialBalance.csv`,
        ['Ledger', 'Group', 'Debit Closing', 'Credit Closing'],
        balances.map((b) => [
          b.ledger.name,
          b.ledger.group,
          b.closingSide === 'Dr' ? b.closingAmount : 0,
          b.closingSide === 'Cr' ? b.closingAmount : 0,
        ])
      );
    } else {
      exportToCsv(
        `${prefix}_DayBook.csv`,
        ['Date', 'Voucher No', 'Type', 'Particulars', 'Narration', 'Tax', 'Total'],
        vouchers.map((v) => [
          v.date,
          v.voucherNumber,
          v.voucherType,
          v.partyName || v.entries[0]?.ledgerName || '',
          v.narration,
          v.taxAmount,
          v.totalAmount,
        ])
      );
    }
    showToast('Exported CSV report successfully');
  }, [activeCompany, screen, reportTab, stockRows, balances, vouchers, showToast]);

  // Global TallyPrime Keyboard Shortcuts (MacBook, Windows, External Keyboards)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (tallyError || tallyConfirm) return;

      if ((e.altKey && e.key.toLowerCase() === 'k') || e.key === 'F3') {
        e.preventDefault();
        openCompanyModalWithMode('select');
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        openCompanyModalWithMode('data');
        return;
      }

      if (!activeCompany) {
        if (e.key === 'Escape' && companyModalOpen) {
          setCompanyModalOpen(false);
        }
        return;
      }

      // Master Creation / Alteration modal keyboard navigation
      if (masterModalMode) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setMasterIdx((p) => (p + 1) % 3);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setMasterIdx((p) => (p + 2) % 3);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (masterIdx === 0) {
            setMasterModalMode(null);
            navigate('ledgers');
          } else if (masterIdx === 1) {
            setMasterModalMode(null);
            navigate('inventory');
          } else {
            const m = masterModalMode;
            setMasterModalMode(null);
            openCompanyModalWithMode(m === 'alter' ? 'alter' : 'create');
          }
        } else if (e.key.toLowerCase() === 'l' && !e.altKey && !e.ctrlKey) {
          e.preventDefault();
          setMasterModalMode(null);
          navigate('ledgers');
        } else if (e.key.toLowerCase() === 's' && !e.altKey && !e.ctrlKey) {
          e.preventDefault();
          setMasterModalMode(null);
          navigate('inventory');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setMasterModalMode(null);
        }
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGoToOpen(true);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        handleGlobalExport();
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        window.print();
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        setDateModalOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        if (goToOpen) return setGoToOpen(false);
        if (companyModalOpen) return setCompanyModalOpen(false);
        if (dateModalOpen) return setDateModalOpen(false);
        if (screen === 'ledgers' && selectedLedgerId) {
          setSelectedLedgerId(null);
          return;
        }
        if (screen !== 'gateway') {
          navigate('gateway');
        }
        return;
      }
      if (e.altKey && e.key === 'F6') {
        e.preventDefault();
        navigate('vouchers', { voucherType: 'Credit Note' });
        return;
      }
      if (e.altKey && e.key === 'F5') {
        e.preventDefault();
        navigate('vouchers', { voucherType: 'Debit Note' });
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        navigate('vouchers', { voucherType: 'Contra' });
      } else if (e.key === 'F5') {
        e.preventDefault();
        navigate('vouchers', { voucherType: 'Payment' });
      } else if (e.key === 'F6') {
        e.preventDefault();
        navigate('vouchers', { voucherType: 'Receipt' });
      } else if (e.key === 'F7') {
        e.preventDefault();
        navigate('vouchers', { voucherType: 'Journal' });
      } else if (e.key === 'F8') {
        e.preventDefault();
        navigate('vouchers', { voucherType: 'Sales' });
      } else if (e.key === 'F9') {
        e.preventDefault();
        navigate('vouchers', { voucherType: 'Purchase' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeCompany,
    tallyError,
    tallyConfirm,
    screen,
    selectedLedgerId,
    goToOpen,
    companyModalOpen,
    dateModalOpen,
    masterModalMode,
    masterIdx,
    navigate,
    handleGlobalExport,
    openCompanyModalWithMode,
  ]);

  // CRUD Handlers
  const handleSelectCompany = async (id: string) => {
    setActiveCompanyId(id);
    setScreen('gateway');
    const chosen = companies.find((c) => c.id === id);
    if (chosen) showToast(`Switched Company: ${chosen.name}`);
    if (useLocalVault && deviceVault) {
      await commitDeviceVault({ ...deviceVault, activeCompanyId: id });
    } else if (user && !useLocalVault) {
      await upsertUserProfile(
        user.uid,
        user.displayName || user.email || 'Accountant',
        id,
        theme
      );
    }
  };

  const handleCreateCompany = async (
    data: Omit<Company, 'id' | 'ownerId' | 'seededDemo'>
  ) => {
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        const id = newDocId('co');
        const newCo: Company = {
          ...data,
          id,
          ownerId: 'device_user',
          seededDemo: false,
        };
        const baseVault: DeviceVaultData = deviceVault ?? {
          app: APP_FOLDER_NAME,
          version: 2,
          updatedAt: new Date().toISOString(),
          activeCompanyId: id,
          companies: [],
          ledgers: [],
          stockItems: [],
          vouchers: [],
        };
        const defaultLedgers = buildDefaultLedgersForLocalCompany('device_user', id);
        setActiveCompanyId(id);
        await commitDeviceVault({
          ...baseVault,
          activeCompanyId: id,
          companies: [...baseVault.companies, newCo],
          ledgers: [...baseVault.ledgers, ...defaultLedgers],
        });
      } else {
        const id = await createCompanyDoc(user.uid, data, false);
        await seedDefaultLedgersForCompany(user.uid, id);
        setActiveCompanyId(id);
        await upsertUserProfile(
          user.uid,
          user.displayName || user.email || 'Accountant',
          id,
          theme
        );
      }
      setTallyConfirm(null);
      showToast(`Company Created: ${data.name}`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to create company.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateCompany = async (
    companyId: string,
    data: Omit<Company, 'id' | 'ownerId'>
  ) => {
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (deviceVault) {
          await commitDeviceVault({
            ...deviceVault,
            companies: deviceVault.companies.map((c) =>
              c.id === companyId ? { ...c, ...data } : c
            ),
          });
        }
      } else {
        await updateCompanyDoc(companyId, data);
      }
      setTallyConfirm(null);
      showToast(`Company Altered: ${data.name}`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to alter company.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCompany = async (companyId: string) => {
    const target = companies.find((c) => c.id === companyId);
    const remaining = companies.filter((c) => c.id !== companyId);
    const nextActiveId =
      activeCompanyId === companyId ? remaining[0]?.id || '' : activeCompanyId;
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (deviceVault) {
          await commitDeviceVault({
            ...deviceVault,
            activeCompanyId: nextActiveId,
            companies: deviceVault.companies.filter((c) => c.id !== companyId),
            ledgers: deviceVault.ledgers.filter((l) => l.companyId !== companyId),
            stockItems: deviceVault.stockItems.filter((s) => s.companyId !== companyId),
            vouchers: deviceVault.vouchers.filter((v) => v.companyId !== companyId),
          });
        }
      } else {
        await deleteCompanyDoc(user.uid, companyId);
        await upsertUserProfile(
          user.uid,
          user.displayName || user.email || 'Accountant',
          nextActiveId,
          theme
        );
      }
      setActiveCompanyId(nextActiveId);
      setSelectedLedgerId(null);
      setEditingVoucher(null);
      setScreen('gateway');
      setTallyConfirm(null);
      showToast(
        target ? `Deleted Company: ${target.name}` : 'Company Deleted',
        'warning'
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to delete company.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearActiveCompanyVouchers = async () => {
    if (!activeCompany) return;
    const ids = vouchers.map((v) => v.id);
    if (ids.length === 0) return;
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (deviceVault) {
          await commitDeviceVault({
            ...deviceVault,
            vouchers: deviceVault.vouchers.filter(
              (v) => v.companyId !== activeCompany.id
            ),
          });
        }
      } else {
        await deleteVouchersBatchDoc(activeCompany.id, ids);
      }
      setEditingVoucher(null);
      setTallyConfirm(null);
      showToast(`Cleared ${ids.length} voucher(s) in ${activeCompany.name}`, 'warning');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to clear vouchers.');
    } finally {
      setSaving(false);
    }
  };

  const handleWipeAllData = async () => {
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        await commitDeviceVault({
          app: APP_FOLDER_NAME,
          version: 2,
          updatedAt: new Date().toISOString(),
          activeCompanyId: '',
          companies: [],
          ledgers: [],
          stockItems: [],
          vouchers: [],
        });
      } else {
        for (const co of companies) {
          await deleteCompanyDoc(user.uid, co.id);
        }
        await upsertUserProfile(
          user.uid,
          user.displayName || user.email || 'Accountant',
          '',
          theme
        );
      }
      setActiveCompanyId('');
      setSelectedLedgerId(null);
      setEditingVoucher(null);
      setScreen('gateway');
      setTallyConfirm(null);
      showToast('All companies and accounting data deleted', 'warning');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to reset data.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSampleCompany = async () => {
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        const demo = buildLocalDemoDataset();
        const freshCoId = newDocId('co');
        const idMap = new Map<string, string>();
        const newLedgers = demo.ledgers.map((l) => {
          const nid = newDocId('led');
          idMap.set(l.id, nid);
          return { ...l, id: nid, ownerId: 'device_user', companyId: freshCoId };
        });
        const itemMap = new Map<string, string>();
        const newStock = demo.stockItems.map((s) => {
          const nid = newDocId('itm');
          itemMap.set(s.id, nid);
          return { ...s, id: nid, ownerId: 'device_user', companyId: freshCoId };
        });
        const newVouchers = demo.vouchers.map((v) => ({
          ...v,
          id: newDocId('vch'),
          ownerId: 'device_user',
          companyId: freshCoId,
          partyLedgerId: idMap.get(v.partyLedgerId) || v.partyLedgerId,
          entries: v.entries.map((e) => ({
            ...e,
            ledgerId: idMap.get(e.ledgerId) || e.ledgerId,
          })),
          inventoryLines: v.inventoryLines.map((il) => ({
            ...il,
            itemId: itemMap.get(il.itemId) || il.itemId,
          })),
        }));
        const existingNames = new Set((deviceVault?.companies ?? []).map((c) => c.name));
        let coName = 'Apex Precision Traders Pvt. Ltd.';
        if (existingNames.has(coName)) {
          coName = `Apex Precision Traders (${(deviceVault?.companies.length ?? 0) + 1})`;
        }
        const newCo: Company = {
          ...demo.company,
          id: freshCoId,
          ownerId: 'device_user',
          name: coName,
        };
        const baseVault: DeviceVaultData = deviceVault ?? {
          app: APP_FOLDER_NAME,
          version: 2,
          updatedAt: new Date().toISOString(),
          activeCompanyId: freshCoId,
          companies: [],
          ledgers: [],
          stockItems: [],
          vouchers: [],
        };
        setActiveCompanyId(freshCoId);
        await commitDeviceVault({
          ...baseVault,
          activeCompanyId: freshCoId,
          companies: [...baseVault.companies, newCo],
          ledgers: [...baseVault.ledgers, ...newLedgers],
          stockItems: [...baseVault.stockItems, ...newStock],
          vouchers: [...baseVault.vouchers, ...newVouchers],
        });
      } else {
        const id = await seedSampleCompany(user.uid);
        setActiveCompanyId(id);
        await upsertUserProfile(
          user.uid,
          user.displayName || user.email || 'Accountant',
          id,
          theme
        );
      }
      showToast('Sample GST Trading Company loaded');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to create sample company.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVoucher = async (
    data: Omit<Voucher, 'id' | 'ownerId' | 'companyId'>,
    existingId?: string
  ) => {
    if (!activeCompany) return;
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (!deviceVault) return;
        let nextAllVouchers: Voucher[];
        if (existingId) {
          nextAllVouchers = deviceVault.vouchers.map((v) =>
            v.id === existingId ? { ...v, ...data } : v
          );
        } else {
          const newV: Voucher = {
            ...data,
            id: newDocId('vch'),
            ownerId: 'device_user',
            companyId: activeCompany.id,
          };
          nextAllVouchers = [newV, ...deviceVault.vouchers];
        }
        await commitDeviceVault({ ...deviceVault, vouchers: nextAllVouchers });
      } else {
        if (existingId) {
          await updateVoucherDoc(activeCompany.id, existingId, data);
        } else {
          await createVoucherDoc(user.uid, activeCompany.id, data);
        }
      }
      setTallyConfirm(null);
      if (existingId) {
        setEditingVoucher(null);
        setScreen('daybook');
        showToast(`${data.voucherType} Voucher Altered — ${data.voucherNumber}`);
      } else {
        showToast(`${data.voucherType} Voucher Accepted — ${data.voucherNumber}`);
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to save voucher.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVoucher = async (voucherId: string) => {
    if (!activeCompany) return;
    const target = vouchers.find((v) => v.id === voucherId);
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (deviceVault) {
          await commitDeviceVault({
            ...deviceVault,
            vouchers: deviceVault.vouchers.filter((v) => v.id !== voucherId),
          });
        }
      } else {
        await deleteVoucherDoc(activeCompany.id, voucherId);
      }
      setTallyConfirm(null);
      setEditingVoucher(null);
      setScreen('daybook');
      showToast(
        target ? `Deleted Voucher ${target.voucherNumber}` : 'Voucher Deleted',
        'warning'
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to delete voucher.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVouchersBatch = async (voucherIds: string[]) => {
    if (!activeCompany || voucherIds.length === 0) return;
    const idSet = new Set(voucherIds);
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (deviceVault) {
          await commitDeviceVault({
            ...deviceVault,
            vouchers: deviceVault.vouchers.filter((v) => !idSet.has(v.id)),
          });
        }
      } else {
        await deleteVouchersBatchDoc(activeCompany.id, voucherIds);
      }
      setTallyConfirm(null);
      setEditingVoucher(null);
      showToast(`Deleted ${voucherIds.length} voucher(s)`, 'warning');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to delete vouchers.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateLedger = async (
    data: Omit<Ledger, 'id' | 'ownerId' | 'companyId'>
  ): Promise<string | void> => {
    if (!activeCompany) return;
    setSaving(true);
    try {
      let createdId = '';
      if (useLocalVault || !user) {
        if (!deviceVault) return;
        createdId = newDocId('led');
        const nextL: Ledger = {
          ...data,
          id: createdId,
          ownerId: 'device_user',
          companyId: activeCompany.id,
        };
        await commitDeviceVault({
          ...deviceVault,
          ledgers: [...deviceVault.ledgers, nextL],
        });
      } else {
        createdId = await createLedgerDoc(user.uid, activeCompany.id, data);
      }
      setTallyConfirm(null);
      showToast(`Ledger Created: ${data.name}`);
      return createdId;
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to create ledger.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateLedger = async (
    id: string,
    data: Omit<Ledger, 'id' | 'ownerId' | 'companyId'>
  ) => {
    if (!activeCompany) return;
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (deviceVault) {
          await commitDeviceVault({
            ...deviceVault,
            ledgers: deviceVault.ledgers.map((l) => (l.id === id ? { ...l, ...data } : l)),
          });
        }
      } else {
        await updateLedgerDoc(activeCompany.id, id, data);
      }
      setTallyConfirm(null);
      showToast(`Ledger Altered: ${data.name}`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to update ledger.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLedger = async (id: string, cascadeVouchers = false) => {
    if (!activeCompany) return;
    const target = ledgers.find((l) => l.id === id);
    const linkedIds = cascadeVouchers
      ? vouchers
          .filter((v) => v.entries.some((e) => e.ledgerId === id))
          .map((v) => v.id)
      : [];
    const linkedSet = new Set(linkedIds);
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (deviceVault) {
          await commitDeviceVault({
            ...deviceVault,
            ledgers: deviceVault.ledgers.filter((l) => l.id !== id),
            vouchers:
              linkedSet.size > 0
                ? deviceVault.vouchers.filter((v) => !linkedSet.has(v.id))
                : deviceVault.vouchers,
          });
        }
      } else {
        if (linkedIds.length > 0) {
          await deleteVouchersBatchDoc(activeCompany.id, linkedIds);
        }
        await deleteLedgerDoc(activeCompany.id, id);
      }
      if (selectedLedgerId === id) setSelectedLedgerId(null);
      setTallyConfirm(null);
      showToast(
        target
          ? linkedIds.length > 0
            ? `Deleted Ledger '${target.name}' & ${linkedIds.length} voucher(s)`
            : `Deleted Ledger: ${target.name}`
          : 'Ledger Deleted',
        'warning'
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to delete ledger.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateStockItem = async (
    data: Omit<StockItem, 'id' | 'ownerId' | 'companyId'>
  ): Promise<string | void> => {
    if (!activeCompany) return;
    setSaving(true);
    try {
      let createdId = '';
      if (useLocalVault || !user) {
        if (!deviceVault) return;
        createdId = newDocId('itm');
        const nextItem: StockItem = {
          ...data,
          id: createdId,
          ownerId: 'device_user',
          companyId: activeCompany.id,
        };
        await commitDeviceVault({
          ...deviceVault,
          stockItems: [...deviceVault.stockItems, nextItem],
        });
      } else {
        createdId = await createStockItemDoc(user.uid, activeCompany.id, data);
      }
      setTallyConfirm(null);
      showToast(`Stock Item Created: ${data.name}`);
      return createdId;
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to create stock item.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStockItem = async (
    id: string,
    data: Omit<StockItem, 'id' | 'ownerId' | 'companyId'>
  ) => {
    if (!activeCompany) return;
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (deviceVault) {
          await commitDeviceVault({
            ...deviceVault,
            stockItems: deviceVault.stockItems.map((s) =>
              s.id === id ? { ...s, ...data } : s
            ),
          });
        }
      } else {
        await updateStockItemDoc(activeCompany.id, id, data);
      }
      setTallyConfirm(null);
      showToast(`Stock Item Altered: ${data.name}`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to update stock item.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStockItem = async (id: string, cascadeVouchers = false) => {
    if (!activeCompany) return;
    const target = stockItems.find((s) => s.id === id);
    const linkedIds = cascadeVouchers
      ? vouchers
          .filter((v) => v.inventoryLines.some((l) => l.itemId === id))
          .map((v) => v.id)
      : [];
    const linkedSet = new Set(linkedIds);
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        if (deviceVault) {
          await commitDeviceVault({
            ...deviceVault,
            stockItems: deviceVault.stockItems.filter((s) => s.id !== id),
            vouchers:
              linkedSet.size > 0
                ? deviceVault.vouchers.filter((v) => !linkedSet.has(v.id))
                : deviceVault.vouchers,
          });
        }
      } else {
        if (linkedIds.length > 0) {
          await deleteVouchersBatchDoc(activeCompany.id, linkedIds);
        }
        await deleteStockItemDoc(activeCompany.id, id);
      }
      setTallyConfirm(null);
      showToast(
        target
          ? linkedIds.length > 0
            ? `Deleted Stock Item '${target.name}' & ${linkedIds.length} voucher(s)`
            : `Deleted Stock Item: ${target.name}`
          : 'Stock Item Deleted',
        'warning'
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to delete stock item.');
    } finally {
      setSaving(false);
    }
  };

  const buildCurrentVaultSnapshot = useCallback((): DeviceVaultData => {
    if (useLocalVault && deviceVault) {
      return deviceVault;
    }
    return {
      app: APP_FOLDER_NAME,
      version: 2,
      updatedAt: new Date().toISOString(),
      activeCompanyId,
      companies,
      ledgers,
      stockItems,
      vouchers,
    };
  }, [useLocalVault, deviceVault, activeCompanyId, companies, ledgers, stockItems, vouchers]);

  const handleLinkDesktopFolder = async () => {
    try {
      const vault = buildCurrentVaultSnapshot();
      const excelBytes = buildExcelWorkbookBytes(
        companies,
        activeCompany,
        ledgers,
        stockItems,
        vouchers
      );
      const { folderName } = await linkDesktopFolder(vault, excelBytes);
      setLinkedFolderInfo({ name: folderName, permissionGranted: true });
      showToast(`Linked folder: ${folderName} (${EXCEL_FILE_NAME} created)`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      showError(err instanceof Error ? err.message : 'Unable to link folder.');
    }
  };

  const handleSyncDesktopFolder = async () => {
    try {
      const vault = buildCurrentVaultSnapshot();
      const excelBytes = buildExcelWorkbookBytes(
        companies,
        activeCompany,
        ledgers,
        stockItems,
        vouchers
      );
      const { folderName } = await syncLinkedFolderWithPrompt(vault, excelBytes);
      setLinkedFolderInfo({ name: folderName, permissionGranted: true });
      showToast(`Updated ${EXCEL_FILE_NAME} in ${folderName}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      showError(err instanceof Error ? err.message : 'Unable to sync linked folder.');
    }
  };

  const handleUnlinkDesktopFolder = async () => {
    await unlinkDesktopFolder();
    setLinkedFolderInfo(null);
    showToast('Unlinked computer folder', 'info');
  };

  const handleDownloadBackup = (singleCompany?: Company | null) => {
    const vault = buildCurrentVaultSnapshot();
    downloadBackupFile(vault, singleCompany);
    showToast(
      singleCompany
        ? `Backup downloaded for ${singleCompany.name}`
        : `Full ${APP_FOLDER_NAME} backup downloaded`
    );
  };

  const handleRestoreBackup = async (restored: DeviceVaultData) => {
    setSaving(true);
    try {
      if (useLocalVault || !user) {
        const current: DeviceVaultData = deviceVault ?? {
          app: APP_FOLDER_NAME,
          version: 2,
          updatedAt: new Date().toISOString(),
          activeCompanyId: restored.activeCompanyId,
          companies: [],
          ledgers: [],
          stockItems: [],
          vouchers: [],
        };

        const restoredCoIds = new Set(restored.companies.map((c) => c.id));
        const mergedCompanies = [
          ...current.companies.filter((c) => !restoredCoIds.has(c.id)),
          ...restored.companies,
        ];
        const mergedLedgers = [
          ...current.ledgers.filter((l) => !restoredCoIds.has(l.companyId)),
          ...restored.ledgers,
        ];
        const mergedStock = [
          ...current.stockItems.filter((s) => !restoredCoIds.has(s.companyId)),
          ...restored.stockItems,
        ];
        const mergedVouchers = [
          ...current.vouchers.filter((v) => !restoredCoIds.has(v.companyId)),
          ...restored.vouchers,
        ];

        setActiveCompanyId(restored.activeCompanyId);
        await commitDeviceVault({
          app: APP_FOLDER_NAME,
          version: 2,
          updatedAt: new Date().toISOString(),
          activeCompanyId: restored.activeCompanyId,
          companies: mergedCompanies,
          ledgers: mergedLedgers,
          stockItems: mergedStock,
          vouchers: mergedVouchers,
        });
      } else {
        let firstCreatedCoId = '';
        for (const co of restored.companies) {
          const newCoId = await createCompanyDoc(
            user.uid,
            {
              name: co.name,
              financialYearStart: co.financialYearStart,
              currencySymbol: co.currencySymbol,
              gstin: co.gstin,
              state: co.state,
              address: co.address,
              phone: co.phone,
              email: co.email,
            },
            co.seededDemo
          );
          if (!firstCreatedCoId) firstCreatedCoId = newCoId;

          const ledgerMap = new Map<string, string>();
          const coLedgers = restored.ledgers.filter((l) => l.companyId === co.id);
          for (const l of coLedgers) {
            const newLedId = await createLedgerDoc(user.uid, newCoId, {
              name: l.name,
              group: l.group,
              openingBalance: l.openingBalance,
              openingType: l.openingType,
              gstin: l.gstin,
              phone: l.phone,
              address: l.address,
            });
            ledgerMap.set(l.id, newLedId);
          }

          const itemMap = new Map<string, string>();
          const coStock = restored.stockItems.filter((s) => s.companyId === co.id);
          for (const s of coStock) {
            const newItemId = await createStockItemDoc(user.uid, newCoId, {
              name: s.name,
              sku: s.sku,
              unit: s.unit,
              hsnCode: s.hsnCode,
              gstRate: s.gstRate,
              openingQty: s.openingQty,
              openingRate: s.openingRate,
              reorderLevel: s.reorderLevel,
            });
            itemMap.set(s.id, newItemId);
          }

          const coVouchers = restored.vouchers.filter((v) => v.companyId === co.id);
          for (const v of coVouchers) {
            await createVoucherDoc(user.uid, newCoId, {
              voucherNumber: v.voucherNumber,
              voucherType: v.voucherType,
              date: v.date,
              partyLedgerId: ledgerMap.get(v.partyLedgerId) || v.partyLedgerId,
              partyName: v.partyName,
              narration: v.narration,
              totalAmount: v.totalAmount,
              taxAmount: v.taxAmount,
              isInterState: v.isInterState,
              entries: v.entries.map((e) => ({
                ...e,
                ledgerId: ledgerMap.get(e.ledgerId) || e.ledgerId,
              })),
              inventoryLines: v.inventoryLines.map((il) => ({
                ...il,
                itemId: itemMap.get(il.itemId) || il.itemId,
              })),
            });
          }
        }
        if (firstCreatedCoId) {
          setActiveCompanyId(firstCreatedCoId);
        }
      }
      setTallyConfirm(null);
      setScreen('gateway');
      showToast(`Restored ${restored.companies.length} company(s) from backup file`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to restore backup file.');
    } finally {
      setSaving(false);
    }
  };

  const toggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (user && !useLocalVault) {
      await upsertUserProfile(
        user.uid,
        user.displayName || user.email || 'Accountant',
        activeCompanyId,
        next
      );
    }
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] dark:bg-[#0B111B]">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Loading TallyPrime Cloud...
        </p>
      </div>
    );
  }

  if (!user && !localDemoMode) {
    return (
      <>
        <AuthGate
          onSignInGoogle={handleSignInGoogle}
          authLoading={authLoading}
          authError={authError}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F9] text-slate-900 dark:bg-[#0B111B] dark:text-slate-100">
      {/* Classic TallyPrime Top Cobalt Bar */}
      <header className="no-print sticky top-0 z-30 bg-[#1F4E78] text-white shadow-xs dark:bg-[#0F243B]">
        <div className="flex h-12 items-center justify-between gap-2 md:gap-4 px-2.5 sm:px-3 lg:px-5">
          {/* Brand */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('gateway')}
              className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap"
            >
              TallyPrime Cloud
            </button>
          </div>

          {/* Center Tally Top Menu Strip (K: Company, Y: Data, G: Go To, E: Export, P: Print) */}
          {activeCompany && (
            <nav
              aria-label="Top Tally Commands"
              className="hidden sm:flex items-center gap-2.5 md:gap-4 lg:gap-5 text-[11px] md:text-xs font-medium"
            >
              <button
                type="button"
                onClick={() => openCompanyModalWithMode('select')}
                className="hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="underline underline-offset-2">K</span>: Company
              </button>

              <button
                type="button"
                onClick={() => openCompanyModalWithMode('data')}
                className="inline-flex items-center gap-1 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
                title="Alt+Y: Folder Sync (Google Sheets & Excel), Backup & Restore"
              >
                <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  <span className="underline underline-offset-2">Y</span>: Data
                </span>
              </button>

              <button
                type="button"
                onClick={() => setGoToOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xs border border-white/25 bg-[#3D71A4] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4980B6] transition-colors whitespace-nowrap shrink-0"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  <span className="underline underline-offset-2">G</span>: Go To
                </span>
              </button>

              <button
                type="button"
                onClick={handleGlobalExport}
                className="inline-flex items-center gap-1 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  <span className="underline underline-offset-2">E</span>: Export
                </span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  <span className="underline underline-offset-2">P</span>: Print
                </span>
              </button>
            </nav>
          )}

          {/* Right Company & Session Controls */}
          <div className="flex items-center gap-1.5 md:gap-2.5 shrink-0">
            {activeCompany && (
              <button
                type="button"
                onClick={() => openCompanyModalWithMode('select')}
                className="hidden md:inline-block max-w-[120px] lg:max-w-[180px] truncate text-xs font-medium text-sky-100 hover:text-white"
                title={activeCompany.name}
              >
                {activeCompany.name}
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-xs text-sky-100 hover:bg-white/10 hover:text-white"
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {localDemoMode ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openCompanyModalWithMode('data')}
                  className="hidden lg:inline-flex items-center gap-1 rounded-xs bg-white/15 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/25 whitespace-nowrap"
                  title="Saved in Device File Storage"
                >
                  <HardDrive className="h-3 w-3" aria-hidden="true" />
                  <span>Device File</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded-xs px-2 py-1 text-xs font-medium text-sky-100 hover:bg-white/10 hover:text-white whitespace-nowrap"
                  title="Switch Storage / Cloud Mode"
                >
                  Switch
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 rounded-xs px-2 py-1 text-xs font-medium text-sky-100 hover:bg-white/10 hover:text-white whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content + Far-Right Vertical Tally Function Key Bar */}
      <div className="flex flex-1">
        <main className="flex flex-1 flex-col min-w-0 pb-16 sm:pb-0">
          {loadingData ? (
            <div className="p-4 space-y-3">
              <div className="h-14 animate-pulse rounded-xs bg-white dark:bg-slate-900" />
              <div className="h-96 animate-pulse rounded-xs bg-white dark:bg-slate-900" />
            </div>
          ) : !activeCompany ? (
            <div className="mx-auto mt-12 w-full max-w-lg overflow-hidden rounded-xs border-2 border-[#1E538C] bg-white shadow-xs dark:border-sky-600 dark:bg-slate-900">
              <div className="flex items-center justify-between bg-[#1E538C] px-5 py-3 text-white dark:bg-[#133A63]">
                <h1 className="font-display text-sm font-bold">Company Setup</h1>
                <span className="font-mono text-[10px] text-sky-100">F3: Company</span>
              </div>
              <div className="p-7 text-center">
                <Compass className="mx-auto h-9 w-9 text-[#1E538C] dark:text-sky-400" />
                <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
                  Create Your First Company
                </h2>
                <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  Start with a blank company ledger or load a ready-to-explore GST trading
                  company with sample stock items and vouchers.
                </p>
                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleCreateSampleCompany}
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xs bg-[#1E538C] px-5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#16416E] disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>{saving ? 'Setting up...' : 'Load Sample GST Company'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCompanyModalWithMode('create')}
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xs border border-[#9FB5CC] bg-[#F4E3A1] px-5 py-2 text-xs sm:text-sm font-semibold text-slate-900 hover:bg-[#EED987]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create Custom Company</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCompanyModalWithMode('data')}
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xs border border-[#9FB5CC] bg-white px-5 py-2 text-xs sm:text-sm font-semibold text-[#1E538C] hover:bg-[#EEF4FA] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
                  >
                    <HardDrive className="h-4 w-4" />
                    <span>Restore Backup</span>
                  </button>
                </div>
              </div>
            </div>
          ) : screen === 'gateway' ? (
            <>
              {/* Mobile Top Quick Bar for Company & Go To */}
              <div className="no-print flex items-center justify-between border-b border-[#C9D8E8] bg-white px-4 py-2 sm:hidden dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => openCompanyModalWithMode('select')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E538C] dark:text-sky-400 truncate max-w-[200px]"
                >
                  <Building2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{activeCompany.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGoToOpen(true)}
                  className="inline-flex items-center gap-1 rounded-xs bg-[#1E538C] px-2.5 py-1 text-xs font-medium text-white"
                >
                  <Search className="h-3 w-3" />
                  <span>Go To</span>
                </button>
              </div>

              <GatewayView
                company={activeCompany}
                currentDate={currentDate}
                balances={balances}
                stockRows={stockRows}
                vouchers={vouchers}
                pnl={pnl}
                bs={bs}
                onNavigate={navigate}
                onOpenDateModal={() => setDateModalOpen(true)}
                onOpenCreateMaster={() => {
                  setMasterIdx(0);
                  setMasterModalMode('create');
                }}
                onOpenAlterMaster={() => {
                  setMasterIdx(0);
                  setMasterModalMode('alter');
                }}
              />
            </>
          ) : screen === 'vouchers' ? (
            <VoucherEditor
              company={activeCompany}
              defaultDate={currentDate}
              ledgers={ledgers}
              balances={balances}
              stockItems={stockItems}
              stockRows={stockRows}
              vouchers={vouchers}
              initialType={voucherType}
              editingVoucher={editingVoucher}
              onSaveVoucher={handleSaveVoucher}
              onDeleteVoucher={handleDeleteVoucher}
              onQuickCreateLedger={handleCreateLedger}
              onQuickCreateStockItem={handleCreateStockItem}
              onShowError={showError}
              onRequestConfirm={requestConfirm}
              onCancel={() => navigate('gateway')}
              saving={saving}
            />
          ) : screen === 'inventory' ? (
            <InventoryView
              company={activeCompany}
              stockRows={stockRows}
              vouchers={vouchers}
              onCreateItem={handleCreateStockItem}
              onUpdateItem={handleUpdateStockItem}
              onDeleteItem={handleDeleteStockItem}
              onShowError={showError}
              onRequestConfirm={requestConfirm}
              saving={saving}
            />
          ) : screen === 'reports' ? (
            <ReportsView
              company={activeCompany}
              activeTab={reportTab}
              onChangeTab={setReportTab}
              balances={balances}
              pnl={pnl}
              bs={bs}
              gst={gst}
              onInspectLedger={(id) => navigate('ledgers', { ledgerId: id })}
              onNewVoucher={(t) => navigate('vouchers', { voucherType: t })}
              onOpenStockSummary={() => navigate('inventory')}
            />
          ) : screen === 'daybook' ? (
            <DayBookView
              company={activeCompany}
              vouchers={vouchers}
              onEditVoucher={(v) => navigate('vouchers', { voucherId: v.id })}
              onNewVoucher={(t) => navigate('vouchers', { voucherType: t })}
              onDeleteVoucher={handleDeleteVoucher}
              onDeleteVouchersBatch={handleDeleteVouchersBatch}
              onRequestConfirm={requestConfirm}
            />
          ) : (
            <LedgersView
              company={activeCompany}
              ledgers={ledgers}
              balances={balances}
              vouchers={vouchers}
              selectedLedgerId={selectedLedgerId}
              onSelectLedger={setSelectedLedgerId}
              onCreateLedger={handleCreateLedger}
              onUpdateLedger={handleUpdateLedger}
              onDeleteLedger={handleDeleteLedger}
              onDeleteVoucher={handleDeleteVoucher}
              onOpenVoucher={(v) => navigate('vouchers', { voucherId: v.id })}
              onShowError={showError}
              onRequestConfirm={requestConfirm}
              saving={saving}
            />
          )}
        </main>

        {activeCompany && (
          <RightButtonBar
            currentScreen={screen}
            activeVoucherType={voucherType}
            activeReportTab={reportTab}
            onOpenDateModal={() => setDateModalOpen(true)}
            onOpenCompanyModal={() => openCompanyModalWithMode('select')}
            onNavigate={navigate}
            onCreditNote={() => navigate('vouchers', { voucherType: 'Credit Note' })}
            onDebitNote={() => navigate('vouchers', { voucherType: 'Debit Note' })}
          />
        )}
      </div>

      {/* Mobile Bottom Tab Bar (Android & iOS) */}
      {activeCompany && (
        <nav
          className="no-print fixed bottom-0 left-0 right-0 z-40 border-t border-[#C9D8E8] bg-white/95 backdrop-blur-md sm:hidden pb-safe dark:border-slate-800 dark:bg-slate-900/95"
          aria-label="Mobile Navigation"
        >
          <div className="grid grid-cols-5 h-14">
            {(
              [
                { id: 'gateway', label: 'Gateway', icon: Home },
                { id: 'vouchers', label: 'Vouchers', icon: Receipt },
                { id: 'daybook', label: 'Day Book', icon: BookOpen },
                { id: 'inventory', label: 'Stock', icon: Package },
                { id: 'reports', label: 'Reports', icon: BarChart3 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = screen === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigate(tab.id)}
                  className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                    active
                      ? 'text-[#1E538C] font-semibold dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Working Date Modal (F2) */}
      {dateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xs overflow-hidden rounded-xs border-2 border-[#1E538C] bg-[#FCFBF4] shadow-2xl dark:border-sky-600 dark:bg-slate-900">
            <div className="flex items-center justify-between bg-[#1E538C] px-4 py-2.5 text-white dark:bg-[#133A63]">
              <span className="font-display text-xs font-bold">Voucher Date (F2)</span>
              <button
                type="button"
                onClick={() => setDateModalOpen(false)}
                className="rounded-xs p-0.5 text-sky-100 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDateModalOpen(false);
                showToast(`Working Date set to ${currentDate}`);
              }}
              className="p-4 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#1E538C] dark:text-sky-400">
                  Current / Voucher Date
                </label>
                <input
                  type="date"
                  autoFocus
                  required
                  value={currentDate}
                  onChange={(e) => setCurrentDate(e.target.value)}
                  className="mt-1 w-full rounded-xs border border-[#9FB5CC] bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E538C] focus:bg-[#FFFBEB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDateModalOpen(false)}
                  className="rounded-xs border border-[#9FB5CC] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  Cancel (Esc)
                </button>
                <button
                  type="submit"
                  className="rounded-xs bg-[#1E538C] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#16416E]"
                >
                  Apply Date (Enter)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* List of Masters Modal (Create / Alter from Gateway) */}
      {masterModalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm overflow-hidden rounded-xs border-2 border-[#1E538C] bg-white shadow-2xl dark:border-sky-600 dark:bg-slate-900">
            <div className="flex items-center justify-between bg-[#1E538C] px-4 py-2.5 text-white dark:bg-[#133A63]">
              <span className="font-display text-xs font-bold">
                {masterModalMode === 'create' ? 'Master Creation' : 'Master Alteration'}
              </span>
              <button
                type="button"
                onClick={() => setMasterModalMode(null)}
                className="rounded-xs p-0.5 text-sky-100 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-[#E6EEF6] dark:divide-slate-800">
              <button
                type="button"
                onMouseEnter={() => setMasterIdx(0)}
                onClick={() => {
                  setMasterModalMode(null);
                  navigate('ledgers');
                }}
                className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium ${
                  masterIdx === 0 ? 'bg-[#FCE588] font-semibold dark:bg-amber-400/20' : 'hover:bg-[#FCE588]/45 dark:hover:bg-slate-800'
                }`}
              >
                <span>Accounting Ledgers</span>
                <span className="font-mono text-xs font-bold text-[#1E538C] dark:text-sky-400">L</span>
              </button>
              <button
                type="button"
                onMouseEnter={() => setMasterIdx(1)}
                onClick={() => {
                  setMasterModalMode(null);
                  navigate('inventory');
                }}
                className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium ${
                  masterIdx === 1 ? 'bg-[#FCE588] font-semibold dark:bg-amber-400/20' : 'hover:bg-[#FCE588]/45 dark:hover:bg-slate-800'
                }`}
              >
                <span>Inventory Stock Items</span>
                <span className="font-mono text-xs font-bold text-[#1E538C] dark:text-sky-400">S</span>
              </button>
              <button
                type="button"
                onMouseEnter={() => setMasterIdx(2)}
                onClick={() => {
                  const m = masterModalMode;
                  setMasterModalMode(null);
                  openCompanyModalWithMode(m === 'alter' ? 'alter' : 'create');
                }}
                className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium ${
                  masterIdx === 2 ? 'bg-[#FCE588] font-semibold dark:bg-amber-400/20' : 'hover:bg-[#FCE588]/45 dark:hover:bg-slate-800'
                }`}
              >
                <span>Company Profile</span>
                <span className="font-mono text-xs font-bold text-[#1E538C] dark:text-sky-400">F3</span>
              </button>
            </div>
            <div className="border-t border-[#C9D8E8] bg-[#EEF4FA] px-3 py-1.5 text-center text-[11px] font-medium text-[#1E538C] dark:border-slate-800 dark:bg-slate-800/50 dark:text-sky-400">
              ↑ ↓ + Enter or press L / S / Esc
            </div>
          </div>
        </div>
      )}

      <CompanyModal
        isOpen={companyModalOpen}
        onClose={() => setCompanyModalOpen(false)}
        companies={companies}
        activeCompanyId={activeCompanyId}
        initialMode={companyModalInitialMode}
        storageMode={useLocalVault ? 'device' : 'cloud'}
        linkedFolderInfo={linkedFolderInfo}
        activeVoucherCount={vouchers.length}
        workspaceTokenReady={workspaceTokenReady}
        driveFolders={driveFolders}
        driveFoldersLoading={driveFoldersLoading}
        driveFoldersError={driveFoldersError}
        linkedSheetInfo={linkedSheetInfo}
        sheetSyncing={sheetSyncing}
        sheetSyncError={sheetSyncError}
        onReconnectWorkspace={handleReconnectWorkspace}
        onRefreshDriveFolders={() => handleRefreshDriveFolders()}
        onCreateDriveFolder={handleCreateDriveFolder}
        onCreateAndLinkGoogleSheet={handleCreateAndLinkGoogleSheet}
        onSyncGoogleSheetNow={handleSyncGoogleSheetNow}
        onToggleGoogleSheetAutoSync={handleToggleGoogleSheetAutoSync}
        onUnlinkGoogleSheet={handleUnlinkGoogleSheet}
        onDownloadExcel={handleDownloadExcel}
        onSelectCompany={handleSelectCompany}
        onCreateCompany={handleCreateCompany}
        onUpdateCompany={handleUpdateCompany}
        onDeleteCompany={handleDeleteCompany}
        onClearActiveCompanyVouchers={handleClearActiveCompanyVouchers}
        onWipeAllData={handleWipeAllData}
        onCreateSampleCompany={handleCreateSampleCompany}
        onLinkDesktopFolder={handleLinkDesktopFolder}
        onSyncDesktopFolder={handleSyncDesktopFolder}
        onUnlinkDesktopFolder={handleUnlinkDesktopFolder}
        onDownloadBackup={handleDownloadBackup}
        onRestoreBackup={handleRestoreBackup}
        onShowError={showError}
        onRequestConfirm={requestConfirm}
        saving={saving}
      />

      <GoToModal
        isOpen={goToOpen}
        onClose={() => setGoToOpen(false)}
        ledgers={ledgers}
        stockItems={stockItems}
        onNavigate={navigate}
      />

      <TallyConfirmDialog
        config={tallyConfirm}
        busy={saving}
        onClose={() => setTallyConfirm(null)}
      />

      <TallyErrorDialog
        error={tallyError}
        onClose={() => setTallyError(null)}
      />

      <TallyToastBanner
        toast={tallyToast}
        onDismiss={() => setTallyToast(null)}
      />

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TallyWorkspace />
    </ErrorBoundary>
  );
}
