import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  DEFAULT_CURRENCY,
  formatMoney,
  generateId,
  generateReceiptNumber,
  generateRecoveryKey,
  generateSyncKey,
  getTodayKey,
  hashSecret,
  sanitizeId,
  sanitizeString,
  sanitizeSyncKey,
} from './crypto';
import {
  base64ChunksToBlob,
  blobToBase64Chunks,
  type PreparedAttachment,
} from './chatMedia';
import type {
  CartItem,
  Cashier,
  CashierRole,
  ChatAttachment,
  ChatChannel,
  ChatMessage,
  DailyClose,
  MobileMoneyProvider,
  NotificationType,
  PaymentMethod,
  Product,
  Sale,
  ShopNotification,
  Store,
  StoreBackupPayload,
  UserAccount,
} from '../types';

export const STARTER_PRODUCTS: Array<Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'updatedBy'>> = [
  { name: 'Bottled Spring Water 500ml', sku: 'BEV-001', category: 'Beverages', price: 1.5, cost: 0.65, stock: 48, lowStockThreshold: 12, barcode: '8901001001', unit: 'bottle' },
  { name: 'Cold Brew Coffee Can', sku: 'BEV-002', category: 'Beverages', price: 3.75, cost: 1.8, stock: 24, lowStockThreshold: 8, barcode: '8901001002', unit: 'can' },
  { name: 'Whole Grain Oat Bar', sku: 'SNK-001', category: 'Snacks', price: 2.5, cost: 1.1, stock: 36, lowStockThreshold: 10, barcode: '8901002001', unit: 'bar' },
  { name: 'Sea Salt Kettle Chips', sku: 'SNK-002', category: 'Snacks', price: 3.25, cost: 1.45, stock: 18, lowStockThreshold: 6, barcode: '8901002002', unit: 'bag' },
  { name: 'Fresh Milk 1L', sku: 'DRY-001', category: 'Dairy', price: 4.2, cost: 2.5, stock: 14, lowStockThreshold: 5, barcode: '8901003001', unit: 'carton' },
  { name: 'Sourdough Bread Loaf', sku: 'BKY-001', category: 'Bakery', price: 5.5, cost: 2.4, stock: 9, lowStockThreshold: 4, barcode: '8901004001', unit: 'loaf' },
  { name: 'Organic Brown Eggs (6)', sku: 'DRY-002', category: 'Dairy', price: 4.8, cost: 2.7, stock: 7, lowStockThreshold: 5, barcode: '8901003002', unit: 'pack' },
  { name: 'Paper Towel Roll', sku: 'HHD-001', category: 'Household', price: 2.95, cost: 1.35, stock: 22, lowStockThreshold: 6, barcode: '8901005001', unit: 'roll' },
];

function isFirestoreOfflineError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes("backend didn't respond")
  );
}

