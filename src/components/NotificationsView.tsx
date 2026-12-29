import React, { useState } from 'react';
import { Bell, BellRing, Check, Trash2 } from 'lucide-react';
import { formatRelativeDate } from '../firebase';
import { EMPTY_USER_STATE_COPY } from '../logic/chatEngine';
import { deleteNotificationItem, markNotificationRead } from '../services/novbieData';
import type { AppTab, NotificationItem } from '../types/novbie';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  onNavigate: (tab: AppTab) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  onNavigate,
}) => {
  const [pushStatus, setPushStatus] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const handleEnableBrowserAlerts = async () => {
    if (!('Notification' in window)) return;
    try {
      const res = await Notification.requestPermission();
      setPushStatus(res);
    } catch {
      setPushStatus('denied');
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-[#F5F6FC]">Notifications</h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-[#929BAE]">
              Friend requests, group invites, incoming calls, and chat alerts.
            </p>
          </div>
          {pushStatus !== 'unsupported' && pushStatus !== 'granted' && (
            <button
              type="button"
              onClick={() => void handleEnableBrowserAlerts()}
              className="inline-flex items-center gap-2 rounded-xl border border-[#3478FF]/40 bg-[#3478FF]/10 px-4 py-2 text-xs font-semibold text-[#3478FF] min-h-[42px] self-start"
            >
              <BellRing className="w-4 h-4" />
              <span>Enable Browser Notifications</span>
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="rounded-3xl novbie-glass p-10 text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC]">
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
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 flex items-start justify-between gap-3 ${
                  n.read ? 'opacity-75' : 'bg-[#3478FF]/5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    void markNotificationRead(n);
                    if (n.type === 'friend_request' || n.type === 'friend_accepted') {
                      onNavigate('friends');
                    } else if (n.type === 'call') {
                      onNavigate('calls');
                    } else {
                      onNavigate('chats');
                    }
                  }}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC]">
                      {n.title}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-[#929BAE]">
                      · {formatRelativeDate(n.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#929BAE]">{n.body}</p>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!n.read && (
                    <button
                      type="button"
                      aria-label="Mark notification read"
                      onClick={() => void markNotificationRead(n)}
                      className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center text-[#3478FF]"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Delete notification"
                    onClick={() => void deleteNotificationItem(n.id)}
                    className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 hover:text-[#E83F59]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
