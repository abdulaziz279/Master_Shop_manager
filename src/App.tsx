import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  waitForPendingWrites,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  FileText,
  Menu,
  MessageSquare,
  Package,
  ScanBarcode,
  ShoppingCart,
  WifiOff,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  getTimestampMs,
  getTodayKey,
  hashSecret,
  verifySecret,
} from './lib/crypto';
import {
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
} from './lib/printer';
import { useOnlineStatus } from './lib/pwa';
import {
  addNotification,
  addOrUpdateProduct,
  clearStoreNotifications,
  completeSaleTransaction,
  createStoreWorkspace,
  deleteCashierDoc,
  deleteProductDoc,
  deleteStoreCompletely,
  ensureUserAccount,
  importStoreBackup,
  joinStoreBySyncKey,
  markNotificationRead,
  performMidnightReset,
  registerCashierDoc,
  sendChatMessageDoc,
  updateCashierDoc,
  updateStoreSettings,
  updateUserAccount,
  wipeStoreData,
} from './lib/storeService';
import type {
  ActiveOperator,
  AppTab,
  CartItem,
  Cashier,
  CashierRole,
  ChatChannel,
  ChatMessage,
  DailyClose,
  MobileMoneyProvider,
  PaymentMethod,
  PrinterState,
  Product,
  Sale,
  ShopNotification,
  Store,
  StoreBackupPayload,
  UserAccount,
} from './types';
import { AuthModal } from './components/AuthModal';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { CashiersView } from './components/CashiersView';
import { ChatView } from './components/ChatView';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { LogoutModal } from './components/LogoutModal';
import { NotificationBar } from './components/NotificationBar';
import { PasswordPromptModal } from './components/PasswordPromptModal';
import { PinLockScreen } from './components/PinLockScreen';
import { PosView } from './components/PosView';
import { ReceiptModal } from './components/ReceiptModal';
import { ReportsView } from './components/ReportsView';
import { SettingsSidebar } from './components/SettingsSidebar';

const LS_THEME = 'ledgershop_dark_mode';
const LS_PIN_HASH = 'ledgershop_pin_hash';
const LS_PIN_ENABLED = 'ledgershop_pin_enabled';
const LS_APP_UNLOCKED = 'ledgershop_app_unlocked';
const LS_ACTIVE_TAB = 'ledgershop_active_tab';
const LS_ACTIVE_OPERATOR = 'ledgershop_active_operator';
const LS_PAPER_WIDTH = 'ledgershop_paper_width';
const LS_OFFLINE_CACHE = 'ledgershop_offline_snapshot_v1';

const VALID_TABS: AppTab[] = ['pos', 'dashboard', 'inventory', 'cashiers', 'chat', 'reports'];