export async function ensureUserAccount(params: {
  uid: string;
  displayName: string;
  email: string;
}): Promise<UserAccount> {
  const userRef = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserAccount;
    }
    const newUser: UserAccount = {
      uid: params.uid,
      displayName: sanitizeString(params.displayName || 'Shop Owner', 80) || 'Shop Owner',
      email: sanitizeString(params.email || '', 160),
      storeId: '',
      pinHash: '',
      pinEnabled: true,
      darkMode: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, newUser);
    return newUser;
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserAccount(
  uid: string,
  updates: Partial<Pick<UserAccount, 'displayName' | 'email' | 'storeId' | 'pinHash' | 'pinEnabled' | 'darkMode'>>
): Promise<void> {
  const userRef = doc(db, 'users', uid);
  try {
    const safe: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) safe.displayName = sanitizeString(updates.displayName, 80) || 'Shop Owner';
    if (updates.email !== undefined) safe.email = sanitizeString(updates.email, 160);
    if (updates.storeId !== undefined) safe.storeId = sanitizeId(updates.storeId);
    if (updates.pinHash !== undefined) safe.pinHash = updates.pinHash.slice(0, 160);
    if (updates.pinEnabled !== undefined) safe.pinEnabled = Boolean(updates.pinEnabled);
    if (updates.darkMode !== undefined) safe.darkMode = Boolean(updates.darkMode);
    await updateDoc(userRef, safe);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createStoreWorkspace(params: {
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  storeName: string;
  address?: string;
  phone?: string;
  currency: string;
  taxRate: number;
  managerPassword: string;
  openingFloat: number;
  seedDemoProducts?: boolean;
}): Promise<{ store: Store; recoveryKey: string }> {
  const storeId = generateId('store');
  const syncKey = generateSyncKey();
  const recoveryKey = generateRecoveryKey();
  const today = getTodayKey();
  const managerPasswordHash = await hashSecret(params.managerPassword);
  const recoveryKeyHash = await hashSecret(recoveryKey);

  const storeData: Store = {
    id: storeId,
    name: sanitizeString(params.storeName, 80) || 'My Shop',
    ownerId: params.ownerUid,
    syncKey,
    currency: sanitizeString(params.currency || DEFAULT_CURRENCY, 8) || DEFAULT_CURRENCY,
    taxRate: Math.max(0, Math.min(50, Number(params.taxRate) || 0)),
    address: sanitizeString(params.address || '', 180),
    phone: sanitizeString(params.phone || '', 40),
    receiptFooter: 'Thank you for shopping with us!',
    managerPasswordHash,
    recoveryKeyHash,
    lastActiveDate: today,
    openingFloat: Math.max(0, Number(params.openingFloat) || 0),
    todaySalesTotal: 0,
    todayTransactionsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'stores', storeId), storeData);
    await setDoc(doc(db, 'syncKeys', syncKey), {
      syncKey,
      storeId,
      storeName: storeData.name,
      ownerId: params.ownerUid,
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'stores', storeId, 'members', params.ownerUid), {
      uid: params.ownerUid,
      displayName: sanitizeString(params.ownerName || 'Owner', 80),
      role: 'owner',
      syncKey,
      joinedAt: serverTimestamp(),
    });

    const userRef = doc(db, 'users', params.ownerUid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await updateDoc(userRef, { storeId, updatedAt: serverTimestamp() });
    } else {
      await setDoc(userRef, {
        uid: params.ownerUid,
        displayName: sanitizeString(params.ownerName || 'Owner', 80),
        email: sanitizeString(params.ownerEmail || '', 160),
        storeId,
        pinHash: '',
        pinEnabled: true,
        darkMode: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (params.seedDemoProducts) {
      const batch = writeBatch(db);
      for (const item of STARTER_PRODUCTS) {
        const pid = generateId('prod');
        batch.set(doc(db, 'stores', storeId, 'products', pid), {
          ...item,
          id: pid,
          ownerId: params.ownerUid,
          updatedBy: sanitizeString(params.ownerName || 'Owner', 80),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await addNotification(storeId, params.ownerUid, {
      type: 'system',
      title: 'Store created',
      message: `${storeData.name} is ready for daily sales with Live Sync enabled.`,
      actorName: params.ownerName || 'Owner',
    });

    return { store: storeData, recoveryKey };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}`);
  }
}

export async function joinStoreBySyncKey(params: {
  uid: string;
  displayName: string;
  syncKeyInput: string;
}): Promise<Store> {
  const key = sanitizeSyncKey(params.syncKeyInput);
  if (key.length < 6) {
    throw new Error('Please enter a valid Live Sync Key (e.g. SYNC-XXXX-XXXX).');
  }
  const mapRef = doc(db, 'syncKeys', key);
  let currentPath = `syncKeys/${key}`;
  let currentOp: OperationType = OperationType.GET;
  try {
    const mapSnap = await getDoc(mapRef);
    if (!mapSnap.exists()) {
      throw new Error('No store found for that Live Sync Key.');
    }
    const { storeId } = mapSnap.data() as { storeId: string };
    const memberRef = doc(db, 'stores', storeId, 'members', params.uid);
    currentPath = `stores/${storeId}/members/${params.uid}`;
    currentOp = OperationType.GET;
    const memberSnap = await getDoc(memberRef);
    if (!memberSnap.exists()) {
      currentOp = OperationType.WRITE;
      await setDoc(memberRef, {
        uid: params.uid,
        displayName: sanitizeString(params.displayName || 'Cashier', 80) || 'Cashier',
        role: 'cashier',
        syncKey: key,
        joinedAt: serverTimestamp(),
      });
    }
    currentPath = `stores/${storeId}`;
    currentOp = OperationType.GET;
    const storeSnap = await getDoc(doc(db, 'stores', storeId));
    if (!storeSnap.exists()) {
      throw new Error('Store workspace could not be loaded.');
    }
    currentPath = `users/${params.uid}`;
    currentOp = OperationType.UPDATE;
    await updateUserAccount(params.uid, { storeId });
    const store = storeSnap.data() as Store;
    await addNotification(storeId, store.ownerId, {
      type: 'cashier',
      title: 'Device synced',
      message: `${params.displayName || 'A cashier'} connected to ${store.name} via Live Sync Key.`,
      actorName: params.displayName || 'Cashier',
    });
    return store;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('No store found') || error.message.includes('valid Live Sync Key') || error.message.includes('could not be loaded'))) {
      throw error;
    }
    handleFirestoreError(error, currentOp, currentPath);
  }
}

export async function updateStoreSettings(
  storeId: string,
  updates: Partial<Pick<Store, 'name' | 'currency' | 'taxRate' | 'address' | 'phone' | 'receiptFooter' | 'managerPasswordHash' | 'recoveryKeyHash' | 'openingFloat' | 'lastActiveDate' | 'todaySalesTotal' | 'todayTransactionsCount'>>
): Promise<void> {
  const safe: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) safe.name = sanitizeString(updates.name, 80) || 'My Shop';
  if (updates.currency !== undefined) safe.currency = sanitizeString(updates.currency, 8) || DEFAULT_CURRENCY;
  if (updates.taxRate !== undefined) safe.taxRate = Math.max(0, Math.min(50, Number(updates.taxRate) || 0));
  if (updates.address !== undefined) safe.address = sanitizeString(updates.address, 180);
  if (updates.phone !== undefined) safe.phone = sanitizeString(updates.phone, 40);
  if (updates.receiptFooter !== undefined) safe.receiptFooter = sanitizeString(updates.receiptFooter, 180);
  if (updates.managerPasswordHash !== undefined) safe.managerPasswordHash = updates.managerPasswordHash.slice(0, 160);
  if (updates.recoveryKeyHash !== undefined) safe.recoveryKeyHash = updates.recoveryKeyHash.slice(0, 160);
  if (updates.openingFloat !== undefined) safe.openingFloat = Math.max(0, Number(updates.openingFloat) || 0);
  if (updates.lastActiveDate !== undefined) safe.lastActiveDate = updates.lastActiveDate;
  if (updates.todaySalesTotal !== undefined) safe.todaySalesTotal = Math.max(0, Number(updates.todaySalesTotal) || 0);
  if (updates.todayTransactionsCount !== undefined) safe.todayTransactionsCount = Math.max(0, Number(updates.todayTransactionsCount) || 0);

  try {
    await updateDoc(doc(db, 'stores', storeId), safe);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${storeId}`);
  }
}

export async function addOrUpdateProduct(
  storeId: string,
  ownerId: string,
  actorName: string,
  productInput: {
    id?: string;
    name: string;
    sku: string;
    category: string;
    price: number;
    cost: number;
    stock: number;
    lowStockThreshold: number;
    barcode: string;
    unit: string;
  }
): Promise<string> {
  const isNew = !productInput.id;
  const pid = productInput.id || generateId('prod');
  const ref = doc(db, 'stores', storeId, 'products', pid);
  const payload = {
    name: sanitizeString(productInput.name, 100),
    sku: sanitizeString(productInput.sku, 48),
    category: sanitizeString(productInput.category || 'General', 48) || 'General',
    price: Math.max(0, Math.min(10000000, Number(productInput.price) || 0)),
    cost: Math.max(0, Math.min(10000000, Number(productInput.cost) || 0)),
    stock: Math.max(0, Math.min(10000000, Math.floor(Number(productInput.stock) || 0))),
    lowStockThreshold: Math.max(0, Math.min(1000000, Math.floor(Number(productInput.lowStockThreshold) || 0))),
    barcode: sanitizeString(productInput.barcode, 64),
    unit: sanitizeString(productInput.unit || 'unit', 24) || 'unit',
    updatedBy: sanitizeString(actorName || 'Manager', 80),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(ref, {
        id: pid,
        ownerId,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
    await addNotification(storeId, ownerId, {
      type: 'inventory',
      title: isNew ? 'Product added' : 'Product updated',
      message: `${payload.name} (${payload.stock} ${payload.unit} in stock) ${isNew ? 'added to' : 'updated in'} inventory.`,
      actorName,
    });
    return pid;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `stores/${storeId}/products/${pid}`);
  }
}

export async function deleteProductDoc(
  storeId: string,
  ownerId: string,
  productId: string,
  productName: string,
  actorName: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'products', productId));
    await addNotification(storeId, ownerId, {
      type: 'inventory',
      title: 'Product deleted',
      message: `${productName} was removed from inventory.`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${storeId}/products/${productId}`);
  }
}

export async function registerCashierDoc(
  storeId: string,
  ownerId: string,
  actorName: string,
  input: {
    name: string;
    username: string;
    role: CashierRole;
    pin: string;
  }
): Promise<Cashier> {
  const id = generateId('cash');
  const pinHash = await hashSecret(input.pin);
  const cleanUser = input.username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40);
  const cashier: Cashier = {
    id,
    ownerId,
    name: sanitizeString(input.name, 80),
    username: cleanUser.length >= 2 ? cleanUser : `user_${id.slice(-4)}`,
    role: input.role,
    pinHash,
    active: true,
    dailySales: 0,
    dailyTransactions: 0,
    lastActiveDate: getTodayKey(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'stores', storeId, 'cashiers', id), cashier);
    await addNotification(storeId, ownerId, {
      type: 'cashier',
      title: 'Cashier registered',
      message: `${cashier.name} (@${cashier.username}) can now sign in and operate the register.`,
      actorName,
    });
    return cashier;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stores/${storeId}/cashiers/${id}`);
  }
}

export async function updateCashierDoc(
  storeId: string,
  ownerId: string,
  cashierId: string,
  actorName: string,
  updates: {
    name: string;
    username: string;
    role: CashierRole;
    active: boolean;
    newPin?: string;
  }
): Promise<void> {
  const cleanUser = updates.username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40);
  const safe: Record<string, unknown> = {
    name: sanitizeString(updates.name, 80),
    username: cleanUser.length >= 2 ? cleanUser : `user_${cashierId.slice(-4)}`,
    role: updates.role,
    active: Boolean(updates.active),
    updatedAt: serverTimestamp(),
  };
  if (updates.newPin && updates.newPin.length >= 4) {
    safe.pinHash = await hashSecret(updates.newPin);
  }
  try {
    await updateDoc(doc(db, 'stores', storeId, 'cashiers', cashierId), safe);
    await addNotification(storeId, ownerId, {
      type: 'cashier',
      title: 'Cashier updated',
      message: `${safe.name} (@${safe.username}) details were updated.`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${storeId}/cashiers/${cashierId}`);
  }
}

export async function deleteCashierDoc(
  storeId: string,
  ownerId: string,
  cashier: Cashier,
  actorName: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'cashiers', cashier.id));
    await addNotification(storeId, ownerId, {
      type: 'cashier',
      title: 'Cashier removed',
      message: `${cashier.name} was removed from this store.`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${storeId}/cashiers/${cashier.id}`);
  }
}

export async function completeSaleTransaction(params: {
  store: Store;
  cart: CartItem[];
  paymentMethod: PaymentMethod;
  mobileProvider?: MobileMoneyProvider;
  amountPaid: number;
  cashierId: string;
  cashierName: string;
  operatorUid: string;
  cashierDoc?: Cashier | null;
}): Promise<Sale> {
  const {
    store,
    cart,
    paymentMethod,
    mobileProvider,
    amountPaid,
    cashierId,
    cashierName,
    operatorUid,
    cashierDoc,
  } = params;
  const subtotal = Number(cart.reduce((sum, c) => sum + c.product.price * c.qty, 0).toFixed(2));
  const tax = Number(((subtotal * (store.taxRate || 0)) / 100).toFixed(2));
  const total = Number((subtotal + tax).toFixed(2));
  const paid = Math.max(total, Number(amountPaid) || total);
  const changeDue = Number(Math.max(0, paid - total).toFixed(2));
  const saleId = generateId('sale');
  const receiptNumber = generateReceiptNumber();
  const dateKey = getTodayKey();

  const items = cart.slice(0, 50).map((c) => ({
    productId: c.product.id,
    name: sanitizeString(c.product.name, 100),
    qty: Math.max(1, Math.floor(c.qty)),
    price: Number(c.product.price),
    lineTotal: Number((c.product.price * c.qty).toFixed(2)),
  }));

  const saleRecord: Sale = {
    id: saleId,
    ownerId: store.ownerId,
    receiptNumber,
    dateKey,
    items,
    subtotal,
    tax,
    total,
    amountPaid: paid,
    changeDue,
    paymentMethod,
    ...(paymentMethod === 'mobile' && mobileProvider ? { mobileProvider } : {}),
    cashierId: sanitizeString(cashierId || 'owner', 128),
    cashierName: sanitizeString(cashierName || 'Cashier', 80),
    createdByUid: operatorUid,
    createdAt: serverTimestamp(),
    createdAtMs: Date.now(),
  };

  try {
    const batch = writeBatch(db);
    const { createdAtMs: _ignoreMs, ...firestoreSale } = saleRecord;
    batch.set(doc(db, 'stores', store.id, 'sales', saleId), firestoreSale);

    // Update stock for each sold item
    for (const c of cart.slice(0, 50)) {
      const nextStock = Math.max(0, Math.floor(c.product.stock - c.qty));
      batch.update(doc(db, 'stores', store.id, 'products', c.product.id), {
        stock: nextStock,
        updatedBy: sanitizeString(cashierName, 80),
        updatedAt: serverTimestamp(),
      });
    }

    // Update store daily total
    const sameDay = store.lastActiveDate === dateKey;
    batch.update(doc(db, 'stores', store.id), {
      lastActiveDate: dateKey,
      todaySalesTotal: Number(((sameDay ? store.todaySalesTotal : 0) + total).toFixed(2)),
      todayTransactionsCount: (sameDay ? store.todayTransactionsCount : 0) + 1,
      updatedAt: serverTimestamp(),
    });

    // Update cashier shift counters
    if (cashierDoc) {
      const cSameDay = cashierDoc.lastActiveDate === dateKey;
      batch.update(doc(db, 'stores', store.id, 'cashiers', cashierDoc.id), {
        lastActiveDate: dateKey,
        dailySales: Number(((cSameDay ? cashierDoc.dailySales : 0) + total).toFixed(2)),
        dailyTransactions: (cSameDay ? cashierDoc.dailyTransactions : 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    // Activity notifications (sale + low stock alerts)
    await addNotification(store.id, store.ownerId, {
      type: 'sale',
      title: `Sale ${receiptNumber}`,
      message: `${cashierName} completed a ${paymentMethod} sale of ${formatMoney(total, store.currency)} (${items.reduce((s, i) => s + i.qty, 0)} items).`,
      actorName: cashierName,
    });

    for (const c of cart) {
      const nextStock = Math.max(0, Math.floor(c.product.stock - c.qty));
      if (nextStock <= c.product.lowStockThreshold) {
        await addNotification(store.id, store.ownerId, {
          type: 'alert',
          title: 'Low stock alert',
          message: `${c.product.name} is down to ${nextStock} ${c.product.unit}.`,
          actorName: 'Inventory',
        });
      }
    }

    return saleRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${store.id}/sales/${saleId}`);
  }
}

export async function performMidnightReset(params: {
  store: Store;
  todaySales: Sale[];
  cashiers: Cashier[];
  closedBy: string;
  newOpeningFloat?: number;
  existingDailyCloses?: DailyClose[];
}): Promise<DailyClose | null> {
  const { store, todaySales, cashiers, closedBy, newOpeningFloat, existingDailyCloses } = params;
  const oldDateKey = store.lastActiveDate || getTodayKey();
  const newDateKey = getTodayKey();
  const dateKeyToArchive = oldDateKey === newDateKey ? oldDateKey : oldDateKey;

  const salesForClose = todaySales.filter((s) => s.dateKey === dateKeyToArchive);
  const totalSales = Number(salesForClose.reduce((sum, s) => sum + s.total, 0).toFixed(2));
  const itemsSold = salesForClose.reduce((sum, s) => sum + s.items.reduce((a, i) => a + i.qty, 0), 0);
  const cashTotal = Number(salesForClose.filter((s) => s.paymentMethod === 'cash').reduce((sum, s) => sum + s.total, 0).toFixed(2));
  const cardTotal = Number(salesForClose.filter((s) => s.paymentMethod === 'card').reduce((sum, s) => sum + s.total, 0).toFixed(2));
  const mobileTotal = Number(salesForClose.filter((s) => s.paymentMethod === 'mobile').reduce((sum, s) => sum + s.total, 0).toFixed(2));
  const closingBalance = Number((store.openingFloat + cashTotal).toFixed(2));

  const archive: DailyClose = {
    dateKey: dateKeyToArchive,
    ownerId: store.ownerId,
    totalSales,
    transactionsCount: salesForClose.length,
    itemsSold,
    cashTotal,
    cardTotal,
    mobileTotal,
    openingFloat: store.openingFloat,
    closingBalance,
    closedBy: sanitizeString(closedBy, 80) || 'System Midnight Reset',
    createdAt: serverTimestamp(),
  };

  try {
    const closeRef = doc(db, 'stores', store.id, 'dailyCloses', dateKeyToArchive);
    let closeAlreadyExists = Boolean(
      existingDailyCloses?.some((dc) => dc.dateKey === dateKeyToArchive)
    );
    if (!closeAlreadyExists) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return null;
      }
      try {
        const existingClose = await getDoc(closeRef);
        closeAlreadyExists = existingClose.exists();
      } catch (readErr) {
        if (isFirestoreOfflineError(readErr)) {
          return null;
        }
        throw readErr;
      }
    }
    const batch = writeBatch(db);
    if (!closeAlreadyExists && (salesForClose.length > 0 || store.openingFloat > 0)) {
      batch.set(closeRef, archive);
    }
    batch.update(doc(db, 'stores', store.id), {
      lastActiveDate: newDateKey,
      openingFloat: Math.max(0, Number(newOpeningFloat ?? 0)),
      todaySalesTotal: 0,
      todayTransactionsCount: 0,
      updatedAt: serverTimestamp(),
    });
    for (const c of cashiers) {
      batch.update(doc(db, 'stores', store.id, 'cashiers', c.id), {
        dailySales: 0,
        dailyTransactions: 0,
        lastActiveDate: newDateKey,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await addNotification(store.id, store.ownerId, {
      type: 'system',
      title: 'Daily balance reset',
      message: `Balances reset for ${newDateKey}. Previous day total: ${formatMoney(totalSales, store.currency)}.`,
      actorName: closedBy,
    });
    return archive;
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      return null;
    }
    handleFirestoreError(error, OperationType.WRITE, `stores/${store.id}/dailyCloses/${dateKeyToArchive}`);
  }
}

export async function findSaleByReceiptNumber(
  storeId: string,
  ownerId: string,
  receiptNumber: string
): Promise<Sale | null> {
  const target = sanitizeString(receiptNumber.toUpperCase(), 40);
  if (!target) return null;
  try {
    const q = query(
      collection(db, 'stores', storeId, 'sales'),
      where('ownerId', '==', ownerId),
      limit(250)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const s = d.data() as Sale;
      if ((s.receiptNumber || '').toUpperCase() === target) {
        return s;
      }
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `stores/${storeId}/sales`);
  }
}

const attachmentUrlCache = new Map<string, string>();
const attachmentInFlightCache = new Map<string, Promise<string>>();

export async function loadChatAttachmentBlobUrl(
  storeId: string,
  messageId: string,
  attachment: ChatAttachment
): Promise<string> {
  const cacheKey = `${storeId}/${messageId}/${attachment.id}`;
  const cached = attachmentUrlCache.get(cacheKey);
  if (cached) return cached;

  const existingFlight = attachmentInFlightCache.get(cacheKey);
  if (existingFlight) return existingFlight;

  const count = Math.floor(Number(attachment.chunkCount) || 0);
  if (count < 1 || count > 61) {
    throw new Error('This attachment metadata is invalid.');
  }

  const task = (async (): Promise<string> => {
    try {
      const snaps = await Promise.all(
        Array.from({ length: count }, async (_, i) => {
          const ref = doc(db, 'stores', storeId, 'messages', messageId, 'chunks', `${attachment.id}_${i}`);
          const snap = await getDoc(ref);
          if (snap.exists()) return snap;
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            throw new Error('This attachment is not cached for offline viewing yet. Connect to the internet to load it.');
          }
          // Retry directly against the server in case local cache has a stale miss on a newly joined device.
          return getDocFromServer(ref);
        })
      );
      const chunks: string[] = [];
      for (const snap of snaps) {
        if (!snap.exists()) {
          throw new Error('This attachment is incomplete or has been removed.');
        }
        const data = snap.data() as { data?: string };
        if (!data.data) throw new Error('Attachment chunk is empty.');
        chunks.push(data.data);
      }
      const blob = base64ChunksToBlob(chunks, attachment.mimeType);
      const url = URL.createObjectURL(blob);
      attachmentUrlCache.set(cacheKey, url);
      return url;
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('incomplete') ||
          error.message.includes('empty') ||
          error.message.includes('invalid') ||
          error.message.includes('not cached for offline'))
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, `stores/${storeId}/messages/${messageId}/chunks`);
    } finally {
      attachmentInFlightCache.delete(cacheKey);
    }
  })();

  attachmentInFlightCache.set(cacheKey, task);
  return task;
}

export async function sendChatMessageDoc(params: {
  storeId: string;
  ownerId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'owner' | 'manager' | 'cashier';
  channel: ChatChannel;
  text: string;
  preparedFiles?: PreparedAttachment[];
  onProgress?: (percent: number) => void;
}): Promise<ChatMessage> {
  const id = generateId('msg');
  const cleanText = sanitizeString(params.text, 800);
  const files = params.preparedFiles || [];
  if (!cleanText && files.length === 0) {
    throw new Error('Enter a message or attach a file.');
  }

  try {
    const preparedChunks: Array<{ file: PreparedAttachment; chunks: string[] }> = [];
    let totalChunks = 0;
    for (const file of files) {
      const chunks = await blobToBase64Chunks(file.blob);
      preparedChunks.push({ file, chunks });
      totalChunks += chunks.length;
    }

    const attachments: ChatAttachment[] = [];
    let uploadedChunks = 0;

    // Upload all chunks first so other devices never receive a message before its media is ready.
    for (const entry of preparedChunks) {
      const { file, chunks } = entry;
      for (let i = 0; i < chunks.length; i++) {
        const chunkId = `${file.id}_${i}`;
        await setDoc(doc(db, 'stores', params.storeId, 'messages', id, 'chunks', chunkId), {
          id: chunkId,
          ownerId: params.ownerId,
          attachmentId: file.id,
          index: i,
          data: chunks[i],
          createdAt: serverTimestamp(),
        });
        uploadedChunks += 1;
        if (params.onProgress && totalChunks > 0) {
          params.onProgress(Math.round((uploadedChunks / totalChunks) * 100));
        }
      }

      const meta: ChatAttachment = {
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        kind: file.kind,
        size: file.size,
        chunkCount: chunks.length,
        ...(file.thumbDataUrl ? { thumbDataUrl: file.thumbDataUrl } : {}),
      };
      attachments.push(meta);
    }

    const msg: ChatMessage = {
      id,
      ownerId: params.ownerId,
      text: cleanText,
      senderUid: params.senderUid,
      senderName: sanitizeString(params.senderName, 80) || 'Team Member',
      senderRole: params.senderRole,
      channel: params.channel,
      ...(attachments.length > 0 ? { attachments } : {}),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'stores', params.storeId, 'messages', id), msg);

    // Warm local cache after commit so the sender previews immediately with zero extra reads.
    for (const entry of preparedChunks) {
      attachmentUrlCache.set(
        `${params.storeId}/${id}/${entry.file.id}`,
        URL.createObjectURL(entry.file.blob)
      );
    }
    return msg;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stores/${params.storeId}/messages/${id}`);
  }
}

export async function addNotification(
  storeId: string,
  ownerId: string,
  input: { type: NotificationType; title: string; message: string; actorName: string }
): Promise<void> {
  const id = generateId('ntf');
  try {
    await setDoc(doc(db, 'stores', storeId, 'notifications', id), {
      id,
      ownerId,
      type: input.type,
      title: sanitizeString(input.title, 100),
      message: sanitizeString(input.message, 260),
      actorName: sanitizeString(input.actorName, 80),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-fatal logging to prevent blocking primary POS actions if offline queue is full
    console.warn('Notification write skipped:', error);
  }
}

export async function markNotificationRead(storeId: string, notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'stores', storeId, 'notifications', notificationId), { read: true });
  } catch (error) {
    console.warn('Mark read failed:', error);
  }
}

export async function clearStoreNotifications(storeId: string, notifications: ShopNotification[]): Promise<void> {
  const batch = writeBatch(db);
  for (const n of notifications.slice(0, 100)) {
    batch.delete(doc(db, 'stores', storeId, 'notifications', n.id));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${storeId}/notifications`);
  }
}

export async function wipeSubcollection(storeId: string, ownerId: string, subName: string): Promise<void> {
  const q = query(
    collection(db, 'stores', storeId, subName),
    where('ownerId', '==', ownerId),
    limit(200)
  );
  const snap = await getDocs(q);
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  if (!snap.empty) await batch.commit();
}

export async function wipeStoreData(store: Store): Promise<void> {
  try {
    await wipeSubcollection(store.id, store.ownerId, 'products');
    await wipeSubcollection(store.id, store.ownerId, 'sales');
    await wipeSubcollection(store.id, store.ownerId, 'cashiers');
    await wipeSubcollection(store.id, store.ownerId, 'dailyCloses');
    // Clean up any chunked chat attachments before deleting parent messages
    const msgSnap = await getDocs(
      query(collection(db, 'stores', store.id, 'messages'), where('ownerId', '==', store.ownerId), limit(200))
    );
    for (const msgDoc of msgSnap.docs) {
      const msgData = msgDoc.data() as ChatMessage;
      if (Array.isArray(msgData.attachments) && msgData.attachments.length > 0) {
        const chunkSnap = await getDocs(
          query(collection(db, 'stores', store.id, 'messages', msgDoc.id, 'chunks'), where('ownerId', '==', store.ownerId), limit(200))
        );
        if (!chunkSnap.empty) {
          const chunkBatch = writeBatch(db);
          chunkSnap.docs.forEach((d) => chunkBatch.delete(d.ref));
          await chunkBatch.commit();
        }
      }
    }
    await wipeSubcollection(store.id, store.ownerId, 'messages');
    await wipeSubcollection(store.id, store.ownerId, 'notifications');
    await updateDoc(doc(db, 'stores', store.id), {
      openingFloat: 0,
      todaySalesTotal: 0,
      todayTransactionsCount: 0,
      lastActiveDate: getTodayKey(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${store.id}`);
  }
}

export async function deleteStoreCompletely(store: Store, ownerUid: string): Promise<void> {
  try {
    await wipeStoreData(store);
    await deleteDoc(doc(db, 'syncKeys', store.syncKey));
    await deleteDoc(doc(db, 'stores', store.id, 'members', ownerUid));
    await deleteDoc(doc(db, 'stores', store.id));
    await updateUserAccount(ownerUid, { storeId: '' });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${store.id}`);
  }
}

export async function importStoreBackup(
  store: Store,
  backup: StoreBackupPayload,
  actorName: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (Array.isArray(backup.products)) {
      for (const p of backup.products.slice(0, 100)) {
        const id = sanitizeId(p.id) || generateId('prod');
        batch.set(doc(db, 'stores', store.id, 'products', id), {
          id,
          ownerId: store.ownerId,
          name: sanitizeString(p.name || 'Item', 100),
          sku: sanitizeString(p.sku || '', 48),
          category: sanitizeString(p.category || 'General', 48),
          price: Math.max(0, Number(p.price) || 0),
          cost: Math.max(0, Number(p.cost) || 0),
          stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
          lowStockThreshold: Math.max(0, Math.floor(Number(p.lowStockThreshold) || 0)),
          barcode: sanitizeString(p.barcode || '', 64),
          unit: sanitizeString(p.unit || 'unit', 24),
          updatedBy: sanitizeString(actorName, 80),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();

    if (backup.store?.name) {
      await updateStoreSettings(store.id, {
        name: backup.store.name,
        currency: backup.store.currency ?? store.currency,
        taxRate: backup.store.taxRate ?? store.taxRate,
        address: backup.store.address ?? store.address,
        phone: backup.store.phone ?? store.phone,
        receiptFooter: backup.store.receiptFooter ?? store.receiptFooter,
      });
    }

    await addNotification(store.id, store.ownerId, {
      type: 'system',
      title: 'Backup restored',
      message: `Imported ${Math.min(100, backup.products?.length || 0)} products from backup file.`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${store.id}/backup`);
  }
}
