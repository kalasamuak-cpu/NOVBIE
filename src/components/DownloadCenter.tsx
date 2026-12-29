import React from 'react';
import { ArrowLeft, Download, ExternalLink, Globe, Package, Share, ShieldAlert, Smartphone } from 'lucide-react';
import { APP_BUILD_ID, APP_VERSION } from '../hooks/useAppVersionUpdate';
import { NovbieLogo } from './NovbieLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface DownloadCenterProps {
  onBack?: () => void;
}

export const DownloadCenter: React.FC<DownloadCenterProps> = ({ onBack }) => {
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-10">
      <div className="max-w-4xl mx-auto space-y-6">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#3478FF] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        )}

        {/* Hero Brand Card */}
        <section className="rounded-3xl novbie-glass p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <NovbieLogo size={56} />
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-[#F5F6FC]">
                Install NOVBIE
              </h1>
              <p className="text-sm text-slate-600 dark:text-[#929BAE]">
                Connect Beyond Distance. · v{APP_VERSION} ({APP_BUILD_ID})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <PWAInstallButton />
            <a
              href={`${import.meta.env.BASE_URL}novbie-standalone.html`}
              download="novbie-offline-demo.html"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#080D19] px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-[#F5F6FC] hover:border-[#3478FF]/40 min-h-[44px]"
            >
              <Download className="w-4 h-4 text-[#E83F59]" />
              <span>Offline Demo HTML</span>
            </a>
          </div>
        </section>

        {/* Platform Install Guides */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-2xl novbie-glass p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-slate-900 dark:text-[#F5F6FC] font-bold">
              <Smartphone className="w-5 h-5 text-[#3478FF]" />
              <h2>Android (Chrome &amp; Samsung Internet)</h2>
            </div>
            <ol className="space-y-2 text-xs sm:text-sm text-slate-600 dark:text-[#929BAE] list-decimal list-inside leading-relaxed">
              <li>Open <strong>https://kalasamuak-cpu.github.io/NOVBIE/</strong> in Chrome.</li>
              <li>Tap <strong>Install NOVBIE App</strong> above or browser menu &rarr; <strong>Install app</strong>.</li>
              <li>Launch NOVBIE directly from your Home Screen in standalone mode.</li>
            </ol>
          </section>

          <section className="rounded-2xl novbie-glass p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-slate-900 dark:text-[#F5F6FC] font-bold">
              <Share className="w-5 h-5 text-[#E83F59]" />
              <h2>iPhone &amp; iPad (Safari iOS 18–27)</h2>
            </div>
            <ol className="space-y-2 text-xs sm:text-sm text-slate-600 dark:text-[#929BAE] list-decimal list-inside leading-relaxed">
              <li>Open the GitHub Pages HTTPS NOVBIE URL in <strong>Safari</strong>.</li>
              <li>Tap the <strong>Share</strong> button in the Safari toolbar.</li>
              <li>Tap <strong>Add to Home Screen</strong> &rarr; <strong>Add</strong> for full-screen safe-area support.</li>
            </ol>
          </section>
        </div>

        {/* Honest Android APK / TWA Packaging Status */}
        <section className="rounded-2xl novbie-glass p-6 space-y-3">
          <div className="flex items-start gap-3">
            <Package className="w-5 h-5 text-[#3478FF] shrink-0 mt-0.5" />
            <div className="space-y-1.5 min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F5F6FC]">
                Android APK (TWA / PWABuilder) Status
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-[#929BAE] leading-relaxed">
                Signed Android APK binaries are packaged outside the browser via PWABuilder or Bubblewrap using package ID{' '}
                <code className="font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/5 text-[#3478FF]">com.novbie.app</code>{' '}
                and manifest{' '}
                <code className="font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/5 break-all text-slate-800 dark:text-[#F5F6FC]">
                  https://kalasamuak-cpu.github.io/NOVBIE/manifest.webmanifest
                </code>
                . Publish signed APKs through GitHub Releases rather than committing binaries to source control.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-[11px]">
                <div className="rounded-xl border border-slate-200 dark:border-white/10 p-2.5">
                  <div className="text-slate-500 dark:text-[#929BAE]">Package ID</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">com.novbie.app</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-white/10 p-2.5">
                  <div className="text-slate-500 dark:text-[#929BAE]">Version</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-[#F5F6FC]">{APP_VERSION} (code 1)</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-white/10 p-2.5">
                  <div className="text-slate-500 dark:text-[#929BAE]">Min Android</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-[#F5F6FC]">API 24+ (Android 7)</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-white/10 p-2.5">
                  <div className="text-slate-500 dark:text-[#929BAE]">Binary APK</div>
                  <div className="font-semibold text-[#E83F59]">Package via PWABuilder</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Standalone Offline HTML & Safari 403 Transparency Notes */}
        <section className="rounded-2xl novbie-glass p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Globe className="w-5 h-5 text-[#3478FF] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC]">
                Offline Single-File Demo (Local Only)
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-[#929BAE] leading-relaxed">
                This standalone HTML file is strictly a local browser demo and cannot register shared accounts or message other users across devices. Real cross-device messaging requires the hosted NOVBIE web app / PWA connected to Firebase.
              </p>
              <div className="pt-2">
                <a
                  href={`${import.meta.env.BASE_URL}novbie-standalone.html`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3478FF] hover:underline"
                >
                  <span>Preview Offline Demo in New Tab</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-white/10 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-[#E83F59] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC]">
                iPhone Safari 403 / Security Cookie Note
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-[#929BAE] leading-relaxed">
                Preview URLs hosted behind authentication proxies (<code>*.run.app</code>) require cross-site session cookies that iOS Safari blocks by default. Always install and test on iPhone using the public HTTPS GitHub Pages URL.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
