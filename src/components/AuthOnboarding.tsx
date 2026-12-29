import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { auth, configureAuthPersistence, googleProvider } from '../firebase';
import { validateDisplayName, validateRegistrationForm, validateUsername } from '../logic/chatEngine';
import { checkUsernameAvailable, claimUsernameAndCreateProfile, uploadMediaFile } from '../services/novbieData';
import type { ThemeMode, UserProfile } from '../types/novbie';
import { AVATAR_PRESETS, Avatar } from './Avatar';
import { NovbieLogo } from './NovbieLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthOnboardingProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  firebaseUser: User | null;
  needsUsernameOnboarding: boolean;
  onProfileReady: (profile: UserProfile) => void;
  onOpenDownloadCenter: () => void;
}

export const AuthOnboarding: React.FC<AuthOnboardingProps> = ({
  theme,
  onToggleTheme,
  firebaseUser,
  needsUsernameOnboarding,
  onProfileReady,
  onOpenDownloadCenter,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  // Login / Reset state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [resetEmail, setResetEmail] = useState('');

  // Register / Onboarding state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [selectedPreset, setSelectedPreset] = useState('preset:crimson-electric');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>('');

  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    message?: string;
  }>({ checking: false });

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [showWelcomeStep, setShowWelcomeStep] = useState<UserProfile | null>(null);

  useEffect(() => {
    if (firebaseUser && needsUsernameOnboarding) {
      setDisplayName(firebaseUser.displayName || '');
      if (firebaseUser.email) {
        const prefix = firebaseUser.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._]/g, '');
        if (prefix.length >= 3) setUsername(prefix.slice(0, 20));
      }
    }
  }, [firebaseUser, needsUsernameOnboarding]);

  useEffect(() => {
    const raw = username.trim();
    if (!raw) {
      setUsernameStatus({ checking: false });
      return;
    }
    const validation = validateUsername(raw);
    if (!validation.valid) {
      setUsernameStatus({
        checking: false,
        available: false,
        message: validation.error,
      });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ checking: true });
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkUsernameAvailable(validation.clean);
        if (cancelled) return;
        setUsernameStatus({
          checking: false,
          available: res.available,
          message: res.available
            ? `@${res.clean} is available`
            : `@${res.clean} is already taken`,
        });
      } catch {
        if (!cancelled) {
          setUsernameStatus({ checking: false });
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username]);

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setErrorMsg('Profile photo must be 4 MB or smaller.');
      return;
    }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const formatFirebaseAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'This sign-in method is not enabled in Firebase Console (Authentication -> Sign-in method). Enable Email/Password or Google Sign-In for project "novbie".';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'This domain is not authorized for Firebase Authentication. Add this domain (e.g. kalasamuak-cpu.github.io) in Firebase Console -> Authentication -> Settings -> Authorized domains.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'This email address is already registered. Try logging in instead.';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    if (code === 'auth/weak-password') {
      return 'Password is too weak. Use at least 6 characters.';
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return 'An account already exists with this email using a different sign-in method. Sign in with your original method (Email/Password or Google).';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Invalid email or password. Please check your credentials and try again.';
    }
    if (code === 'auth/user-disabled') {
      return 'This account has been disabled.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many attempts. Please wait a moment before trying again.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Google sign-in was cancelled before finishing.';
    }
    if (code === 'auth/popup-blocked') {
      return 'The sign-in popup was blocked by your browser. Allow popups for this site and try again.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error. Check your internet connection and try again.';
    }
    return err instanceof Error ? err.message : 'Authentication failed.';
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    const cleanEmail = loginEmail.trim();
    if (!cleanEmail) {
      setErrorMsg('Enter your registered email address.');
      return;
    }
    if (cleanEmail.startsWith('@') || !cleanEmail.includes('@')) {
      setErrorMsg('Sign in with your email address or Google account (username sign-in requires a private lookup endpoint).');
      return;
    }
    if (!loginPassword) {
      setErrorMsg('Password is required.');
      return;
    }

    setBusy(true);
    try {
      await configureAuthPersistence(rememberMe);
      await signInWithEmailAndPassword(auth, cleanEmail, loginPassword);
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const validation = validateRegistrationForm({
      displayName,
      username,
      email: regEmail,
      password: regPassword,
      confirmPassword: regConfirm,
    });
    if (!validation.valid) {
      setErrorMsg(validation.error || 'Please check your registration details.');
      return;
    }

    setBusy(true);
    let createdUser: User | null = null;
    try {
      const avail = await checkUsernameAvailable(username);
      if (!avail.available) {
        setErrorMsg(avail.error || `@${avail.clean} is already taken.`);
        setBusy(false);
        return;
      }

      await configureAuthPersistence(rememberMe);
      const cred = await createUserWithEmailAndPassword(auth, regEmail.trim(), regPassword);
      createdUser = cred.user;

      let finalPhoto = selectedPreset;
      if (avatarFile) {
        try {
          finalPhoto = await uploadMediaFile('avatars', cred.user.uid, avatarFile, avatarFile.name);
        } catch {
          finalPhoto = selectedPreset;
        }
      }

      await updateProfile(cred.user, {
        displayName: displayName.trim(),
        photoURL: finalPhoto.startsWith('http') ? finalPhoto : undefined,
      }).catch(() => {});

      const profile = await claimUsernameAndCreateProfile({
        uid: cred.user.uid,
        email: cred.user.email || regEmail.trim(),
        username: avail.clean,
        displayName: displayName.trim(),
        photoURL: finalPhoto,
      });

      await sendEmailVerification(cred.user).catch(() => {});
      setShowWelcomeStep(profile);
    } catch (err) {
      if (createdUser && err instanceof Error && err.message.includes('already taken')) {
        await deleteUser(createdUser).catch(() => {});
      }
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteGoogleOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setErrorMsg('');

    const dn = validateDisplayName(displayName);
    if (!dn.valid) {
      setErrorMsg(dn.error || 'Display name is required.');
      return;
    }
    const un = validateUsername(username);
    if (!un.valid) {
      setErrorMsg(un.error || 'Invalid username.');
      return;
    }

    setBusy(true);
    try {
      const avail = await checkUsernameAvailable(un.clean);
      if (!avail.available) {
        setErrorMsg(`@${avail.clean} is already taken.`);
        setBusy(false);
        return;
      }

      let finalPhoto = firebaseUser.photoURL || selectedPreset;
      if (avatarFile) {
        try {
          finalPhoto = await uploadMediaFile('avatars', firebaseUser.uid, avatarFile, avatarFile.name);
        } catch {
          finalPhoto = firebaseUser.photoURL || selectedPreset;
        }
      }

      const profile = await claimUsernameAndCreateProfile({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        username: avail.clean,
        displayName: dn.clean,
        photoURL: finalPhoto,
      });

      setShowWelcomeStep(profile);
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      await configureAuthPersistence(rememberMe);
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!resetEmail.trim()) {
      setErrorMsg('Enter your account email to receive a password reset link.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, resetEmail.trim());
      setInfoMsg('Password reset link sent. Check your inbox and spam folder.');
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  if (showWelcomeStep) {
    return (
      <div className="min-h-[100dvh] novbie-surface-backdrop flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg rounded-3xl novbie-glass p-7 sm:p-9 shadow-2xl text-center">
          <div className="mx-auto flex justify-center">
            <Avatar name={showWelcomeStep.displayName} photoURL={showWelcomeStep.photoURL} size="xl" online />
          </div>
          <h1 className="mt-5 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-[#F5F6FC]">
            Welcome to NOVBIE, {showWelcomeStep.displayName}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-[#929BAE]">
            Your private space is ready. Your friends list and conversations start completely empty.
          </p>

          <div className="mt-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#080D19]/70 p-4 text-left space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-[#929BAE]">Username</span>
              <span className="font-semibold text-[#3478FF]">@{showWelcomeStep.username}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-[#929BAE]">NOVBIE ID</span>
              <span className="font-mono font-semibold text-slate-800 dark:text-[#F5F6FC]">
                {showWelcomeStep.novbieId}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onProfileReady(showWelcomeStep)}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl novbie-gradient-bg py-3.5 text-sm font-semibold text-[#F5F6FC] shadow-lg transition-transform active:scale-[0.98] min-h-[48px]"
          >
            <span>Enter NOVBIE</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] novbie-surface-backdrop flex flex-col">
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-3.5 sm:px-8 py-3.5 sm:py-4 pt-safe flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <NovbieLogo size={34} />
          <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-[#F5F6FC] whitespace-nowrap">
            NOVBIE
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <button
            type="button"
            aria-label="Download NOVBIE"
            onClick={onOpenDownloadCenter}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#101A2D]/80 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-[#F5F6FC] hover:border-[#3478FF]/40 transition-colors whitespace-nowrap min-h-[44px]"
          >
            <Download className="w-4 h-4 text-[#E83F59]" />
            <span className="hidden sm:inline">Download</span>
          </button>
          <PWAInstallButton compact />
          <button
            type="button"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={onToggleTheme}
            className="w-11 h-11 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#101A2D]/80 flex items-center justify-center text-slate-700 dark:text-[#F5F6FC] hover:border-[#3478FF]/40 transition-colors shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Split Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Brand Narrative Column */}
        <section className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#E83F59] dark:text-[#FF7185]">
            <ShieldCheck className="w-4 h-4" />
            <span>Connect Beyond Distance.</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold leading-tight text-slate-900 dark:text-[#F5F6FC] [text-wrap:balance]">
            Private messaging, <span className="novbie-gradient-text">built for real connections.</span>
          </h1>

          <p className="text-base text-slate-600 dark:text-[#929BAE] max-w-xl leading-relaxed">
            Create your unique <strong className="text-slate-900 dark:text-[#F5F6FC]">@username</strong>, connect with friends across iPhone, Android, and desktop, and message or call in real time without preloaded clutter.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 max-w-xl">
            <div className="rounded-2xl novbie-glass p-4">
              <p className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC]">
                Zero-Seed Accounts
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-[#929BAE] leading-relaxed">
                Every new account starts cleanly empty until you invite or accept someone.
              </p>
            </div>
            <div className="rounded-2xl novbie-glass p-4">
              <p className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC]">
                Cross-Device Sync
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-[#929BAE] leading-relaxed">
                Real-time chats, friend requests, groups, and WebRTC calls synced via Firebase.
              </p>
            </div>
          </div>

          <div className="pt-1 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-[#929BAE]">
            <a
              href={`${import.meta.env.BASE_URL}novbie-standalone.html`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#3478FF] hover:underline"
            >
              Open Offline Demo Mode (Local Only)
            </a>
            <span aria-hidden="true">·</span>
            <span>iOS Safari &amp; Android Chrome PWA Ready</span>
          </div>
        </section>

        {/* Auth Card Column */}
        <section className="lg:col-span-6 w-full max-w-md mx-auto lg:ml-auto">
          <div className="rounded-3xl novbie-glass p-6 sm:p-8 shadow-2xl">
            {needsUsernameOnboarding && firebaseUser ? (
              <form onSubmit={handleCompleteGoogleOnboarding} className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC]">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-[#F5F6FC]">
                      Choose Your NOVBIE Username
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#929BAE]">
                      Signed in as {firebaseUser.email}
                    </p>
                  </div>
                </div>

                <div>
                  <label htmlFor="onb-name" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1.5">
                    Display Name
                  </label>
                  <input
                    id="onb-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Raka Pratama"
                    maxLength={60}
                    required
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                  />
                </div>

                <div>
                  <label htmlFor="onb-username" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1.5">
                    Unique Username
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">@</span>
                    <input
                      id="onb-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase())}
                      placeholder="username"
                      maxLength={24}
                      required
                      className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] pl-8 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                    />
                  </div>
                  {usernameStatus.message && (
                    <p
                      className={`mt-1.5 text-xs ${
                        usernameStatus.available
                          ? 'text-[#3478FF]'
                          : 'text-[#E83F59]'
                      }`}
                    >
                      {usernameStatus.checking ? 'Checking availability...' : usernameStatus.message}
                    </p>
                  )}
                </div>

                {errorMsg && (
                  <div role="alert" className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-3.5 py-2.5 text-xs text-[#E83F59] dark:text-[#FF7185]">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl novbie-gradient-bg py-3 text-sm font-semibold text-[#F5F6FC] shadow-lg disabled:opacity-60 min-h-[46px]"
                >
                  {busy ? 'Creating Profile...' : 'Continue to NOVBIE'}
                </button>
              </form>
            ) : (
              <>
                {/* Mode Tabs */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#080D19] mb-6" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => {
                      setMode('login');
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className={`rounded-lg py-2.5 text-xs sm:text-sm font-semibold transition-colors min-h-[42px] ${
                      mode === 'login'
                        ? 'bg-white dark:bg-[#101A2D] text-slate-900 dark:text-[#F5F6FC] shadow-sm'
                        : 'text-slate-600 dark:text-[#929BAE]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'register'}
                    onClick={() => {
                      setMode('register');
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className={`rounded-lg py-2.5 text-xs sm:text-sm font-semibold transition-colors min-h-[42px] ${
                      mode === 'register'
                        ? 'bg-white dark:bg-[#101A2D] text-slate-900 dark:text-[#F5F6FC] shadow-sm'
                        : 'text-slate-600 dark:text-[#929BAE]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {mode === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1.5">
                        Email
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="login-email"
                          type="email"
                          autoComplete="email"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] pl-10 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="login-password" className="text-xs font-semibold text-slate-700 dark:text-[#F5F6FC]">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset');
                            setResetEmail(loginEmail);
                            setErrorMsg('');
                          }}
                          className="text-xs font-medium text-[#3478FF] hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] pl-10 pr-11 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                        />
                        <button
                          type="button"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-[#F5F6FC]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-[#929BAE] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-slate-300 text-[#3478FF] focus:ring-[#3478FF]"
                      />
                      <span>Keep me signed in on this device</span>
                    </label>

                    {errorMsg && (
                      <div role="alert" className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-3.5 py-2.5 text-xs text-[#E83F59] dark:text-[#FF7185]">
                        {errorMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-xl novbie-gradient-bg py-3 text-sm font-semibold text-[#F5F6FC] shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60 min-h-[46px]"
                    >
                      {busy ? 'Signing In...' : 'Sign In'}
                    </button>
                  </form>
                )}

                {mode === 'register' && (
                  <form onSubmit={handleRegister} className="space-y-3.5">
                    <div className="flex items-center gap-3.5">
                      <Avatar
                        name={displayName || 'N'}
                        photoURL={avatarPreview ? undefined : selectedPreset}
                        size="lg"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {Object.entries(AVATAR_PRESETS).map(([key, item]) => (
                            <button
                              key={key}
                              type="button"
                              aria-label={`Select ${item.label} avatar`}
                              onClick={() => {
                                setSelectedPreset(key);
                                setAvatarFile(null);
                                setAvatarPreview('');
                              }}
                              style={{ background: item.gradient }}
                              className={`w-6 h-6 rounded-full border-2 transition-transform ${
                                selectedPreset === key && !avatarPreview
                                  ? 'border-white scale-110 ring-2 ring-[#3478FF]'
                                  : 'border-transparent opacity-80'
                              }`}
                            />
                          ))}
                          <label className="ml-1 text-xs font-semibold text-[#3478FF] cursor-pointer hover:underline">
                            Upload Photo
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleAvatarChange}
                              className="hidden"
                            />
                          </label>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-[#929BAE]">
                          Optional avatar · stored securely
                        </p>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                        Display Name
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your full or display name"
                        maxLength={60}
                        className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-username" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                        Username
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">@</span>
                        <input
                          id="reg-username"
                          type="text"
                          value={username}
                          onChange={(e) => setUsername(e.target.value.toLowerCase())}
                          placeholder="unique_username"
                          maxLength={24}
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] pl-8 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                        />
                      </div>
                      {usernameStatus.message && (
                        <p
                          className={`mt-1 text-xs flex items-center gap-1 ${
                            usernameStatus.available ? 'text-[#3478FF]' : 'text-[#E83F59]'
                          }`}
                        >
                          {usernameStatus.available && <CheckCircle2 className="w-3.5 h-3.5" />}
                          <span>{usernameStatus.checking ? 'Checking...' : usernameStatus.message}</span>
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                        Email
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        autoComplete="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="reg-pass" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                          Password
                        </label>
                        <input
                          id="reg-pass"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Min 6 chars"
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                        />
                      </div>
                      <div>
                        <label htmlFor="reg-confirm" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1">
                          Confirm Password
                        </label>
                        <input
                          id="reg-confirm"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={regConfirm}
                          onChange={(e) => setRegConfirm(e.target.value)}
                          placeholder="Repeat password"
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                        />
                      </div>
                    </div>

                    {errorMsg && (
                      <div role="alert" className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-3.5 py-2.5 text-xs text-[#E83F59] dark:text-[#FF7185]">
                        {errorMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl novbie-gradient-bg py-3 text-sm font-semibold text-[#F5F6FC] shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60 min-h-[46px]"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{busy ? 'Creating Account...' : 'Create NOVBIE Account'}</span>
                    </button>
                  </form>
                )}

                {mode === 'reset' && (
                  <form onSubmit={handlePasswordReset} className="space-y-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-[#F5F6FC]">
                        Reset Password
                      </h2>
                      <p className="mt-1 text-xs text-slate-600 dark:text-[#929BAE]">
                        We will send a password reset email to your registered address.
                      </p>
                    </div>
                    <div>
                      <label htmlFor="reset-email" className="block text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] mb-1.5">
                        Account Email
                      </label>
                      <input
                        id="reset-email"
                        type="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
                      />
                    </div>
                    {errorMsg && (
                      <div role="alert" className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-3.5 py-2.5 text-xs text-[#E83F59] dark:text-[#FF7185]">
                        {errorMsg}
                      </div>
                    )}
                    {infoMsg && (
                      <div className="rounded-xl bg-[#3478FF]/12 border border-[#3478FF]/30 px-3.5 py-2.5 text-xs text-[#3478FF]">
                        {infoMsg}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setMode('login')}
                        className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 py-2.5 text-sm font-semibold text-slate-700 dark:text-[#F5F6FC] min-h-[44px]"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 rounded-xl novbie-gradient-bg py-2.5 text-sm font-semibold text-[#F5F6FC] min-h-[44px]"
                      >
                        {busy ? 'Sending...' : 'Send Reset Link'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="relative my-5">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200 dark:border-white/10" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-3 bg-white dark:bg-[#101A2D] text-slate-500 dark:text-[#929BAE]">
                      or continue with
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleSignIn}
                  className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#080D19] py-2.5 text-sm font-semibold text-slate-800 dark:text-[#F5F6FC] hover:border-[#3478FF]/50 transition-colors min-h-[46px]"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.6 12 2.6 6.8 2.6 2.6 6.8 2.6 12s4.2 9.4 9.4 9.4c5.4 0 9-3.8 9-9.1 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
