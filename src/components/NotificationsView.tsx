import React, { useState } from 'react';
import { Bell, BellRing, Check, CheckCheck, MessageSquare, Phone, Trash2, UserPlus, Users } from 'lucide-react';
import { formatRelativeDate } from '../logic/timestamp';
import { EMPTY_USER_STATE_COPY } from '../logic/chatEngine';
import {
  deleteNotificationItem,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/novbieData';
import type { NotificationItem } from '../types/novbie';
import { ErrorBoundary } from './ErrorBoundary';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  loading?: boolean;
  error?: string;
  onOpenNotification: (notif: NotificationItem) => void;
}

function getNotifIcon(type: NotificationItem['type']) {
  if (type === 'friend_request' || type === 'friend_accepted') {
    return <UserPlus className="w-4 h-4 text-[#E83F59]" />;
  }
  if (type === 'group_invite') {
    return <Users className="w-4 h-4 text-[#3478FF]" />;
  }
  if (type === 'call') {
    return <Phone className="w-4 h-4 text-[#E83F59]" />;
  }
  return <MessageSquare className="w-4 h-4 text-[#3478FF]" />;
}

function formatErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string; operationType?: string; path?: string };
    if (parsed?.error) {
      return `${parsed.error}${parsed.path ? ` (${parsed.operationType} ${parsed.path})` : ''}`;
    }
  } catch {
    // plain message
  }
  return err.message || fallback;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  loading = false,
  error = '',
  onOpenNotification,
}) => {
  const [pushStatus, setPushStatus] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState('');

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await Notification.requestPermission();
      setPushStatus(res);
    } catch {
      setPushStatus('denied');
    }
  };

  const handleMarkRead = async (n: NotificationItem) => {
    if (n.read) return;
    setActionError('');
    setBusyId(n.id);
    try {
      await markNotificationRead(n);
    } catch (err) {
      setActionError(formatErrorMessage(err, 'Failed to mark notification as read.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setActionError('');
    setMarkingAll(true);
    try {
      await markAllNotificationsRead(notifications);
    } catch (err) {
      setActionError(formatErrorMessage(err, 'Failed to mark all notifications as read.'));
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (notifId: string) => {
    setActionError('');
    setBusyId(notifId);
    try {
      await deleteNotificationItem(notifId);
    } catch (err) {
      setActionError(formatErrorMessage(err, 'Failed to delete notification.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleOpen = (n: NotificationItem) => {
    void handleMarkRead(n);
    onOpenNotification(n);
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-[#F5F6FC]">Notifications</h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-[#929BAE]">
              Messages, friend requests, group invites, and call alerts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-[#101A2D] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] disabled:opacity-60 min-h-[42px]"
              >
                <CheckCheck className="w-4 h-4 text-[#3478FF]" />
                <span>{markingAll ? 'Updating...' : 'Mark all read'}</span>
              </button>
            )}
            {pushStatus !== 'unsupported' && pushStatus !== 'granted' && (
              <button
                type="button"
                onClick={() => void handleEnableBrowserAlerts()}
                className="inline-flex items-center gap-2 rounded-xl border border-[#3478FF]/40 bg-[#3478FF]/10 px-4 py-2 text-xs font-semibold text-[#3478FF] min-h-[42px]"
              >
                <BellRing className="w-4 h-4" />
                <span>
                  {pushStatus === 'denied' ? 'Alerts Blocked in Browser' : 'Enable Browser Alerts'}
                </span>
              </button>
            )}
          </div>
        </div>

        {(error || actionError) && (
          <div
            role="alert"
            className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-4 py-3 text-xs sm:text-sm text-[#E83F59] dark:text-[#FF7185]"
          >
            {actionError || error}
          </div>
        )}

        {loading && notifications.length === 0 ? (
          <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl novbie-glass overflow-hidden" aria-label="Loading notifications">
            {[0, 1, 2].map((i) => (
              <div key={i} className="p-4 flex items-start gap-3 animate-pulse">
                <div className="w-9 h-9 rounded-xl bg-slate-200 dark:bg-white/10 shrink-0" />
                <div className="flex-1 space-y-2 pt-1">
                  <div className="h-3.5 w-2/5 rounded bg-slate-200 dark:bg-white/10" />
                  <div className="h-3 w-4/5 rounded bg-slate-200/70 dark:bg-white/5" />
                </div>
              </div>
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="rounded-3xl novbie-glass p-10 text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC] shadow-lg">
              <Bell className="w-6 h-6" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5F6FC]">
              {EMPTY_USER_STATE_COPY.notificationsTitle}
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-[#929BAE]">
              {EMPTY_USER_STATE_COPY.notificationsDescription}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl novbie-glass overflow-hidden">
            {notifications.map((n, idx) => {
              const relTime = formatRelativeDate(n?.createdAt);
              return (
                <ErrorBoundary key={n?.id || `notif_${idx}`} compact label="notification item">
                  <div
                    className={`p-4 flex items-start justify-between gap-3 transition-colors hover:bg-slate-100/60 dark:hover:bg-white/[0.03] ${
                      n.read ? 'opacity-80' : 'bg-[#3478FF]/[0.07] border-l-2 border-l-[#3478FF]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpen(n)}
                      className="flex items-start gap-3 flex-1 text-left min-w-0"
                    >
                      <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                        {getNotifIcon(n.type)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                            {n.title || 'NOVBIE Alert'}
                          </span>
                          {relTime && (
                            <span className="text-[11px] text-slate-500 dark:text-[#929BAE] shrink-0">
                              · {relTime}
                            </span>
                          )}
                          {!n.read && (
                            <span className="w-2 h-2 rounded-full bg-[#3478FF] shrink-0" aria-label="Unread" />
                          )}
                        </div>
                        {n.body && (
                          <p className="mt-1 text-xs text-slate-600 dark:text-[#929BAE] break-words">
                            {n.body}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!n.read && (
                        <button
                          type="button"
                          disabled={busyId === n.id}
                          aria-label="Mark notification read"
                          onClick={() => void handleMarkRead(n)}
                          className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center text-[#3478FF] disabled:opacity-50"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === n.id}
                        aria-label="Delete notification"
                        onClick={() => void handleDelete(n.id)}
                        className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 hover:text-[#E83F59] disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </ErrorBoundary>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
