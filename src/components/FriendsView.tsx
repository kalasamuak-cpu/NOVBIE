import React, { useState } from 'react';
import {
  Ban,
  Check,
  MessageSquare,
  Phone,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { EMPTY_USER_STATE_COPY, normalizeUsername } from '../logic/chatEngine';
import { isPresenceOnline } from '../logic/timestamp';
import {
  acceptFriendRequest,
  blockUserAccount,
  cancelFriendRequest,
  declineFriendRequest,
  findUserByUsername,
  removeFriend,
  sendFriendRequest,
  unblockUserAccount,
} from '../services/novbieData';
import type { BlockedUser, FriendLink, FriendRequest, UserProfile } from '../types/novbie';
import { Avatar } from './Avatar';

interface FriendsViewProps {
  currentUser: UserProfile;
  friends: FriendLink[];
  friendRequests: FriendRequest[];
  blockedUsers: BlockedUser[];
  friendProfiles: Record<string, UserProfile>;
  onStartChatWithFriend: (friendUid: string) => void;
  onStartCallWithFriend: (friendUid: string, kind: 'voice' | 'video') => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  currentUser,
  friends,
  friendRequests,
  blockedUsers,
  friendProfiles,
  onStartChatWithFriend,
  onStartCallWithFriend,
}) => {
  const [tab, setTab] = useState<'friends' | 'incoming' | 'sent' | 'blocked'>('friends');
  const [searchInput, setSearchInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<UserProfile | null>(null);
  const [searchError, setSearchError] = useState('');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  const incomingRequests = friendRequests.filter(
    (r) => r.toUid === currentUser.uid && r.status === 'pending'
  );
  const sentRequests = friendRequests.filter(
    (r) => r.fromUid === currentUser.uid && r.status === 'pending'
  );

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError('');
    setFeedback('');
    setSearchResult(null);

    const clean = normalizeUsername(searchInput);
    if (!clean) {
      setSearchError(EMPTY_USER_STATE_COPY.searchPrompt);
      return;
    }

    setSearching(true);
    try {
      const found = await findUserByUsername(clean);
      if (!found) {
        setSearchError(`No NOVBIE user found with @${clean}.`);
      } else {
        setSearchResult(found);
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to search right now.');
    } finally {
      setSearching(false);
    }
  };

  const handleAddFriend = async (target: UserProfile) => {
    setActionBusy(target.uid);
    setSearchError('');
    setFeedback('');
    try {
      await sendFriendRequest(currentUser, target);
      setFeedback(`Friend request sent to @${target.username}.`);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to send request.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleAccept = async (req: FriendRequest) => {
    setActionBusy(req.id);
    setSearchError('');
    setFeedback('');
    try {
      await acceptFriendRequest(req, currentUser);
      setFeedback(`You and @${req.fromUsername} are now friends.`);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to accept friend request.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleDecline = async (reqId: string) => {
    setActionBusy(reqId);
    setSearchError('');
    try {
      await declineFriendRequest(reqId);
      setFeedback('Friend request declined.');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to decline friend request.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleCancel = async (reqId: string) => {
    setActionBusy(reqId);
    setSearchError('');
    try {
      await cancelFriendRequest(reqId);
      setFeedback('Friend request cancelled.');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to cancel friend request.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleRemoveFriend = async (friend: FriendLink) => {
    setActionBusy(friend.friendUid);
    setSearchError('');
    try {
      await removeFriend(currentUser.uid, friend.friendUid);
      setFeedback(`Removed @${friend.username} from friends.`);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to remove friend.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleBlock = async (target: { uid: string; username?: string; displayName?: string }) => {
    setActionBusy(target.uid);
    setSearchError('');
    try {
      await blockUserAccount(currentUser.uid, target);
      setFeedback(`Blocked @${target.username || 'user'}.`);
      if (searchResult?.uid === target.uid) setSearchResult(null);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to block user.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleUnblock = async (blockedUid: string) => {
    setActionBusy(blockedUid);
    setSearchError('');
    try {
      await unblockUserAccount(currentUser.uid, blockedUid);
      setFeedback('User unblocked.');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to unblock user.');
    } finally {
      setActionBusy(null);
    }
  };

  const isTargetFriend = (uid: string) => friends.some((f) => f.friendUid === uid);
  const isTargetBlocked = (uid: string) => blockedUsers.some((b) => b.blockedUid === uid);
  const isTargetPendingOut = (uid: string) => sentRequests.some((r) => r.toUid === uid);
  const incomingFromTarget = (uid: string) => incomingRequests.find((r) => r.fromUid === uid);

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header & Search */}
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-[#F5F6FC]">Friends &amp; People</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#929BAE]">
            {EMPTY_USER_STATE_COPY.searchPrompt}
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search exact @username (e.g. alex_24)"
              aria-label="Search NOVBIE username"
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2D] pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF] min-h-[46px]"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="rounded-xl novbie-gradient-bg px-5 py-2.5 text-sm font-semibold text-[#F5F6FC] shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60 whitespace-nowrap min-h-[46px]"
          >
            {searching ? 'Searching...' : 'Find'}
          </button>
        </form>

        {searchError && (
          <div role="alert" className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-4 py-3 text-xs sm:text-sm text-[#E83F59] dark:text-[#FF7185]">
            {searchError}
          </div>
        )}

        {feedback && (
          <div className="rounded-xl bg-[#3478FF]/12 border border-[#3478FF]/30 px-4 py-3 text-xs sm:text-sm text-[#3478FF]">
            {feedback}
          </div>
        )}

        {/* Search Result Card */}
        {searchResult && (
          <div className="rounded-2xl novbie-glass p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Avatar
                name={searchResult.displayName}
                photoURL={searchResult.photoURL}
                size="lg"
                online={isPresenceOnline(searchResult)}
              />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                  {searchResult.displayName}
                </div>
                <div className="text-xs font-medium text-[#3478FF]">@{searchResult.username}</div>
                {searchResult.bio && (
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#929BAE] line-clamp-2">
                    {searchResult.bio}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {searchResult.uid === currentUser.uid ? (
                <span className="text-xs font-medium text-slate-500 dark:text-[#929BAE]">This is you</span>
              ) : isTargetBlocked(searchResult.uid) ? (
                <button
                  type="button"
                  onClick={() => void handleUnblock(searchResult.uid)}
                  className="rounded-xl border border-slate-200 dark:border-white/15 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] min-h-[42px]"
                >
                  Unblock
                </button>
              ) : isTargetFriend(searchResult.uid) ? (
                <button
                  type="button"
                  onClick={() => onStartChatWithFriend(searchResult.uid)}
                  className="inline-flex items-center gap-2 rounded-xl novbie-gradient-bg px-4 py-2 text-xs font-semibold text-[#F5F6FC] min-h-[42px]"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Message</span>
                </button>
              ) : incomingFromTarget(searchResult.uid) ? (
                <button
                  type="button"
                  onClick={() => void handleAccept(incomingFromTarget(searchResult.uid)!)}
                  className="inline-flex items-center gap-2 rounded-xl novbie-gradient-bg px-4 py-2 text-xs font-semibold text-[#F5F6FC] min-h-[42px]"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>Accept Request</span>
                </button>
              ) : isTargetPendingOut(searchResult.uid) ? (
                <span className="rounded-xl border border-[#3478FF]/30 bg-[#3478FF]/10 px-4 py-2 text-xs font-semibold text-[#3478FF]">
                  Pending
                </span>
              ) : (
                <button
                  type="button"
                  disabled={actionBusy === searchResult.uid}
                  onClick={() => void handleAddFriend(searchResult)}
                  className="inline-flex items-center gap-2 rounded-xl novbie-gradient-bg px-4 py-2 text-xs font-semibold text-[#F5F6FC] min-h-[42px]"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{actionBusy === searchResult.uid ? 'Sending...' : 'Add Friend'}</span>
                </button>
              )}

              {searchResult.uid !== currentUser.uid && !isTargetBlocked(searchResult.uid) && (
                <button
                  type="button"
                  onClick={() =>
                    void handleBlock({
                      uid: searchResult.uid,
                      username: searchResult.username,
                      displayName: searchResult.displayName,
                    })
                  }
                  aria-label={`Block @${searchResult.username}`}
                  className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 hover:text-[#E83F59] hover:border-[#E83F59]/40 transition-colors"
                >
                  <Ban className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#101A2D] overflow-x-auto no-scrollbar" role="tablist">
          {[
            { id: 'friends' as const, label: `Friends (${friends.length})` },
            { id: 'incoming' as const, label: `Incoming (${incomingRequests.length})` },
            { id: 'sent' as const, label: `Sent (${sentRequests.length})` },
            { id: 'blocked' as const, label: `Blocked (${blockedUsers.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors min-h-[40px] ${
                tab === t.id
                  ? 'bg-white dark:bg-[#173B83]/50 text-slate-900 dark:text-[#F5F6FC] shadow-sm'
                  : 'text-slate-600 dark:text-[#929BAE] hover:text-slate-900 dark:hover:text-[#F5F6FC]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Contents */}
        {tab === 'friends' && (
          friends.length === 0 ? (
            <div className="rounded-3xl novbie-glass p-8 sm:p-12 text-center">
              <div className="mx-auto w-14 h-14 rounded-2xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC]">
                <UserPlus className="w-6 h-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5F6FC]">
                {EMPTY_USER_STATE_COPY.friendsTitle}
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-[#929BAE] max-w-sm mx-auto">
                {EMPTY_USER_STATE_COPY.friendsDescription}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl novbie-glass overflow-hidden">
              {friends.map((f) => {
                const live = friendProfiles[f.friendUid];
                const name = live?.displayName || f.displayName;
                const photo = live?.photoURL || f.photoURL;
                const online = isPresenceOnline(live);
                return (
                  <div key={f.friendUid} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={name} photoURL={photo} size="md" online={online} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                          {name}
                        </div>
                        <div className="text-xs text-[#3478FF] truncate">@{live?.username || f.username}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Message ${name}`}
                        onClick={() => onStartChatWithFriend(f.friendUid)}
                        className="w-10 h-10 rounded-xl novbie-gradient-bg text-[#F5F6FC] flex items-center justify-center"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Voice call ${name}`}
                        onClick={() => onStartCallWithFriend(f.friendUid, 'voice')}
                        className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F5F6FC] flex items-center justify-center hover:border-[#3478FF]/40"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Video call ${name}`}
                        onClick={() => onStartCallWithFriend(f.friendUid, 'video')}
                        className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F5F6FC] flex items-center justify-center hover:border-[#3478FF]/40"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove friend ${name}`}
                        disabled={actionBusy === f.friendUid}
                        onClick={() => void handleRemoveFriend(f)}
                        className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 hover:text-[#E83F59] flex items-center justify-center"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Block ${name}`}
                        disabled={actionBusy === f.friendUid}
                        onClick={() =>
                          void handleBlock({
                            uid: f.friendUid,
                            username: f.username,
                            displayName: name,
                          })
                        }
                        className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 hover:text-[#E83F59] flex items-center justify-center"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {tab === 'incoming' && (
          incomingRequests.length === 0 ? (
            <div className="rounded-2xl novbie-glass p-8 text-center text-sm text-slate-600 dark:text-[#929BAE]">
              No incoming friend requests right now.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl novbie-glass overflow-hidden">
              {incomingRequests.map((req) => (
                <div key={req.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={req.fromName} photoURL={req.fromPhoto} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                        {req.fromName}
                      </div>
                      <div className="text-xs text-[#3478FF]">@{req.fromUsername}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionBusy === req.id}
                      onClick={() => void handleAccept(req)}
                      className="inline-flex items-center gap-1.5 rounded-xl novbie-gradient-bg px-3.5 py-2 text-xs font-semibold text-[#F5F6FC] min-h-[40px]"
                    >
                      <Check className="w-4 h-4" />
                      <span>Accept</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy === req.id}
                      onClick={() => void handleDecline(req.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] min-h-[40px]"
                    >
                      <X className="w-4 h-4" />
                      <span>Decline</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'sent' && (
          sentRequests.length === 0 ? (
            <div className="rounded-2xl novbie-glass p-8 text-center text-sm text-slate-600 dark:text-[#929BAE]">
              No outgoing pending requests.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl novbie-glass overflow-hidden">
              {sentRequests.map((req) => (
                <div key={req.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={req.toName} photoURL={req.toPhoto} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                        {req.toName}
                      </div>
                      <div className="text-xs text-[#3478FF]">@{req.toUsername} · Pending</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={actionBusy === req.id}
                    onClick={() => void handleCancel(req.id)}
                    className="rounded-xl border border-[#E83F59]/30 px-3.5 py-2 text-xs font-semibold text-[#E83F59] hover:bg-[#E83F59]/10 min-h-[40px]"
                  >
                    Cancel Request
                  </button>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'blocked' && (
          blockedUsers.length === 0 ? (
            <div className="rounded-2xl novbie-glass p-8 text-center text-sm text-slate-600 dark:text-[#929BAE]">
              You haven&apos;t blocked anyone.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl novbie-glass overflow-hidden">
              {blockedUsers.map((b) => (
                <div key={b.blockedUid} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                      {b.displayName || 'Blocked User'}
                    </div>
                    {b.username && <div className="text-xs text-slate-500 dark:text-[#929BAE]">@{b.username}</div>}
                  </div>
                  <button
                    type="button"
                    disabled={actionBusy === b.blockedUid}
                    onClick={() => void handleUnblock(b.blockedUid)}
                    className="rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] min-h-[40px]"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
};
