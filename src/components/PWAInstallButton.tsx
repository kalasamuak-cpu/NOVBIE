import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center justify-center gap-2 rounded-xl novbie-gradient-bg px-4 py-2.5 text-sm font-semibold text-[#F5F6FC] shadow-sm transition-transform active:scale-[0.98] whitespace-nowrap shrink-0 min-h-[44px]"
      >
        <Download className="w-4 h-4" />
        <span>{compact ? 'Install' : 'Install NOVBIE App'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#3478FF]/40 bg-[#3478FF]/10 px-4 py-2 text-sm font-semibold text-[#173B83] dark:text-[#F5F6FC] hover:bg-[#3478FF]/20 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
      >
        <Download className="w-4 h-4 text-[#3478FF]" />
        <span>{isIOS ? 'Install on iPhone' : compact ? 'Install' : 'Install PWA'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 p-6 shadow-2xl text-slate-900 dark:text-[#F5F6FC]">
            <div className="flex items-center justify-between gap-4">
              <h3 id="pwa-guide-title" className="text-lg font-bold">
                {isIOS ? 'Install NOVBIE on iPhone / iPad' : 'Install NOVBIE App'}
              </h3>
              <button
                type="button"
                aria-label="Close install guide"
                onClick={() => setShowGuide(false)}
                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-4 space-y-3 text-sm text-slate-600 dark:text-[#929BAE]">
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#E83F59]">1.</span>
                  <span>
                    Open NOVBIE in <strong>Safari</strong> on your iPhone (iOS 18–27).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#3478FF]">2.</span>
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    Tap the <Share className="w-4 h-4 inline text-[#3478FF]" /> <strong>Share</strong> icon in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#3478FF]">3.</span>
                  <span>
                    Scroll down and select <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-3 text-sm text-slate-600 dark:text-[#929BAE]">
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#E83F59]">1.</span>
                  <span>In Chrome, Edge, or Samsung Internet, open the browser menu or address bar install icon.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#3478FF]">2.</span>
                  <span>Select <strong>Install App</strong> or <strong>Add to Home Screen</strong>.</span>
                </li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full rounded-xl novbie-gradient-bg py-2.5 text-sm font-semibold text-[#F5F6FC] min-h-[44px]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#E83F59] px-3.5 py-2 text-xs font-semibold text-[#F5F6FC] shadow-lg">
      <span>Offline Mode — Reconnect to sync messages</span>
    </div>
  );
};
