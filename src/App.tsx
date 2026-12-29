import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  Bell,
  Download,
  Home,
  MessageSquare,
  Moon,
  Phone,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  safeStorageGet,
  safeStorageSet,
} from './firebase';
import {
  CALL_RING_STALE_MS,
  normalizeCallSession,
  normalizeConversation,
  normalizeNotificationItem,
  normalizeUserProfile,
  safeTimestampToMillis,
} from './logic/timestamp';
import { useAppVersionUpdate } from './hooks/useAppVersionUpdate';
import { AuthOnboarding } from './components/AuthOnboarding';
import { Avatar } from './components/Avatar';
import { CallsView } from './components/CallsView';
import { ChatWorkspace } from './components/ChatWorkspace';
import { DownloadCenter } from './components/DownloadCenter';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FriendsView } from './components/FriendsView';
import { HomeView } from './components/HomeView';
import { NotificationsView } from './components/NotificationsView';
import { NovbieLogo } from './components/NovbieLogo';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { WebRTCCallModal } from './components/WebRTCCallModal';
import {
  ensureDirectConversation,
  getUserProfileById,
  markConversationNotificationsRead,
  markNotificationRead,
  updateUserProfileFields,
} from './services/novbieData';
import type {
  AppTab,
  BlockedUser,
  CallSession,
  Conversation,
  FriendLink,
  FriendRequest,
  NotificationItem,
  ThemeMode,
  UserProfile,
} from './types/novbie';

interface ToastAlert {
  id: string;
  title: string;
  body: string;
  tone: 'info' | 'error';
  notif?: NotificationItem;
}

const PRESENCE_HEARTBEAT_MS = 60_000;

function extractReadableError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as {
      error?: string;
      operationType?: string;
      path?: string;
    };
    if (parsed?.error) {
      return `${parsed.error}${parsed.path ? ` (${parsed.operationType} ${parsed.path})` : ''}`;
    }
  } catch {
    // plain message
  }
  return err.message || fallback;
}

