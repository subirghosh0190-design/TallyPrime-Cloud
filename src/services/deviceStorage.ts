import { Company, Ledger, LedgerGroup, StockItem, Voucher } from '../types/tally';
import { newDocId } from './tallyStore';

export const APP_FOLDER_NAME = 'TallyPrime-Cloud';
export const VAULT_FILE_NAME = 'TallyPrime-Cloud-Data.json';
export const STORAGE_MODE_KEY = 'tallyprime_storage_mode';
const LEGACY_LOCAL_KEY = 'tallyprime_local_demo_v1';
const FALLBACK_VAULT_KEY = 'tallyprime_device_vault_v2';

const IDB_NAME = 'TallyPrimeCloudVault';
const IDB_STORE = 'files';
const IDB_VAULT_KEY = `${APP_FOLDER_NAME}/${VAULT_FILE_NAME}`;
const IDB_DIR_HANDLE_KEY = 'linked_desktop_dir_handle';

export interface DeviceVaultData {
  app: typeof APP_FOLDER_NAME;
  version: 2;
  updatedAt: string;
  activeCompanyId: string;
  companies: Company[];
  ledgers: Ledger[];
  stockItems: StockItem[];
  vouchers: Voucher[];
}

export interface SaveVaultResult {
  opfsSaved: boolean;
  idbSaved: boolean;
  folderSynced: boolean;
  folderName?: string;
}

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'documents' | 'downloads';
  }) => Promise<FileSystemDirectoryHandle>;
}

interface PermissiveDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

export function isDesktopFolderPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function'
  );
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const already = await navigator.storage.persisted?.();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // ignore in restricted environments
  }
  return false;
}

function openVaultIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openVaultIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openVaultIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('IndexedDB write failed'));
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openVaultIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('IndexedDB delete failed'));
  });
}

async function readOpfsVault(): Promise<DeviceVaultData | null> {
  try {
    if (!navigator.storage || typeof navigator.storage.getDirectory !== 'function') {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    const appDir = await root.getDirectoryHandle(APP_FOLDER_NAME, { create: false });
    const fileHandle = await appDir.getFileHandle(VAULT_FILE_NAME, { create: false });
    const file = await fileHandle.getFile();
    const text = await file.text();
    return normalizeVaultPayload(JSON.parse(text));
  } catch {
    return null;
  }
}

async function writeOpfsVault(vault: DeviceVaultData): Promise<boolean> {
  try {
    if (!navigator.storage || typeof navigator.storage.getDirectory !== 'function') {
      return false;
    }
    const root = await navigator.storage.getDirectory();
    const appDir = await root.getDirectoryHandle(APP_FOLDER_NAME, { create: true });
    const fileHandle = await appDir.getFileHandle(VAULT_FILE_NAME, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(vault, null, 2));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

async function writeVaultToDirectoryHandle(
  parentHandle: FileSystemDirectoryHandle,
  vault: DeviceVaultData,
  excelBytes?: Uint8Array
): Promise<string> {
  const appDir =
    parentHandle.name === APP_FOLDER_NAME
      ? parentHandle
      : await parentHandle.getDirectoryHandle(APP_FOLDER_NAME, { create: true });
  const mainHandle = await appDir.getFileHandle(VAULT_FILE_NAME, { create: true });
  const writable = await mainHandle.createWritable();
  await writable.write(JSON.stringify(vault, null, 2));
  await writable.close();

  if (excelBytes) {
    const excelHandle = await appDir.getFileHandle('TallyPrime-Cloud.xlsx', { create: true });
    const excelWritable = await excelHandle.createWritable();
    const copyBuf = new ArrayBuffer(excelBytes.byteLength);
    new Uint8Array(copyBuf).set(excelBytes);
    await excelWritable.write(copyBuf);
    await excelWritable.close();
  }
  return appDir.name;
}

export async function writeExcelToLinkedFolder(excelBytes: Uint8Array): Promise<boolean> {
  if (!isDesktopFolderPickerSupported()) return false;
  try {
    const handle = await idbGet<PermissiveDirectoryHandle>(IDB_DIR_HANDLE_KEY);
    if (!handle) return false;
    const perm = await handle.queryPermission?.({ mode: 'readwrite' });
    if (perm !== 'granted') return false;
    const appDir =
      handle.name === APP_FOLDER_NAME
        ? handle
        : await handle.getDirectoryHandle(APP_FOLDER_NAME, { create: true });
    const excelHandle = await appDir.getFileHandle('TallyPrime-Cloud.xlsx', { create: true });
    const excelWritable = await excelHandle.createWritable();
    const copyBuf = new ArrayBuffer(excelBytes.byteLength);
    new Uint8Array(copyBuf).set(excelBytes);
    await excelWritable.write(copyBuf);
    await excelWritable.close();
    return true;
  } catch {
    return false;
  }
}

export function normalizeVaultPayload(
  raw: unknown,
  allowEmpty = false
): DeviceVaultData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.companies)) return null;
  const companies = obj.companies as Company[];
  if (companies.length === 0 && (!allowEmpty || obj.app !== APP_FOLDER_NAME)) {
    return null;
  }

  const ledgers = Array.isArray(obj.ledgers) ? (obj.ledgers as Ledger[]) : [];
  const stockItems = Array.isArray(obj.stockItems) ? (obj.stockItems as StockItem[]) : [];
  const vouchers = Array.isArray(obj.vouchers) ? (obj.vouchers as Voucher[]) : [];

  const firstCoId = companies[0]?.id || '';
  const rawActive = typeof obj.activeCompanyId === 'string' ? obj.activeCompanyId : '';
  const activeCompanyId = companies.some((c) => c.id === rawActive) ? rawActive : firstCoId;

  // Ensure legacy single-company items/ledgers/vouchers belong to a valid companyId
  const normalizedLedgers = ledgers.map((l) => ({
    ...l,
    companyId: l.companyId || firstCoId,
  }));
  const normalizedStock = stockItems.map((s) => ({
    ...s,
    companyId: s.companyId || firstCoId,
  }));
  const normalizedVouchers = vouchers.map((v) => ({
    ...v,
    companyId: v.companyId || firstCoId,
  }));

  return {
    app: APP_FOLDER_NAME,
    version: 2,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    activeCompanyId,
    companies,
    ledgers: normalizedLedgers,
    stockItems: normalizedStock,
    vouchers: normalizedVouchers,
  };
}

