import React, { useState } from 'react';
import { Bell, CheckCheck, Trash2, X } from 'lucide-react';
import { formatShortTime, getTimestampMs } from '../lib/crypto';
import type { NotificationType, ShopNotification } from '../types';

interface NotificationBarProps {
  open: boolean;
  notifications: ShopNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onClose: () => void;
}

type FilterKey = 'all' | 'sale' | 'inventory' | 'system';

const TYPE_LABELS: Record<NotificationType, string> = {
  sale: 'Sale',
  inventory: 'Inventory',
  cashier: 'Cashier',
  chat: 'Chat',
  system: 'System',
  alert: 'Alert',
};

const TYPE_COLORS: Record<NotificationType, string> = {
  sale: 'text-emerald-600 dark:text-emerald-400',
  inventory: 'text-sky-600 dark:text-sky-400',
  cashier: 'text-violet-600 dark:text-violet-400',
  chat: 'text-indigo-600 dark:text-indigo-400',
  system: 'text-slate-600 dark:text-slate-400',
  alert: 'text-amber-600 dark:text-amber-400',
};

export const NotificationBar: React.FC<NotificationBarProps> = ({
  open,
  notifications,
  onMarkRead,
  onMarkAllRead,
  onClearAll,
  onClose,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');

  if (!open) return null;

  const filtered = notifications.filter((n) => {
    if (filter === 'all') return true;
    if (filter === 'sale') return n.type === 'sale';
    if (filter === 'inventory') return n.type === 'inventory' || n.type === 'alert';
    return n.type === 'system' || n.type === 'cashier' || n.type === 'chat';
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-slate-950/30 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        className="w-full max-w-sm h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold">Shop Activity</h2>
            {unreadCount > 0 && (
              <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                title="Mark all read"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <CheckCheck className="w-4 h-4" />
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                title="Clear all"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close activity bar"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 p-2 border-b border-slate-200 dark:border-slate-800">
          {(['all', 'sale', 'inventory', 'system'] as FilterKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`flex-1 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors ${
                filter === key
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {key === 'system' ? 'Ops' : key}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {filtered.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No activity yet</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Sales, inventory edits, cashier logins, and midnight resets appear here automatically.
              </p>
            </div>
          ) : (
            filtered.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onMarkRead(n.id)}
                className={`w-full text-left px-4 py-3.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                  !n.read ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                  <span className={`font-semibold ${TYPE_COLORS[n.type]}`}>
                    {TYPE_LABELS[n.type]}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {formatShortTime(getTimestampMs(n.createdAt, n.createdAtMs))}
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {n.title}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {n.message}
                </p>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
