import React from 'react';
import { BookOpen, Calculator, FileSpreadsheet, FolderOpen } from 'lucide-react';

interface AuthGateProps {
  onSignInGoogle: () => Promise<void>;
  authLoading: boolean;
  authError: string | null;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onSignInGoogle,
  authLoading,
  authError,
}) => {
  return (
    <div className="min-h-screen bg-[#EEF4F9] text-slate-900 dark:bg-[#0B111B] dark:text-slate-100 flex flex-col">
      <header className="bg-[#1F4E78] text-white shadow-xs dark:bg-[#0F243B]">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-8 px-6">
          <span className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            TallyPrime Cloud
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-xl overflow-hidden rounded-xs border border-[#9FB5CC] bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="bg-[#1E538C] px-7 py-5 text-white dark:bg-[#133A63]">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-100/90">
              GST Accounting · Billing · Inventory
            </p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Sign in to TallyPrime Cloud
            </h1>
          </div>

          <div className="p-7">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Connect your Google account to manage companies, ledgers, stock summary, GST
              vouchers, and live financial reports. Inside the app, select a{' '}
              <strong className="text-slate-900 dark:text-white">Google Drive folder</strong> or{' '}
              <strong className="text-slate-900 dark:text-white">computer folder</strong> to
              automatically create and update a live{' '}
              <strong className="text-slate-900 dark:text-white">
                Google Sheet or Excel (.xlsx)
              </strong>{' '}
              file with all your TallyPrime records.
            </p>

            <div className="mt-6">
              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                disabled={authLoading}
                className="inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-3 rounded-[4px] border border-[#dadce0] bg-white px-6 py-2.5 text-sm font-medium text-[#3c4043] shadow-xs transition-colors hover:bg-[#f8f9fa] hover:border-[#c6c9cc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E538C] disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              >
                <svg
                  className="h-5 w-5 shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{authLoading ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </div>

            {authError && (
              <p className="mt-4 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                {authError}
              </p>
            )}

            <div className="mt-7 grid grid-cols-1 gap-4 border-t border-[#E6EEF6] pt-6 sm:grid-cols-3 dark:border-slate-800">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E538C] dark:text-sky-400">
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Folder Auto-Sync</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Pick a Google Drive or PC/Mac folder to auto-update Excel &amp; Google Sheets.
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E538C] dark:text-sky-400">
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Multi-Sheet Export</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Live tabs for Ledgers, Stock Summary, Day Book, Balance Sheet &amp; P&amp;L.
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E538C] dark:text-sky-400">
                  <Calculator className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Tally Shortcuts</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Full F2–F9, Alt+Y, Alt+G, Ctrl+A, and Esc keyboard workflows.
                </p>
              </div>
            </div>

            <p className="mt-5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Uses Google Drive &amp; Google Sheets only with your permission after sign-in.</span>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
