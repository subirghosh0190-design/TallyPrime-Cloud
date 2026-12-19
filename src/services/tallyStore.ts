import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  Company,
  InventoryLine,
  Ledger,
  LedgerGroup,
  StockItem,
  Voucher,
  VoucherEntry,
} from '../types/tally';
import { round2, sanitizeId, sanitizeStr } from '../utils/accounting';

export function newDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return sanitizeId(`${prefix}_${ts}_${rand}`);
}

export async function upsertUserProfile(
  uid: string,
  displayName: string,
  activeCompanyId: string,
  theme: 'light' | 'dark'
) {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    const ref = doc(db, 'users', safeUid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: safeUid,
        displayName: sanitizeStr(displayName || 'Accountant', 100),
        activeCompanyId: sanitizeId(activeCompanyId || ''),
        theme,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: sanitizeStr(displayName || 'Accountant', 100),
        activeCompanyId: sanitizeId(activeCompanyId || ''),
        theme,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createCompanyDoc(
  uid: string,
  input: Omit<Company, 'id' | 'ownerId' | 'seededDemo'>,
  seededDemo = false
): Promise<string> {
  const companyId = newDocId('co');
  const safeUid = sanitizeId(uid);
  const path = `companies/${companyId}`;
  const fyMatch = /^\d{4}-\d{2}-\d{2}$/.test(input.financialYearStart)
    ? input.financialYearStart
    : '2026-04-01';

  try {
    await setDoc(doc(db, 'companies', companyId), {
      ownerId: safeUid,
      name: sanitizeStr(input.name, 120) || 'Untitled Company',
      financialYearStart: fyMatch,
      currencySymbol: sanitizeStr(input.currencySymbol || '₹', 5) || '₹',
      gstin: sanitizeStr(input.gstin || '', 20),
      state: sanitizeStr(input.state || '', 60),
      address: sanitizeStr(input.address || '', 250),
      phone: sanitizeStr(input.phone || '', 30),
      email: sanitizeStr(input.email || '', 100),
      seededDemo,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return companyId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCompanyDoc(
  companyId: string,
  input: Omit<Company, 'id' | 'ownerId'>
) {
  const safeCo = sanitizeId(companyId);
  const path = `companies/${safeCo}`;
  const fyMatch = /^\d{4}-\d{2}-\d{2}$/.test(input.financialYearStart)
    ? input.financialYearStart
    : '2026-04-01';
  try {
    await updateDoc(doc(db, 'companies', safeCo), {
      name: sanitizeStr(input.name, 120) || 'Untitled Company',
      financialYearStart: fyMatch,
      currencySymbol: sanitizeStr(input.currencySymbol || '₹', 5) || '₹',
      gstin: sanitizeStr(input.gstin || '', 20),
      state: sanitizeStr(input.state || '', 60),
      address: sanitizeStr(input.address || '', 250),
      phone: sanitizeStr(input.phone || '', 30),
      email: sanitizeStr(input.email || '', 100),
      seededDemo: !!input.seededDemo,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

async function commitDeleteRefsInBatches(refs: DocumentReference[]) {
  const CHUNK = 400;
  for (let i = 0; i < refs.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const r of refs.slice(i, i + CHUNK)) {
      batch.delete(r);
    }
    await batch.commit();
  }
}

export async function deleteCompanyDoc(uid: string, companyId: string) {
  const safeUid = sanitizeId(uid);
  const safeCo = sanitizeId(companyId);
  const path = `companies/${safeCo}`;
  try {
    const subcollections = ['vouchers', 'ledgers', 'stockItems'] as const;
    for (const sub of subcollections) {
      const subPath = `companies/${safeCo}/${sub}`;
      const snap = await getDocs(
        query(collection(db, subPath), where('ownerId', '==', safeUid))
      );
      if (!snap.empty) {
        await commitDeleteRefsInBatches(snap.docs.map((d) => d.ref));
      }
    }
    await deleteDoc(doc(db, 'companies', safeCo));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteVouchersBatchDoc(companyId: string, voucherIds: string[]) {
  const safeCo = sanitizeId(companyId);
  if (voucherIds.length === 0) return;
  const path = `companies/${safeCo}/vouchers`;
  try {
    const refs = voucherIds.map((id) =>
      doc(db, 'companies', safeCo, 'vouchers', sanitizeId(id))
    );
    await commitDeleteRefsInBatches(refs);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createLedgerDoc(
  uid: string,
  companyId: string,
  input: Omit<Ledger, 'id' | 'ownerId' | 'companyId'>
): Promise<string> {
  const safeCo = sanitizeId(companyId);
  const ledgerId = newDocId('led');
  const path = `companies/${safeCo}/ledgers/${ledgerId}`;
  try {
    await setDoc(doc(db, 'companies', safeCo, 'ledgers', ledgerId), {
      ownerId: sanitizeId(uid),
      companyId: safeCo,
      name: sanitizeStr(input.name, 120) || 'New Ledger',
      group: input.group,
      openingBalance: Math.max(0, round2(Number(input.openingBalance) || 0)),
      openingType: input.openingType === 'Cr' ? 'Cr' : 'Dr',
      gstin: sanitizeStr(input.gstin || '', 20),
      phone: sanitizeStr(input.phone || '', 30),
      address: sanitizeStr(input.address || '', 250),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ledgerId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateLedgerDoc(
  companyId: string,
  ledgerId: string,
  input: Omit<Ledger, 'id' | 'ownerId' | 'companyId'>
) {
  const safeCo = sanitizeId(companyId);
  const safeLed = sanitizeId(ledgerId);
  const path = `companies/${safeCo}/ledgers/${safeLed}`;
  try {
    await updateDoc(doc(db, 'companies', safeCo, 'ledgers', safeLed), {
      name: sanitizeStr(input.name, 120) || 'New Ledger',
      group: input.group,
      openingBalance: Math.max(0, round2(Number(input.openingBalance) || 0)),
      openingType: input.openingType === 'Cr' ? 'Cr' : 'Dr',
      gstin: sanitizeStr(input.gstin || '', 20),
      phone: sanitizeStr(input.phone || '', 30),
      address: sanitizeStr(input.address || '', 250),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteLedgerDoc(companyId: string, ledgerId: string) {
  const safeCo = sanitizeId(companyId);
  const safeLed = sanitizeId(ledgerId);
  const path = `companies/${safeCo}/ledgers/${safeLed}`;
  try {
    await deleteDoc(doc(db, 'companies', safeCo, 'ledgers', safeLed));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createStockItemDoc(
  uid: string,
  companyId: string,
  input: Omit<StockItem, 'id' | 'ownerId' | 'companyId'>
): Promise<string> {
  const safeCo = sanitizeId(companyId);
  const itemId = newDocId('itm');
  const path = `companies/${safeCo}/stockItems/${itemId}`;
  try {
    await setDoc(doc(db, 'companies', safeCo, 'stockItems', itemId), {
      ownerId: sanitizeId(uid),
      companyId: safeCo,
      name: sanitizeStr(input.name, 120) || 'New Item',
      sku: sanitizeStr(input.sku || '', 40),
      unit: sanitizeStr(input.unit || 'Nos', 20) || 'Nos',
      hsnCode: sanitizeStr(input.hsnCode || '', 20),
      gstRate: Math.min(100, Math.max(0, round2(Number(input.gstRate) || 0))),
      openingQty: Math.max(0, round2(Number(input.openingQty) || 0)),
      openingRate: Math.max(0, round2(Number(input.openingRate) || 0)),
      reorderLevel: Math.max(0, round2(Number(input.reorderLevel) || 0)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return itemId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStockItemDoc(
  companyId: string,
  itemId: string,
  input: Omit<StockItem, 'id' | 'ownerId' | 'companyId'>
) {
  const safeCo = sanitizeId(companyId);
  const safeItem = sanitizeId(itemId);
  const path = `companies/${safeCo}/stockItems/${safeItem}`;
  try {
    await updateDoc(doc(db, 'companies', safeCo, 'stockItems', safeItem), {
      name: sanitizeStr(input.name, 120) || 'New Item',
      sku: sanitizeStr(input.sku || '', 40),
      unit: sanitizeStr(input.unit || 'Nos', 20) || 'Nos',
      hsnCode: sanitizeStr(input.hsnCode || '', 20),
      gstRate: Math.min(100, Math.max(0, round2(Number(input.gstRate) || 0))),
      openingQty: Math.max(0, round2(Number(input.openingQty) || 0)),
      openingRate: Math.max(0, round2(Number(input.openingRate) || 0)),
      reorderLevel: Math.max(0, round2(Number(input.reorderLevel) || 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStockItemDoc(companyId: string, itemId: string) {
  const safeCo = sanitizeId(companyId);
  const safeItem = sanitizeId(itemId);
  const path = `companies/${safeCo}/stockItems/${safeItem}`;
  try {
    await deleteDoc(doc(db, 'companies', safeCo, 'stockItems', safeItem));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function sanitizeVoucherEntries(entries: VoucherEntry[]): VoucherEntry[] {
  return entries
    .filter((e) => e.ledgerId && e.amount > 0)
    .slice(0, 30)
    .map((e) => ({
      ledgerId: sanitizeId(e.ledgerId),
      ledgerName: sanitizeStr(e.ledgerName, 120) || 'Account',
      type: e.type === 'Cr' ? 'Cr' : 'Dr',
      amount: round2(Math.max(0.01, e.amount)),
    }));
}

function sanitizeInventoryLines(lines: InventoryLine[]): InventoryLine[] {
  return lines
    .filter((l) => l.itemId && l.qty > 0)
    .slice(0, 30)
    .map((l) => ({
      itemId: sanitizeId(l.itemId),
      itemName: sanitizeStr(l.itemName, 120) || 'Item',
      unit: sanitizeStr(l.unit || 'Nos', 20) || 'Nos',
      qty: round2(Math.max(0.01, l.qty)),
      rate: round2(Math.max(0, l.rate)),
      discountPct: Math.min(100, Math.max(0, round2(l.discountPct))),
      gstRate: Math.min(100, Math.max(0, round2(l.gstRate))),
      taxableAmount: round2(Math.max(0, l.taxableAmount)),
      taxAmount: round2(Math.max(0, l.taxAmount)),
      total: round2(Math.max(0, l.total)),
    }));
}

export async function createVoucherDoc(
  uid: string,
  companyId: string,
  input: Omit<Voucher, 'id' | 'ownerId' | 'companyId'>
): Promise<string> {
  const safeCo = sanitizeId(companyId);
  const voucherId = newDocId('vch');
  const path = `companies/${safeCo}/vouchers/${voucherId}`;
  const cleanEntries = sanitizeVoucherEntries(input.entries);
  const cleanLines = sanitizeInventoryLines(input.inventoryLines);
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);

  try {
    await setDoc(doc(db, 'companies', safeCo, 'vouchers', voucherId), {
      ownerId: sanitizeId(uid),
      companyId: safeCo,
      voucherNumber: sanitizeStr(input.voucherNumber, 40) || 'VCH-001',
      voucherType: input.voucherType,
      date: dateStr,
      partyLedgerId: sanitizeId(input.partyLedgerId || ''),
      partyName: sanitizeStr(input.partyName || '', 120),
      narration: sanitizeStr(input.narration || '', 500),
      totalAmount: round2(Math.max(0.01, input.totalAmount)),
      taxAmount: round2(Math.max(0, input.taxAmount)),
      isInterState: !!input.isInterState,
      entries: cleanEntries,
      inventoryLines: cleanLines,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return voucherId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateVoucherDoc(
  companyId: string,
  voucherId: string,
  input: Omit<Voucher, 'id' | 'ownerId' | 'companyId'>
) {
  const safeCo = sanitizeId(companyId);
  const safeVch = sanitizeId(voucherId);
  const path = `companies/${safeCo}/vouchers/${safeVch}`;
  const cleanEntries = sanitizeVoucherEntries(input.entries);
  const cleanLines = sanitizeInventoryLines(input.inventoryLines);
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);

  try {
    await updateDoc(doc(db, 'companies', safeCo, 'vouchers', safeVch), {
      voucherNumber: sanitizeStr(input.voucherNumber, 40) || 'VCH-001',
      voucherType: input.voucherType,
      date: dateStr,
      partyLedgerId: sanitizeId(input.partyLedgerId || ''),
      partyName: sanitizeStr(input.partyName || '', 120),
      narration: sanitizeStr(input.narration || '', 500),
      totalAmount: round2(Math.max(0.01, input.totalAmount)),
      taxAmount: round2(Math.max(0, input.taxAmount)),
      isInterState: !!input.isInterState,
      entries: cleanEntries,
      inventoryLines: cleanLines,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteVoucherDoc(companyId: string, voucherId: string) {
  const safeCo = sanitizeId(companyId);
  const safeVch = sanitizeId(voucherId);
  const path = `companies/${safeCo}/vouchers/${safeVch}`;
  try {
    await deleteDoc(doc(db, 'companies', safeCo, 'vouchers', safeVch));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedDefaultLedgersForCompany(
  uid: string,
  companyId: string
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safeCo = sanitizeId(companyId);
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

  const batch = writeBatch(db);
  for (const item of defaults) {
    const id = newDocId('led');
    batch.set(doc(db, 'companies', safeCo, 'ledgers', id), {
      ownerId: safeUid,
      companyId: safeCo,
      name: item.name,
      group: item.group,
      openingBalance: 0,
      openingType: item.group === 'Capital Account' || item.group === 'Sales Accounts' || item.group === 'Duties & Taxes' ? 'Cr' : 'Dr',
      gstin: '',
      phone: '',
      address: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `companies/${safeCo}/ledgers`);
  }
}

export async function seedSampleCompany(uid: string): Promise<string> {
  const safeUid = sanitizeId(uid);
  const companyId = await createCompanyDoc(
    safeUid,
    {
      name: 'Apex Precision Traders Pvt. Ltd.',
      financialYearStart: '2026-04-01',
      currencySymbol: '₹',
      gstin: '19AABCA4821M1Z5',
      state: 'West Bengal',
      address: '42 Park Street, Kolkata 700016',
      phone: '+91 98300 41290',
      email: 'accounts@apextrading.in',
    },
    true
  );

  const batch = writeBatch(db);

  const ledgerIds: Record<string, string> = {
    cash: newDocId('led'),
    hdfc: newDocId('led'),
    capital: newDocId('led'),
    sales: newDocId('led'),
    purchase: newDocId('led'),
    cgst: newDocId('led'),
    sgst: newDocId('led'),
    rent: newDocId('led'),
    client: newDocId('led'),
    vendor: newDocId('led'),
  };

  const ledgersSeed: Array<{
    id: string;
    name: string;
    group: LedgerGroup;
    openingBalance: number;
    openingType: 'Dr' | 'Cr';
    gstin: string;
    phone: string;
    address: string;
  }> = [
    { id: ledgerIds.cash, name: 'Cash-in-Hand', group: 'Cash-in-Hand', openingBalance: 85000, openingType: 'Dr', gstin: '', phone: '', address: '' },
    { id: ledgerIds.hdfc, name: 'HDFC Current Account', group: 'Bank Accounts', openingBalance: 640000, openingType: 'Dr', gstin: '', phone: '', address: '' },
    { id: ledgerIds.capital, name: 'Promoter Capital', group: 'Capital Account', openingBalance: 725000, openingType: 'Cr', gstin: '', phone: '', address: '' },
    { id: ledgerIds.sales, name: 'GST Sales A/c', group: 'Sales Accounts', openingBalance: 0, openingType: 'Cr', gstin: '', phone: '', address: '' },
    { id: ledgerIds.purchase, name: 'GST Purchases A/c', group: 'Purchase Accounts', openingBalance: 0, openingType: 'Dr', gstin: '', phone: '', address: '' },
    { id: ledgerIds.cgst, name: 'CGST Payable', group: 'Duties & Taxes', openingBalance: 0, openingType: 'Cr', gstin: '', phone: '', address: '' },
    { id: ledgerIds.sgst, name: 'SGST Payable', group: 'Duties & Taxes', openingBalance: 0, openingType: 'Cr', gstin: '', phone: '', address: '' },
    { id: ledgerIds.rent, name: 'Office & Godown Rent', group: 'Indirect Expenses', openingBalance: 0, openingType: 'Dr', gstin: '', phone: '', address: '' },
    { id: ledgerIds.client, name: 'Bengal Horizon Enterprises', group: 'Sundry Debtors', openingBalance: 0, openingType: 'Dr', gstin: '19AAACB9211K1Z2', phone: '+91 98311 22014', address: 'Salt Lake Sector V, Kolkata' },
    { id: ledgerIds.vendor, name: 'Metro Industrial Supplies', group: 'Sundry Creditors', openingBalance: 0, openingType: 'Cr', gstin: '19AADCM5520Q1Z8', phone: '+91 98744 10982', address: 'Howrah Industrial Estate' },
  ];

  for (const l of ledgersSeed) {
    batch.set(doc(db, 'companies', companyId, 'ledgers', l.id), {
      ownerId: safeUid,
      companyId,
      name: l.name,
      group: l.group,
      openingBalance: l.openingBalance,
      openingType: l.openingType,
      gstin: l.gstin,
      phone: l.phone,
      address: l.address,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const itemIds = {
    laptop: newDocId('itm'),
    printer: newDocId('itm'),
    ups: newDocId('itm'),
    ssd: newDocId('itm'),
  };

  const itemsSeed = [
    { id: itemIds.laptop, name: 'ProBook 14 Business Laptop', sku: 'PB-14-I5', unit: 'Nos', hsnCode: '8471', gstRate: 18, openingQty: 12, openingRate: 42000, reorderLevel: 4 },
    { id: itemIds.printer, name: 'LaserJet Pro Duplex Printer', sku: 'LJ-402DN', unit: 'Nos', hsnCode: '8443', gstRate: 18, openingQty: 8, openingRate: 16500, reorderLevel: 3 },
    { id: itemIds.ups, name: 'APC 1100VA Smart UPS', sku: 'APC-1100', unit: 'Nos', hsnCode: '8504', gstRate: 18, openingQty: 15, openingRate: 6200, reorderLevel: 5 },
    { id: itemIds.ssd, name: 'NVMe 1TB Enterprise SSD', sku: 'SSD-1TB', unit: 'Pcs', hsnCode: '8473', gstRate: 18, openingQty: 25, openingRate: 5400, reorderLevel: 6 },
  ];

  for (const it of itemsSeed) {
    batch.set(doc(db, 'companies', companyId, 'stockItems', it.id), {
      ownerId: safeUid,
      companyId,
      name: it.name,
      sku: it.sku,
      unit: it.unit,
      hsnCode: it.hsnCode,
      gstRate: it.gstRate,
      openingQty: it.openingQty,
      openingRate: it.openingRate,
      reorderLevel: it.reorderLevel,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const vouchersSeed = [
    {
      id: newDocId('vch'),
      voucherNumber: 'PUR/26-27/001',
      voucherType: 'Purchase',
      date: '2026-12-05',
      partyLedgerId: ledgerIds.vendor,
      partyName: 'Metro Industrial Supplies',
      narration: 'Inward stock purchase of 5 ProBook laptops with 18% GST',
      totalAmount: 247800,
      taxAmount: 37800,
      isInterState: false,
      entries: [
        { ledgerId: ledgerIds.purchase, ledgerName: 'GST Purchases A/c', type: 'Dr', amount: 210000 },
        { ledgerId: ledgerIds.cgst, ledgerName: 'CGST Payable', type: 'Dr', amount: 18900 },
        { ledgerId: ledgerIds.sgst, ledgerName: 'SGST Payable', type: 'Dr', amount: 18900 },
        { ledgerId: ledgerIds.vendor, ledgerName: 'Metro Industrial Supplies', type: 'Cr', amount: 247800 },
      ],
      inventoryLines: [
        { itemId: itemIds.laptop, itemName: 'ProBook 14 Business Laptop', unit: 'Nos', qty: 5, rate: 42000, discountPct: 0, gstRate: 18, taxableAmount: 210000, taxAmount: 37800, total: 247800 },
      ],
    },
    {
      id: newDocId('vch'),
      voucherNumber: 'SAL/26-27/001',
      voucherType: 'Sales',
      date: '2026-12-10',
      partyLedgerId: ledgerIds.client,
      partyName: 'Bengal Horizon Enterprises',
      narration: 'GST Tax Invoice for 4 Laptops & 4 Smart UPS units',
      totalAmount: 278480,
      taxAmount: 42480,
      isInterState: false,
      entries: [
        { ledgerId: ledgerIds.client, ledgerName: 'Bengal Horizon Enterprises', type: 'Dr', amount: 278480 },
        { ledgerId: ledgerIds.sales, ledgerName: 'GST Sales A/c', type: 'Cr', amount: 236000 },
        { ledgerId: ledgerIds.cgst, ledgerName: 'CGST Payable', type: 'Cr', amount: 21240 },
        { ledgerId: ledgerIds.sgst, ledgerName: 'SGST Payable', type: 'Cr', amount: 21240 },
      ],
      inventoryLines: [
        { itemId: itemIds.laptop, itemName: 'ProBook 14 Business Laptop', unit: 'Nos', qty: 4, rate: 51000, discountPct: 0, gstRate: 18, taxableAmount: 204000, taxAmount: 36720, total: 240720 },
        { itemId: itemIds.ups, itemName: 'APC 1100VA Smart UPS', unit: 'Nos', qty: 4, rate: 8000, discountPct: 0, gstRate: 18, taxableAmount: 32000, taxAmount: 5760, total: 37760 },
      ],
    },
    {
      id: newDocId('vch'),
      voucherNumber: 'RCP/26-27/001',
      voucherType: 'Receipt',
      date: '2026-12-12',
      partyLedgerId: ledgerIds.client,
      partyName: 'Bengal Horizon Enterprises',
      narration: 'NEFT receipt against Tax Invoice SAL/26-27/001',
      totalAmount: 180000,
      taxAmount: 0,
      isInterState: false,
      entries: [
        { ledgerId: ledgerIds.hdfc, ledgerName: 'HDFC Current Account', type: 'Dr', amount: 180000 },
        { ledgerId: ledgerIds.client, ledgerName: 'Bengal Horizon Enterprises', type: 'Cr', amount: 180000 },
      ],
      inventoryLines: [],
    },
    {
      id: newDocId('vch'),
      voucherNumber: 'PMT/26-27/001',
      voucherType: 'Payment',
      date: '2026-12-14',
      partyLedgerId: ledgerIds.rent,
      partyName: 'Office & Godown Rent',
      narration: 'Monthly office & warehouse lease payment via HDFC Bank',
      totalAmount: 28000,
      taxAmount: 0,
      isInterState: false,
      entries: [
        { ledgerId: ledgerIds.rent, ledgerName: 'Office & Godown Rent', type: 'Dr', amount: 28000 },
        { ledgerId: ledgerIds.hdfc, ledgerName: 'HDFC Current Account', type: 'Cr', amount: 28000 },
      ],
      inventoryLines: [],
    },
  ];

  for (const v of vouchersSeed) {
    batch.set(doc(db, 'companies', companyId, 'vouchers', v.id), {
      ownerId: safeUid,
      companyId,
      voucherNumber: v.voucherNumber,
      voucherType: v.voucherType,
      date: v.date,
      partyLedgerId: v.partyLedgerId,
      partyName: v.partyName,
      narration: v.narration,
      totalAmount: v.totalAmount,
      taxAmount: v.taxAmount,
      isInterState: v.isInterState,
      entries: v.entries,
      inventoryLines: v.inventoryLines,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return companyId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `companies/${companyId}`);
  }
}

export function buildLocalDemoDataset() {
  const companyId = 'local_demo_co';
  const ownerId = 'local_demo_user';
  const company: Company = {
    id: companyId,
    ownerId,
    name: 'Apex Precision Traders (Local Demo)',
    financialYearStart: '2026-04-01',
    currencySymbol: '₹',
    gstin: '19AABCA4821M1Z5',
    state: 'West Bengal',
    address: '42 Park Street, Kolkata 700016',
    phone: '+91 98300 41290',
    email: 'accounts@apextrading.in',
    seededDemo: true,
  };

  const ledgers: Ledger[] = [
    { id: 'l_cash', ownerId, companyId, name: 'Cash-in-Hand', group: 'Cash-in-Hand', openingBalance: 85000, openingType: 'Dr', gstin: '', phone: '', address: '' },
    { id: 'l_hdfc', ownerId, companyId, name: 'HDFC Current Account', group: 'Bank Accounts', openingBalance: 640000, openingType: 'Dr', gstin: '', phone: '', address: '' },
    { id: 'l_cap', ownerId, companyId, name: 'Promoter Capital', group: 'Capital Account', openingBalance: 725000, openingType: 'Cr', gstin: '', phone: '', address: '' },
    { id: 'l_sales', ownerId, companyId, name: 'GST Sales A/c', group: 'Sales Accounts', openingBalance: 0, openingType: 'Cr', gstin: '', phone: '', address: '' },
    { id: 'l_pur', ownerId, companyId, name: 'GST Purchases A/c', group: 'Purchase Accounts', openingBalance: 0, openingType: 'Dr', gstin: '', phone: '', address: '' },
    { id: 'l_cgst', ownerId, companyId, name: 'CGST Payable', group: 'Duties & Taxes', openingBalance: 0, openingType: 'Cr', gstin: '', phone: '', address: '' },
    { id: 'l_sgst', ownerId, companyId, name: 'SGST Payable', group: 'Duties & Taxes', openingBalance: 0, openingType: 'Cr', gstin: '', phone: '', address: '' },
    { id: 'l_rent', ownerId, companyId, name: 'Office & Godown Rent', group: 'Indirect Expenses', openingBalance: 0, openingType: 'Dr', gstin: '', phone: '', address: '' },
    { id: 'l_client', ownerId, companyId, name: 'Bengal Horizon Enterprises', group: 'Sundry Debtors', openingBalance: 0, openingType: 'Dr', gstin: '19AAACB9211K1Z2', phone: '+91 98311 22014', address: 'Salt Lake Sector V, Kolkata' },
    { id: 'l_vendor', ownerId, companyId, name: 'Metro Industrial Supplies', group: 'Sundry Creditors', openingBalance: 0, openingType: 'Cr', gstin: '19AADCM5520Q1Z8', phone: '+91 98744 10982', address: 'Howrah Industrial Estate' },
  ];

  const stockItems: StockItem[] = [
    { id: 'i_laptop', ownerId, companyId, name: 'ProBook 14 Business Laptop', sku: 'PB-14-I5', unit: 'Nos', hsnCode: '8471', gstRate: 18, openingQty: 12, openingRate: 42000, reorderLevel: 4 },
    { id: 'i_printer', ownerId, companyId, name: 'LaserJet Pro Duplex Printer', sku: 'LJ-402DN', unit: 'Nos', hsnCode: '8443', gstRate: 18, openingQty: 8, openingRate: 16500, reorderLevel: 3 },
    { id: 'i_ups', ownerId, companyId, name: 'APC 1100VA Smart UPS', sku: 'APC-1100', unit: 'Nos', hsnCode: '8504', gstRate: 18, openingQty: 15, openingRate: 6200, reorderLevel: 5 },
    { id: 'i_ssd', ownerId, companyId, name: 'NVMe 1TB Enterprise SSD', sku: 'SSD-1TB', unit: 'Pcs', hsnCode: '8473', gstRate: 18, openingQty: 25, openingRate: 5400, reorderLevel: 6 },
  ];

  const vouchers: Voucher[] = [
    {
      id: 'v_pur_1',
      ownerId,
      companyId,
      voucherNumber: 'PUR/26-27/001',
      voucherType: 'Purchase',
      date: '2026-12-05',
      partyLedgerId: 'l_vendor',
      partyName: 'Metro Industrial Supplies',
      narration: 'Inward stock purchase of 5 ProBook laptops with 18% GST',
      totalAmount: 247800,
      taxAmount: 37800,
      isInterState: false,
      entries: [
        { ledgerId: 'l_pur', ledgerName: 'GST Purchases A/c', type: 'Dr', amount: 210000 },
        { ledgerId: 'l_cgst', ledgerName: 'CGST Payable', type: 'Dr', amount: 18900 },
        { ledgerId: 'l_sgst', ledgerName: 'SGST Payable', type: 'Dr', amount: 18900 },
        { ledgerId: 'l_vendor', ledgerName: 'Metro Industrial Supplies', type: 'Cr', amount: 247800 },
      ],
      inventoryLines: [
        { itemId: 'i_laptop', itemName: 'ProBook 14 Business Laptop', unit: 'Nos', qty: 5, rate: 42000, discountPct: 0, gstRate: 18, taxableAmount: 210000, taxAmount: 37800, total: 247800 },
      ],
    },
    {
      id: 'v_sal_1',
      ownerId,
      companyId,
      voucherNumber: 'SAL/26-27/001',
      voucherType: 'Sales',
      date: '2026-12-10',
      partyLedgerId: 'l_client',
      partyName: 'Bengal Horizon Enterprises',
      narration: 'GST Tax Invoice for 4 Laptops & 4 Smart UPS units',
      totalAmount: 278480,
      taxAmount: 42480,
      isInterState: false,
      entries: [
        { ledgerId: 'l_client', ledgerName: 'Bengal Horizon Enterprises', type: 'Dr', amount: 278480 },
        { ledgerId: 'l_sales', ledgerName: 'GST Sales A/c', type: 'Cr', amount: 236000 },
        { ledgerId: 'l_cgst', ledgerName: 'CGST Payable', type: 'Cr', amount: 21240 },
        { ledgerId: 'l_sgst', ledgerName: 'SGST Payable', type: 'Cr', amount: 21240 },
      ],
      inventoryLines: [
        { itemId: 'i_laptop', itemName: 'ProBook 14 Business Laptop', unit: 'Nos', qty: 4, rate: 51000, discountPct: 0, gstRate: 18, taxableAmount: 204000, taxAmount: 36720, total: 240720 },
        { itemId: 'i_ups', itemName: 'APC 1100VA Smart UPS', unit: 'Nos', qty: 4, rate: 8000, discountPct: 0, gstRate: 18, taxableAmount: 32000, taxAmount: 5760, total: 37760 },
      ],
    },
    {
      id: 'v_rcp_1',
      ownerId,
      companyId,
      voucherNumber: 'RCP/26-27/001',
      voucherType: 'Receipt',
      date: '2026-12-12',
      partyLedgerId: 'l_client',
      partyName: 'Bengal Horizon Enterprises',
      narration: 'NEFT receipt against Tax Invoice SAL/26-27/001',
      totalAmount: 180000,
      taxAmount: 0,
      isInterState: false,
      entries: [
        { ledgerId: 'l_hdfc', ledgerName: 'HDFC Current Account', type: 'Dr', amount: 180000 },
        { ledgerId: 'l_client', ledgerName: 'Bengal Horizon Enterprises', type: 'Cr', amount: 180000 },
      ],
      inventoryLines: [],
    },
    {
      id: 'v_pmt_1',
      ownerId,
      companyId,
      voucherNumber: 'PMT/26-27/001',
      voucherType: 'Payment',
      date: '2026-12-14',
      partyLedgerId: 'l_rent',
      partyName: 'Office & Godown Rent',
      narration: 'Monthly office & warehouse lease payment via HDFC Bank',
      totalAmount: 28000,
      taxAmount: 0,
      isInterState: false,
      entries: [
        { ledgerId: 'l_rent', ledgerName: 'Office & Godown Rent', type: 'Dr', amount: 28000 },
        { ledgerId: 'l_hdfc', ledgerName: 'HDFC Current Account', type: 'Cr', amount: 28000 },
      ],
      inventoryLines: [],
    },
  ];

  return { company, ledgers, stockItems, vouchers };
}
