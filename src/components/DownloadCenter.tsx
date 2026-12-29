import React from 'react';
import { ArrowLeft, Download, ExternalLink, Globe, Share, ShieldAlert, Smartphone } from 'lucide-react';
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
                Download NOVBIE
              </h1>
              <p className="text-sm text-slate-600 dark:text-[#929BAE]">
                Connect Beyond Distance. · Version 2.0.0 · Web &amp; PWA
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <PWAInstallButton />
            <a
              href={`${import.meta.env.BASE_URL}novbie-standalone.html`}
              download="index.html"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#080D19] px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-[#F5F6FC] hover:border-[#3478FF]/40 min-h-[44px]"
            >
              <Download className="w-4 h-4 text-[#E83F59]" />
              <span>Download Offline Demo HTML</span>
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
              <li>Open NOVBIE in Google Chrome or Samsung Internet on Android 10–16+.</li>
              <li>Tap <strong>Install NOVBIE App</strong> above or open browser menu &rarr; <strong>Install app</strong>.</li>
              <li>Launch NOVBIE directly from your Home Screen in standalone full-screen mode.</li>
            </ol>
          </section>

          <section className="rounded-2xl novbie-glass p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-slate-900 dark:text-[#F5F6FC] font-bold">
              <Share className="w-5 h-5 text-[#E83F59]" />
              <h2>iPhone &amp; iPad (Safari iOS 18–27)</h2>
            </div>
            <ol className="space-y-2 text-xs sm:text-sm text-slate-600 dark:text-[#929BAE] list-decimal list-inside leading-relaxed">
              <li>Open the deployed public HTTPS NOVBIE URL in <strong>Safari</strong>.</li>
              <li>Tap the <strong>Share</strong> button in the Safari toolbar.</li>
              <li>Tap <strong>Add to Home Screen</strong> &rarr; <strong>Add</strong> for full-screen Dynamic Island &amp; safe-area support.</li>
            </ol>
          </section>
        </div>

        {/* Standalone Offline HTML & Safari 403 Transparency Notes */}
        <section className="rounded-2xl novbie-glass p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Globe className="w-5 h-5 text-[#3478FF] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC]">
                Offline Single-File Demo (index.html)
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-[#929BAE] leading-relaxed">
                Downloading <code>index.html</code> gives you a self-contained single-file offline demo stored in local browser storage. It is designed strictly for local offline exploration and cannot register shared accounts or message other people across devices—real cross-device messaging requires the hosted NOVBIE web app / PWA connected to Firebase.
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
                Preview URLs hosted behind Google Cloud Run / AI Studio authentication proxies (<code>*.run.app</code>) require cross-site Google session cookies that iOS Safari Intelligent Tracking Prevention blocks by default, causing HTTP 403 or cookie errors. Deploy the built <code>dist/</code> bundle to a public HTTPS origin (such as GitHub Pages or Firebase Hosting) for frictionless iPhone Safari access without proxy cookies.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
