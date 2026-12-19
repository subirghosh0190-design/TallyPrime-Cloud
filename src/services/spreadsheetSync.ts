import * as XLSX from 'xlsx';
import { Company, Ledger, StockItem, Voucher } from '../types/tally';
import {
  computeBalanceSheet,
  computeLedgerBalances,
  computeProfitAndLoss,
  computeStockSummary,
} from '../utils/accounting';

export const EXCEL_FILE_NAME = 'TallyPrime-Cloud.xlsx';
export const GSHEET_LINK_PREFIX = 'tallyprime_gsheet_link_';

export interface DriveFolderItem {
  id: string;
  name: string;
}

export interface LinkedGoogleSheetInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitle: string;
  folderId: string;
  folderName: string;
  autoSync: boolean;
  lastSyncedAt?: string;
}

export class WorkspaceAuthError extends Error {
  constructor(message = 'Google Drive & Sheets permission expired. Please reconnect Google.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

export function loadLinkedSheetInfo(uid: string): LinkedGoogleSheetInfo | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${GSHEET_LINK_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LinkedGoogleSheetInfo>;
    if (!parsed.spreadsheetId || !parsed.spreadsheetUrl) return null;
    return {
      spreadsheetId: parsed.spreadsheetId,
      spreadsheetUrl: parsed.spreadsheetUrl,
      sheetTitle: parsed.sheetTitle || 'TallyPrime Cloud Data',
      folderId: parsed.folderId || 'root',
      folderName: parsed.folderName || 'My Drive',
      autoSync: parsed.autoSync !== false,
      lastSyncedAt: parsed.lastSyncedAt,
    };
  } catch {
    return null;
  }
}

export function saveLinkedSheetInfo(uid: string, info: LinkedGoogleSheetInfo | null): void {
  if (!uid) return;
  try {
    const key = `${GSHEET_LINK_PREFIX}${uid}`;
    if (!info) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(info));
    }
  } catch {
    // ignore storage errors
  }
}

export interface TallySheetTab {
  name: string;
  rows: (string | number)[][];
}

