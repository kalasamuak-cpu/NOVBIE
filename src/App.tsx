import React, { useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import {
  auth,
  db,
  extractTimestampMs,
  handleFirestoreError,
  OperationType,
  safeStorageGet,
  safeStorageSet,
} from './firebase';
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
import { ensureDirectConversation, getUserProfileById, updateUserProfileFields } from './services/novbieData';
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
  const [calls, setCalls] = useState<CallSession[]>([]);
  const [profilesCache, setProfilesCache] = useState<Record<string, UserProfile>>({});
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);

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
        setCalls([]);
        setActiveConvId(null);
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
          setCurrentUser(snap.data() as UserProfile);
          setNeedsUsernameOnboarding(false);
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

  // Online presence heartbeat on mount / unload
  const currentUid = currentUser?.uid;
  useEffect(() => {
    if (!currentUid) return;
    void updateUserProfileFields(currentUid, { online: true }).catch(() => {});
    const onUnload = () => {
      void updateUserProfileFields(currentUid, { online: false }).catch(() => {});
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [currentUid]);

  // Real-time Firestore collections gated on active profile
  useEffect(() => {
    if (!currentUid) return;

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
          .map((d) => d.data() as Conversation)
          .sort(
            (a, b) =>
              extractTimestampMs(b.updatedAt || b.lastMessageAt || b.createdAt) -
              extractTimestampMs(a.updatedAt || a.lastMessageAt || a.createdAt)
          );
        setConversations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('userId', '==', currentUid),
        limit(50)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as NotificationItem)
          .sort((a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubCalls = onSnapshot(
      query(
        collection(db, 'calls'),
        where('participantIds', 'array-contains', currentUid),
        limit(30)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CallSession)
          .sort((a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt));
        setCalls(list);
        const incomingRing = list.find(
          (c) => c.calleeId === currentUid && c.status === 'ringing'
        );
        if (incomingRing) {
          setActiveCall(incomingRing);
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
  }, [currentUid]);

  // Fetch peer profiles for friends & conversation participants
  useEffect(() => {
    if (!currentUid) return;
    const needed = new Set<string>();
    friends.forEach((f) => needed.add(f.friendUid));
    conversations.forEach((c) => c.participantIds.forEach((id) => needed.add(id)));
    needed.delete(currentUid);

    const missing = Array.from(needed).filter((uid) => !profilesCache[uid]);
    if (missing.length === 0) return;

    let cancelled = false;
    void Promise.all(missing.map((uid) => getUserProfileById(uid))).then((results) => {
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

  const handleStartChatWithFriend = async (friendUid: string) => {
    if (!currentUser) return;
    const convId = await ensureDirectConversation(currentUser.uid, friendUid);
    setActiveConvId(convId);
    setTab('chats');
  };

  const handleStartCallWithFriend = async (friendUid: string, kind: 'voice' | 'video') => {
    if (!currentUser) return;
    const friendMeta =
      profilesCache[friendUid] || friends.find((f) => f.friendUid === friendUid);
    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const session: CallSession = {
      id: callId,
      callerId: currentUser.uid,
      callerName: currentUser.displayName,
      callerPhoto: currentUser.photoURL,
      calleeId: friendUid,
      calleeName: friendMeta?.displayName || 'NOVBIE User',
      calleePhoto: friendMeta?.photoURL || '',
      participantIds: [currentUser.uid, friendUid].sort(),
      kind,
      status: 'ringing',
    };
    try {
      await setDoc(doc(db, 'calls', callId), {
        ...session,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveCall(session);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `calls/${callId}`);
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
                  aria-label={item.label}
                  onClick={() => setTab(item.id)}
                  className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                    active
                      ? 'novbie-gradient-bg text-[#F5F6FC] shadow-md'
                      : 'text-slate-500 dark:text-[#929BAE] hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-[#F5F6FC]'
                  }`}
                >
                  {item.icon}
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E83F59] text-[10px] font-bold text-[#F5F6FC] flex items-center justify-center tabular-nums">
                      {item.badge}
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

      {/* Mobile Compact Top Header (hidden inside active chat thread to preserve viewport space) */}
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
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E83F59]" />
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

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
        {tab === 'home' && (
          <HomeView
            currentUser={currentUser}
            friends={friends}
            conversations={conversations}
            notifications={notifications}
            onNavigate={setTab}
            onOpenChat={(convId) => {
              setActiveConvId(convId);
              setTab('chats');
            }}
          />
        )}

        {tab === 'chats' && (
          <ChatWorkspace
            currentUser={currentUser}
            conversations={conversations}
            activeConvId={activeConvId}
            onSelectConversation={setActiveConvId}
            friends={friends}
            profiles={profilesCache}
            onGoToFriends={() => setTab('friends')}
            onStartCall={(peerUid, kind) => void handleStartCallWithFriend(peerUid, kind)}
          />
        )}

        {tab === 'friends' && (
          <FriendsView
            currentUser={currentUser}
            friends={friends}
            friendRequests={friendRequests}
            blockedUsers={blockedUsers}
            friendProfiles={profilesCache}
            onStartChatWithFriend={(uid) => void handleStartChatWithFriend(uid)}
            onStartCallWithFriend={(uid, kind) => void handleStartCallWithFriend(uid, kind)}
          />
        )}

        {tab === 'calls' && (
          <CallsView
            currentUser={currentUser}
            calls={calls}
            friends={friends}
            onStartCall={(uid, kind) => void handleStartCallWithFriend(uid, kind)}
          />
        )}

        {tab === 'notifications' && (
          <NotificationsView notifications={notifications} onNavigate={setTab} />
        )}

        {tab === 'download' && <DownloadCenter />}

        {tab === 'profile' && (
          <ProfileSettingsView
            firebaseUser={firebaseUser}
            currentUser={currentUser}
            theme={theme}
            onToggleTheme={toggleTheme}
            onGoToBlocked={() => setTab('friends')}
          />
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
                onClick={() => setTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-2 min-h-[54px] transition-colors ${
                  active ? 'text-[#3478FF]' : 'text-slate-500 dark:text-[#929BAE]'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-semibold mt-0.5">{item.label}</span>
                {item.badge && item.badge > 0 ? (
                  <span className="absolute top-1.5 right-4 min-w-[16px] h-4 px-1 rounded-full bg-[#E83F59] text-[9px] font-bold text-[#F5F6FC] flex items-center justify-center tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      )}

      {activeCall && (
        <WebRTCCallModal
          call={activeCall}
          currentUser={currentUser}
          onClose={() => setActiveCall(null)}
        />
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
