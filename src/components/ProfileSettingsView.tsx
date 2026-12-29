import React, { useState } from 'react';
import {
  deleteUser,
  sendEmailVerification,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { deleteDoc, doc } from 'firebase/firestore';
import {
  Check,
  Copy,
  KeyRound,
  LogOut,
  MailCheck,
  Moon,
  RefreshCw,
  Shield,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth, db } from '../firebase';
import { useAppVersionUpdate } from '../hooks/useAppVersionUpdate';
import { formatRelativeDate } from '../logic/timestamp';
import {
  changeUserUsername,
  updateUserProfileFields,
  uploadMediaFile,
} from '../services/novbieData';
import type { ThemeMode, UserProfile } from '../types/novbie';
import { AVATAR_PRESETS, Avatar } from './Avatar';

interface ProfileSettingsViewProps {
  firebaseUser: User;
  currentUser: UserProfile;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onGoToBlocked: () => void;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  firebaseUser,
  currentUser,
  theme,
  onToggleTheme,
  onGoToBlocked,
}) => {
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [bio, setBio] = useState(currentUser.bio || '');
  const [usernameInput, setUsernameInput] = useState(currentUser.username);
  const [newPassword, setNewPassword] = useState('');

  const [showOnline, setShowOnline] = useState(currentUser.showOnline);
  const [showLastSeen, setShowLastSeen] = useState(currentUser.showLastSeen);
  const [readReceipts, setReadReceipts] = useState(currentUser.readReceipts);

  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const {
    appVersion,
    buildId,
    updateAvailable,
    checking: checkingUpdate,
    statusMessage: updateStatusMsg,
    checkForUpdates,
    refreshAppCache,
  } = useAppVersionUpdate();
  const lastSeenLabel = formatRelativeDate(currentUser.lastSeen);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await updateUserProfileFields(currentUser.uid, {
        displayName,
        bio,
        showOnline,
        showLastSeen,
        readReceipts,
      });
      if (usernameInput.trim().toLowerCase() !== currentUser.username) {
        await changeUserUsername(currentUser.uid, currentUser.username, usernameInput);
      }
      setStatusMsg('Profile & privacy settings updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const url = await uploadMediaFile('avatars', currentUser.uid, file, file.name);
      await updateUserProfileFields(currentUser.uid, { photoURL: url });
      await updateProfile(firebaseUser, { photoURL: url }).catch(() => {});
      setStatusMsg('Profile photo updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePresetAvatar = async (presetKey: string) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await updateUserProfileFields(currentUser.uid, { photoURL: presetKey });
      setStatusMsg('Avatar updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update avatar.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setErrorMsg('New password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await updatePassword(firebaseUser, newPassword);
      setNewPassword('');
      setStatusMsg('Password updated successfully.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Password update requires a recent sign-in. Log out and back in first.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await sendEmailVerification(firebaseUser);
      setStatusMsg('Verification email sent. Check your inbox.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await firebaseUser.reload();
      setStatusMsg(
        firebaseUser.emailVerified
          ? 'Your email is verified.'
          : 'Still unverified. Click the link sent to your email.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to refresh verification status.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await updateUserProfileFields(currentUser.uid, { online: false }).catch(() => {});
      await signOut(auth);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign out right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await deleteDoc(doc(db, 'usernames', currentUser.username)).catch(() => {});
      await deleteDoc(doc(db, 'users', currentUser.uid, 'private', 'info')).catch(() => {});
      await deleteDoc(doc(db, 'users', currentUser.uid)).catch(() => {});
      await deleteUser(firebaseUser);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Account deletion requires recent authentication. Sign out and sign back in, then retry.'
      );
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-[#F5F6FC]">
            Profile &amp; Settings
          </h1>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#101A2D] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] min-h-[42px]"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-[#FF7185]" /> : <Moon className="w-4 h-4 text-[#3478FF]" />}
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>

        {statusMsg && (
          <div className="rounded-xl bg-[#3478FF]/12 border border-[#3478FF]/30 px-4 py-3 text-xs sm:text-sm text-[#3478FF]">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-4 py-3 text-xs sm:text-sm text-[#E83F59]">
            {errorMsg}
          </div>
        )}

        {/* Profile Summary & Avatar */}
        <section className="rounded-3xl novbie-glass p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <Avatar name={currentUser.displayName} photoURL={currentUser.photoURL} size="xl" online />
            <div className="flex-1 min-w-0 space-y-2">
              <div className="text-lg font-bold text-slate-900 dark:text-[#F5F6FC] truncate">
                {currentUser.displayName}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-[#3478FF]">@{currentUser.username}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(currentUser.novbieId);
                    setCopiedId(true);
                    window.setTimeout(() => setCopiedId(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 font-mono text-slate-500 dark:text-[#929BAE] hover:text-slate-900 dark:hover:text-[#F5F6FC]"
                >
                  <span>{currentUser.novbieId}</span>
                  {copiedId ? <Check className="w-3.5 h-3.5 text-[#3478FF]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                {lastSeenLabel && (
                  <span className="text-slate-500 dark:text-[#929BAE]">
                    Last active: {lastSeenLabel}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap pt-1">
                {Object.entries(AVATAR_PRESETS).map(([key, item]) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={`Use ${item.label} avatar`}
                    onClick={() => void handlePresetAvatar(key)}
                    style={{ background: item.gradient }}
                    className={`w-6 h-6 rounded-full border-2 ${
                      currentUser.photoURL === key ? 'border-white ring-2 ring-[#3478FF]' : 'border-transparent opacity-80'
                    }`}
                  />
                ))}
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3478FF] cursor-pointer hover:underline ml-1">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Photo</span>
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                </label>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4 pt-2 border-t border-slate-200 dark:border-white/10">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="set-name" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                  Display Name
                </label>
                <input
                  id="set-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={60}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC]"
                />
              </div>
              <div>
                <label htmlFor="set-user" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                  Username
                </label>
                <input
                  id="set-user"
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value.toLowerCase())}
                  maxLength={24}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="set-bio" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                Bio
              </label>
              <textarea
                id="set-bio"
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={160}
                placeholder="Tell friends about yourself..."
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2 text-sm text-slate-900 dark:text-[#F5F6FC]"
              />
            </div>

            <div className="space-y-2.5 pt-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#929BAE]">
                Privacy
              </h2>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 px-4 py-3 text-sm text-slate-800 dark:text-[#F5F6FC] cursor-pointer">
                <span>Show online status</span>
                <input
                  type="checkbox"
                  checked={showOnline}
                  onChange={(e) => setShowOnline(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 px-4 py-3 text-sm text-slate-800 dark:text-[#F5F6FC] cursor-pointer">
                <span>Show last seen</span>
                <input
                  type="checkbox"
                  checked={showLastSeen}
                  onChange={(e) => setShowLastSeen(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 px-4 py-3 text-sm text-slate-800 dark:text-[#F5F6FC] cursor-pointer">
                <span>Send read receipts</span>
                <input
                  type="checkbox"
                  checked={readReceipts}
                  onChange={(e) => setReadReceipts(e.target.checked)}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={onGoToBlocked}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#3478FF] hover:underline"
              >
                <Shield className="w-4 h-4" />
                <span>Manage Blocked Users</span>
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl novbie-gradient-bg px-6 py-2.5 text-sm font-semibold text-[#F5F6FC] min-h-[44px]"
              >
                {busy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </section>

        {/* Security & Email Verification */}
        <section className="rounded-3xl novbie-glass p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <MailCheck className="w-5 h-5 text-[#3478FF]" />
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC]">
                  Email Verification
                </div>
                <div className="text-xs text-slate-600 dark:text-[#929BAE]">
                  {firebaseUser.email} · {firebaseUser.emailVerified ? 'Verified' : 'Not yet verified'}
                </div>
              </div>
            </div>
            {!firebaseUser.emailVerified && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleResendVerification()}
                  className="rounded-xl border border-[#3478FF]/40 px-3 py-2 text-xs font-semibold text-[#3478FF]"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  onClick={() => void handleRefreshVerification()}
                  className="rounded-xl border border-slate-200 dark:border-white/15 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC]"
                >
                  Refresh
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleChangePassword} className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3">
            <label htmlFor="new-pw" className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC]">
              <KeyRound className="w-4 h-4 text-[#E83F59]" />
              <span>Change Password</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="new-pw"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 6 chars)"
                className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC]"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl border border-slate-200 dark:border-white/15 px-5 py-2.5 text-xs font-semibold text-slate-900 dark:text-[#F5F6FC] hover:border-[#3478FF]/40 min-h-[44px]"
              >
                Update Password
              </button>
            </div>
          </form>
        </section>

        {/* About & Version / Cache Recovery */}
        <section className="rounded-3xl novbie-glass p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC]">
                About NOVBIE
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-[#929BAE] font-mono">
                NOVBIE v{appVersion} · Build ID: {buildId}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-[#929BAE]">
                Firebase Project: novbie (asia-southeast2 · Spark Free)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => void checkForUpdates()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] hover:border-[#3478FF]/40 min-h-[40px]"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#3478FF] ${checkingUpdate ? 'animate-spin' : ''}`} />
                <span>{checkingUpdate ? 'Checking...' : 'Check updates'}</span>
              </button>
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => void refreshAppCache()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#3478FF]/12 border border-[#3478FF]/30 px-3.5 py-2 text-xs font-semibold text-[#3478FF] hover:bg-[#3478FF]/20 min-h-[40px]"
              >
                <span>{updateAvailable ? 'Apply update' : 'Refresh app cache'}</span>
              </button>
            </div>
          </div>
          {updateStatusMsg && (
            <p className="text-xs text-[#3478FF]">{updateStatusMsg}</p>
          )}
          <p className="text-[11px] text-slate-500 dark:text-[#929BAE]">
            Refreshing app cache fetches the latest bundle without deleting your login session or Firestore data.
          </p>
        </section>

        {/* Account Actions */}
        <section className="rounded-3xl novbie-glass p-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLogout()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-800 dark:text-[#F5F6FC] hover:bg-slate-100 dark:hover:bg-white/5 min-h-[44px]"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E83F59]/40 bg-[#E83F59]/10 px-5 py-2.5 text-sm font-semibold text-[#E83F59] min-h-[44px]"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Account</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-xl border border-slate-200 dark:border-white/15 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteAccount()}
                className="rounded-xl bg-[#E83F59] px-4 py-2 text-xs font-semibold text-[#F5F6FC]"
              >
                Confirm Permanent Delete
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
