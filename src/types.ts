export type AppTab = 'pos' | 'dashboard' | 'inventory' | 'cashiers' | 'chat' | 'reports';

export type PaymentMethod = 'cash' | 'card' | 'mobile';
export type MobileMoneyProvider =
  | 'MTN Mobile Money'
  | 'Telecel Cash'
  | 'AirtelTigo Cash (AT Cash)';
export type CashierRole = 'manager' | 'cashier';
export type ChatChannel = 'general' | 'stock' | 'shift';
export type NotificationType = 'sale' | 'inventory' | 'cashier' | 'chat' | 'system' | 'alert';

export interface UserAccount {
  uid: string;
  displayName: string;
  email: string;
  storeId: string;
  pinHash: string;
  pinEnabled: boolean;
  darkMode: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Store {
  id: string;
  name: string;
  ownerId: string;
  syncKey: string;
  currency: string;
  taxRate: number;
  address: string;
  phone: string;
  receiptFooter: string;
  managerPasswordHash: string;
  recoveryKeyHash: string;
  lastActiveDate: string;
  openingFloat: number;
  todaySalesTotal: number;
  todayTransactionsCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Cashier {
  id: string;
  ownerId: string;
  name: string;
  username: string;
  role: CashierRole;
  pinHash: string;
  active: boolean;
  dailySales: number;
  dailyTransactions: number;
  lastActiveDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  cost: number;
  stock: number;
  lowStockThreshold: number;
  barcode: string;
  unit: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SaleItem {
  productId: string;
  name: string;
  qty: number;
  price: number;
  lineTotal: number;
}

export interface Sale {
  id: string;
  ownerId: string;
  receiptNumber: string;
  dateKey: string;
  items: SaleItem[];
  subtotal: number;
  tax: number;
  total: number;
  amountPaid: number;
  changeDue: number;
  paymentMethod: PaymentMethod;
  mobileProvider?: MobileMoneyProvider;
  cashierId: string;
  cashierName: string;
  createdByUid: string;
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface DailyClose {
  dateKey: string;
  ownerId: string;
  totalSales: number;
  transactionsCount: number;
  itemsSold: number;
  cashTotal: number;
  cardTotal: number;
  mobileTotal: number;
  openingFloat: number;
  closingBalance: number;
  closedBy: string;
  createdAt?: unknown;
}

export type ChatAttachmentKind = 'image' | 'pdf' | 'video';

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: ChatAttachmentKind;
  size: number;
  chunkCount: number;
  thumbDataUrl?: string;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  text: string;
  senderUid: string;
  senderName: string;
  senderRole: 'owner' | 'manager' | 'cashier';
  channel: ChatChannel;
  attachments?: ChatAttachment[];
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface ShopNotification {
  id: string;
  ownerId: string;
  type: NotificationType;
  title: string;
  message: string;
  actorName: string;
  read: boolean;
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface CartItem {
  product: Product;
  qty: number;
}

export interface ActiveOperator {
  id: string;
  name: string;
  role: 'owner' | 'manager' | 'cashier';
  username?: string;
}

export interface PrinterState {
  connected: boolean;
  deviceName: string;
  paperWidth: 58 | 80;
  statusMessage: string;
}

export interface StoreBackupPayload {
  version: number;
  exportedAt: string;
  store: Partial<Store>;
  products: Product[];
  cashiers: Cashier[];
  sales: Sale[];
  dailyCloses: DailyClose[];
  messages: ChatMessage[];
}