export function buildTallySheetTabs(
  companies: Company[],
  activeCompany: Company | null,
  ledgers: Ledger[],
  stockItems: StockItem[],
  vouchers: Voucher[]
): TallySheetTab[] {
  const balances = computeLedgerBalances(ledgers, vouchers);
  const stockRows = computeStockSummary(stockItems, vouchers);
  const pnl = computeProfitAndLoss(balances, stockRows);
  const bs = computeBalanceSheet(balances, pnl);
  const syncedAt = new Date().toLocaleString('en-IN');

  const activeCoName = activeCompany?.name || '';
  const ledgerById = new Map(ledgers.map((l) => [l.id, l]));

  const companyTabRows: (string | number)[][] = [
    ['Company Name', 'Financial Year Start', 'Currency', 'GSTIN', 'State', 'Address', 'Phone', 'Email', 'Active', 'Last Synced'],
    ...companies.map((c) => [
      c.name,
      c.financialYearStart,
      c.currencySymbol,
      c.gstin || '',
      c.state || '',
      c.address || '',
      c.phone || '',
      c.email || '',
      activeCompany && c.id === activeCompany.id ? 'Yes' : 'No',
      syncedAt,
    ]),
  ];

  const ledgerTabRows: (string | number)[][] = [
    ['Company', 'Ledger Name', 'Group', 'Opening Balance', 'Opening Dr/Cr', 'Closing Balance', 'Closing Dr/Cr', 'GSTIN', 'Phone', 'Address'],
    ...balances.map((b) => [
      activeCoName,
      b.ledger.name,
      b.ledger.group,
      b.ledger.openingBalance,
      b.ledger.openingType,
      b.closingAmount,
      b.closingSide,
      b.ledger.gstin || '',
      b.ledger.phone || '',
      b.ledger.address || '',
    ]),
  ];

  const stockTabRows: (string | number)[][] = [
    ['Company', 'Item Name', 'SKU', 'HSN Code', 'Unit', 'GST %', 'Opening Qty', 'Opening Rate', 'Inward Qty', 'Outward Qty', 'Closing Qty', 'Closing Rate', 'Closing Value'],
    ...stockRows.map((s) => [
      activeCoName,
      s.item.name,
      s.item.sku || '',
      s.item.hsnCode || '',
      s.item.unit,
      s.item.gstRate,
      s.item.openingQty,
      s.item.openingRate,
      s.inwardQty,
      s.outwardQty,
      s.closingQty,
      s.avgRate,
      s.closingValue,
    ]),
  ];

  const sortedVouchers = [...vouchers].sort((a, b) => a.date.localeCompare(b.date));

  const dayBookRows: (string | number)[][] = [
    ['Company', 'Date', 'Voucher No', 'Voucher Type', 'Party / Particulars', 'Narration', 'Tax Amount', 'Total Amount', 'Inter-State'],
    ...sortedVouchers.map((v) => [
      activeCoName,
      v.date,
      v.voucherNumber,
      v.voucherType,
      v.partyName,
      v.narration || '',
      v.taxAmount || 0,
      v.totalAmount,
      v.isInterState ? 'Yes' : 'No',
    ]),
  ];

  const voucherEntryRows: (string | number)[][] = [
    ['Company', 'Date', 'Voucher No', 'Voucher Type', 'Party', 'Ledger Name', 'Group', 'Dr/Cr', 'Amount', 'Narration'],
    ...sortedVouchers.flatMap((v) =>
      v.entries.map((entry) => [
        activeCoName,
        v.date,
        v.voucherNumber,
        v.voucherType,
        v.partyName,
        entry.ledgerName || ledgerById.get(entry.ledgerId)?.name || '',
        ledgerById.get(entry.ledgerId)?.group || '',
        entry.type,
        entry.amount,
        v.narration || '',
      ])
    ),
  ];

  const balanceSheetRows: (string | number)[][] = [
    ['Active Company', activeCoName || 'None', 'As of', syncedAt],
    [],
    ['Liabilities', 'Amount', 'Assets', 'Amount'],
    ...(() => {
      const maxLen = Math.max(bs.liabilityLines.length, bs.assetLines.length);
      const rows: (string | number)[][] = [];
      for (let i = 0; i < maxLen; i += 1) {
        const l = bs.liabilityLines[i];
        const a = bs.assetLines[i];
        rows.push([
          l ? l.label : '',
          l ? l.amount : '',
          a ? a.label : '',
          a ? a.amount : '',
        ]);
      }
      return rows;
    })(),
    ['Total Liabilities', bs.totalLiabilities, 'Total Assets', bs.totalAssets],
  ];

  const pnlRows: (string | number)[][] = [
    ['Active Company', activeCoName || 'None', 'Updated', syncedAt],
    [],
    ['Section', 'Particulars', 'Amount'],
    ['Trading A/c', 'GST Sales', pnl.sales],
    ['Trading A/c', 'Closing Stock', pnl.closingStock],
    ['Trading A/c', 'Opening Stock', pnl.openingStock],
    ['Trading A/c', 'GST Purchases', pnl.purchases],
    ['Trading A/c', 'Direct Expenses', pnl.directExpenses],
    ['Trading A/c', pnl.grossProfit >= 0 ? 'Gross Profit' : 'Gross Loss', pnl.grossProfit],
    ['Profit & Loss', 'Indirect Incomes', pnl.indirectIncomes],
    ['Profit & Loss', 'Indirect Expenses', pnl.indirectExpenses],
    ['Profit & Loss', pnl.netProfit >= 0 ? 'Net Profit' : 'Net Loss', pnl.netProfit],
  ];

  return [
    { name: 'Company', rows: companyTabRows },
    { name: 'Ledgers', rows: ledgerTabRows },
    { name: 'Stock Summary', rows: stockTabRows },
    { name: 'Day Book', rows: dayBookRows },
    { name: 'Voucher Entries', rows: voucherEntryRows },
    { name: 'Balance Sheet', rows: balanceSheetRows },
    { name: 'Profit & Loss', rows: pnlRows },
  ];
}

function computeColumnWidths(rows: (string | number)[][]): Array<{ wch: number }> {
  const maxCols = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const widths: Array<{ wch: number }> = [];
  for (let col = 0; col < maxCols; col += 1) {
    let longest = 10;
    for (const row of rows) {
      const cell = row[col];
      if (cell === undefined || cell === null) continue;
      const len = String(cell).length;
      if (len > longest) longest = len;
    }
    widths.push({ wch: Math.min(Math.max(longest + 2, 12), 42) });
  }
  return widths;
}