function NovbieShell() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = safeStorageGet('novbie_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [needsUsernameOnboarding, setNeedsUsernameOnboarding] = useState(false);
  const [guestDownloadOpen, setGuestDownloadOpen] = useState(false);

  const [tab, setTab] = useState<AppTab>('home');
  const [activeConvId, setActiveConvId] = useState<string | null>(null);

  const [friends, setFriends] = useState<FriendLink[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [sentRequests, setSentRequests] = useState<FriendRequest[]>([]);
  const [receivedRequests, setReceivedRequests] = useState<FriendRequest[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifsLoading, setNotifsLoading] = useState(true);
  const [notifsError, setNotifsError] = useState('');
  const [calls, setCalls] = useState<CallSession[]>([]);
  const [profilesCache, setProfilesCache] = useState<Record<string, UserProfile>>({});
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const [toast, setToast] = useState<ToastAlert | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  const { updateAvailable, refreshAppCache } = useAppVersionUpdate();

  const tabRef = useRef<AppTab>(tab);
  const activeConvIdRef = useRef<string | null>(activeConvId);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifsInitializedRef = useRef(false);
  const dismissedCallIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  useEffect(() => {
    activeConvIdRef.current = activeConvId;
  }, [activeConvId]);

  const showToast = useCallback((alert: ToastAlert) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(alert);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === alert.id ? null : prev));
    }, 5000);
  }, []);

  // Sync theme to <html> class and theme-color meta
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    safeStorageSet('novbie_theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#080D19' : '#F4F6FB');
    }
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  const handleOpenNotification = useCallback((notif: NotificationItem) => {
    if (!notif.read) {
      void markNotificationRead(notif).catch(() => {});
    }
    if (notif.type === 'friend_request' || notif.type === 'friend_accepted') {
      setTab('friends');
    } else if (notif.type === 'call') {
      setTab('calls');
    } else if ((notif.type === 'message' || notif.type === 'group_invite') && notif.refId) {
      setActiveConvId(notif.refId);
      setTab('chats');
    } else {
      setTab('chats');
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setCurrentUser(null);
        setNeedsUsernameOnboarding(false);
        setFriends([]);
        setBlockedUsers([]);
        setSentRequests([]);
        setReceivedRequests([]);
        setConversations([]);
        setNotifications([]);
        setNotifsLoading(true);
        setNotifsError('');
        setCalls([]);
        setProfilesCache({});
        setActiveConvId(null);
        setActiveCall(null);
        setToast(null);
        seenNotifIdsRef.current.clear();
        notifsInitializedRef.current = false;
        dismissedCallIdsRef.current.clear();
      }
    });
    return unsub;
  }, []);

  // Live current user profile subscription
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    setProfileLoading(true);
    const path = `users/${firebaseUser.uid}`;
    const unsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        setProfileLoading(false);
        if (snap.exists()) {
          const normalized = normalizeUserProfile(snap.id, snap.data());
          if (normalized) {
            setCurrentUser(normalized);
            setNeedsUsernameOnboarding(false);
          } else {
            setCurrentUser(null);
            setNeedsUsernameOnboarding(true);
          }
        } else {
          setCurrentUser(null);
          setNeedsUsernameOnboarding(true);
        }
      },
      (err) => {
        setProfileLoading(false);
        handleFirestoreError(err, OperationType.GET, path);
      }
    );
    return unsub;
  }, [authReady, firebaseUser?.uid]);

  // Best-effort Firestore online presence heartbeat (low write volume: 60s interval + visibility/pagehide)
  const currentUid = currentUser?.uid;
  useEffect(() => {
    if (!currentUid) return;

    const setOnline = (online: boolean) => {
      void updateUserProfileFields(currentUid, { online }).catch(() => {});
    };

    setOnline(true);

    const onVisibility = () => {
      setOnline(document.visibilityState === 'visible');
    };
    const onFocus = () => setOnline(true);
    const onPageHide = () => setOnline(false);

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setOnline(true);
      }
    }, PRESENCE_HEARTBEAT_MS);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', onPageHide);
      setOnline(false);
    };
  }, [currentUid]);

  // Real-time Firestore collections gated on active profile
  useEffect(() => {
    if (!currentUid) return;
    setNotifsLoading(true);
    setNotifsError('');

    const unsubFriends = onSnapshot(
      query(collection(db, 'users', currentUid, 'friends'), limit(100)),
      (snap) => setFriends(snap.docs.map((d) => d.data() as FriendLink)),
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${currentUid}/friends`)
    );

    const unsubBlocked = onSnapshot(
      query(collection(db, 'users', currentUid, 'blocked'), limit(100)),
      (snap) => setBlockedUsers(snap.docs.map((d) => d.data() as BlockedUser)),
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${currentUid}/blocked`)
    );

    const unsubSentReq = onSnapshot(
      query(collection(db, 'friendRequests'), where('fromUid', '==', currentUid), limit(50)),
      (snap) => setSentRequests(snap.docs.map((d) => d.data() as FriendRequest)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    const unsubRecvReq = onSnapshot(
      query(collection(db, 'friendRequests'), where('toUid', '==', currentUid), limit(50)),
      (snap) => setReceivedRequests(snap.docs.map((d) => d.data() as FriendRequest)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    const unsubConvs = onSnapshot(
      query(
        collection(db, 'conversations'),
        where('participantIds', 'array-contains', currentUid),
        limit(50)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeConversation(d.id, d.data()))
          .filter((c): c is Conversation => c !== null)
          .sort(
            (a, b) =>
              safeTimestampToMillis(b.lastMessageAt || b.updatedAt || b.createdAt) -
              safeTimestampToMillis(a.lastMessageAt || a.updatedAt || a.createdAt)
          );
        setConversations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', currentUid), limit(50)),
      (snap) => {
        setNotifsLoading(false);
        setNotifsError('');
        const list = snap.docs
          .map((d) => normalizeNotificationItem(d.id, d.data()))
          .filter((n): n is NotificationItem => n !== null)
          .sort((a, b) => safeTimestampToMillis(b.createdAt) - safeTimestampToMillis(a.createdAt));

        if (!notifsInitializedRef.current) {
          list.forEach((n) => seenNotifIdsRef.current.add(n.id));
          notifsInitializedRef.current = true;
        } else {
          for (const n of list) {
            if (seenNotifIdsRef.current.has(n.id)) continue;
            seenNotifIdsRef.current.add(n.id);
            if (n.read || n.fromUid === currentUid) continue;

            const viewingSameChat =
              tabRef.current === 'chats' &&
              activeConvIdRef.current &&
              n.type === 'message' &&
              n.refId === activeConvIdRef.current;
            if (viewingSameChat) {
              void markNotificationRead(n).catch(() => {});
              continue;
            }

            showToast({
              id: n.id,
              title: n.title,
              body: n.body,
              tone: 'info',
              notif: n,
            });

            // Foreground/background-tab browser Notification (only if user previously granted permission)
            if (
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted' &&
              document.hidden
            ) {
              try {
                const browserNotif = new Notification(n.title, {
                  body: n.body,
                  tag: n.id,
                });
                browserNotif.onclick = () => {
                  window.focus();
                  handleOpenNotification(n);
                  browserNotif.close();
                };
              } catch {
                // ignore browser notification errors on restricted environments
              }
            }
          }
        }

        setNotifications(list);
      },
      (err) => {
        setNotifsLoading(false);
        setNotifsError(extractReadableError(err, 'Failed to load notifications.'));
      }
    );

    const unsubCalls = onSnapshot(
      query(
        collection(db, 'calls'),
        where('participantIds', 'array-contains', currentUid),
        limit(30)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeCallSession(d.id, d.data()))
          .filter((c): c is CallSession => c !== null)
          .sort((a, b) => safeTimestampToMillis(b.createdAt) - safeTimestampToMillis(a.createdAt));
        setCalls(list);

        const now = Date.now();
        const incomingRing = list.find((c) => {
          if (c.calleeId !== currentUid || c.status !== 'ringing') return false;
          if (dismissedCallIdsRef.current.has(c.id)) return false;
          const createdMs = safeTimestampToMillis(c.createdAt);
          if (createdMs > 0 && now - createdMs > CALL_RING_STALE_MS) return false;
          return true;
        });
        if (incomingRing) {
          setActiveCall((prev) => (prev ? prev : incomingRing));
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calls')
    );

    return () => {
      unsubFriends();
      unsubBlocked();
      unsubSentReq();
      unsubRecvReq();
      unsubConvs();
      unsubNotifs();
      unsubCalls();
    };
  }, [currentUid, handleOpenNotification, showToast]);

  // Fetch peer profiles for friends & conversation participants (live listeners for direct peers stay lightweight via cache)
  useEffect(() => {
    if (!currentUid) return;
    const needed = new Set<string>();
    friends.forEach((f) => needed.add(f.friendUid));
    conversations.forEach((c) => c.participantIds.forEach((id) => needed.add(id)));
    needed.delete(currentUid);

    const missing = Array.from(needed).filter((uid) => !profilesCache[uid]);
    if (missing.length === 0) return;

    let cancelled = false;
    void Promise.all(
      missing.map((uid) => getUserProfileById(uid).catch(() => null))
    ).then((results) => {
      if (cancelled) return;
      setProfilesCache((prev) => {
        const next = { ...prev };
        results.forEach((p) => {
          if (p) next[p.uid] = p;
        });
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [currentUid, friends, conversations, profilesCache]);

  const friendRequests = useMemo(() => {
    const map = new Map<string, FriendRequest>();
    [...sentRequests, ...receivedRequests].forEach((r) => map.set(r.id, r));
    return Array.from(map.values());
  }, [sentRequests, receivedRequests]);

  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const incomingReqCount = receivedRequests.filter((r) => r.status === 'pending').length;
  const unreadChatsCount = currentUser
    ? conversations.reduce((s, c) => s + (c.unreadCounts?.[currentUser.uid] || 0), 0)
    : 0;

  const handleConversationViewed = useCallback(
    (convId: string) => {
      void markConversationNotificationsRead(notifications, convId).catch(() => {});
    },
    [notifications]
  );

  const handleStartChatWithFriend = async (friendUid: string) => {
    if (!currentUser) return;
    try {
      const convId = await ensureDirectConversation(currentUser.uid, friendUid);
      setActiveConvId(convId);
      setTab('chats');
    } catch (err) {
      showToast({
        id: `err_chat_${Date.now()}`,
        title: 'Unable to open chat',
        body: extractReadableError(err, 'Could not start conversation.'),
        tone: 'error',
      });
    }
  };

  const handleStartCallWithFriend = async (friendUid: string, kind: 'voice' | 'video') => {
    if (!currentUser) return;
    const friendMeta =
      profilesCache[friendUid] || friends.find((f) => f.friendUid === friendUid);
    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const session: CallSession = {
      id: callId,
      callerId: currentUser.uid,
      callerName: (currentUser.displayName.trim() || currentUser.username).slice(0, 60),
      callerPhoto: (currentUser.photoURL || '').slice(0, 1000),
      calleeId: friendUid,
      calleeName: (friendMeta?.displayName || 'NOVBIE User').slice(0, 60),
      calleePhoto: (friendMeta?.photoURL || '').slice(0, 1000),
      participantIds: [currentUser.uid, friendUid].sort(),
      kind,
      status: 'ringing',
      durationSec: 0,
    };
    try {
      await setDoc(doc(db, 'calls', callId), {
        ...session,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveCall(session);
    } catch (err) {
      showToast({
        id: `err_call_${Date.now()}`,
        title: 'Unable to start call',
        body: extractReadableError(err, 'Could not initialize call session.'),
        tone: 'error',
      });
    }
  };

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-[100dvh] novbie-surface-backdrop flex flex-col items-center justify-center p-6">
        <NovbieLogo size={56} />
        <p className="mt-4 text-sm font-semibold text-slate-600 dark:text-[#929BAE]">
          Loading NOVBIE...
        </p>
      </div>
    );
  }

  if (!firebaseUser || !currentUser || needsUsernameOnboarding) {
    if (guestDownloadOpen) {
      return (
        <div className="min-h-[100dvh] novbie-surface-backdrop">
          <DownloadCenter onBack={() => setGuestDownloadOpen(false)} />
          <OfflineIndicator />
        </div>
      );
    }
    return (
      <>
        <AuthOnboarding
          theme={theme}
          onToggleTheme={toggleTheme}
          firebaseUser={firebaseUser}
          needsUsernameOnboarding={needsUsernameOnboarding}
          onProfileReady={(profile) => {
            setCurrentUser(profile);
            setNeedsUsernameOnboarding(false);
            setTab('home');
          }}
          onOpenDownloadCenter={() => setGuestDownloadOpen(true)}
        />
        <OfflineIndicator />
      </>
    );
  }

  const desktopNavItems: { id: AppTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    { id: 'chats', label: 'Chats', icon: <MessageSquare className="w-5 h-5" />, badge: unreadChatsCount },
    { id: 'friends', label: 'Friends', icon: <Users className="w-5 h-5" />, badge: incomingReqCount },
    { id: 'calls', label: 'Calls', icon: <Phone className="w-5 h-5" /> },
    { id: 'notifications', label: 'Alerts', icon: <Bell className="w-5 h-5" />, badge: unreadNotifCount },
    { id: 'download', label: 'Download', icon: <Download className="w-5 h-5" /> },
    { id: 'profile', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
  ];

  const mobileNavItems: { id: AppTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    { id: 'chats', label: 'Chats', icon: <MessageSquare className="w-5 h-5" />, badge: unreadChatsCount },
    { id: 'friends', label: 'Friends', icon: <Users className="w-5 h-5" />, badge: incomingReqCount },
    { id: 'calls', label: 'Calls', icon: <Phone className="w-5 h-5" /> },
    { id: 'profile', label: 'Profile', icon: <Settings className="w-5 h-5" />, badge: unreadNotifCount },
  ];

  const hideMobileBottomNav = tab === 'chats' && Boolean(activeConvId);

  return (
    <div className="h-[100dvh] w-full flex flex-col md:flex-row overflow-hidden novbie-surface-backdrop">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex w-20 flex-col items-center justify-between py-5 border-r border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#0B1221]/90 backdrop-blur-md shrink-0">
        <div className="flex flex-col items-center gap-6">
          <button
            type="button"
            aria-label="NOVBIE Home"
            onClick={() => setTab('home')}
            className="rounded-2xl transition-transform hover:scale-105"
          >
            <NovbieLogo size={40} />
          </button>

          <nav className="flex flex-col items-center gap-2" aria-label="Main navigation">
            {desktopNavItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setTab(item.id)}
                  className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                    active
                      ? 'novbie-gradient-bg text-[#F5F6FC] shadow-md'
                      : 'text-slate-500 dark:text-[#929BAE] hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-[#F5F6FC]'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute -left-4 top-1/2 -translate-y-1/2 w-1 h-6 rounded-r-full bg-[#3478FF]"
                    />
                  )}
                  {item.icon}
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E83F59] text-[10px] font-bold text-[#F5F6FC] flex items-center justify-center tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleTheme}
            className="w-11 h-11 rounded-2xl border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-600 dark:text-[#929BAE] hover:text-slate-900 dark:hover:text-[#F5F6FC]"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            aria-label="Open Profile"
            onClick={() => setTab('profile')}
            className="rounded-full"
          >
            <Avatar name={currentUser.displayName} photoURL={currentUser.photoURL} size="sm" online />
          </button>
        </div>
      </aside>

      {/* Mobile Compact Top Header */}
      {!hideMobileBottomNav && (
        <header className="md:hidden px-4 py-2.5 pt-safe border-b border-slate-200 dark:border-white/10 bg-white/90 dark:bg-[#0B1221]/90 backdrop-blur-md flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <NovbieLogo size={30} />
            <span className="font-display font-bold text-base text-slate-900 dark:text-[#F5F6FC]">
              NOVBIE
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setTab('notifications')}
              className="relative w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-[#F5F6FC]"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#E83F59] text-[9px] font-bold text-[#F5F6FC] flex items-center justify-center tabular-nums">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label="Download NOVBIE"
              onClick={() => setTab('download')}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-[#F5F6FC]"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-[#F5F6FC]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>
      )}

      {/* Main Content Area (each tab isolated with compact ErrorBoundary) */}
      <main className="flex-1 min-w-0 min-h-0 overflow-hidden relative">
        {tab === 'home' && (
          <ErrorBoundary compact label="Home">
            <HomeView
              currentUser={currentUser}
              friends={friends}
              conversations={conversations}
              notifications={notifications}
              profiles={profilesCache}
              onNavigate={setTab}
              onOpenChat={(convId) => {
                setActiveConvId(convId);
                setTab('chats');
              }}
            />
          </ErrorBoundary>
        )}

        {tab === 'chats' && (
          <ErrorBoundary compact label="Chats">
            <ChatWorkspace
              currentUser={currentUser}
              conversations={conversations}
              activeConvId={activeConvId}
              onSelectConversation={setActiveConvId}
              friends={friends}
              profiles={profilesCache}
              onGoToFriends={() => setTab('friends')}
              onStartCall={(peerUid, kind) => void handleStartCallWithFriend(peerUid, kind)}
              onConversationViewed={handleConversationViewed}
            />
          </ErrorBoundary>
        )}

        {tab === 'friends' && (
          <ErrorBoundary compact label="Friends">
            <FriendsView
              currentUser={currentUser}
              friends={friends}
              friendRequests={friendRequests}
              blockedUsers={blockedUsers}
              friendProfiles={profilesCache}
              onStartChatWithFriend={(uid) => void handleStartChatWithFriend(uid)}
              onStartCallWithFriend={(uid, kind) => void handleStartCallWithFriend(uid, kind)}
            />
          </ErrorBoundary>
        )}

        {tab === 'calls' && (
          <ErrorBoundary compact label="Calls">
            <CallsView
              currentUser={currentUser}
              calls={calls}
              friends={friends}
              profiles={profilesCache}
              onStartCall={(uid, kind) => void handleStartCallWithFriend(uid, kind)}
            />
          </ErrorBoundary>
        )}

        {tab === 'notifications' && (
          <ErrorBoundary compact label="Notifications">
            <NotificationsView
              notifications={notifications}
              loading={notifsLoading}
              error={notifsError}
              onOpenNotification={handleOpenNotification}
            />
          </ErrorBoundary>
        )}

        {tab === 'download' && (
          <ErrorBoundary compact label="Download Center">
            <DownloadCenter />
          </ErrorBoundary>
        )}

        {tab === 'profile' && (
          <ErrorBoundary compact label="Profile & Settings">
            <ProfileSettingsView
              firebaseUser={firebaseUser}
              currentUser={currentUser}
              theme={theme}
              onToggleTheme={toggleTheme}
              onGoToBlocked={() => setTab('friends')}
            />
          </ErrorBoundary>
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation */}
      {!hideMobileBottomNav && (
        <nav
          aria-label="Mobile bottom navigation"
          className="md:hidden grid grid-cols-5 items-center border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0B1221]/95 backdrop-blur-md pb-safe shrink-0"
        >
          {mobileNavItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-2 min-h-[54px] transition-colors ${
                  active ? 'text-[#3478FF]' : 'text-slate-500 dark:text-[#929BAE]'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-semibold mt-0.5">{item.label}</span>
                {item.badge && item.badge > 0 ? (
                  <span className="absolute top-1.5 right-4 min-w-[16px] h-4 px-1 rounded-full bg-[#E83F59] text-[9px] font-bold text-[#F5F6FC] flex items-center justify-center tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      )}

      {/* Realtime In-App Toast Notification */}
      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`fixed top-4 right-4 z-[60] max-w-xs sm:max-w-sm rounded-2xl border p-3.5 shadow-2xl backdrop-blur-xl flex items-start gap-3 ${
            toast.tone === 'error'
              ? 'bg-[#1D1016]/95 border-[#E83F59]/40 text-[#FF7185]'
              : 'bg-[#101A2D]/95 border-[#3478FF]/40 text-[#F5F6FC]'
          }`}
        >
          <button
            type="button"
            className="flex-1 text-left min-w-0"
            onClick={() => {
              const targetNotif = toast.notif;
              setToast(null);
              if (targetNotif) {
                handleOpenNotification(targetNotif);
              }
            }}
          >
            <div className="text-xs font-bold truncate">{toast.title}</div>
            {toast.body && (
              <div className="mt-0.5 text-[11px] opacity-85 line-clamp-2">{toast.body}</div>
            )}
          </button>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="p-1 opacity-70 hover:opacity-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeCall && (
        <ErrorBoundary compact label="Call">
          <WebRTCCallModal
            call={activeCall}
            currentUser={currentUser}
            onClose={() => {
              dismissedCallIdsRef.current.add(activeCall.id);
              setActiveCall(null);
            }}
          />
        </ErrorBoundary>
      )}

      {updateAvailable && !updateDismissed && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-[55] max-w-sm w-[calc(100%-2rem)] rounded-2xl border border-[#3478FF]/40 bg-[#0B1221]/95 text-[#F5F6FC] p-3 shadow-2xl backdrop-blur-xl flex items-center justify-between gap-3"
        >
          <span className="text-xs font-semibold">A new version of NOVBIE is ready.</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void refreshAppCache()}
              className="rounded-xl bg-[#3478FF] px-3 py-1.5 text-[11px] font-bold text-[#F5F6FC] hover:bg-[#2866DE]"
            >
              Apply update
            </button>
            <button
              type="button"
              aria-label="Dismiss update banner"
              onClick={() => setUpdateDismissed(true)}
              className="p-1 text-[#929BAE] hover:text-[#F5F6FC]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NovbieShell />
    </ErrorBoundary>
  );
}
