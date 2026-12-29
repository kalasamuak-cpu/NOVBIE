import React, { useState } from 'react';
import { Check, Shield, Trash2, UserPlus, Users, X } from 'lucide-react';
import {
  createGroupConversation,
  leaveGroupConversation,
  updateGroupDetails,
} from '../services/novbieData';
import type { Conversation, FriendLink, UserProfile } from '../types/novbie';
import { AVATAR_PRESETS, Avatar } from './Avatar';

interface CreateGroupModalProps {
  currentUser: UserProfile;
  friends: FriendLink[];
  onClose: () => void;
  onCreated: (convId: string) => void;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  currentUser,
  friends,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [photoURL, setPhotoURL] = useState('preset:deep-ocean');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [allowMembersInvite, setAllowMembersInvite] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggleMember = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Group name is required.');
      return;
    }
    setBusy(true);
    try {
      const convId = await createGroupConversation({
        creator: currentUser,
        name: name.trim(),
        description: description.trim(),
        photoURL,
        memberIds: selectedIds,
        allowMembersInvite,
      });
      onCreated(convId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create group.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-group-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 p-6 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC]">
              <Users className="w-4 h-4" />
            </div>
            <h2 id="create-group-title" className="text-lg font-bold text-slate-900 dark:text-[#F5F6FC]">
              Create Group
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close create group modal"
            onClick={onClose}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <Avatar name={name || 'G'} photoURL={photoURL} size="lg" />
          <div className="flex items-center gap-2 flex-wrap">
            {Object.entries(AVATAR_PRESETS).map(([key, item]) => (
              <button
                key={key}
                type="button"
                aria-label={`Select ${item.label} group cover`}
                onClick={() => setPhotoURL(key)}
                style={{ background: item.gradient }}
                className={`w-7 h-7 rounded-full border-2 ${
                  photoURL === key ? 'border-white ring-2 ring-[#3478FF]' : 'border-transparent opacity-80'
                }`}
              />
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="grp-name" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
            Group Name
          </label>
          <input
            id="grp-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Weekend Trip"
            maxLength={80}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
          />
        </div>

        <div>
          <label htmlFor="grp-desc" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
            Description (optional)
          </label>
          <textarea
            id="grp-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this group about?"
            maxLength={240}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080D19] px-3.5 py-2 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
          />
        </div>

        <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-xs text-slate-700 dark:text-[#F5F6FC] cursor-pointer">
          <span>Allow members to invite friends</span>
          <input
            type="checkbox"
            checked={allowMembersInvite}
            onChange={(e) => setAllowMembersInvite(e.target.checked)}
            className="rounded border-slate-300 text-[#3478FF] focus:ring-[#3478FF]"
          />
        </label>

        <div>
          <div className="text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-2">
            Invite Friends ({selectedIds.length} selected)
          </div>
          {friends.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#929BAE] rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-3">
              You have no friends added yet. You can still create the group now and invite friends later.
            </p>
          ) : (
            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
              {friends.map((f) => {
                const picked = selectedIds.includes(f.friendUid);
                return (
                  <button
                    key={f.friendUid}
                    type="button"
                    onClick={() => toggleMember(f.friendUid)}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors min-h-[44px] ${
                      picked
                        ? 'bg-[#3478FF]/15 border border-[#3478FF]/40'
                        : 'border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={f.displayName} photoURL={f.photoURL} size="xs" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                          {f.displayName}
                        </div>
                        <div className="text-[11px] text-[#3478FF]">@{f.username}</div>
                      </div>
                    </div>
                    {picked && <Check className="w-4 h-4 text-[#3478FF] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-3.5 py-2 text-xs text-[#E83F59]">
            {error}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 py-2.5 text-sm font-semibold text-slate-700 dark:text-[#F5F6FC] min-h-[44px]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 rounded-xl novbie-gradient-bg py-2.5 text-sm font-semibold text-[#F5F6FC] min-h-[44px]"
          >
            {busy ? 'Creating...' : 'Create Group'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface GroupSettingsModalProps {
  conversation: Conversation;
  currentUser: UserProfile;
  friends: FriendLink[];
  profiles: Record<string, UserProfile>;
  onClose: () => void;
  onLeftGroup: () => void;
}

export const GroupSettingsModal: React.FC<GroupSettingsModalProps> = ({
  conversation,
  currentUser,
  friends,
  profiles,
  onClose,
  onLeftGroup,
}) => {
  const isAdmin = conversation.adminIds.includes(currentUser.uid);
  const canInvite = isAdmin || Boolean(conversation.allowMembersInvite);
  const [name, setName] = useState(conversation.name || '');
  const [description, setDescription] = useState(conversation.description || '');
  const [allowInvite, setAllowInvite] = useState(Boolean(conversation.allowMembersInvite));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const nonMemberFriends = friends.filter(
    (f) => !conversation.participantIds.includes(f.friendUid)
  );

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      await updateGroupDetails(conversation.id, {
        name: name.trim(),
        description: description.trim(),
        allowMembersInvite: allowInvite,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save group settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (uid: string) => {
    setBusy(true);
    setError('');
    try {
      await updateGroupDetails(conversation.id, {
        participantIds: [...conversation.participantIds, uid],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add member.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (uid: string) => {
    if (!isAdmin || uid === currentUser.uid) return;
    setBusy(true);
    setError('');
    try {
      await updateGroupDetails(conversation.id, {
        participantIds: conversation.participantIds.filter((id) => id !== uid),
        adminIds: conversation.adminIds.filter((id) => id !== uid),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove member.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAdmin = async (uid: string) => {
    if (!isAdmin || uid === currentUser.uid) return;
    setBusy(true);
    setError('');
    const nextAdmins = conversation.adminIds.includes(uid)
      ? conversation.adminIds.filter((id) => id !== uid)
      : [...conversation.adminIds, uid];
    try {
      await updateGroupDetails(conversation.id, { adminIds: nextAdmins });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update admin role.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setBusy(true);
    setError('');
    try {
      await leaveGroupConversation(conversation, currentUser.uid);
      onLeftGroup();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to leave group.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-settings-title"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 p-6 shadow-2xl space-y-5 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4">
          <h2 id="group-settings-title" className="text-lg font-bold text-slate-900 dark:text-[#F5F6FC]">
            Group Details
          </h2>
          <button
            type="button"
            aria-label="Close group settings"
            onClick={onClose}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-3.5 py-2 text-xs text-[#E83F59]">
            {error}
          </div>
        )}

        {isAdmin ? (
          <form onSubmit={handleSaveInfo} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                Group Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080D19] px-3.5 py-2 text-sm text-slate-900 dark:text-[#F5F6FC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={240}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080D19] px-3.5 py-2 text-sm text-slate-900 dark:text-[#F5F6FC]"
              />
            </div>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-xs text-slate-700 dark:text-[#F5F6FC] cursor-pointer">
              <span>Members can invite friends</span>
              <input
                type="checkbox"
                checked={allowInvite}
                onChange={(e) => setAllowInvite(e.target.checked)}
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl novbie-gradient-bg py-2.5 text-sm font-semibold text-[#F5F6FC] min-h-[42px]"
            >
              Save Group Settings
            </button>
          </form>
        ) : (
          <div className="space-y-1">
            <div className="text-base font-bold text-slate-900 dark:text-[#F5F6FC]">{conversation.name}</div>
            <p className="text-xs text-slate-600 dark:text-[#929BAE]">
              {conversation.description || 'No group description.'}
            </p>
          </div>
        )}

        <div>
          <h3 className="text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-2">
            Members ({conversation.participantIds.length})
          </h3>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {conversation.participantIds.map((uid) => {
              const p = uid === currentUser.uid ? currentUser : profiles[uid];
              const memberName = p?.displayName || 'NOVBIE Member';
              const memberIsAdmin = conversation.adminIds.includes(uid);
              return (
                <div
                  key={uid}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={memberName} photoURL={p?.photoURL} size="xs" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                        {memberName} {uid === currentUser.uid ? '(You)' : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#929BAE]">
                        {memberIsAdmin ? 'Admin' : 'Member'}
                      </div>
                    </div>
                  </div>
                  {isAdmin && uid !== currentUser.uid && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleAdmin(uid)}
                        title={memberIsAdmin ? 'Remove Admin' : 'Make Admin'}
                        className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/10 flex items-center justify-center text-[#3478FF]"
                      >
                        <Shield className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(uid)}
                        aria-label={`Remove ${memberName}`}
                        className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/10 flex items-center justify-center text-[#E83F59]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {canInvite && nonMemberFriends.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-2">
              Add Friends to Group
            </h3>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {nonMemberFriends.map((f) => (
                <div
                  key={f.friendUid}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2"
                >
                  <span className="text-xs font-medium text-slate-900 dark:text-[#F5F6FC] truncate">
                    {f.displayName} (@{f.username})
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAddMember(f.friendUid)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#3478FF]/15 text-[#3478FF] px-2.5 py-1 text-xs font-semibold"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleLeave()}
          className="w-full rounded-xl border border-[#E83F59]/40 bg-[#E83F59]/10 py-2.5 text-sm font-semibold text-[#E83F59] min-h-[44px]"
        >
          Leave Group
        </button>
      </div>
    </div>
  );
};
