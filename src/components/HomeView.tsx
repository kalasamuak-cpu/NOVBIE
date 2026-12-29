import React from 'react';
import { Bell, Download, MessageSquare, Phone, UserPlus, Users } from 'lucide-react';
import { EMPTY_USER_STATE_COPY } from '../logic/chatEngine';
import { formatShortTime, isPresenceOnline } from '../logic/timestamp';
import type { AppTab, Conversation, FriendLink, NotificationItem, UserProfile } from '../types/novbie';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeViewProps {
  currentUser: UserProfile;
  friends: FriendLink[];
  conversations: Conversation[];
  notifications: NotificationItem[];
  profiles?: Record<string, UserProfile>;
  onNavigate: (tab: AppTab) => void;
  onOpenChat: (convId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  currentUser,
  friends,
  conversations,
  notifications,
  profiles = {},
  onNavigate,
  onOpenChat,
}) => {
  const isNewEmpty = friends.length === 0 && conversations.length === 0;
  const unreadNotifications = notifications.filter((n) => !n.read).length;
  const unreadMessages = conversations.reduce(
    (sum, c) => sum + (c.unreadCounts?.[currentUser.uid] || 0),
    0
  );

  const resolveConvPreview = (c: Conversation) => {
    if (c.type === 'group') {
      return {
        title: c.name || 'Group Chat',
        photo: c.photoURL || 'preset:deep-ocean',
        online: false,
      };
    }
    const peerUid = c.participantIds.find((id) => id !== currentUser.uid) || '';
    const live = profiles[peerUid];
    const friend = friends.find((f) => f.friendUid === peerUid);
    return {
      title: live?.displayName || friend?.displayName || 'NOVBIE User',
      photo: live?.photoURL || friend?.photoURL || '',
      online: isPresenceOnline(live),
    };
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-10">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Greeting Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-3xl novbie-glass p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar
              name={currentUser.displayName}
              photoURL={currentUser.photoURL}
              size="lg"
              online={currentUser.showOnline !== false}
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#3478FF] truncate">@{currentUser.username}</div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-[#F5F6FC] truncate">
                {currentUser.displayName}
              </h1>
              <p className="text-xs text-slate-500 dark:text-[#929BAE] font-mono truncate">
                {currentUser.novbieId}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => onNavigate('download')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white/70 dark:bg-[#080D19]/60 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] hover:border-[#3478FF]/40 transition-colors min-h-[44px]"
            >
              <Download className="w-4 h-4 text-[#E83F59]" />
              <span>Download App</span>
            </button>
          </div>
        </div>

        {isNewEmpty ? (
          <section className="rounded-3xl novbie-glass p-8 sm:p-12 text-center space-y-5">
            <div className="mx-auto w-16 h-16 rounded-2xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC] shadow-lg">
              <UserPlus className="w-7 h-7" />
            </div>
            <div className="space-y-2 max-w-md mx-auto">
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-[#F5F6FC]">
                {EMPTY_USER_STATE_COPY.homeTitle}
              </h2>
              <p className="text-base font-semibold novbie-gradient-text">
                {EMPTY_USER_STATE_COPY.homeSubtitle}
              </p>
              <p className="text-sm text-slate-600 dark:text-[#929BAE] leading-relaxed">
                {EMPTY_USER_STATE_COPY.homeDescription}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('friends')}
                className="inline-flex items-center justify-center gap-2 rounded-xl novbie-gradient-bg px-6 py-3 text-sm font-semibold text-[#F5F6FC] shadow-lg transition-transform active:scale-[0.98] min-h-[46px]"
              >
                <Users className="w-4 h-4" />
                <span>Find Friends</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('chats')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#3478FF]/40 bg-[#3478FF]/10 px-6 py-3 text-sm font-semibold text-[#173B83] dark:text-[#F5F6FC] hover:bg-[#3478FF]/20 transition-colors min-h-[46px]"
              >
                <MessageSquare className="w-4 h-4 text-[#3478FF]" />
                <span>Open Chats</span>
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => onNavigate('chats')}
                className="rounded-2xl novbie-glass p-5 text-left hover:border-[#3478FF]/40 transition-colors"
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-[#929BAE] text-xs font-semibold">
                  <span>Unread Messages</span>
                  <MessageSquare className="w-4 h-4 text-[#3478FF]" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-[#F5F6FC] tabular-nums">
                  {unreadMessages}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('friends')}
                className="rounded-2xl novbie-glass p-5 text-left hover:border-[#E83F59]/40 transition-colors"
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-[#929BAE] text-xs font-semibold">
                  <span>Friends</span>
                  <Users className="w-4 h-4 text-[#E83F59]" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-[#F5F6FC] tabular-nums">
                  {friends.length}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="rounded-2xl novbie-glass p-5 text-left hover:border-[#3478FF]/40 transition-colors"
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-[#929BAE] text-xs font-semibold">
                  <span>Notifications</span>
                  <Bell className="w-4 h-4 text-[#3478FF]" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-[#F5F6FC] tabular-nums">
                  {unreadNotifications}
                </div>
              </button>
            </div>

            {conversations.length > 0 && (
              <div className="rounded-2xl novbie-glass p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC]">
                    Recent Conversations
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('chats')}
                    className="text-xs font-semibold text-[#3478FF] hover:underline"
                  >
                    Open All Chats
                  </button>
                </div>
                <div className="space-y-2">
                  {conversations.slice(0, 5).map((c) => {
                    const meta = resolveConvPreview(c);
                    const unread = c.unreadCounts?.[currentUser.uid] || 0;
                    const timeText = formatShortTime(c.lastMessageAt || c.updatedAt || c.createdAt);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onOpenChat(c.id)}
                        className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 px-3.5 py-3 text-left hover:bg-slate-100/70 dark:hover:bg-white/5 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <Avatar name={meta.title} photoURL={meta.photo} size="sm" online={meta.online} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                                {meta.title}
                              </span>
                              {timeText && (
                                <span className="text-[11px] text-slate-500 dark:text-[#929BAE] tabular-nums shrink-0">
                                  {timeText}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#929BAE] truncate">
                              {c.lastMessageText || 'No messages yet'}
                            </div>
                          </div>
                        </div>
                        {unread > 0 ? (
                          <span className="min-w-[22px] h-[22px] px-1.5 rounded-full novbie-gradient-bg text-[11px] font-bold text-[#F5F6FC] flex items-center justify-center tabular-nums shrink-0">
                            {unread > 99 ? '99+' : unread}
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-[#3478FF] shrink-0">Open</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('calls')}
            className="rounded-2xl novbie-glass p-5 flex items-center gap-4 text-left hover:border-[#3478FF]/40 transition-colors"
          >
            <div className="w-11 h-11 rounded-xl bg-[#3478FF]/15 text-[#3478FF] flex items-center justify-center shrink-0">
              <Phone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC]">Voice &amp; Video Calls</div>
              <div className="text-xs text-slate-600 dark:text-[#929BAE]">Start WebRTC calls with friends</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('download')}
            className="rounded-2xl novbie-glass p-5 flex items-center gap-4 text-left hover:border-[#E83F59]/40 transition-colors"
          >
            <div className="w-11 h-11 rounded-xl bg-[#E83F59]/15 text-[#E83F59] flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC]">Install &amp; Android Info</div>
              <div className="text-xs text-slate-600 dark:text-[#929BAE]">PWA install, iPhone &amp; TWA details</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
