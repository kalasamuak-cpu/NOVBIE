import React from 'react';
import { Bell, Download, MessageSquare, Phone, UserPlus, Users } from 'lucide-react';
import { EMPTY_USER_STATE_COPY } from '../logic/chatEngine';
import type { AppTab, Conversation, FriendLink, NotificationItem, UserProfile } from '../types/novbie';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeViewProps {
  currentUser: UserProfile;
  friends: FriendLink[];
  conversations: Conversation[];
  notifications: NotificationItem[];
  onNavigate: (tab: AppTab) => void;
  onOpenChat: (convId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  currentUser,
  friends,
  conversations,
  notifications,
  onNavigate,
  onOpenChat,
}) => {
  const isNewEmpty = friends.length === 0 && conversations.length === 0;
  const unreadNotifications = notifications.filter((n) => !n.read).length;
  const unreadMessages = conversations.reduce(
    (sum, c) => sum + (c.unreadCounts?.[currentUser.uid] || 0),
    0
  );

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-10">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Greeting Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-3xl novbie-glass p-6">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar name={currentUser.displayName} photoURL={currentUser.photoURL} size="lg" online />
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#3478FF]">@{currentUser.username}</div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-[#F5F6FC] truncate">
                {currentUser.displayName}
              </h1>
              <p className="text-xs text-slate-500 dark:text-[#929BAE] font-mono">
                {currentUser.novbieId}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => onNavigate('download')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] hover:border-[#3478FF]/40 min-h-[44px]"
            >
              <Download className="w-4 h-4 text-[#E83F59]" />
              <span>Download App</span>
            </button>
          </div>
        </div>

        {isNewEmpty ? (
          /* Mandatory Clean Empty State for Brand-New Accounts */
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
                onClick={() => onNavigate('friends')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#3478FF]/40 bg-[#3478FF]/10 px-6 py-3 text-sm font-semibold text-[#173B83] dark:text-[#F5F6FC] hover:bg-[#3478FF]/20 transition-colors min-h-[46px]"
              >
                <UserPlus className="w-4 h-4 text-[#3478FF]" />
                <span>Add Friend</span>
              </button>
            </div>
          </section>
        ) : (
          /* Connected Overview */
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
                className="rounded-2xl novbie-glass p-5 text-left hover:border-[#3478FF]/40 transition-colors"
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
                  {conversations.slice(0, 4).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onOpenChat(c.id)}
                      className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 px-4 py-3 text-left hover:bg-slate-100/70 dark:hover:bg-white/5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                          {c.type === 'group' ? c.name || 'Group' : 'Direct Conversation'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#929BAE] truncate">
                          {c.lastMessageText || 'No messages yet'}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-[#3478FF] shrink-0">Open</span>
                    </button>
                  ))}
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
            <div>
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
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC]">Download NOVBIE</div>
              <div className="text-xs text-slate-600 dark:text-[#929BAE]">Android, iPhone PWA &amp; Offline Demo</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