export function buildExcelWorkbookBytes(
  companies: Company[],
  activeCompany: Company | null,
  ledgers: Ledger[],
  stockItems: StockItem[],
  vouchers: Voucher[]
): Uint8Array {
  const tabs = buildTallySheetTabs(companies, activeCompany, ledgers, stockItems, vouchers);
  const workbook = XLSX.utils.book_new();
  for (const tab of tabs) {
    const sheet = XLSX.utils.aoa_to_sheet(tab.rows);
    sheet['!cols'] = computeColumnWidths(tab.rows);
    XLSX.utils.book_append_sheet(workbook, sheet, tab.name.slice(0, 31));
  }
  const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Uint8Array(out);
}

export function downloadExcelFile(
  companies: Company[],
  activeCompany: Company | null,
  ledgers: Ledger[],
  stockItems: StockItem[],
  vouchers: Voucher[]
): void {
  const bytes = buildExcelWorkbookBytes(companies, activeCompany, ledgers, stockItems, vouchers);
  const safeCo = activeCompany
    ? activeCompany.name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '')
    : 'All';
  const today = new Date().toISOString().slice(0, 10);
  const filename = `TallyPrime-Cloud_${safeCo}_${today}.xlsx`;

  const arrayCopy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(arrayCopy).set(bytes);
  const blob = new Blob([arrayCopy], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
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

async function googleFetch(url: string, accessToken: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers || {}),
    },
  });
  if (res.status === 401) {
    throw new WorkspaceAuthError();
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Google request failed (${res.status})`);
  }
  return res;
}

export async function listDriveFolders(accessToken: string): Promise<DriveFolderItem[]> {
  const q = encodeURIComponent(
    "mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  const fields = encodeURIComponent('files(id,name)');
  const res = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=name&pageSize=100`,
    accessToken
  );
  const data = (await res.json()) as { files?: DriveFolderItem[] };
  return data.files ?? [];
}

export async function createDriveFolder(
  accessToken: string,
  folderName: string
): Promise<DriveFolderItem> {
  const res = await googleFetch('https://www.googleapis.com/drive/v3/files?fields=id,name', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName.trim() || 'TallyPrime-Cloud',
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  return (await res.json()) as DriveFolderItem;
}

export async function createLinkedGoogleSheet(
  accessToken: string,
  folderId: string,
  folderName: string,
  title: string,
  companies: Company[],
  activeCompany: Company | null,
  ledgers: Ledger[],
  stockItems: StockItem[],
  vouchers: Voucher[]
): Promise<LinkedGoogleSheetInfo> {
  const tabs = buildTallySheetTabs(companies, activeCompany, ledgers, stockItems, vouchers);
  const createRes = await googleFetch('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title },
      sheets: tabs.map((tab, index) => ({
        properties: { title: tab.name, index },
      })),
    }),
  });
  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
  };

  if (folderId && folderId !== 'root') {
    const parents = encodeURIComponent(folderId);
    await googleFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(created.spreadsheetId)}?addParents=${parents}&removeParents=root&fields=id,parents`,
      accessToken,
      { method: 'PATCH' }
    );
  }

  await syncDataToGoogleSheet(
    accessToken,
    created.spreadsheetId,
    companies,
    activeCompany,
    ledgers,
    stockItems,
    vouchers
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitle: title,
    folderId: folderId || 'root',
    folderName: folderName || 'My Drive',
    autoSync: true,
    lastSyncedAt: new Date().toISOString(),
  };
}

export async function syncDataToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  companies: Company[],
  activeCompany: Company | null,
  ledgers: Ledger[],
  stockItems: StockItem[],
  vouchers: Voucher[]
): Promise<string> {
  const tabs = buildTallySheetTabs(companies, activeCompany, ledgers, stockItems, vouchers);
  const encodedId = encodeURIComponent(spreadsheetId);

  // Fetch existing sheet tab names first (best practice)
  const metaRes = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}?fields=sheets.properties.title`,
    accessToken
  );
  const meta = (await metaRes.json()) as {
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title || '').filter(Boolean)
  );

  // Ensure any missing tabs exist
  const missingTabs = tabs.filter((t) => !existingTitles.has(t.name));
  if (missingTabs.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: missingTabs.map((t) => ({
            addSheet: { properties: { title: t.name } },
          })),
        }),
      }
    );
  }

  // Clear existing ranges across our Tally tabs
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ranges: tabs.map((t) => `'${t.name}'!A1:Z5000`),
      }),
    }
  );

  // Write fresh values
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: tabs.map((t) => ({
          range: `'${t.name}'!A1`,
          values: t.rows,
        })),
      }),
    }
  );

  return new Date().toISOString();
}