interface PendingProtectedAction {
  title: string;
  description: string;
  confirmLabel: string;
  passwordLabel?: string;
  onVerifyPassword?: (password: string) => Promise<boolean>;
  danger?: boolean;
  run: () => Promise<void>;
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LS_THEME) === '1';
    } catch {
      return false;
    }
  });

  // Startup PIN Lock state (loads immediately from localStorage before Firebase)
  const [localPinHash, setLocalPinHash] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_PIN_HASH) || '';
    } catch {
      return '';
    }
  });
  const [localPinEnabled, setLocalPinEnabled] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem(LS_PIN_ENABLED);
      return val === null ? true : val === '1';
    } catch {
      return true;
    }
  });
  const [appLocked, setAppLocked] = useState<boolean>(() => {
    try {
      const enabledVal = localStorage.getItem(LS_PIN_ENABLED);
      const pinEnabled = enabledVal === null ? true : enabledVal === '1';
      if (!pinEnabled) return false;
      // Stay unlocked across refreshes once unlocked or set up; only explicit Lock App re-locks
      return localStorage.getItem(LS_APP_UNLOCKED) !== '1';
    } catch {
      return false;
    }
  });

  // Auth & store state (hydrated from local offline snapshot for instant boot offline)
  const initialCache = useMemo(() => {
    try {
      const raw = localStorage.getItem(LS_OFFLINE_CACHE);
      return raw ? (JSON.parse(raw) as {
        storeId?: string;
        store?: Store | null;
        products?: Product[];
        cashiers?: Cashier[];
        sales?: Sale[];
        dailyCloses?: DailyClose[];
        messages?: ChatMessage[];
        notifications?: ShopNotification[];
      }) : null;
    } catch {
      return null;
    }
  }, []);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [activeStoreId, setActiveStoreId] = useState<string>(initialCache?.storeId || '');
  const [store, setStore] = useState<Store | null>(initialCache?.store || null);
  const [products, setProducts] = useState<Product[]>(initialCache?.products || []);
  const [cashiers, setCashiers] = useState<Cashier[]>(initialCache?.cashiers || []);
  const [sales, setSales] = useState<Sale[]>(initialCache?.sales || []);
  const [dailyCloses, setDailyCloses] = useState<DailyClose[]>(initialCache?.dailyCloses || []);
  const [messages, setMessages] = useState<ChatMessage[]>(initialCache?.messages || []);
  const [notifications, setNotifications] = useState<ShopNotification[]>(initialCache?.notifications || []);

  // Active UI state (restored across refreshes so user stays where they were)
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    try {
      const saved = localStorage.getItem(LS_ACTIVE_TAB) as AppTab | null;
      return saved && VALID_TABS.includes(saved) ? saved : 'pos';
    } catch {
      return 'pos';
    }
  });
  const [cart, setCart] = useState<CartItem[]>([]);
  const [operator, setOperator] = useState<ActiveOperator>(() => {
    try {
      const raw = localStorage.getItem(LS_ACTIVE_OPERATOR);
      if (raw) {
        const parsed = JSON.parse(raw) as ActiveOperator;
        if (parsed?.id && parsed?.name && parsed?.role) return parsed;
      }
    } catch {
      // Ignore invalid saved operator
    }
    return {
      id: 'owner',
      name: 'Shop Owner',
      role: 'owner',
    };
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'none' | 'auth' | 'login' | 'joinStore'>('none');
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [protectedAction, setProtectedAction] = useState<PendingProtectedAction | null>(null);
  const [toast, setToast] = useState('');

  // Printer state
  const [printer, setPrinter] = useState<PrinterState>(() => ({
    connected: false,
    deviceName: '',
    paperWidth: ((): 58 | 80 => {
      try {
        return localStorage.getItem(LS_PAPER_WIDTH) === '58' ? 58 : 80;
      } catch {
        return 80;
      }
    })(),
    statusMessage: '',
  }));

  const midnightResetInFlight = useRef(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((cur) => (cur === message ? '' : cur));
    }, 3200);
  }, []);

  // Apply dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(LS_THEME, darkMode ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  // Persist active tab so refreshing keeps the user on the same screen
  useEffect(() => {
    try {
      localStorage.setItem(LS_ACTIVE_TAB, activeTab);
    } catch {
      // Ignore storage error
    }
  }, [activeTab]);

  // Persist active operator so refreshing keeps active cashier or owner signed in
  useEffect(() => {
    try {
      localStorage.setItem(LS_ACTIVE_OPERATOR, JSON.stringify(operator));
    } catch {
      // Ignore storage error
    }
  }, [operator]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setOperator((prev) =>
          prev.role === 'owner'
            ? { id: user.uid, name: user.displayName || user.email?.split('@')[0] || 'Shop Owner', role: 'owner' }
            : prev
        );
        try {
          const acct = await ensureUserAccount({
            uid: user.uid,
            displayName: user.displayName || user.email?.split('@')[0] || 'Shop Owner',
            email: user.email || '',
          });
          setUserAccount(acct);
          if (acct.storeId) setActiveStoreId(acct.storeId);
          if (acct.pinHash) {
            setLocalPinHash(acct.pinHash);
            localStorage.setItem(LS_PIN_HASH, acct.pinHash);
          }
          setLocalPinEnabled(acct.pinEnabled);
          localStorage.setItem(LS_PIN_ENABLED, acct.pinEnabled ? '1' : '0');
          if (typeof acct.darkMode === 'boolean') {
            setDarkMode(acct.darkMode);
          }
        } catch (err) {
          console.warn('Could not load user profile:', err);
        }
      } else {
        setUserAccount(null);
        if (navigator.onLine) {
          setActiveStoreId('');
          setStore(null);
          setProducts([]);
          setCashiers([]);
          setSales([]);
          setDailyCloses([]);
          setMessages([]);
          setNotifications([]);
          try {
            localStorage.removeItem(LS_OFFLINE_CACHE);
          } catch {
            // Ignore
          }
        }
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Persist offline snapshot whenever store data changes so offline boots instantly
  useEffect(() => {
    if (!store || !activeStoreId) return;
    try {
      localStorage.setItem(
        LS_OFFLINE_CACHE,
        JSON.stringify({
          storeId: activeStoreId,
          store,
          products,
          cashiers,
          sales,
          dailyCloses,
          messages: messages.map((m, idx) =>
            m.attachments && idx < Math.max(0, messages.length - 15)
              ? {
                  ...m,
                  attachments: m.attachments.map(({ thumbDataUrl: _omit, ...rest }) => rest),
                }
              : m
          ),
          notifications,
        })
      );
    } catch {
      // Ignore quota errors on large histories
    }
  }, [activeStoreId, store, products, cashiers, sales, dailyCloses, messages, notifications]);

  // Flush Firestore queued writes automatically across all devices when back online
  useEffect(() => {
    const handleReconnect = async () => {
      if (!firebaseUser) return;
      try {
        await waitForPendingWrites(db);
        showToast('Back online — all data synced across devices.');
      } catch {
        // Ignore if listener disconnected
      }
    };
    window.addEventListener('online', handleReconnect);
    return () => window.removeEventListener('online', handleReconnect);
  }, [firebaseUser, showToast]);

  // Live subscription to active store document
  useEffect(() => {
    if (!authReady || !firebaseUser || !activeStoreId) return;
    const path = `stores/${activeStoreId}`;
    const unsub = onSnapshot(
      doc(db, 'stores', activeStoreId),
      (snap) => {
        if (snap.exists()) {
          setStore(snap.data() as Store);
        } else {
          setStore(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
    return unsub;
  }, [authReady, firebaseUser, activeStoreId]);

  const storeOwnerId = store?.ownerId || '';

  // Live subscriptions for store subcollections (all scoped by ownerId + limit)
  useEffect(() => {
    if (!authReady || !firebaseUser || !activeStoreId || !storeOwnerId) return;

    const makeQuery = (sub: string, max: number) =>
      query(collection(db, 'stores', activeStoreId, sub), where('ownerId', '==', storeOwnerId), limit(max));

    const uProducts = onSnapshot(
      makeQuery('products', 120),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Product);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setProducts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/products`)
    );

    const uCashiers = onSnapshot(
      makeQuery('cashiers', 50),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Cashier);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setCashiers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/cashiers`)
    );

    const uSales = onSnapshot(
      makeQuery('sales', 120),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Sale);
        list.sort((a, b) => getTimestampMs(b.createdAt, b.createdAtMs) - getTimestampMs(a.createdAt, a.createdAtMs));
        setSales(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/sales`)
    );

    const uCloses = onSnapshot(
      makeQuery('dailyCloses', 60),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as DailyClose);
        list.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
        setDailyCloses(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/dailyCloses`)
    );

    const uMessages = onSnapshot(
      makeQuery('messages', 120),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ChatMessage);
        list.sort((a, b) => getTimestampMs(a.createdAt, a.createdAtMs) - getTimestampMs(b.createdAt, b.createdAtMs));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/messages`)
    );

    const uNotifs = onSnapshot(
      makeQuery('notifications', 80),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ShopNotification);
        list.sort((a, b) => getTimestampMs(b.createdAt, b.createdAtMs) - getTimestampMs(a.createdAt, a.createdAtMs));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/notifications`)
    );

    return () => {
      uProducts();
      uCashiers();
      uSales();
      uCloses();
      uMessages();
      uNotifs();
    };
  }, [authReady, firebaseUser, activeStoreId, storeOwnerId]);

  // Automatic Midnight Balance Reset check
  useEffect(() => {
    if (!store || !firebaseUser || !isOnline) return;
    const checkReset = async () => {
      const todayKey = getTodayKey();
      if (store.lastActiveDate && store.lastActiveDate !== todayKey && !midnightResetInFlight.current) {
        midnightResetInFlight.current = true;
        try {
          const result = await performMidnightReset({
            store,
            todaySales: sales,
            cashiers,
            closedBy: 'Midnight Auto-Reset',
            newOpeningFloat: 0,
            existingDailyCloses: dailyCloses,
          });
          if (result) {
            showToast(`New day started (${todayKey}) — cashier balances reset.`);
          }
        } catch (err) {
          console.warn('Midnight reset check skipped:', err);
        } finally {
          midnightResetInFlight.current = false;
        }
      }
    };
    void checkReset();
    const timer = window.setInterval(() => void checkReset(), 60_000);
    return () => window.clearInterval(timer);
  }, [store, sales, cashiers, dailyCloses, firebaseUser, isOnline, showToast]);

  const isStoreOwner = Boolean(firebaseUser && store && store.ownerId === firebaseUser.uid);

  const verifyOwnerAccountPassword = useCallback(
    async (password: string): Promise<boolean> => {
      if (store?.managerPasswordHash) {
        const matchesManager = await verifySecret(password, store.managerPasswordHash);
        if (matchesManager) return true;
      }
      if (
        firebaseUser?.email &&
        firebaseUser.providerData.some((p) => p.providerId === 'password')
      ) {
        try {
          const cred = EmailAuthProvider.credential(firebaseUser.email, password);
          await reauthenticateWithCredential(firebaseUser, cred);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    },
    [firebaseUser, store?.managerPasswordHash]
  );
  const unreadNotifs = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);
  const todayKey = getTodayKey();
  const todayStats = useMemo(() => {
    const todayList = sales.filter((s) => s.dateKey === todayKey);
    return {
      revenue: todayList.reduce((sum, s) => sum + s.total, 0),
      count: todayList.length,
    };
  }, [sales, todayKey]);

  // Bluetooth printer handlers
  const handleConnectPrinter = async () => {
    const name = await connectBluetoothPrinter(() => {
      setPrinter((prev) => ({
        ...prev,
        connected: false,
        deviceName: '',
        statusMessage: 'Printer disconnected.',
      }));
    });
    setPrinter((prev) => ({
      ...prev,
      connected: true,
      deviceName: name,
      statusMessage: `Ready to print on ${prev.paperWidth}mm roll.`,
    }));
    if (store) {
      await addNotification(store.id, store.ownerId, {
        type: 'system',
        title: 'Printer paired',
        message: `Connected to Bluetooth thermal printer ${name}.`,
        actorName: operator.name,
      });
    }
    showToast(`Printer connected: ${name}`);
  };

  const handleDisconnectPrinter = () => {
    disconnectBluetoothPrinter();
    setPrinter((prev) => ({ ...prev, connected: false, deviceName: '', statusMessage: 'Disconnected.' }));
  };

  const handleChangePaperWidth = (w: 58 | 80) => {
    setPrinter((prev) => ({ ...prev, paperWidth: w }));
    try {
      localStorage.setItem(LS_PAPER_WIDTH, String(w));
    } catch {
      // Ignore
    }
  };

  // PIN Lock handlers
  const handleSetupPin = async (newPin: string) => {
    const hash = await hashSecret(newPin);
    setLocalPinHash(hash);
    setLocalPinEnabled(true);
    try {
      localStorage.setItem(LS_PIN_HASH, hash);
      localStorage.setItem(LS_PIN_ENABLED, '1');
      localStorage.setItem(LS_APP_UNLOCKED, '1');
    } catch {
      // Ignore
    }
    if (firebaseUser) {
      await updateUserAccount(firebaseUser.uid, { pinHash: hash, pinEnabled: true });
    }
    setAppLocked(false);
    showToast('Startup PIN configured.');
  };

  const handleTogglePinEnabled = async (enabled: boolean) => {
    setLocalPinEnabled(enabled);
    try {
      localStorage.setItem(LS_PIN_ENABLED, enabled ? '1' : '0');
      if (!enabled) localStorage.setItem(LS_APP_UNLOCKED, '1');
    } catch {
      // Ignore
    }
    if (firebaseUser) {
      await updateUserAccount(firebaseUser.uid, { pinEnabled: enabled });
    }
  };

  const handleToggleDarkMode = async () => {
    const next = !darkMode;
    setDarkMode(next);
    if (firebaseUser) {
      await updateUserAccount(firebaseUser.uid, { darkMode: next });
    }
  };

  // Cart actions
  const handleAddToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) return prev;
        return prev.map((c) => (c.product.id === product.id ? { ...c, qty: c.qty + 1 } : c));
      }
      if (product.stock <= 0) return prev;
      return [...prev, { product, qty: 1 }];
    });
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.product.id !== productId) return c;
          const next = c.qty + delta;
          if (next <= 0) return null;
          if (next > c.product.stock) return c;
          return { ...c, qty: next };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  };

  const handleCheckout = async (
    paymentMethod: PaymentMethod,
    amountPaid: number,
    mobileProvider?: MobileMoneyProvider
  ) => {
    if (!store || !firebaseUser || cart.length === 0) return;
    const cashierDoc = cashiers.find((c) => c.id === operator.id) || null;
    const sale = await completeSaleTransaction({
      store,
      cart,
      paymentMethod,
      mobileProvider,
      amountPaid,
      cashierId: operator.id,
      cashierName: operator.name,
      operatorUid: firebaseUser.uid,
      cashierDoc,
    });
    setCart([]);
    setReceiptSale(sale);
    showToast(`Sale ${sale.receiptNumber} completed.`);
  };

  // Password-protected inventory actions
  const requestSaveProduct = (input: {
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
  }) => {
    if (!store) return;
    const isEdit = Boolean(input.id);
    setProtectedAction({
      title: isEdit ? 'Confirm Product Edit' : 'Confirm Add Product',
      description: `Enter the Manager Password to ${isEdit ? 'update' : 'add'} "${input.name}".`,
      confirmLabel: isEdit ? 'Save Changes' : 'Add Product',
      run: async () => {
        await addOrUpdateProduct(store.id, store.ownerId, operator.name, input);
        showToast(isEdit ? 'Product updated.' : 'Product added.');
      },
    });
  };

  const requestDeleteProduct = (product: Product) => {
    if (!store) return;
    setProtectedAction({
      title: 'Confirm Product Deletion',
      description: `Enter the Manager Password to permanently delete "${product.name}" from inventory.`,
      confirmLabel: 'Delete Product',
      danger: true,
      run: async () => {
        await deleteProductDoc(store.id, store.ownerId, product.id, product.name, operator.name);
        setCart((prev) => prev.filter((c) => c.product.id !== product.id));
        showToast('Product deleted.');
      },
    });
  };

  const requestWipeData = () => {
    if (!store) return;
    setProtectedAction({
      title: 'Wipe All Account Data',
      description: `This removes all products, sales, cashiers, chat messages, and reports for "${store.name}". Enter the Manager Password to confirm.`,
      confirmLabel: 'Wipe All Data',
      danger: true,
      run: async () => {
        await wipeStoreData(store);
        setCart([]);
        try { localStorage.removeItem(LS_OFFLINE_CACHE); } catch { /* ignore */ }
        showToast('All store data wiped.');
      },
    });
  };

  const requestDeleteStore = () => {
    if (!store || !firebaseUser) return;
    setProtectedAction({
      title: 'Delete Store Permanently',
      description: `This permanently deletes "${store.name}" and its Live Sync Key. Enter the Manager Password to confirm.`,
      confirmLabel: 'Delete Store',
      danger: true,
      run: async () => {
        await deleteStoreCompletely(store, firebaseUser.uid);
        setStore(null);
        setActiveStoreId('');
        setCart([]);
        try { localStorage.removeItem(LS_OFFLINE_CACHE); } catch { /* ignore */ }
        showToast('Store deleted.');
      },
    });
  };

  const requestDeleteAccount = () => {
    if (!firebaseUser) return;
    const executeDelete = async () => {
      if (store && isStoreOwner) {
        await deleteStoreCompletely(store, firebaseUser.uid);
      }
      await deleteDoc(doc(db, 'users', firebaseUser.uid));
      try {
        await deleteUser(firebaseUser);
      } catch {
        await signOut(auth);
      }
      localStorage.removeItem(LS_PIN_HASH);
      setLocalPinHash('');
      showToast('Account deleted.');
    };

    if (store?.managerPasswordHash) {
      setProtectedAction({
        title: 'Delete Account Permanently',
        description: 'Enter the Manager Password to delete your account and sign out.',
        confirmLabel: 'Delete Account',
        danger: true,
        run: executeDelete,
      });
    } else {
      void executeDelete();
    }
  };

  // Backup export
  const handleExportBackup = () => {
    if (!store) return;
    const payload: StoreBackupPayload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      store: {
        name: store.name,
        currency: store.currency,
        taxRate: store.taxRate,
        address: store.address,
        phone: store.phone,
        receiptFooter: store.receiptFooter,
      },
      products,
      cashiers: cashiers.map((c) => ({ ...c, pinHash: '' })),
      sales,
      dailyCloses,
      messages,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${store.name.replace(/\s+/g, '_')}_backup_${getTodayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    void addNotification(store.id, store.ownerId, {
      type: 'system',
      title: 'Backup exported',
      message: `Saved JSON backup with ${products.length} products and ${sales.length} receipts.`,
      actorName: operator.name,
    });
    showToast('Store backup downloaded.');
  };

  const handleLogout = async () => {
    setLogoutOpen(false);
    await signOut(auth);
    setCart([]);
    setAuthModalMode('none');
    setActiveTab('pos');
    setOperator({ id: 'owner', name: 'Shop Owner', role: 'owner' });
    try {
      localStorage.removeItem(LS_OFFLINE_CACHE);
      localStorage.removeItem(LS_ACTIVE_OPERATOR);
      localStorage.removeItem(LS_ACTIVE_TAB);
    } catch { /* ignore */ }
    showToast('Signed out.');
  };

  // 1. Startup PIN Lock screen gate
  if (localPinEnabled && appLocked) {
    return (
      <PinLockScreen
        mode={localPinHash ? 'unlock' : 'setup'}
        pinHash={localPinHash}
        recoveryKeyHash={store?.recoveryKeyHash}
        storeName={store?.name}
        onUnlock={() => {
          try {
            localStorage.setItem(LS_APP_UNLOCKED, '1');
          } catch {
            // Ignore
          }
          setAppLocked(false);
        }}
        onSetupPin={handleSetupPin}
        onResetPinWithRecovery={handleSetupPin}
      />
    );
  }

  // 2. Loading auth gate
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 text-sm">
        Loading Master Shop Manager...
      </div>
    );
  }

  const showOnboardingModal =
    authModalMode !== 'none' || (!store && isOnline) || (!firebaseUser && isOnline);
  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'pos', label: 'Register', icon: <ShoppingCart className="w-5 h-5" /> },
    { id: 'dashboard', label: 'Dashboard', icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'inventory', label: 'Stock', icon: <Package className="w-5 h-5" /> },
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-5 h-5" /> },
    { id: 'reports', label: 'Reports', icon: <FileText className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu and settings"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-bold text-base tracking-tight truncate whitespace-nowrap">
            {store?.name || 'Master Shop Manager'}
          </span>
        </div>

        {/* Desktop Nav Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
          {([
            ['pos', 'Register'],
            ['dashboard', 'Dashboard'],
            ['inventory', 'Inventory'],
            ['cashiers', 'Cashiers'],
            ['chat', 'Live Chat'],
            ['reports', 'Reports'],
          ] as Array<[AppTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeTab === id
                  ? 'border-emerald-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          {store && (
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Scan receipt barcode"
              title="Scan receipt barcode"
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ScanBarcode className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            aria-label="Open activity notifications"
            className="relative min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Bell className="w-5 h-5" />
            {unreadNotifs > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
                {unreadNotifs > 9 ? '9+' : unreadNotifs}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 pb-24 lg:pb-10">
        {!store ? (
          <div className="py-20 text-center">
            <h1 className="text-2xl font-bold mb-2">Welcome to Master Shop Manager</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
              Sign in and set up your store or join with a Live Sync Key to start ringing up sales.
            </p>
            <button
              type="button"
              onClick={() => setAuthModalMode('auth')}
              className="h-11 px-6 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
            >
              Open Setup & Login
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'pos' && (
              <PosView
                store={store}
                products={products}
                cart={cart}
                onAddToCart={handleAddToCart}
                onUpdateQty={handleUpdateQty}
                onRemoveFromCart={handleRemoveFromCart}
                onClearCart={() => setCart([])}
                onCheckout={handleCheckout}
                onRequestAddProduct={() => setActiveTab('inventory')}
              />
            )}
            {activeTab === 'dashboard' && (
              <DashboardView
                store={store}
                products={products}
                sales={sales}
                cashiers={cashiers}
                onOpenInventory={() => setActiveTab('inventory')}
                onViewSale={(sale) => setReceiptSale(sale)}
                onResetDay={async (newFloat) => {
                  const result = await performMidnightReset({
                    store,
                    todaySales: sales,
                    cashiers,
                    closedBy: operator.name,
                    newOpeningFloat: newFloat,
                    existingDailyCloses: dailyCloses,
                  });
                  showToast(
                    result
                      ? 'Daily balances reset & archived.'
                      : 'Reconnect to the internet to complete the daily close reset.'
                  );
                }}
              />
            )}
            {activeTab === 'inventory' && (
              <InventoryView
                store={store}
                products={products}
                onSaveProductProtected={requestSaveProduct}
                onDeleteProductProtected={requestDeleteProduct}
              />
            )}
            {activeTab === 'cashiers' && (
              <CashiersView
                store={store}
                cashiers={cashiers}
                operator={operator}
                isStoreOwner={isStoreOwner}
                onRegisterCashier={async (input: { name: string; username: string; role: CashierRole; pin: string }) => {
                  await registerCashierDoc(store.id, store.ownerId, operator.name, input);
                  showToast(`Registered cashier ${input.name}.`);
                }}
                onUpdateCashierProtected={(cashierId, updates, onSuccess) => {
                  setProtectedAction({
                    title: 'Confirm Cashier Update',
                    description: `Enter the Owner account password to update "${updates.name}". The cashier's PIN is not required.`,
                    confirmLabel: 'Save Changes',
                    passwordLabel: 'Owner Account Password',
                    onVerifyPassword: verifyOwnerAccountPassword,
                    run: async () => {
                      await updateCashierDoc(store.id, store.ownerId, cashierId, operator.name, updates);
                      if (operator.id === cashierId) {
                        setOperator((prev) => ({
                          ...prev,
                          name: updates.name,
                          username: updates.username,
                          role: updates.role,
                        }));
                      }
                      onSuccess?.();
                      showToast(`Updated cashier ${updates.name}.`);
                    },
                  });
                }}
                onDeleteCashierProtected={(cashier) => {
                  setProtectedAction({
                    title: 'Remove Cashier',
                    description: `Enter the Owner account password to permanently remove "${cashier.name}" (@${cashier.username}) from this store.`,
                    confirmLabel: 'Remove Cashier',
                    passwordLabel: 'Owner Account Password',
                    onVerifyPassword: verifyOwnerAccountPassword,
                    danger: true,
                    run: async () => {
                      await deleteCashierDoc(store.id, store.ownerId, cashier, operator.name);
                      if (operator.id === cashier.id && firebaseUser) {
                        setOperator({ id: firebaseUser.uid, name: userAccount?.displayName || 'Shop Owner', role: 'owner' });
                      }
                      showToast(`Removed cashier ${cashier.name}.`);
                    },
                  });
                }}
                onSwitchOperator={(next) => {
                  setOperator(next);
                  void addNotification(store.id, store.ownerId, {
                    type: 'cashier',
                    title: 'Shift switched',
                    message: `${next.name} signed into the register.`,
                    actorName: next.name,
                  });
                  showToast(`Active cashier: ${next.name}`);
                }}
                onSignOutCashier={(cashier) => {
                  void addNotification(store.id, store.ownerId, {
                    type: 'cashier',
                    title: 'Cashier signed out',
                    message: `${cashier.name} ended their shift.`,
                    actorName: cashier.name,
                  });
                  if (firebaseUser) {
                    setOperator({
                      id: firebaseUser.uid,
                      name: userAccount?.displayName || 'Shop Owner',
                      role: 'owner',
                    });
                  }
                  showToast(`${cashier.name} signed out.`);
                }}
                onResetToOwner={() => {
                  if (!firebaseUser) return;
                  setOperator({ id: firebaseUser.uid, name: userAccount?.displayName || 'Shop Owner', role: 'owner' });
                  showToast('Switched back to Owner.');
                }}
              />
            )}
            {activeTab === 'chat' && firebaseUser && (
              <ChatView
                store={store}
                messages={messages}
                operator={operator}
                currentUid={firebaseUser.uid}
                onSendMessage={async (channel: ChatChannel, text: string, preparedFiles, onProgress) => {
                  await sendChatMessageDoc({
                    storeId: store.id,
                    ownerId: store.ownerId,
                    senderUid: firebaseUser.uid,
                    senderName: operator.name,
                    senderRole: operator.role,
                    channel,
                    text,
                    preparedFiles,
                    onProgress,
                  });
                }}
              />
            )}
            {activeTab === 'reports' && (
              <ReportsView
                store={store}
                sales={sales}
                dailyCloses={dailyCloses}
                onViewSale={(sale) => setReceiptSale(sale)}
                onOpenScanner={() => setScannerOpen(true)}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 h-16 pb-safe">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 text-white px-3.5 py-2 text-xs font-medium shadow-lg">
          <WifiOff className="w-3.5 h-3.5" />
          Offline Mode — Using cached data & sync queue
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[95] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-xs font-medium shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Overlay Settings Sidebar */}
      <SettingsSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        store={store}
        userAccount={userAccount}
        operator={operator}
        isStoreOwner={isStoreOwner}
        darkMode={darkMode}
        onToggleDarkMode={() => void handleToggleDarkMode()}
        printer={printer}
        onConnectPrinter={handleConnectPrinter}
        onDisconnectPrinter={handleDisconnectPrinter}
        onChangePaperWidth={handleChangePaperWidth}
        onLockNow={() => {
          try {
            localStorage.removeItem(LS_APP_UNLOCKED);
          } catch {
            // Ignore
          }
          setAppLocked(true);
        }}
        onTogglePinEnabled={handleTogglePinEnabled}
        onChangeStartupPin={handleSetupPin}
        onRenameAccount={async (newName) => {
          if (!firebaseUser || !newName) return;
          await updateProfile(firebaseUser, { displayName: newName });
          await updateUserAccount(firebaseUser.uid, { displayName: newName });
          setUserAccount((u) => (u ? { ...u, displayName: newName } : u));
          if (operator.role === 'owner') {
            setOperator((o) => ({ ...o, name: newName }));
          }
        }}
        onUpdateStoreDetails={async (updates) => {
          if (!store) return;
          await updateStoreSettings(store.id, updates);
        }}
        onChangeManagerPassword={async (newPass) => {
          if (!store) return;
          const managerPasswordHash = await hashSecret(newPass);
          await updateStoreSettings(store.id, { managerPasswordHash });
        }}
        onExportBackup={handleExportBackup}
        onImportBackup={async (payload) => {
          if (!store) return;
          await importStoreBackup(store, payload, operator.name);
        }}
        onOpenWipeConfirm={requestWipeData}
        onOpenDeleteStoreConfirm={requestDeleteStore}
        onOpenDeleteAccountConfirm={requestDeleteAccount}
        onOpenLogout={() => setLogoutOpen(true)}
        onOpenJoinStore={() => setAuthModalMode('joinStore')}
        onOpenAuthSetup={() => setAuthModalMode('auth')}
        onOpenOperatorLogin={() => setAuthModalMode('login')}
      />

      {/* Activity Notification Bar */}
      <NotificationBar
        open={notifOpen}
        notifications={notifications}
        onMarkRead={(id) => store && void markNotificationRead(store.id, id)}
        onMarkAllRead={() => {
          if (!store) return;
          notifications.filter((n) => !n.read).forEach((n) => void markNotificationRead(store.id, n.id));
        }}
        onClearAll={() => store && void clearStoreNotifications(store.id, notifications)}
        onClose={() => setNotifOpen(false)}
      />

      {/* Auth / Setup / Recovery Modal */}
      <AuthModal
        open={showOnboardingModal}
        initialView={
          authModalMode === 'joinStore'
            ? 'joinStore'
            : authModalMode === 'login'
              ? 'login'
              : firebaseUser
                ? 'setupStore'
                : 'login'
        }
        isAuthenticated={Boolean(firebaseUser)}
        currentStore={store}
        cashiers={cashiers}
        operator={operator}
        isStoreOwner={isStoreOwner}
        canClose={Boolean(firebaseUser && store)}
        onClose={() => setAuthModalMode('none')}
        onCashierLogin={(cashier) => {
          setOperator({
            id: cashier.id,
            name: cashier.name,
            role: cashier.role,
            username: cashier.username,
          });
          if (store) {
            void addNotification(store.id, store.ownerId, {
              type: 'cashier',
              title: 'Cashier signed in',
              message: `${cashier.name} started their shift via login modal.`,
              actorName: cashier.name,
            });
          }
          showToast(`Signed in as ${cashier.name}.`);
        }}
        onOwnerSwitch={() => {
          if (!firebaseUser) return;
          const ownerName = userAccount?.displayName || firebaseUser.displayName || 'Shop Owner';
          setOperator({ id: firebaseUser.uid, name: ownerName, role: 'owner' });
          showToast('Switched to Owner mode.');
        }}
        onStayInLogin={() => setAuthModalMode('login')}
        onSetupStore={async (params) => {
          if (!firebaseUser) throw new Error('Sign in first.');
          const res = await createStoreWorkspace({
            ownerUid: firebaseUser.uid,
            ownerName: userAccount?.displayName || firebaseUser.displayName || 'Shop Owner',
            ownerEmail: firebaseUser.email || '',
            ...params,
          });
          setActiveStoreId(res.store.id);
          setStore(res.store);
          return res.recoveryKey;
        }}
        onJoinStore={async (syncKey) => {
          if (!firebaseUser) throw new Error('Sign in first.');
          const joined = await joinStoreBySyncKey({
            uid: firebaseUser.uid,
            displayName: userAccount?.displayName || firebaseUser.displayName || 'Cashier',
            syncKeyInput: syncKey,
          });
          setActiveStoreId(joined.id);
          setStore(joined);
          showToast(`Connected to ${joined.name}.`);
        }}
        onResetManagerPassword={async (newPassword) => {
          if (!store) return;
          const managerPasswordHash = await hashSecret(newPassword);
          await updateStoreSettings(store.id, { managerPasswordHash });
          showToast('Manager password reset.');
        }}
      />

      {/* Logout Confirmation Modal */}
      <LogoutModal
        open={logoutOpen}
        operator={operator}
        cashierPinHash={cashiers.find((c) => c.id === operator.id)?.pinHash}
        store={store}
        todayRevenue={todayStats.revenue}
        todayTransactions={todayStats.count}
        onConfirmLogout={() => void handleLogout()}
        onClose={() => setLogoutOpen(false)}
      />

      {/* Password-Protected Action Gate */}
      <PasswordPromptModal
        open={Boolean(protectedAction && store)}
        title={protectedAction?.title || ''}
        description={protectedAction?.description || ''}
        confirmLabel={protectedAction?.confirmLabel}
        passwordLabel={protectedAction?.passwordLabel}
        danger={protectedAction?.danger}
        passwordHash={store?.managerPasswordHash || ''}
        onVerifyPassword={protectedAction?.onVerifyPassword}
        onConfirm={async () => {
          if (protectedAction) await protectedAction.run();
        }}
        onClose={() => setProtectedAction(null)}
      />

      {/* Thermal Receipt Preview & Print Modal */}
      <ReceiptModal
        sale={receiptSale}
        store={store}
        printer={printer}
        onConnectPrinter={handleConnectPrinter}
        onReceiptPrinted={(sale, method) => {
          if (!store) return;
          void addNotification(store.id, store.ownerId, {
            type: 'system',
            title: 'Receipt printed',
            message: `${sale.receiptNumber} printed via ${method}.`,
            actorName: operator.name,
          });
        }}
        onClose={() => setReceiptSale(null)}
      />

      {/* Receipt Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        store={store}
        sales={sales}
        onOpenReceiptModal={(sale) => setReceiptSale(sale)}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}