export async function loadDeviceVault(): Promise<DeviceVaultData | null> {
  // 1. Prefer OPFS file (`TallyPrime-Cloud/TallyPrime-Cloud-Data.json`)
  const fromOpfs = await readOpfsVault();
  if (fromOpfs) return fromOpfs;

  // 2. Fallback to IndexedDB (`TallyPrime-Cloud/TallyPrime-Cloud-Data.json`)
  try {
    const rawIdb = await idbGet<unknown>(IDB_VAULT_KEY);
    const parsedIdb =
      typeof rawIdb === 'string'
        ? normalizeVaultPayload(JSON.parse(rawIdb), true)
        : normalizeVaultPayload(rawIdb, true);
    if (parsedIdb) return parsedIdb;
  } catch {
    // ignore IDB error
  }

  // 3. Fallback to localStorage (including legacy demo key)
  for (const key of [FALLBACK_VAULT_KEY, LEGACY_LOCAL_KEY]) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = normalizeVaultPayload(JSON.parse(raw), true);
        if (parsed) return parsed;
      }
    } catch {
      // ignore parse error
    }
  }

  return null;
}

export async function saveDeviceVault(vault: DeviceVaultData): Promise<SaveVaultResult> {
  const payload: DeviceVaultData = {
    ...vault,
    app: APP_FOLDER_NAME,
    version: 2,
    updatedAt: new Date().toISOString(),
  };

  void requestPersistentStorage();

  const opfsSaved = await writeOpfsVault(payload);

  let idbSaved = false;
  try {
    await idbSet(IDB_VAULT_KEY, payload);
    idbSaved = true;
  } catch {
    idbSaved = false;
  }

  try {
    localStorage.setItem(FALLBACK_VAULT_KEY, JSON.stringify(payload));
  } catch {
    // localStorage quota exceeded safely ignored because OPFS/IDB handle larger sizes
  }

  let folderSynced = false;
  let folderName: string | undefined;
  try {
    const handle = await idbGet<PermissiveDirectoryHandle>(IDB_DIR_HANDLE_KEY);
    if (handle) {
      const perm = await handle.queryPermission?.({ mode: 'readwrite' });
      if (perm === 'granted') {
        folderName = await writeVaultToDirectoryHandle(handle, payload);
        folderSynced = true;
      }
    }
  } catch {
    folderSynced = false;
  }

  return { opfsSaved, idbSaved, folderSynced, folderName };
}

export async function getLinkedFolderInfo(): Promise<{
  name: string;
  permissionGranted: boolean;
} | null> {
  if (!isDesktopFolderPickerSupported()) return null;
  try {
    const handle = await idbGet<PermissiveDirectoryHandle>(IDB_DIR_HANDLE_KEY);
    if (!handle) return null;
    const perm = await handle.queryPermission?.({ mode: 'readwrite' });
    return {
      name: handle.name === APP_FOLDER_NAME ? APP_FOLDER_NAME : `${handle.name}/${APP_FOLDER_NAME}`,
      permissionGranted: perm === 'granted',
    };
  } catch {
    return null;
  }
}

export async function linkDesktopFolder(
  vault: DeviceVaultData,
  excelBytes?: Uint8Array
): Promise<{ folderName: string }> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) {
    throw new Error('Folder linking is supported on MacBook / Windows Chrome or Edge.');
  }
  const picked = (await picker({
    id: 'tallyprime-cloud-vault',
    mode: 'readwrite',
    startIn: 'documents',
  })) as PermissiveDirectoryHandle;

  const perm = await picked.requestPermission?.({ mode: 'readwrite' });
  if (perm && perm !== 'granted') {
    throw new Error('Write permission to the selected folder was declined.');
  }

  await idbSet(IDB_DIR_HANDLE_KEY, picked);
  await writeVaultToDirectoryHandle(picked, vault, excelBytes);

  const label =
    picked.name === APP_FOLDER_NAME ? APP_FOLDER_NAME : `${picked.name}/${APP_FOLDER_NAME}`;
  return { folderName: label };
}

export async function syncLinkedFolderWithPrompt(
  vault: DeviceVaultData,
  excelBytes?: Uint8Array
): Promise<{ folderName: string }> {
  const handle = await idbGet<PermissiveDirectoryHandle>(IDB_DIR_HANDLE_KEY);
  if (!handle) {
    return linkDesktopFolder(vault, excelBytes);
  }
  const currentPerm = await handle.queryPermission?.({ mode: 'readwrite' });
  if (currentPerm !== 'granted') {
    const reqPerm = await handle.requestPermission?.({ mode: 'readwrite' });
    if (reqPerm !== 'granted') {
      throw new Error('Folder write permission is required to sync.');
    }
  }
  await writeVaultToDirectoryHandle(handle, vault, excelBytes);
  const label =
    handle.name === APP_FOLDER_NAME ? APP_FOLDER_NAME : `${handle.name}/${APP_FOLDER_NAME}`;
  return { folderName: label };
}

export async function unlinkDesktopFolder(): Promise<void> {
  try {
    await idbDelete(IDB_DIR_HANDLE_KEY);
  } catch {
    // ignore
  }
}

export function downloadBackupFile(vault: DeviceVaultData, onlyCompany?: Company | null): void {
  const exportData: DeviceVaultData = onlyCompany
    ? {
        app: APP_FOLDER_NAME,
        version: 2,
        updatedAt: new Date().toISOString(),
        activeCompanyId: onlyCompany.id,
        companies: [onlyCompany],
        ledgers: vault.ledgers.filter((l) => l.companyId === onlyCompany.id),
        stockItems: vault.stockItems.filter((s) => s.companyId === onlyCompany.id),
        vouchers: vault.vouchers.filter((v) => v.companyId === onlyCompany.id),
      }
    : {
        ...vault,
        app: APP_FOLDER_NAME,
        version: 2,
        updatedAt: new Date().toISOString(),
      };

  const today = new Date().toISOString().slice(0, 10);
  const safeCo = onlyCompany
    ? onlyCompany.name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '')
    : 'All_Companies';
  const filename = `${APP_FOLDER_NAME}_${safeCo}_${today}.json`;

  const blob = new Blob([JSON.stringify(exportData, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseBackupFileText(text: string): DeviceVaultData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Invalid backup file. Please choose a valid TallyPrime-Cloud JSON backup.');
  }
  const normalized = normalizeVaultPayload(raw);
  if (!normalized) {
    throw new Error('Backup file does not contain any valid company records.');
  }
  return normalized;
}

export function buildDefaultLedgersForLocalCompany(
  ownerId: string,
  companyId: string
): Ledger[] {
  const defaults: Array<{ name: string; group: LedgerGroup }> = [
    { name: 'Cash', group: 'Cash-in-Hand' },
    { name: 'Primary Bank Account', group: 'Bank Accounts' },
    { name: 'Capital Account', group: 'Capital Account' },
    { name: 'Local Sales', group: 'Sales Accounts' },
    { name: 'Local Purchases', group: 'Purchase Accounts' },
    { name: 'Output CGST', group: 'Duties & Taxes' },
    { name: 'Output SGST', group: 'Duties & Taxes' },
    { name: 'Output IGST', group: 'Duties & Taxes' },
  ];

  return defaults.map((item) => ({
    id: newDocId('led'),
    ownerId,
    companyId,
    name: item.name,
    group: item.group,
    openingBalance: 0,
    openingType:
      item.group === 'Capital Account' ||
      item.group === 'Sales Accounts' ||
      item.group === 'Duties & Taxes'
        ? 'Cr'
        : 'Dr',
    gstin: '',
    phone: '',
    address: '',
  }));
}
